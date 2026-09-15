import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { injectAIAdapter } from '../src/adapters/runner';

/**
 * 用最小 DOM 替身验证适配器在"模拟目标页"上的行为：
 * 只定位输入框、填充、点击发送或回车，并给出未登录/发送失败状态。
 * 不发起任何网络请求，也不接触真实账号。
 */

class FakeTextArea {
  value = '';
  textContent = '';
  disabled = false;
  isContentEditable = false;
  offsetParent = {};
  focused = false;
  focusCalls = 0;
  listeners: Record<string, Array<(e: unknown) => void>> = {};
  focus() { this.focused = true; this.focusCalls++; }
  contains(node: unknown) { return node === this; }
  hasAttribute(name: string) { return name === 'disabled' ? this.disabled : false; }
  getAttribute(name: string) { return name === 'disabled' && this.disabled ? '' : null; }
  dispatchEvent(event: { type?: string }) {
    (this.listeners[event.type || ''] || []).forEach(fn => fn(event));
    return true;
  }
  addEventListener(type: string, fn: (e: unknown) => void) {
    (this.listeners[type] ||= []).push(fn);
  }
}

class FakeButton {
  clicks = 0;
  disabled = false;
  textContent = '';
  offsetParent = {};
  onClick?: () => void;
  click() { this.clicks++; this.onClick?.(); }
  hasAttribute(name: string) { return name === 'disabled' ? this.disabled : false; }
  getAttribute(name: string) { return name === 'aria-disabled' ? (this.disabled ? 'true' : 'false') : null; }
  dispatchEvent() { return true; }
}

interface FakePage {
  query: Record<string, unknown>;
  queryAll: Record<string, unknown[]>;
  listeners: Record<string, Array<() => void>>;
  execCommand: ReturnType<typeof vi.fn>;
}

