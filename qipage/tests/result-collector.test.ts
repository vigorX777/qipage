import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installResultCollector, pulseResultCollector, refillResultCollector, stopResultCollector } from '../src/adapters/result-collector';

/**
 * 覆盖后台标签页故障的三个根因：
 * 1. 后台标签页没有布局，innerText 与 offsetParent 都不可用；
 * 2. DeepSeek 等站点的思考区与最终回答共用同一套 Markdown 容器；
 * 3. 已有历史回答时，必须只采集本次提交之后新增的节点。
 * 全部使用最小 DOM 替身，不访问网络，也不接触真实账号。
 */

let uid = 0;

class FakeTextNode {
  readonly nodeType = 3;
  parent: FakeElement | null = null;
  constructor(readonly nodeValue: string) {}
}

class FakeElement {
  readonly nodeType = 1;
  readonly id = ++uid;
  parent: FakeElement | null = null;
  children: FakeElement[] = [];
  attrs: Record<string, string> = {};
  className = '';
  style: Record<string, string> = {};
  dataset: Record<string, string> = {};
  isConnected = true;
  hidden = false;
  text = '';
  href = '';

  constructor(readonly tagName: string) {}

  get parentElement() { return this.parent; }

  get nextElementSibling(): FakeElement | null {
    if (!this.parent) return null;
    const siblings = this.parent.children;
    const index = siblings.indexOf(this);
    if (index >= 0 && index + 1 < siblings.length) return siblings[index + 1];
    return null;
  }

  contains(other: FakeElement | FakeTextNode | null): boolean {
    let node: FakeElement | null = other instanceof FakeElement ? other : other?.parent ?? null;
    while (node) {
      if (node === this) return true;
      node = node.parent;
    }
    return false;
  }

  /** 与真实 DOM 一致：文本以文本节点形式出现在 childNodes 中。 */
  get childNodes(): Array<FakeElement | FakeTextNode> {
    const nodes: Array<FakeElement | FakeTextNode> = [];
    if (this.text) nodes.push(new FakeTextNode(this.text));
    nodes.push(...this.children);
    return nodes;
  }

  get classList() {
    return {
      add: (name: string) => { this.className = `${this.className} ${name}`.trim(); },
      remove: (name: string) => { this.className = this.className.split(/\s+/).filter(entry => entry && entry !== name).join(' '); },
      contains: (name: string) => this.className.split(/\s+/).includes(name)
    };
  }

  get textContent(): string {
    return this.text + this.children.map(child => child.textContent).join('');
  }

  set textContent(value: string) {
    this.text = value;
    this.children = [];
  }

  /** 只在替身里存在：真实页面在后台标签页不会提供可用的 innerText。 */
  get innerText(): string {
    return this.hidden ? '' : this.textContent;
  }

