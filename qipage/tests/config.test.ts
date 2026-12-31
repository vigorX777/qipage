import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getConfig,
  saveConfig,
  replaceConfig,
  normalizeConfig,
  getDefaultShortcuts
} from '../src/storage/config';
let stored: Record<string, unknown>;
let fail = false;
beforeEach(() => {
  stored = {}; fail = false;
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
  vi.stubGlobal('chrome', { storage: { local: {
    get: async () => structuredClone(stored),
    set: async (next: Record<string, unknown>) => {
      await new Promise(resolve => setTimeout(resolve, 5));
      if (fail) { fail = false; throw new Error('quota'); }
      stored = structuredClone(next);
    }
  } } });
});
describe('config persistence', () => {
  it('adds all AI tabs to legacy configs without changing existing preferences or shortcuts', async () => {
    const shortcuts = [{ id: 'old', name: 'Local', url: 'https://example.org', createdAt: 1 }];
    stored.qipage_user_config = { shortcuts, multiEngineTargets: ['grok'], theme: 'dark' };
    expect(await getConfig()).toMatchObject({
      shortcuts, multiEngineTargets: ['grok'], theme: 'dark', searchTabsEnabled: true,
      enabledAiServices: ['chatgpt', 'grok', 'gemini', 'deepseek', 'claude']
    });
    await saveConfig({ searchTabsEnabled: false, enabledAiServices: ['deepseek', 'grok', 'grok'] });
    expect(await getConfig()).toMatchObject({
      shortcuts, multiEngineTargets: ['grok'], searchTabsEnabled: false, enabledAiServices: ['grok', 'deepseek']
    });
  });
  it('preserves explicitly empty tabs across writes and never upgrades invalid lists to all AIs', async () => {
    await saveConfig({ enabledAiServices: [] });
    await saveConfig({ theme: 'dark' });
    expect(await getConfig()).toMatchObject({ searchTabsEnabled: true, enabledAiServices: [] });
    expect(normalizeConfig({ enabledAiServices: ['unknown'] as never }).enabledAiServices).toEqual([]);
    expect(normalizeConfig({ enabledAiServices: null as never }).enabledAiServices).toEqual([]);
    expect(normalizeConfig({ enabledAiServices: undefined }).enabledAiServices).toHaveLength(5);
    expect(normalizeConfig({
      enabledAiServices: ['chatgpt', 'grok', 'gemini', 'deepseek'],
      multiEngineTargets: ['chatgpt', 'grok', 'gemini', 'deepseek']
    })).toMatchObject({
      enabledAiServices: ['chatgpt', 'grok', 'gemini', 'deepseek'],
      multiEngineTargets: ['chatgpt', 'grok', 'gemini', 'deepseek']
    });
  });
  it('normalizes legacy backgrounds and default layout', () => {
    const config = normalizeConfig({ bgColor: '#010101' });
    expect(config.bgColorDark).toBe('#010101'); expect(config.bgColorLight).toBe('#f8fafc');
    expect(config.layout.columns).toBe(6);
  });
  it('defaults to credential-free weather and retires AMap without resetting custom data', () => {
    expect(normalizeConfig()).toMatchObject({ weatherProvider: 'open-meteo', qweatherApiKey: '', qweatherApiHost: '', weatherEnabled: true });
    const legacy = normalizeConfig({ weatherProvider: 'amap', amapApiKey: 'old-key', bgColorLight: '#abcdef', layout: { rows: 5, columns: 9, iconSize: 61, iconRadius: 17 } } as never);
    expect(legacy.weatherProvider).toBe('open-meteo');
    expect(legacy).not.toHaveProperty('amapApiKey');
    expect(legacy.bgColorLight).toBe('#abcdef');
    expect(legacy.layout).toEqual({ rows: 5, columns: 9, iconSize: 61, iconRadius: 17 });
    expect(normalizeConfig({ weatherProvider: 'qweather', qweatherApiKey: 'user-key', qweatherApiHost: 'user.xy.qweatherapi.com', weatherEnabled: false })).toMatchObject({ qweatherApiKey: 'user-key', weatherEnabled: false });
  });
  it('serializes overlapping saves without dropping independent fields', async () => {
    await Promise.all([saveConfig({ theme: 'dark' }), saveConfig({ bgColorDark: '#123456' }), saveConfig({ bgType: 'gradient' })]);
    expect(await getConfig()).toMatchObject({ theme: 'dark', bgColorDark: '#123456', bgType: 'gradient' });
  });
  it('reports failure and lets later writes proceed', async () => {
    fail = true;
    await expect(saveConfig({ theme: 'dark' })).rejects.toThrow('quota');
    expect((await saveConfig({ theme: 'light' })).theme).toBe('light');
  });
  it('defaults the multi-engine shortcut and converts legacy preset values', () => {
    expect(normalizeConfig().multiEngineShortcut).toBe('Tab + Tab');
    expect(normalizeConfig({ multiEngineShortcut: 'double-tab' }).multiEngineShortcut).toBe('Tab + Tab');
    expect(normalizeConfig({ multiEngineShortcut: 'alt-enter' }).multiEngineShortcut).toBe('Alt + Enter');
    expect(normalizeConfig({ multiEngineShortcut: 'alt-m' }).multiEngineShortcut).toBe('Alt + M');
    // 清空保存为空串即为禁用；只有缺失字段才回落到默认值。
    expect(normalizeConfig({ multiEngineShortcut: '' }).multiEngineShortcut).toBe('');
    expect(normalizeConfig({ multiEngineShortcut: '  Alt + K, Tab  ' }).multiEngineShortcut).toBe('Alt + K, Tab');
  });
  it('enables search history by default and preserves an explicit opt-out', () => {
    expect(normalizeConfig().searchHistoryEnabled).toBe(true);
    expect(normalizeConfig({ searchHistoryEnabled: false }).searchHistoryEnabled).toBe(false);
  });
  it('preserves custom shortcut background color across normalization and storage', async () => {
    const customShortcuts = [
      { id: 'sc_test_1', name: 'Test 1', url: 'https://test1.com', bgColor: '#ffffff', createdAt: 100 },
      { id: 'sc_test_2', name: 'Test 2', url: 'https://test2.com', bgColor: '#1e293b', createdAt: 101 }
    ];
    const normalized = normalizeConfig({ shortcuts: customShortcuts });
    expect(normalized.shortcuts[0].bgColor).toBe('#ffffff');
    expect(normalized.shortcuts[1].bgColor).toBe('#1e293b');

    await saveConfig({ shortcuts: customShortcuts });
    const saved = await getConfig();
    expect(saved.shortcuts[0].bgColor).toBe('#ffffff');
    expect(saved.shortcuts[1].bgColor).toBe('#1e293b');
  });
  it('replaces full config cleanly without retaining stale credentials or previous fields', async () => {
    await saveConfig({
      theme: 'dark',
      weatherProvider: 'qweather',
      qweatherApiKey: 'old-secret',
      qweatherApiHost: 'old.xy.qweatherapi.com',
      shortcuts: [{ id: 'sc_old', name: 'Old', url: 'https://old.example', createdAt: 1 }]
    });
    const replaced = await replaceConfig({
      theme: 'light',
      weatherProvider: 'open-meteo',
      qweatherApiKey: '',
      qweatherApiHost: '',
      shortcuts: [{ id: 'sc_new', name: 'New', url: 'https://new.example', createdAt: 2 }]
    });
    expect(replaced).toMatchObject({
      theme: 'light',
      weatherProvider: 'open-meteo',
      qweatherApiKey: '',
      qweatherApiHost: ''
    });
    expect(replaced.shortcuts).toHaveLength(1);
    expect(replaced.shortcuts[0].id).toBe('sc_new');
    expect((await getConfig()).qweatherApiKey).toBe('');
  });

  it('provides localized default shortcuts for fresh users without overriding existing shortcuts', () => {
    const zh = getDefaultShortcuts('zh-CN');
    const en = getDefaultShortcuts('en-US');
    expect(zh.map(item => item.name)).toEqual(['GitHub', '哔哩哔哩', '知乎', 'ChatGPT', '维基百科']);
    expect(en.map(item => item.name)).toEqual(['GitHub', 'YouTube', 'Wikipedia', 'ChatGPT', 'Reddit']);

    const existing = [{ id: 'sc_keep', name: 'Keep', url: 'https://keep.example', createdAt: 1 }];
    expect(normalizeConfig({ shortcuts: existing }).shortcuts).toEqual(existing);
  });

  it('normalizes multiEngineTargets to valid AI services and filters legacy google values', () => {
    expect(normalizeConfig().multiEngineTargets).toEqual(['chatgpt', 'grok', 'gemini', 'deepseek', 'claude']);
    expect(
      normalizeConfig({ multiEngineTargets: ['google', 'chatgpt', 'deepseek'] as never }).multiEngineTargets
    ).toEqual(['chatgpt', 'deepseek']);
    expect(
      normalizeConfig({ multiEngineTargets: ['google'] as never }).multiEngineTargets
    ).toEqual(['chatgpt', 'grok', 'gemini', 'deepseek', 'claude']);
  });

  it('migrates a legacy engine without resetting icons, layout or an intentionally empty dock', () => {
    const shortcuts = [{ id: 'custom', name: 'Custom', url: 'https://example.org', customIcon: 'data:image/png;base64,AA==', createdAt: 10 }];
    const legacy = {
      engine: 'google', resultViewPreferences: { width: 950 }, shortcuts,
      bgColorDark: '#123456', layout: { columns: 7, rows: 2, iconSize: 52, iconRadius: 20 }
    };
    expect(normalizeConfig(legacy)).toMatchObject({
      engine: 'default', shortcuts, bgColorDark: legacy.bgColorDark, layout: legacy.layout
    });
    expect(normalizeConfig(legacy)).not.toHaveProperty('resultViewPreferences');
    expect(normalizeConfig({ shortcuts: [] }).shortcuts).toEqual([]);
  });
});