function installDom(
  page: FakePage,
  origin = 'https://chat.deepseek.com',
  bridge: 'v8' | 'v8-submit-only' | 'v4' | 'none' = origin === 'https://gemini.google.com' ? 'v8' : 'none'
) {
  const body = { dataset: {} as Record<string, string> };
  const attrs: Record<string, string> = {};
  const toDatasetKey = (name: string) => name.slice(5).replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
  const dataset: Record<string, string> = {};
  const root = {
    dataset,
    getAttribute(name: string) { return attrs[name] ?? (name.startsWith('data-') ? dataset[toDatasetKey(name)] ?? null : null); },
    removeAttribute(name: string) {
      delete attrs[name];
      if (name.startsWith('data-')) delete dataset[toDatasetKey(name)];
    },
    setAttribute(name: string, value: string) {
      attrs[name] = value;
      if (name.startsWith('data-')) dataset[toDatasetKey(name)] = value;
      if (name !== 'data-qipage-gemini-submit' || bridge !== 'v8') return;
      const attemptId = value;
      const taskId = attrs['data-qipage-gemini-task'];
      const send = Object.entries(page.query).find(([selector, control]) =>
        (selector.includes('send') || selector.includes('发送')) && control instanceof FakeButton)?.[1] as FakeButton | undefined;
      const taskCreatedAt = Number(attrs['data-qipage-gemini-started-at']) || Date.now();
      const now = Math.max(0, Date.now() - taskCreatedAt);
      const status = !send ? 'target_missing' : send.disabled ? 'target_disabled' : 'click_dispatched';
      if (send && !send.disabled) send.click();
      root.removeAttribute('data-qipage-gemini-submit');
      root.setAttribute('data-qipage-gemini-submit-receipt', JSON.stringify({
        protocolVersion: 9, bridgeBuild: 'gemini-activation-diagnostics-v1', capability: 'gemini-submit-receipt',
        taskId, attemptId, taskMatched: true, attemptMatched: true, status,
        targetKind: send ? 'aria_button' : 'unknown', executionWorld: 'MAIN',
        receivedAtMs: now, completedAtMs: now
      }));
      root.setAttribute('data-qipage-gemini-network', JSON.stringify({
        taskId, attemptId, coverage: 'main_fetch_xhr', coverageStartedAtMs: now,
        coverageEndedAtMs: now, actualWindowMs: 0, fetchCalls: 0, xhrCalls: 0,
        streamGenerateStarted: 0, streamFetchStarted: 0, streamXhrStarted: 0,
        streamFetchHeadersReceived: 0, streamFetchRejected: 0, streamFetchAborted: 0,
        streamFetchFailureCategories: [], streamFetchSignalAbortedAtStart: 0,
        streamFetchSignalAbortedAtFailure: 0, streamFetchResponseStatusCategories: [],
        streamXhrLoaded: 0, streamXhrErrored: 0, streamXhrAborted: 0,
        streamXhrTimedOut: 0, streamXhrStatusCategories: [],
        bardRpcStarted: 0, fetchHeadersReceived: 0,
        xhrCompleted: 0, rejected: 0, aborted: 0, truncated: false,
        mainErrors: 0, mainErrorCategories: [], onlineAtCoverageStart: true,
        limitations: ['cached_function', 'worker', 'other_transport']
      }));
    }
  };
  if (bridge === 'v8' || bridge === 'v8-submit-only') {
    root.setAttribute('data-qipage-activity', '9');
    root.setAttribute('data-qipage-activity-build', 'gemini-activation-diagnostics-v1');
    root.setAttribute('data-qipage-activity-capabilities', bridge === 'v8'
      ? 'gemini-submit-receipt,gemini-network-observer,gemini-lifecycle-observer'
      : 'gemini-submit-receipt');
  } else if (bridge === 'v4') root.setAttribute('data-qipage-activity', '4');
  const documentStub = {
    body,
    documentElement: root,
    visibilityState: 'hidden',
    activeElement: null,
    querySelector: (selector: string) => page.query[selector] ?? null,
    querySelectorAll: (selector: string) => page.queryAll[selector] ?? [],
    queryCommandSupported: () => false,
    execCommand: page.execCommand,
    addEventListener: () => {},
    removeEventListener: () => {},
    getAnimations: () => []
  };
  const windowStub: Record<string, unknown> = {
    __qipage_submitted_task: undefined,
    addEventListener: (type: string, fn: () => void) => { (page.listeners[type] ||= []).push(fn); },
    dispatchEvent: (event: { type?: string }) => { (page.listeners[event.type || ''] || []).forEach(fn => fn()); return true; },
    getSelection: () => null
  };
  vi.stubGlobal('document', documentStub);
  vi.stubGlobal('window', windowStub);
  vi.stubGlobal('location', { origin, href: `${origin}/app` });
  vi.stubGlobal('HTMLTextAreaElement', FakeTextArea);
  vi.stubGlobal('HTMLInputElement', class {});
  vi.stubGlobal('HTMLElement', FakeTextArea);
  // 取样用的调度原语在 jsdom/node 里不完整；给出可计数的最小替身，让 probe 真正执行。
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => setTimeout(callback, 16) as unknown as number);
  vi.stubGlobal('requestIdleCallback', (callback: (deadline: { timeRemaining: () => number }) => void) =>
    setTimeout(() => callback({ timeRemaining: () => 5 }), 1) as unknown as number);
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal('KeyboardEvent', class {
    type: string;
    key?: string;
    code?: string;
    keyCode?: number;
    which?: number;
    constructor(t: string, init: { key?: string; code?: string; keyCode?: number; which?: number } = {}) {
      this.type = t;
      Object.assign(this, init);
    }
  });
  vi.stubGlobal('InputEvent', class { type: string; constructor(t: string) { this.type = t; } });
  vi.stubGlobal('Event', class { type: string; constructor(t: string) { this.type = t; } });
  const sendMessage = vi.fn(async () => ({ success: true }));
  vi.stubGlobal('chrome', { runtime: { sendMessage } });
  return { body, root, windowStub, sendMessage };
}

