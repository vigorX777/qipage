import { describe, it, expect, vi, afterEach } from 'vitest';
import type { RuntimeMessage } from '../src/types';
import {
  AI_SERVICES,
  ENGINE_ORDER,
  buildAILaunchTarget,
  getSearchAvailability,
  normalizeMultiEngineTargets,
  normalizeSearchEngine,
  toggleAITarget,
  toggleVisibleMultiTarget
} from '../src/utils/ai-launch';
import {
  MULTI_ENGINE_PLACEHOLDER,
  getSearchPlaceholder,
  submitMultiEngineSearch,
  submitSingleEngineSearch
} from '../src/newtab/lib/search-actions';
import { openMultiAITabs } from '../src/background/index';

describe('Default Search & Scheme A Multi-AI Dispatch', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maintains fixed sequence with default search first and 5 pure AI services', () => {
    expect(ENGINE_ORDER).toEqual(['default', 'chatgpt', 'grok', 'gemini', 'deepseek', 'claude']);
    expect(AI_SERVICES).toEqual(['chatgpt', 'grok', 'gemini', 'deepseek', 'claude']);
    expect(normalizeSearchEngine('google')).toBe('default');
    expect(normalizeSearchEngine('default')).toBe('default');
    expect(normalizeSearchEngine('deepseek')).toBe('deepseek');
    expect(normalizeSearchEngine('claude')).toBe('claude');
    expect(MULTI_ENGINE_PLACEHOLDER).toBe('同时向 5 个 AI 平台并发提问...');
    expect(getSearchPlaceholder('default', true, AI_SERVICES)).toBe(MULTI_ENGINE_PLACEHOLDER);
  });

  it('filters out default/google from multi-engine targets and defaults to all 5 AIs when empty', () => {
    expect(normalizeMultiEngineTargets(['google', 'chatgpt', 'default', 'deepseek'])).toEqual([
      'chatgpt',
      'deepseek'
    ]);
    expect(normalizeMultiEngineTargets(['google', 'default'])).toEqual([
      'chatgpt',
      'grok',
      'gemini',
      'deepseek',
      'claude'
    ]);
    expect(normalizeMultiEngineTargets(undefined)).toEqual([
      'chatgpt',
      'grok',
      'gemini',
      'deepseek',
      'claude'
    ]);
  });

  it('routes default web search through chrome.search.query and never constructs Google search URLs', async () => {
    const searchQuery = vi.fn().mockResolvedValue(undefined);
    const tabsCreate = vi.fn().mockResolvedValue({ id: 10 });
    vi.stubGlobal('chrome', {
      search: { query: searchQuery },
      tabs: { create: tabsCreate }
    });

    const outcome = await submitSingleEngineSearch({
      engine: 'default',
      query: '  Qi extension  ',
      recordHistory: false
    });

    expect(outcome).toEqual({
      ok: true,
      kind: 'browser_search',
      engine: 'default',
      query: 'Qi extension'
    });
    expect(searchQuery).toHaveBeenCalledTimes(1);
    expect(searchQuery).toHaveBeenCalledWith({
      text: 'Qi extension',
      disposition: 'NEW_TAB'
    });
    expect(tabsCreate).not.toHaveBeenCalled();
  });

  it.each([
    ['google', 'Google', 'https://www.google.com/search?q='],
    ['bing', '必应', 'https://www.bing.com/search?q='],
    ['baidu', '百度', 'https://www.baidu.com/s?wd='],
    ['duckduckgo', 'DuckDuckGo', 'https://duckduckgo.com/?q=']
  ] as const)('uses %s only on explicit selection and keeps URL navigation independent', async (provider, name, prefix) => {
    const create = vi.fn();
    const query = vi.fn();
    vi.stubGlobal('chrome', { tabs: { create }, search: { query } });
    const options = { engine: 'default', webSearchProvider: provider, recordHistory: false } as const;
    expect(getSearchPlaceholder('default', false, [], provider)).toBe(`使用 ${name} 搜索或输入网址...`);
    await submitSingleEngineSearch({ ...options, query: '  启 & #1  ' });
    await submitSingleEngineSearch({ ...options, query: 'example.com/path?x=1' });
    await submitSingleEngineSearch({ ...options, query: 'http://localhost:8080/' });
    expect(create.mock.calls).toEqual([
      [{ url: `${prefix}%E5%90%AF%20%26%20%231`, active: true }],
      [{ url: 'https://example.com/path?x=1', active: true }],
      [{ url: 'http://localhost:8080/', active: true }]
    ]);
    expect(query).not.toHaveBeenCalled();
    await submitSingleEngineSearch({ engine: 'default', query: 'fresh', recordHistory: false });
    expect(query).toHaveBeenCalledWith({ text: 'fresh', disposition: 'NEW_TAB' });
  });

  it('limits dispatch to visible AI tabs, falling back to that pool only for an empty intersection', () => {
    const config = { enabledAiServices: ['deepseek', 'grok', 'gemini'], multiEngineTargets: ['chatgpt', 'gemini'] } as const;
    const pool = getSearchAvailability({
      enabledAiServices: [...config.enabledAiServices], multiEngineTargets: [...config.multiEngineTargets]
    });
    expect(pool).toEqual({
      canMulti: true, visibleAiServices: ['grok', 'gemini', 'deepseek'], multiEngineTargets: ['gemini']
    });
    expect(getSearchPlaceholder('default', true, pool.multiEngineTargets)).toContain('1 个');
    expect(getSearchAvailability({ enabledAiServices: ['grok', 'deepseek'], multiEngineTargets: ['chatgpt'] }))
      .toEqual({ canMulti: true, visibleAiServices: ['grok', 'deepseek'], multiEngineTargets: ['grok', 'deepseek'] });
    expect(getSearchAvailability({ searchTabsEnabled: false })).toEqual({
      canMulti: false, visibleAiServices: [], multiEngineTargets: []
    });
    expect(getSearchAvailability({ enabledAiServices: [] }).canMulti).toBe(false);
    expect(getSearchAvailability({ enabledAiServices: ['grok', 'grok'] }).canMulti).toBe(false);
  });

  it('separates AI visibility from dispatch and preserves hidden target preferences', () => {
    const config = {
      enabledAiServices: toggleAITarget(AI_SERVICES, 'grok'),
      multiEngineTargets: normalizeMultiEngineTargets(['chatgpt', 'grok', 'deepseek', 'claude'])
    };
    expect(toggleVisibleMultiTarget(config, 'grok')).toBeNull();
    expect(toggleVisibleMultiTarget(config, 'gemini')).toEqual(AI_SERVICES);
    expect(toggleVisibleMultiTarget(config, 'chatgpt')).toEqual(['grok', 'deepseek', 'claude']);
    expect(toggleVisibleMultiTarget({ ...config, multiEngineTargets: ['chatgpt', 'grok'] }, 'chatgpt')).toBeNull();
    expect(toggleVisibleMultiTarget({ ...config, searchTabsEnabled: false }, 'chatgpt')).toBeNull();
    expect(toggleVisibleMultiTarget({ enabledAiServices: ['gemini'] }, 'gemini')).toBeNull();
    expect(toggleAITarget(['gemini'], 'gemini')).toEqual([]);
    expect(toggleVisibleMultiTarget({ enabledAiServices: [], multiEngineTargets: ['chatgpt'] }, 'chatgpt')).toBeNull();
  });

  it('opens direct URLs directly in default search without invoking chrome.search.query', async () => {
    const searchQuery = vi.fn().mockResolvedValue(undefined);
    const tabsCreate = vi.fn().mockResolvedValue({ id: 11 });
    vi.stubGlobal('chrome', {
      search: { query: searchQuery },
      tabs: { create: tabsCreate }
    });

    const outcome = await submitSingleEngineSearch({
      engine: 'default',
      query: 'github.com',
      recordHistory: false
    });

    expect(outcome).toEqual({
      ok: true,
      kind: 'direct_url',
      engine: 'default',
      query: 'github.com',
      url: 'https://github.com'
    });
    expect(tabsCreate).toHaveBeenCalledWith({ url: 'https://github.com', active: true });
    expect(searchQuery).not.toHaveBeenCalled();
  });

  it('returns clear unavailable notice when chrome.search.query is missing instead of hardcoding Google', async () => {
    const tabsCreate = vi.fn();
    vi.stubGlobal('chrome', { tabs: { create: tabsCreate } });

    const outcome = await submitSingleEngineSearch({
      engine: 'default',
      query: 'hello world',
      recordHistory: false
    });

    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.kind).toBe('search_unavailable');
    }
    expect(tabsCreate).not.toHaveBeenCalled();
  });

  it('reports rejected browser searches without sending keywords to another provider', async () => {
    const create = vi.fn();
    vi.stubGlobal('chrome', {
      search: { query: vi.fn().mockRejectedValue(new Error('unavailable')) },
      tabs: { create }
    });
    await expect(submitSingleEngineSearch({
      engine: 'default', query: 'private keywords', recordHistory: false
    })).resolves.toMatchObject({ ok: false, kind: 'search_unavailable' });
    expect(create).not.toHaveBeenCalled();
  });

  it.each(['chatgpt', 'grok'] as const)('opens %s directly without overwriting the clipboard', async engine => {
    const create = vi.fn().mockResolvedValue({ id: 20 });
    const writeText = vi.fn();
    vi.stubGlobal('chrome', { tabs: { create } });
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await submitSingleEngineSearch({ engine, query: ' a&b #1 ', recordHistory: false });
    expect(create).toHaveBeenCalledWith({ url: `https://${engine}.com/?q=a%26b%20%231`, active: true });
    expect(writeText).not.toHaveBeenCalled();
  });

  it('reports only the failed AI tab and offers copy when clipboard access is unavailable', async () => {
    const request = vi.fn();
    const create = vi.fn().mockRejectedValueOnce(new Error('tab failed')).mockResolvedValue({ id: 11 });
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('chrome', {
      permissions: { request },
      tabs: { create },
      runtime: { sendMessage: (msg: RuntimeMessage) => openMultiAITabs(msg.query, msg.targets) }
    });
    const outcome = await submitMultiEngineSearch({
      query: 'test', targetEngines: ['grok', 'grok', 'google', 'deepseek'], recordHistory: false
    });
    expect(outcome).toMatchObject({
      targetEngines: ['grok', 'deepseek'], openedCount: 1, failedEngines: ['grok'],
      shouldOfferCopy: true, copied: false, summaryMessage: expect.stringContaining('Grok 打开失败')
    });
    expect(create).toHaveBeenCalledTimes(2);
    expect(request).not.toHaveBeenCalled();
  });

  it('launches ChatGPT/Grok with URL query param and Gemini/DeepSeek/Claude with base URL plus clipboard copy', async () => {
    expect(buildAILaunchTarget('chatgpt', '什么是 Rust?')).toEqual({
      url: 'https://chatgpt.com/?q=%E4%BB%80%E4%B9%88%E6%98%AF%20Rust%3F',
      supportsQueryParam: true
    });
    expect(buildAILaunchTarget('grok', 'hello')).toEqual({
      url: 'https://grok.com/?q=hello',
      supportsQueryParam: true
    });
    expect(buildAILaunchTarget('gemini', 'hello')).toEqual({
      url: 'https://gemini.google.com/app',
      supportsQueryParam: false
    });
    expect(buildAILaunchTarget('deepseek', 'hello')).toEqual({
      url: 'https://chat.deepseek.com/',
      supportsQueryParam: false
    });
    expect(buildAILaunchTarget('claude', 'hello')).toEqual({
      url: 'https://claude.ai/new',
      supportsQueryParam: false
    });

    const tabsCreate = vi.fn().mockResolvedValue({ id: 20 });
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('chrome', { tabs: { create: tabsCreate } });
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    const deepseekOutcome = await submitSingleEngineSearch({
      engine: 'deepseek',
      query: '解释一下事件循环',
      recordHistory: false
    });
    expect(deepseekOutcome).toMatchObject({
      ok: true,
      kind: 'ai_clipboard_opened',
      engine: 'deepseek',
      url: 'https://chat.deepseek.com/',
      copied: true,
      message: '已打开 DeepSeek 并复制问题，粘贴即可发送'
    });
    expect(writeText).toHaveBeenCalledWith('解释一下事件循环');
    expect(tabsCreate).toHaveBeenCalledWith({ url: 'https://chat.deepseek.com/', active: true });

    const claudeOutcome = await submitSingleEngineSearch({
      engine: 'claude',
      query: '总结架构取舍',
      recordHistory: false
    });
    expect(claudeOutcome).toMatchObject({
      ok: true,
      kind: 'ai_clipboard_opened',
      engine: 'claude',
      url: 'https://claude.ai/new',
      copied: true,
      message: '已打开 Claude 并复制问题，粘贴即可发送'
    });
    expect(writeText).toHaveBeenCalledWith('总结架构取舍');
    expect(tabsCreate).toHaveBeenCalledWith({ url: 'https://claude.ai/new', active: true });

    writeText.mockRejectedValueOnce(new Error('clipboard blocked'));
    const geminiOutcome = await submitSingleEngineSearch({
      engine: 'gemini',
      query: '写一段 SQL',
      recordHistory: false
    });
    expect(geminiOutcome).toMatchObject({
      ok: true,
      kind: 'ai_clipboard_opened',
      engine: 'gemini',
      url: 'https://gemini.google.com/app',
      copied: false,
      copyableQuery: '写一段 SQL'
    });
  });

  it('dispatches multi-AI tabs via Scheme A without requesting host permissions or including default/google', async () => {
    const permissionsRequest = vi.fn();
    const writeText = vi.fn().mockResolvedValue(undefined);
    const sendMessage = vi.fn().mockImplementation(async (msg: RuntimeMessage) => {
      expect(msg.type).toBe('OPEN_MULTI_AI_TABS');
      expect(msg.targets).toEqual(['chatgpt', 'grok', 'gemini', 'deepseek', 'claude']);
      return {
        success: true,
        targets: msg.targets,
        results: {
          chatgpt: { opened: true, tabId: 1, url: 'https://chatgpt.com/?q=test', supportsQueryParam: true },
          grok: { opened: true, tabId: 2, url: 'https://grok.com/?q=test', supportsQueryParam: true },
          gemini: { opened: true, tabId: 3, url: 'https://gemini.google.com/app', supportsQueryParam: false },
          deepseek: { opened: true, tabId: 4, url: 'https://chat.deepseek.com/', supportsQueryParam: false },
          claude: { opened: true, tabId: 5, url: 'https://claude.ai/new', supportsQueryParam: false }
        }
      };
    });

    vi.stubGlobal('chrome', {
      permissions: { request: permissionsRequest },
      runtime: { sendMessage }
    });
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    const outcome = await submitMultiEngineSearch({
      query: '什么是量化投资？',
      selectedEngine: 'default',
      targetEngines: ['google', 'chatgpt', 'grok', 'gemini', 'deepseek', 'claude'],
      recordHistory: false
    });

    expect(permissionsRequest).not.toHaveBeenCalled();
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith('什么是量化投资？');
    expect(outcome).toMatchObject({
      ok: true,
      kind: 'dispatched',
      openedCount: 5,
      failedEngines: [],
      copied: true,
      targetEngines: ['chatgpt', 'grok', 'gemini', 'deepseek', 'claude'],
      summaryMessage: '已向 5 个 AI 平台打开页面，并复制问题便于粘贴'
    });
  });

  it('opens background AI tabs in order inside background worker without scripting or permissions', async () => {
    let nextId = 100;
    const created: Array<{ url: string; active: boolean; index?: number }> = [];
    vi.stubGlobal('chrome', {
      tabs: {
        create: vi.fn(async (opts: { url: string; active: boolean; index?: number }) => {
          created.push(opts);
          return { id: nextId++ };
        })
      }
    });

    const { success, targets, results } = await openMultiAITabs('hello ai', ['chatgpt', 'gemini'], 3);
    expect(success).toBe(true);
    expect(targets).toEqual(['chatgpt', 'gemini']);
    expect(created).toEqual([
      { url: 'https://chatgpt.com/?q=hello%20ai', active: false, index: 4 },
      { url: 'https://gemini.google.com/app', active: false, index: 5 }
    ]);
    expect(results.chatgpt).toMatchObject({ opened: true, supportsQueryParam: true });
    expect(results.gemini).toMatchObject({ opened: true, supportsQueryParam: false });
  });
});