  append(...nodes: FakeElement[]) {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
    }
  }

  setAttribute(name: string, value: string) { this.attrs[name] = value; }
  getAttribute(name: string) { return this.attrs[name] ?? null; }

  closest(selector: string) {
    let node: FakeElement | null = this;
    while (node) {
      if (matches(node, selector)) return node;
      node = node.parent;
    }
    return null;
  }

  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  querySelectorAll(selector: string): FakeElement[] {
    const out: FakeElement[] = [];
    const walk = (node: FakeElement) => {
      for (const child of node.children) {
        if (matches(child, selector)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
}

class FakeAnchor extends FakeElement {
  constructor() { super('A'); }
}

/** 建节点：A 需要 href 字段，因此单独使用 FakeAnchor。 */
function element(tag: string, text = '', className = '') {
  const node = tag.toLowerCase() === 'a' ? new FakeAnchor() : new FakeElement(tag.toUpperCase());
  node.textContent = text;
  node.className = className;
  return node;
}

const SVG_STYLE = { display: 'block' } as const;

function matches(node: FakeElement, rawSelector: string): boolean {
  const selector = rawSelector.trim();
  if (!selector) return false;
  if (selector.includes(',')) return selector.split(',').some(part => matches(node, part));

  // 替身只按"标签名 + 类/属性"匹配；:has(...) 这类结构伪类不参与判断。
  const base = selector.replace(/:has\([^)]*\)/g, '').replace(/:not\([^)]*\)/g, '');
  const compound = base.match(/^([A-Za-z][\w-]*)?((?:[.#][\w-]+|\[[^\]]+\])+)?$/);
  if (!compound) return false;
  if (compound[1] && node.tagName !== compound[1].toUpperCase()) return false;
  const parts = compound[2]?.match(/[.#][\w-]+|\[[^\]]+\]/g) ?? [];
  if (!compound[1] && !parts.length) return false;
  return parts.every(part => {
    if (part.startsWith('.')) return node.classList.contains(part.slice(1));
    if (part.startsWith('#')) return node.attrs['id'] === part.slice(1);
    const attr = part.slice(1, -1).match(/^([\w-]+)(?:([*^$]?=)("?)([^"\]]*)\3)?$/);
    if (!attr) return false;
    const value = node.attrs[attr[1]];
    if (value === undefined) return false;
    if (!attr[2]) return true;
    if (attr[2] === '*=') return value.includes(attr[4]);
    if (attr[2] === '^=') return value.startsWith(attr[4]);
    return value === attr[4];
  });
}

interface PageOptions {
  /** 选择器 -> 可变节点数组；安装后再 push 即可模拟流式新增回答。 */
  groups?: Record<string, FakeElement[]>;
  /** 选择器 -> 单节点，用于发送按钮、登录入口等。 */
  singles?: Record<string, FakeElement | null>;
  sendMessage?: (message: Record<string, unknown>) => unknown;
}

function installPage(options: PageOptions = {}) {
  const sent: Array<Record<string, unknown>> = [];
  const listeners: Array<(message: unknown) => void> = [];
  const groups = options.groups ?? {};
  const singles = options.singles ?? {};
  const body = element('body');
  // 采集器每次真正跑一轮的入口：替身不会自动跑定时器，由用例显式触发。
  let tick: () => void = () => {};

  const documentStub = {
    body,
    documentElement: element('html'),
    visibilityState: 'hidden',
    querySelectorAll: (selector: string) => groups[selector] ?? [],
    querySelector: (selector: string) => singles[selector] ?? null,
    createElement: (tag: string) => new FakeElement(tag.toUpperCase())
  };
  const windowStub = {
    setTimeout: vi.fn(() => 1),
    clearTimeout: vi.fn(),
    setInterval: vi.fn((callback: () => void) => { tick = callback; return 2; }),
    clearInterval: vi.fn(),
    postMessage: vi.fn(),
    getComputedStyle: (node: FakeElement) => (node.hidden ? SVG_STYLE : SVG_STYLE)
  };
  vi.stubGlobal('HTMLElement', FakeElement);
  vi.stubGlobal('Element', FakeElement);
  vi.stubGlobal('document', documentStub);
  vi.stubGlobal('window', windowStub);
  vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('chrome', {
    runtime: {
      onMessage: {
        addListener: (listener: (message: unknown) => void) => listeners.push(listener),
        removeListener: (listener: (message: unknown) => void) => {
          const index = listeners.indexOf(listener);
          if (index >= 0) listeners.splice(index, 1);
        }
      },
      sendMessage: vi.fn((message: unknown) => {
        const payload = message as Record<string, unknown>;
        sent.push(payload);
        return options.sendMessage?.(payload);
      })
    }
  });
  // 让节点变化后的采集与真实页面一样：下一次轮询才生效。
  const cycle = (times = 1) => { for (let index = 0; index < times; index++) tick(); };
  return { sent, listeners, cycle };
}

const CHATGPT_ANSWERS = '[data-message-author-role="assistant"] .markdown';
const GROK_ANSWERS = 'article[aria-label="Grok"]';
const GEMINI_ANSWERS = 'model-response .markdown-main-panel';

describe('result collector', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('reads an answer in a background tab where innerText is unusable', () => {
    const answers: FakeElement[] = [];
    const { sent, cycle } = installPage({ groups: { [CHATGPT_ANSWERS]: answers } });
    installResultCollector('batch_bg', 'chatgpt', '');

    const answer = element('p', '这是后台标签页里的回答');
    // 后台标签页：没有布局信息，innerText 为空
    Object.defineProperty(answer, 'innerText', { get: () => '', configurable: true });
    answers.push(answer);
    cycle();

    const collected = sent.filter(message => message.content).at(-1);
    expect(collected).toMatchObject({
      engine: 'chatgpt',
      status: 'streaming',
      content: '这是后台标签页里的回答',
      plainText: '这是后台标签页里的回答'
    });
  });

  it('reads the current Grok assistant article structure', () => {
    const answers: FakeElement[] = [];
    const { sent, cycle } = installPage({ groups: { [GROK_ANSWERS]: answers } });
    installResultCollector('batch_grok_article', 'grok', '');

    const answer = element('article', 'Grok 当前回答');
    answer.attrs['aria-label'] = 'Grok';
    answers.push(answer);
    cycle();

    expect(sent.filter(message => message.content).at(-1)).toMatchObject({
      engine: 'grok',
      status: 'streaming',
      content: 'Grok 当前回答'
    });
  });

  it('does not mistake the submitted Grok question for an answer', () => {
    const answers: FakeElement[] = [];
    const { sent, cycle } = installPage({ groups: { [GROK_ANSWERS]: answers } });
    installResultCollector('batch_grok_question', 'grok', '', '这是用户的问题');

    const question = element('article', '这是用户的问题');
    question.attrs['aria-label'] = 'Grok';
    answers.push(question);
    cycle();
    expect(sent.filter(message => message.content)).toHaveLength(0);

    const answer = element('article', '这是 Grok 的回答');
    answer.attrs['aria-label'] = 'Grok';
    answers.push(answer);
    cycle();
    expect(sent.filter(message => message.content).at(-1)).toMatchObject({
      status: 'streaming',
      content: '这是 Grok 的回答'
    });
  });

  it('never reports DeepSeek thinking content as the final answer', () => {
    const answers: FakeElement[] = [];
    const { sent, cycle } = installPage({
      groups: {
        '.ds-assistant-message-main-content': answers
      }
    });
    installResultCollector('batch_ds', 'deepseek', '');

    const answer = element('div', '', 'ds-assistant-message-main-content');
    answer.append(
      element('div', '思考过程：先分析需求', 'ds-think-content'),
      element('div', '最终回答：可以这样做', 'ds-markdown')
    );
    answers.push(answer);
    cycle();
    const collected = sent.filter(message => message.content).at(-1)!;
    expect(collected.content).toContain('最终回答');
    expect(collected.content).not.toContain('思考过程');
  });

  it('keeps DeepSeek streaming through a text pause until its answer actions appear', () => {
    let now = 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const answers: FakeElement[] = [];
    const { sent, cycle } = installPage({ groups: { '.ds-assistant-message-main-content': answers } });
    installResultCollector('batch_ds_complete', 'deepseek', '');

    const boundary = element('div');
    boundary.attrs['data-virtual-list-item-key'] = 'assistant-message';
    const answer = element('div', '仍可能继续增长的 DeepSeek 回答', 'ds-assistant-message-main-content');
    boundary.append(answer);
    answers.push(answer);
    cycle();
    now += 10000;
    cycle();
    expect(sent.at(-1)).toMatchObject({ status: 'streaming', content: '仍可能继续增长的 DeepSeek 回答' });
    expect(sent.some(message => message.status === 'complete')).toBe(false);

    const regenerate = element('div');
    regenerate.attrs['role'] = 'button';
    regenerate.attrs['aria-label'] = '重新生成';
    boundary.append(regenerate);
    now += 3001;
    cycle();
    expect(sent.at(-1)).toMatchObject({ status: 'complete', content: '仍可能继续增长的 DeepSeek 回答' });
  });

  it('retries an unchanged collector snapshot after transport failure', async () => {
    const answers: FakeElement[] = [];
    let failures = 1;
    const { sent, cycle } = installPage({
      groups: { [CHATGPT_ANSWERS]: answers },
      sendMessage: message => {
        if (message.content && failures-- > 0) return Promise.reject(new Error('transient'));
        return Promise.resolve({ success: true });
      }
    });
    installResultCollector('batch_retry', 'chatgpt', '');
    await Promise.resolve();
    answers.push(element('p', '只变化一次的回答'));
    cycle();
    for (let index = 0; index < 6; index++) await Promise.resolve();
    const firstAttempts = sent.filter(message => message.content === '只变化一次的回答').length;
    expect(firstAttempts).toBe(1);

    pulseResultCollector('batch_retry');
    for (let index = 0; index < 6; index++) await Promise.resolve();
    expect(sent.filter(message => message.content === '只变化一次的回答')).toHaveLength(2);
  });

  it('keeps Grok streaming through a thinking pause until final action controls appear', () => {
    let now = 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const answers: FakeElement[] = [];
    const { sent, cycle } = installPage({ groups: { [GROK_ANSWERS]: answers } });
    installResultCollector('batch_grok_thinking', 'grok', '');

    const answer = element('article', '正在形成最终回答');
    answer.attrs['aria-label'] = 'Grok';
    answers.push(answer);
    cycle();
    now += 2000;
    cycle();
    expect(sent.some(message => message.status === 'complete')).toBe(false);

    const regenerate = element('button');
    regenerate.attrs['aria-label'] = 'Regenerate';
    answer.append(regenerate);
    now += 2001;
    cycle();
    expect(sent.at(-1)).toMatchObject({ status: 'complete', content: '正在形成最终回答' });
  });

  it('keeps Gemini streaming until the final text stays unchanged for three seconds', () => {
    let now = 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const answers: FakeElement[] = [];
    const { sent, cycle } = installPage({ groups: { [GEMINI_ANSWERS]: answers } });
    installResultCollector('batch_gemini_finalizing', 'gemini', '');

    const response = element('model-response');
    const answer = element('div', 'Gemini 回答主体', 'markdown-main-panel');
    const redo = element('button');
    redo.attrs['aria-label'] = '重做';
    response.append(answer, redo);
    answers.push(answer);
    cycle();

    now += 2500;
    cycle();
    expect(sent.some(message => message.status === 'complete')).toBe(false);

    answer.textContent = 'Gemini 回答主体，补齐最后一句。';
    now += 200;
    cycle();
    now += 2999;
    cycle();
    expect(sent.some(message => message.status === 'complete')).toBe(false);

    now += 2;
    cycle();
    expect(sent.at(-1)).toMatchObject({
      engine: 'gemini',
      status: 'complete',
      content: 'Gemini 回答主体，补齐最后一句。'
    });
    const completeDiagnostic = sent.at(-1)?.diagnostics.find(entry => entry.stage === 'complete');
    expect(completeDiagnostic?.resultLength).toBe('Gemini 回答主体，补齐最后一句。'.length);
    expect(completeDiagnostic?.nativeVisibility).toBe('hidden');

  });

  it('does not treat Grok copy controls as completion while reasoning is paused', () => {
    let now = 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const answers: FakeElement[] = [];
    const { sent, cycle } = installPage({ groups: { [GROK_ANSWERS]: answers } });
    installResultCollector('batch_grok_copy', 'grok', '');

    const answer = element('article', '这是一段尚未完成但已经出现复制按钮的阶段性内容');
    answer.attrs['aria-label'] = 'Grok';
    const copy = element('button');
    copy.attrs['data-testid'] = 'copy-response';
    copy.attrs['aria-label'] = 'Copy response';
    answer.append(copy);
    answers.push(answer);
    cycle();
    now += 10000;
    cycle();

    expect(sent.at(-1)).toMatchObject({ status: 'streaming', content: '这是一段尚未完成但已经出现复制按钮的阶段性内容' });
    expect(sent.some(message => message.status === 'complete')).toBe(false);
  });

  it('never turns a long Grok pause or timeout into a false completion', () => {
    let now = 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const answers: FakeElement[] = [];
    const { sent, cycle } = installPage({ groups: { [GROK_ANSWERS]: answers } });
    installResultCollector('batch_grok_long_pause', 'grok', '');

    const answer = element('article', '仍在搜索资料');
    answer.attrs['aria-label'] = 'Grok';
    answers.push(answer);
    cycle();
    now += 30000;
    cycle();
    expect(sent.at(-1)).toMatchObject({ status: 'streaming', content: '仍在搜索资料' });

    now += 5 * 60 * 1000;
    cycle();
    expect(sent.at(-1)).toMatchObject({
      status: 'failed',
      content: '仍在搜索资料',
      errorCode: 'timeout'
    });
    expect(sent.some(message => message.status === 'complete')).toBe(false);
  });

  it('recovers an already rendered answer after collector loss without excluding it as history', () => {
    const answers = [element('article', '本轮已完成的完整回答')];
    const { sent } = installPage({ groups: { [GROK_ANSWERS]: answers } });
    installResultCollector('batch_recovered', 'grok', '', '本轮问题', false);
    expect(sent.filter(message => message.content).at(-1)).toMatchObject({
      status: 'streaming', content: '本轮已完成的完整回答'
    });
  });

  it('keeps waiting when only a previous answer is on the page', () => {
    const answers = [element('p', '上一轮回答')];
    const { sent } = installPage({ groups: { [CHATGPT_ANSWERS]: answers } });

    installResultCollector('batch_history', 'chatgpt', '上一轮回答');
    expect(sent.at(-1)).toMatchObject({ status: 'waiting', content: '' });
    expect(sent.some(message => message.status === 'streaming')).toBe(false);
  });

  it('collects only the answer appended after the pre-submit baseline', () => {
    const answers = [element('p', '上一轮回答')];
    const { sent, cycle } = installPage({ groups: { [CHATGPT_ANSWERS]: answers } });
    installResultCollector('batch_incremental', 'chatgpt', '上一轮回答');

    answers.push(element('p', '本轮新回答'));
    cycle();
    expect(sent.filter(message => message.content).at(-1)).toMatchObject({
      status: 'streaming',
      content: '本轮新回答'
    });
  });

  it('collects a new answer when the site reuses and updates an existing answer node', () => {
    const answer = element('p', '上一轮回答');
    const answers = [answer];
    const { sent, cycle } = installPage({ groups: { [CHATGPT_ANSWERS]: answers } });
    installResultCollector('batch_reused_node', 'chatgpt', '上一轮回答');

    answer.textContent = '本轮在同一节点中生成的新回答';
    cycle();
    expect(sent.filter(message => message.content).at(-1)).toMatchObject({
      status: 'streaming',
      content: '本轮在同一节点中生成的新回答'
    });
  });

  it('keeps structured Markdown for headings, lists, code and links', () => {
    const answers: FakeElement[] = [];
    const { sent, cycle } = installPage({ groups: { [CHATGPT_ANSWERS]: answers } });
    installResultCollector('batch_md', 'chatgpt', '');

    const answer = element('div');
    answer.append(
      element('h2', '章节标题'),
      (() => {
        const list = element('ul');
        list.append(element('li', '第一条'), element('li', '第二条'));
        return list;
      })(),
      (() => {
        const pre = element('pre');
        pre.append(element('code', 'const a = 1;'));
        return pre;
      })(),
      (() => {
        const anchor = new FakeAnchor();
        anchor.textContent = '参考链接';
        anchor.href = 'https://example.com/doc';
        return anchor;
      })()
    );
    answers.push(answer);
    cycle();

    const content = String(sent.filter(message => message.content).at(-1)!.content);
    expect(content).toContain('## 章节标题');
    expect(content).toContain('- 第一条');
    expect(content).toContain('```');
    expect(content).toContain('const a = 1;');
    expect(content).toContain('[参考链接](https://example.com/doc)');
    expect(content).not.toContain('<');
  });

  it('indents nested lists so the workspace can rebuild the hierarchy', () => {
    const answers: FakeElement[] = [];
    const { sent, cycle } = installPage({ groups: { [CHATGPT_ANSWERS]: answers } });
    installResultCollector('batch_nested', 'chatgpt', '');

    const outer = element('ol');
    const first = element('li', '第一层一');
    const second = element('li', '第一层二');
    const inner = element('ul');
    inner.append(element('li', '第二层一'), element('li', '第二层二'));
    second.append(inner);
    outer.append(first, second);
    answers.push(outer);
    cycle();

    const content = String(sent.filter(message => message.content).at(-1)!.content);
    expect(content).toContain('1. 第一层一');
    expect(content).toContain('2. 第一层二');
    expect(content).toContain('  - 第二层一');
    expect(content).toContain('  - 第二层二');
  });

  it('escapes markup so page HTML can never be rendered downstream', () => {
    const answers: FakeElement[] = [];
    const { sent, cycle } = installPage({ groups: { [CHATGPT_ANSWERS]: answers } });
    installResultCollector('batch_xss', 'chatgpt', '');

    answers.push(element('p', '<img src=x onerror="alert(1)"> 与 **加粗** 文本'));
    cycle();
    const content = String(sent.filter(message => message.content).at(-1)!.content);
    // 尖括号被转义，Markdown 渲染层只会把它当普通文本，不会生成元素。
    expect(content).toContain('\\<img');
    expect(content).not.toMatch(/(^|[^\\])<[a-z]/i);
    expect(content).toContain('\\*\\*加粗\\*\\*');
  });

  it('ignores the composer even when it also matches an answer selector', () => {
    const answers: FakeElement[] = [];
    const { sent, cycle } = installPage({ groups: { [CHATGPT_ANSWERS]: answers } });
    installResultCollector('batch_composer', 'chatgpt', '');

    const composer = element('p', '正在输入的问题');
    composer.attrs['contenteditable'] = 'true';
    answers.push(composer, element('p', '真正的回答'));
    cycle();
    expect(sent.filter(message => message.content).at(-1)!.content).toBe('真正的回答');
  });

  it('reports a wait state instead of a failure while no answer exists', () => {
    const { sent } = installPage();
    const result = installResultCollector('batch_wait', 'gemini', '');

    expect(result.success).toBe(true);
    expect(sent.at(-1)).toMatchObject({ engine: 'gemini', status: 'waiting' });
    expect(sent.some(message => message.status === 'failed')).toBe(false);
  });

  it('supports an on-demand re-read without sending the question again', () => {
    const answers: FakeElement[] = [];
    const { sent, listeners, cycle } = installPage({ groups: { [CHATGPT_ANSWERS]: answers } });
    installResultCollector('batch_reread', 'chatgpt', '');

    const answer = element('p', '第一版回答');
    answers.push(answer);
    cycle();
    answer.textContent = '更新后的回答';

    listeners.forEach(listener => listener({ type: 'RE_COLLECT_RESULT', batchId: 'batch_reread' }));
    expect(sent.filter(message => message.content).at(-1)!.content).toBe('更新后的回答');
  });

  it('manual refresh renews an expired collection window but periodic pulses do not', () => {
    let now = 5000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const { sent, cycle } = installPage();
    installResultCollector('batch_expired', 'gemini');
    now += 300001;
    cycle();
    expect(sent.at(-1)?.status).toBe('failed');
    pulseResultCollector('batch_expired');
    expect(sent.at(-1)?.status).toBe('failed');
    refillResultCollector('batch_expired');
    expect(sent.at(-1)?.status).toBe('waiting');
    now += 300001;
    cycle();
    expect(sent.at(-1)?.status).toBe('failed');
  });

  it('service-worker pulses preserve the stability clock and can complete a background answer', () => {
    let now = 5000;
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    const answers: FakeElement[] = [];
    const { sent, cycle } = installPage({ groups: { [CHATGPT_ANSWERS]: answers } });
    installResultCollector('batch_pulse', 'chatgpt', '');

    answers.push(element('p', '后台持续同步的回答'));
    cycle();
    now += 2000;
    expect(pulseResultCollector('batch_pulse')).toMatchObject({ success: true, status: 'pulsed' });
    expect(sent.at(-1)).toMatchObject({ status: 'complete', content: '后台持续同步的回答' });
  });

  it('stops the previous collector and ignores re-reads for other batches', () => {
    const answers: FakeElement[] = [];
    const { sent, listeners, cycle } = installPage({ groups: { [CHATGPT_ANSWERS]: answers } });
    installResultCollector('batch_old', 'chatgpt', '');

    answers.push(element('p', '旧批次回答'));
    cycle();
    const before = sent.length;

    listeners.forEach(listener => listener({ type: 'RE_COLLECT_RESULT', batchId: 'batch_other' }));
    expect(sent.length).toBe(before);

    installResultCollector('batch_new', 'chatgpt', '');
    expect(refillResultCollector('batch_old')).toEqual({ success: false, status: 'not_installed' });
    expect(refillResultCollector('batch_new')).toEqual({ success: true, status: 'refilling' });
    expect(stopResultCollector()).toBe(true);
  });

  it('extracts Google titles, links and snippets without returning page HTML', () => {
    const anchor = new FakeAnchor();
    anchor.href = 'https://example.com/result';
    const heading = element('h3', '结果标题');
    const snippet = element('div', '结果摘要详情描述内容', 'VwiC3b');
    const block = element('div', '', 'g');
    block.append(anchor);
    block.append(snippet);
    anchor.append(heading);

    const { sent } = installPage({ groups: { '#search a:has(h3), #rso a:has(h3)': [anchor] } });
    const result = installResultCollector('batch_google', 'google');

    expect(result.success).toBe(true);
    const collected = sent.at(-1) as { status: string; links: Array<Record<string, string>> };
    expect(collected.status).toBe('complete');
    expect(collected.links).toEqual([{ title: '结果标题', url: 'https://example.com/result', snippet: '结果摘要详情描述内容' }]);
    expect(JSON.stringify(collected.links)).not.toContain('<');
  });

  it('extracts snippets from modern Google results using data-snhf and data-sncf layout', () => {
    const anchor = new FakeAnchor();
    anchor.href = 'https://example.com/modern';
    const heading = element('h3', '现代 Google 结果');
    anchor.append(heading);

    const header = element('div');
    header.setAttribute('data-snhf', '0');
    header.append(anchor);

    const content = element('div');
    content.setAttribute('data-sncf', '0');
    const snippet = element('span', '这是来自 data-sncf 的现代 Google 搜索摘要');
    content.append(snippet);

    const card = element('div', '', 'MjjYud');
    card.append(header);
    card.append(content);

    const { sent } = installPage({ groups: { '#search a:has(h3), #rso a:has(h3)': [anchor] } });
    const result = installResultCollector('batch_google_modern', 'google');

    expect(result.success).toBe(true);
    const collected = sent.at(-1) as { status: string; links: Array<Record<string, string>> };
    expect(collected.status).toBe('complete');
    expect(collected.links).toEqual([{
      title: '现代 Google 结果',
      url: 'https://example.com/modern',
      snippet: '这是来自 data-sncf 的现代 Google 搜索摘要'
    }]);
  });

  it('records stage diagnostics without question or answer payloads', () => {
    const answers: FakeElement[] = [];
    const { sent, cycle } = installPage({ groups: { [CHATGPT_ANSWERS]: answers } });
    installResultCollector('batch_diag', 'chatgpt', '');
    answers.push(element('p', '回答内容'));
    cycle();

    const diagnostics = sent.at(-1)!.diagnostics as Array<{ stage: string; ms: number }>;
    expect(Array.isArray(diagnostics)).toBe(true);
    expect(diagnostics[0]).toEqual({
      stage: 'injected', ms: 0, atMs: 0, durationMs: 0,
      nativeVisibility: 'hidden', resultLength: 0
    });
    expect(JSON.stringify(diagnostics)).not.toContain('回答内容');
  });
});