describe('injectAIAdapter simulated target page', () => {
  let page: FakePage;

  beforeEach(() => {
    page = { query: {}, queryAll: {}, listeners: {}, execCommand: vi.fn(() => false) };
    vi.useRealTimers();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it.each([
    ['chatgpt', 'https://chatgpt.com', '#prompt-textarea[contenteditable="true"]', 'button[data-testid="send-button"]'],
    ['grok', 'https://grok.com', '.query-bar-editor[contenteditable="true"]', 'button[data-testid="chat-submit"]'],
    ['deepseek', 'https://chat.deepseek.com', '#chat-input', 'div[role="button"][aria-label*="发送"]']
  ] as const)('%s: fills the input and submits via the send button', async (service, origin, inputSelector, buttonSelector) => {
    const input = new FakeTextArea();
    // 真实后台标签页可能没有布局信息；这不能阻止输入与提交。
    input.offsetParent = null as unknown as object;
    const sendBtn = new FakeButton();
    page.query[inputSelector] = input;
    page.query[buttonSelector] = sendBtn;
    sendBtn.onClick = () => { input.value = ''; };
    installDom(page, origin);

    const result = await injectAIAdapter(`task_${service}_1`, service, '模拟问题', origin);
    expect(result).toMatchObject({ success: true, status: 'submitted' });
    expect(input.value).toBe('');
    expect(sendBtn.clicks).toBe(1);
  });

  it('Gemini: submits by clicking the site send control and confirms on a new user message', async () => {
    const input = new FakeTextArea();
    input.isContentEditable = true;
    const sendBtn = new FakeButton();
    let enterKeydowns = 0;
    input.addEventListener('keydown', event => {
      if ((event as { key?: string }).key === 'Enter') enterKeydowns++;
    });
    // 站点真实提交入口：内层 button。点击后出现本轮用户消息。
    sendBtn.onClick = () => {
      input.textContent = '';
      page.queryAll['user-query .query-text'] = [{ textContent: '模拟问题' }];
    };
    page.query['rich-textarea .ql-editor[contenteditable="true"]'] = input;
    page.query['button[aria-label="发送"]'] = sendBtn;
    installDom(page, 'https://gemini.google.com');

    const startedAt = Date.now();
    const result = await injectAIAdapter('task_gemini_click', 'gemini', '模拟问题', 'https://gemini.google.com');

    expect(result).toMatchObject({
      success: true,
      status: 'submitted',
      submissionEvidence: 'new_user_message',
      userMessageLength: '模拟问题'.length,
      nativeVisibility: 'hidden'
    });
    // 实测：点击发送控件才是有效提交；Enter 会被 Quill 吞掉，不能再作为提交动作。
    expect(sendBtn.clicks).toBe(1);
    expect(enterKeydowns).toBe(0);
    expect(result.sendMs).toBeLessThan(2000);
    expect(Date.now() - startedAt).toBeLessThan(2000);
  });

  it('Gemini: reports submitted_unconfirmed after 30 seconds and clicks send only once', async () => {
    vi.useFakeTimers();
    const input = new FakeTextArea();
    input.isContentEditable = true;
    const sendBtn = new FakeButton();
    let enterKeydowns = 0;
    input.addEventListener('keydown', event => {
      if ((event as { key?: string }).key === 'Enter') enterKeydowns++;
    });
    // 站点接受点击，但没有产生本轮可确认的用户消息／回答。
    sendBtn.onClick = () => {
      input.textContent = '';
      (location as unknown as { href: string }).href = 'https://gemini.google.com/app/new-session';
      page.query['button[aria-label*="停止"]'] = new FakeButton();
    };
    page.query['rich-textarea .ql-editor[contenteditable="true"]'] = input;
    page.query['button[aria-label="发送"]'] = sendBtn;
    installDom(page, 'https://gemini.google.com');

    const pending = injectAIAdapter(
      'task_gemini_button_fallback',
      'gemini',
      '模拟问题',
      'https://gemini.google.com'
    );
    await vi.advanceTimersByTimeAsync(31_000);
    const result = await pending;

    expect(result).toMatchObject({ success: true, status: 'submitted_unconfirmed' });
    expect(sendBtn.clicks).toBe(1);
    expect(enterKeydowns).toBe(0);
    expect(result.sendMs).toBeGreaterThanOrEqual(30_000);
    expect(result.acceptedAtMs).toBeUndefined();
    expect(result.nativeVisibility).toBe('hidden');
    // 未确认路径必须带回有界调度取样，供判定“被饿死”还是“被否决”。
    expect(result.delivery).toMatchObject({
      windowMs: 2000,
      sendControlMounted: true
    });
    expect(typeof result.delivery!.enterDefaultPrevented).toBe('object'); // null，未派发 Enter
    expect(typeof result.delivery!.editorFocused).toBe('boolean');
    expect(typeof result.delivery!.selectionInEditor).toBe('boolean');
    // 判定性字段必须存在且类型可控，否则真实读数无法二分。
    expect(typeof result.delivery!.userActivationActive).toBe('boolean');
    expect(typeof result.delivery!.documentHasFocus).toBe('boolean');
    expect(typeof result.delivery!.editorRetainedInput).toBe('boolean');
    expect(typeof result.delivery!.completedRpcEntries).toBe('number');
    expect(typeof result.delivery!.errorBeacons).toBe('number');
    expect(typeof result.delivery!.pageErrors).toBe('number');
    expect(Array.isArray(result.delivery!.errorSignatures)).toBe(true);
    expect(result.delivery!.errorSignatures.length).toBeLessThanOrEqual(2);
    expect(result.delivery!.enterHandledByPage).toBeNull();
    for (const value of Object.values(result.delivery!)) {
      if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true);
    }
    await expect(injectAIAdapter(
      'task_gemini_button_fallback',
      'gemini',
      '模拟问题',
      'https://gemini.google.com'
    )).resolves.toMatchObject({ success: true, status: 'already_submitted' });
    expect(sendBtn.clicks).toBe(1);
  });

  it('Gemini: concurrent injections for the same task click send only once', async () => {
    const input = new FakeTextArea();
    input.isContentEditable = true;
    const sendBtn = new FakeButton();
    sendBtn.onClick = () => {
      input.textContent = '';
      page.queryAll['user-query .query-text'] = [{ textContent: '模拟问题' }];
    };
    page.query['rich-textarea .ql-editor[contenteditable="true"]'] = input;
    page.query['button[aria-label="发送"]'] = sendBtn;
    const { sendMessage } = installDom(page, 'https://gemini.google.com');
    let releasePersist: (value: { success: boolean }) => void = () => {};
    sendMessage.mockImplementation(() => new Promise(resolve => {
      releasePersist = resolve;
    }));

    const first = injectAIAdapter('task_gemini_concurrent', 'gemini', '模拟问题', 'https://gemini.google.com');
    await vi.waitFor(() => expect(sendMessage).toHaveBeenCalled());
    await expect(injectAIAdapter(
      'task_gemini_concurrent',
      'gemini',
      '模拟问题',
      'https://gemini.google.com'
    )).resolves.toMatchObject({ success: true, status: 'already_submitted' });
    expect(sendBtn.clicks).toBe(0);
    releasePersist({ success: true });
    await expect(first).resolves.toMatchObject({
      success: true,
      status: 'submitted',
      submissionEvidence: 'new_user_message'
    });
    expect(sendBtn.clicks).toBe(1);
  });

  it('Gemini: the delivery probe never manufactures its own page errors', async () => {
    // Regression for a real bug: an unbound `scheduler.postTask` call returns a
    // rejected promise ("Illegal invocation") that try/catch cannot catch, so the
    // probe reported a page error that was actually its own. The probe must call
    // postTask bound to the scheduler and must swallow that rejection.
    vi.useFakeTimers();
    const input = new FakeTextArea();
    input.isContentEditable = true;
    input.addEventListener('keydown', () => { /* generic UI churn, not enough to confirm */ });
    page.query['rich-textarea .ql-editor[contenteditable="true"]'] = input;
    page.query['button[aria-label="发送"]'] = new FakeButton();
    installDom(page, 'https://gemini.google.com');

    const failures: string[] = [];
    const scheduler = {
      // Mirrors the real API: unbound invocation rejects instead of throwing.
      postTask(this: unknown, callback: () => void) {
        if (this !== scheduler) {
          return Promise.reject(new TypeError("Failed to execute 'postTask' on 'Scheduler': Illegal invocation"));
        }
        callback();
        return Promise.resolve();
      }
    };
    (window as unknown as { scheduler: unknown }).scheduler = scheduler;
    (window as unknown as EventTarget).addEventListener?.('unhandledrejection', (event: Event) => {
      failures.push(String((event as PromiseRejectionEvent).reason));
    });

    const pending = injectAIAdapter('task_probe_self_error', 'gemini', '模拟问题', 'https://gemini.google.com');
    await vi.advanceTimersByTimeAsync(31_000);
    const result = await pending;

    expect(result.delivery!.pageErrors).toBe(0);
    expect(result.delivery!.errorSignatures).toEqual([]);
    expect(failures).toEqual([]);
    // The bound call worked, so the probe really measured postTask.
    expect(result.delivery!.postTaskCallbacks).toBeGreaterThan(0);
  });

  it('Gemini: reports a missing target without falling back to Enter', async () => {
    vi.useFakeTimers();
    const input = new FakeTextArea();
    input.isContentEditable = true;
    let enterKeydowns = 0;
    input.addEventListener('keydown', event => {
      if ((event as { key?: string }).key === 'Enter') enterKeydowns++;
    });
    // 站点未挂载任何可点的发送控件：桥接只回报 target_missing，不走第二条动作路径。
    page.query['rich-textarea .ql-editor[contenteditable="true"]'] = input;
    installDom(page, 'https://gemini.google.com');

    const pending = injectAIAdapter(
      'task_gemini_no_control',
      'gemini',
      '模拟问题',
      'https://gemini.google.com',
      0
    );
    // 就绪搜索 12 秒后发起唯一一次桥接请求。
    await vi.advanceTimersByTimeAsync(13_000);
    expect(enterKeydowns).toBe(0);
    await vi.advanceTimersByTimeAsync(30_000);
    await expect(pending).resolves.toMatchObject({ status: 'submitted_unconfirmed' });
    expect(enterKeydowns).toBe(0);
    const result = await pending;
    expect(result.delivery?.bridgeReceipt?.status).toBe('target_missing');
  });

  it('Gemini: hands a real pointer+click submit to the MAIN activity bridge', async () => {
    const input = new FakeTextArea();
    input.isContentEditable = true;
    const sendBtn = new FakeButton();
    sendBtn.onClick = () => {
      input.textContent = '';
      page.queryAll['user-query .query-text'] = [{ textContent: '模拟问题' }];
    };
    page.query['rich-textarea .ql-editor[contenteditable="true"]'] = input;
    page.query['button[aria-label="发送"]'] = sendBtn;
    installDom(page, 'https://gemini.google.com');

    const pending = injectAIAdapter(
      'task_gemini_main_submit',
      'gemini',
      '模拟问题',
      'https://gemini.google.com'
    );
    // 测试桥接替身观察属性并自动消费；测试体不手工补点击。
    await expect(pending).resolves.toMatchObject({
      success: true,
      status: 'submitted',
      submissionEvidence: 'new_user_message'
    });
    expect(sendBtn.clicks).toBe(1);
    const result = await pending;
    expect(result.delivery?.bridgeReceipt).toMatchObject({
      protocolVersion: 9,
      status: 'click_dispatched',
      executionWorld: 'MAIN'
    });
  });

  it('Gemini: rejects an old bridge before persisting or dispatching', async () => {
    const input = new FakeTextArea();
    input.isContentEditable = true;
    const sendBtn = new FakeButton();
    page.query['rich-textarea .ql-editor[contenteditable="true"]'] = input;
    page.query['button[aria-label="发送"]'] = sendBtn;
    const { sendMessage } = installDom(page, 'https://gemini.google.com', 'v4');

    const result = await injectAIAdapter('task_old_bridge', 'gemini', '模拟问题', 'https://gemini.google.com');
    expect(result).toMatchObject({ success: false, status: 'bridge_incompatible', bridgeVersion: 4 });
    expect(sendMessage).not.toHaveBeenCalled();
    expect(sendBtn.clicks).toBe(0);
  });

  it('Gemini: rejects protocol v8 when the network observer capability is missing', async () => {
    const input = new FakeTextArea();
    input.isContentEditable = true;
    const sendBtn = new FakeButton();
    page.query['rich-textarea .ql-editor[contenteditable="true"]'] = input;
    page.query['button[aria-label="发送"]'] = sendBtn;
    const { sendMessage } = installDom(page, 'https://gemini.google.com', 'v8-submit-only');

    const result = await injectAIAdapter(
      'task_missing_network_capability', 'gemini', '模拟问题', 'https://gemini.google.com'
    );
    expect(result).toMatchObject({ success: false, status: 'bridge_incompatible', bridgeVersion: 9 });
    expect(sendMessage).not.toHaveBeenCalled();
    expect(sendBtn.clicks).toBe(0);
  });

  it('Gemini: does not dispatch Enter when persisting the dispatch state rejects', async () => {
    const input = new FakeTextArea();
    input.isContentEditable = true;
    const sendBtn = new FakeButton();
    let enterKeydowns = 0;
    input.addEventListener('keydown', event => {
      if ((event as { key?: string }).key === 'Enter') enterKeydowns++;
    });
    page.query['rich-textarea .ql-editor[contenteditable="true"]'] = input;
    page.query['button[aria-label="发送"]'] = sendBtn;
    const { sendMessage } = installDom(page, 'https://gemini.google.com');
    sendMessage.mockRejectedValueOnce(new Error('worker unavailable'));

    await expect(injectAIAdapter(
      'task_gemini_persist_rejected',
      'gemini',
      '模拟问题',
      'https://gemini.google.com'
    )).resolves.toMatchObject({ success: false, status: 'dispatch_not_persisted' });
    expect(input.textContent).toBe('模拟问题');
    expect(enterKeydowns).toBe(0);
    expect(sendBtn.clicks).toBe(0);
  });

  it('ChatGPT: does not click send when the background rejects the dispatch state', async () => {
    const input = new FakeTextArea();
    const sendBtn = new FakeButton();
    page.query['#prompt-textarea[contenteditable="true"]'] = input;
    page.query['button[data-testid="send-button"]'] = sendBtn;
    const { sendMessage } = installDom(page, 'https://chatgpt.com');
    sendMessage.mockResolvedValueOnce({ success: false });

    await expect(injectAIAdapter(
      'task_chatgpt_persist_rejected',
      'chatgpt',
      '模拟问题',
      'https://chatgpt.com'
    )).resolves.toMatchObject({ success: false, status: 'dispatch_not_persisted' });
    expect(input.value).toBe('模拟问题');
    expect(sendBtn.clicks).toBe(0);
  });

  it('Grok: reports send_failed when clicking the submit button does not submit', async () => {
    const input = new FakeTextArea();
    const sendBtn = new FakeButton();
    page.query['.query-bar-editor[contenteditable="true"]'] = input;
    page.query['button[data-testid="chat-submit"]'] = sendBtn;
    installDom(page, 'https://grok.com');

    const result = await injectAIAdapter('task_grok_failed', 'grok', '模拟问题', 'https://grok.com');
    expect(result).toMatchObject({ success: false, status: 'send_failed' });
    expect(sendBtn.clicks).toBe(1);
  }, 10000);

  it('Grok: accepts delayed answer evidence without sending Enter a second time', async () => {
    const input = new FakeTextArea();
    const sendBtn = new FakeButton();
    let enterCount = 0;
    input.addEventListener('keydown', () => { enterCount += 1; });
    page.query['.query-bar-editor[contenteditable="true"]'] = input;
    page.query['button[data-testid="chat-submit"]'] = sendBtn;
    sendBtn.onClick = () => {
      setTimeout(() => {
        page.queryAll['article[aria-label="Grok"]'] = [{ textContent: '回答开始生成' }];
      }, 800);
    };
    installDom(page, 'https://grok.com');

    const result = await injectAIAdapter('task_grok_delayed', 'grok', '模拟问题', 'https://grok.com');
    expect(result).toMatchObject({ success: true, status: 'submitted' });
    expect(sendBtn.clicks).toBe(1);
    expect(enterCount).toBe(0);
  });

  it('Grok: wakes immediately when a slow SPA mounts the composer after injection', async () => {
    let wake = () => {};
    vi.stubGlobal('MutationObserver', class {
      constructor(callback: () => void) { wake = callback; }
      observe() {}
      disconnect() {}
    });
    installDom(page, 'https://grok.com');
    const pending = injectAIAdapter('task_grok_lazy', 'grok', '模拟问题', 'https://grok.com');

    const input = new FakeTextArea();
    const sendBtn = new FakeButton();
    sendBtn.onClick = () => { input.value = ''; };
    page.query['.query-bar-editor[contenteditable="true"]'] = input;
    page.query['button[data-testid="chat-submit"]'] = sendBtn;
    wake();

    await expect(pending).resolves.toMatchObject({ success: true, status: 'submitted' });
    expect(sendBtn.clicks).toBe(1);
  });

  it('DeepSeek: repeated injection for the same task is idempotent', async () => {
    const input = new FakeTextArea();
    const sendBtn = new FakeButton();
    page.query['#chat-input'] = input;
    page.query['div[role="button"][aria-label*="发送"]'] = sendBtn;
    sendBtn.onClick = () => { input.value = ''; };
    installDom(page);

    await injectAIAdapter('task_ds_2', 'deepseek', '模拟问题', 'https://chat.deepseek.com');
    const second = await injectAIAdapter('task_ds_2', 'deepseek', '模拟问题', 'https://chat.deepseek.com');
    expect(second.status).toBe('already_submitted');
    expect(sendBtn.clicks).toBe(1);
  });

  it('DeepSeek: clicks the current unnamed primary circle button without waiting for Enter fallback', async () => {
    const input = new FakeTextArea();
    const sendBtn = new FakeButton();
    const currentButtonSelector = 'div:has(> div > textarea) > div .ds-button--primary.ds-button--circle[role="button"]:not(.ds-button--disabled)';
    page.query['#chat-input'] = input;
    page.query[currentButtonSelector] = sendBtn;
    sendBtn.onClick = () => { input.value = ''; };
    installDom(page);

    const startedAt = Date.now();
    const result = await injectAIAdapter('task_ds_current_button', 'deepseek', '模拟问题', 'https://chat.deepseek.com');

    expect(result).toMatchObject({ success: true, status: 'submitted' });
    expect(sendBtn.clicks).toBe(1);
    expect(Date.now() - startedAt).toBeLessThan(2000);
  });

  it('DeepSeek: reports need_login when the page shows a sign-in link', async () => {
    page.query['a[href*="sign_in"]'] = new FakeButton();
    installDom(page);

    const start = Date.now();
    const result = await injectAIAdapter('task_ds_3', 'deepseek', '模拟问题', 'https://chat.deepseek.com');
    expect(result.status).toBe('need_login');
    expect(result.success).toBe(false);
    expect(Date.now() - start).toBeGreaterThan(3000);
  }, 20000);

  it('rejects a mismatched origin before touching the page', async () => {
    page.query['#chat-input'] = new FakeTextArea();
    installDom(page);

    const result = await injectAIAdapter('task_ds_4', 'deepseek', '模拟问题', 'https://example.com');
    expect(result.status).toBe('error');
    expect(result.success).toBe(false);
  });
});
