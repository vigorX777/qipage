/**
 * 注入到目标 AI 标签页中执行的适配器入口函数
 * 注意：此函数由 chrome.scripting.executeScript 序列化注入，必须保持自包含
 *
 * 选择器依据 2026-09 四个站点的真实页面核对：Grok 使用 `.query-bar-editor`
 * 与 `data-testid="chat-input"`，DeepSeek 使用 `.ds-*` 与原生 textarea，
 * ChatGPT 使用 `#prompt-textarea`，Gemini 使用 `rich-textarea`。
 */
import type { DeliveryProbe, NativeVisibility } from '../types';

export async function injectAIAdapter(
  taskId: string,
  service: 'chatgpt' | 'grok' | 'gemini' | 'deepseek',
  query: string,
  expectedOrigin: string,
  inputRetryCount = 0,
  taskCreatedAt = Date.now(),
  submissionAttemptId = `${taskId}-legacy`,
  runnerBuild = 'unknown'
): Promise<{
  success: boolean;
  status: string;
  message?: string;
  baselineContent?: string;
  inputWaitMs?: number;
  inputMs?: number;
  sendMs?: number;
  baselineMs?: number;
  dispatchMs?: number;
  nativeVisibility?: 'visible' | 'hidden' | 'prerender' | 'unknown';
  schedulingDelayMs?: number;
  delivery?: DeliveryProbe;
  runnerBuild?: string;
  bridgeVersion?: number;
  bridgeBuild?: string;
  inputReadyAtMs?: number;
  inputFilledAtMs?: number;
  dispatchAtMs?: number;
  acceptedAtMs?: number;
  userMessageLength?: number;
  submissionEvidence?:
    | 'new_answer'
    | 'new_user_message'
    | 'input_changed'
    | 'url_changed'
    | 'send_control_changed'
    | 'stop_control';
}> {
  if (location.origin !== expectedOrigin) return { success: false, status: 'error', message: '目标页面已变更' };

  // 1. 防重复提交守卫（幂等性）。提交中标志必须同步写入，避免两次注入在
  // 同一文档里都通过首个 await 之前的检查后各自派发 Enter。
  const win = window as unknown as { __qipage_submitted_task?: string; __qipage_submitting_task?: string };
  if (win.__qipage_submitted_task === taskId || document.body.dataset.qipageSubmittedTask === taskId) {
    return { success: true, status: 'already_submitted' };
  }
  if (win.__qipage_submitting_task === taskId || document.body.dataset.qipageSubmittingTask === taskId) {
    return { success: true, status: 'already_submitted' };
  }
  win.__qipage_submitting_task = taskId;
  document.body.dataset.qipageSubmittingTask = taskId;

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const waitForDomChange = (ms: number) => new Promise<void>(resolve => {
    if (typeof MutationObserver === 'undefined' || !document.documentElement) {
      setTimeout(resolve, ms);
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      observer.disconnect();
      clearTimeout(timer);
      resolve();
    };
    const observer = new MutationObserver(finish);
    const timer = setTimeout(finish, ms);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'aria-disabled']
    });
  });
  // 后台标签页可能没有可用布局几何，不能用 offsetParent/client rect 判定可用性。
  const isUsable = (element: HTMLElement): boolean => {
    if (element.isConnected === false || element.hidden || element.getAttribute('aria-hidden') === 'true') return false;
    let node: HTMLElement | null = element;
    while (node) {
      if (node.style?.display === 'none' || node.style?.visibility === 'hidden') return false;
      node = node.parentElement ?? null;
    }
    return true;
  };

  const readInput = (element: HTMLElement): string =>
    (element.isContentEditable ? element.textContent : (element as HTMLTextAreaElement).value) || '';
  const normalizeText = (value: string) => value.replace(/\s+/g, ' ').trim();
  const BRIDGE_PROTOCOL = 9;
  const BRIDGE_BUILD = 'gemini-activation-diagnostics-v1';
  const BRIDGE_CAPABILITY = 'gemini-submit-receipt';
  const BRIDGE_NETWORK_CAPABILITY = 'gemini-network-observer';
  const BRIDGE_LIFECYCLE_CAPABILITY = 'gemini-lifecycle-observer';

  const dispatchEnterSequence = (element: HTMLElement): boolean => {
    let prevented = false;
    for (const type of ['keydown', 'keypress', 'keyup'] as const) {
      const accepted = element.dispatchEvent(new KeyboardEvent(type, {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true
      }));
      // dispatchEvent 返回 false 表示默认行为被 preventDefault 取消，即站点消费了该按键。
      if (!accepted) prevented = true;
    }
    return prevented;
  };
  /**
   * 派发提交动作后有界观测页面调度能力。只统计环境自身的投递能力，不包装站点全局，
   * 也不修改 DOM；用于区分“站点否决动作”和“动作之后的续行被后台饿死”。
   * 取样窗口短、节拍粗，避免自身成为负载；返回值全部是有界计数／布尔，
   * 不含正文、URL 或选择器。所有回调都在 try 内，绝不向页面抛出异常。
   */
  const probeDelivery = async (
    probeMs: number,
    editor: HTMLElement,
    sendSelectors: string[],
    enterDefaultPrevented: boolean | null
  ): Promise<DeliveryProbe> => {
    const PROBE_MS = Math.max(300, Math.min(5000, probeMs));
    const STEP_MS = 50;
    // 每个原语的自省链都有硬上限：取样只判断“能不能投递、量级差多少”，
    // 不做无限计数，避免自身成为页面的额外负载。
    const MAX_TURNS = 200;
    // 先在闭包里钉住原语：站点或测试稍后换掉全局也不影响本次取样，且不再重复查找。
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : undefined;
    const idle = typeof requestIdleCallback === 'function' ? requestIdleCallback : undefined;
    const setTimer = setTimeout;
    const channelCtor = typeof MessageChannel !== 'undefined' ? MessageChannel : undefined;
    const started = Date.now();
    const over = () => Date.now() - started >= PROBE_MS;
    const result: DeliveryProbe = {
      windowMs: PROBE_MS,
      rafFrames: 0,
      timerTurns: 0,
      idleCallbacks: 0,
      idleDeadlineMs: 0,
      postTaskCallbacks: 0,
      postTaskDelayMs: 0,
      messageTurns: 0,
      intersectionCallbacks: 0,
      transitionEvents: 0,
      animationEvents: 0,
      completedResourceEntries: 0,
      completedRpcEntries: 0,
      errorBeacons: 0,
      pageErrors: 0,
      errorSignatures: [],
      enterHandledByPage: null,
      editorRetainedInput: false,
      stalledFiniteAnimations: 0,
      editorFocused: false,
      selectionInEditor: false,
      sendControlMounted: false,
      sendControlEnabled: false,
      enterDefaultPrevented,
      userActivationActive: false,
      documentHasFocus: false
    };

    // 记录窗口前已有的资源名，窗口结束后只对“新增条目”做路径分类。
    // 分类只落在内存里，落盘时只保留计数，绝不写入 URL。
    const beforeResourceNames = (() => {
      try {
        return new Set(performance.getEntriesByType('resource').map(entry => entry.name));
      } catch {
        return new Set<string>();
      }
    })();
    // 页面未捕获错误只计数：数量足以区分“站点拒绝了这个动作”和“站点处理时抛了错”。
    // 同时保留最多两条有界脱敏签名，用于定位抛错出在站点代码还是扩展注入代码：
    // 完整 URL 压成“文件名:行:列”，问题文本替换为 «q»，再截断长度。
    //
    // 重要边界：isolated 世界的监听器**看不到 MAIN 世界（站点脚本）抛出的错误**，
    // 只能看到扩展自身注入代码的错误。因此这里为 0 不能证明“站点没抛错”。
    const signature = (raw: string): string => {
      let text = raw;
      if (query) text = text.split(query).join('«q»');
      // 先把任意协议的 "scheme://host/path/file.js:12:34" 压成
      // "file.js:12:34"，保留定位信息但不保留完整地址。
      text = text.replace(/\b[a-z][a-z\d+.-]*:\/\/[^\s)]*?\/([^/\s):]+:\d+:\d+)/gi, '$1');
      // 其余裸 URL（没有行列号）整体隐去。
      text = text.replace(/\b[a-z][a-z\d+.-]*:\/\/\S+/gi, '«url»');
      return text.replace(/\s+/g, ' ').trim().slice(0, 180);
    };
    const onPageError = (event: Event) => {
      // 有来源却指向别的文档（例如 iframe）的不算本页错误。
      const source = (event as ErrorEvent).filename;
      if (source) {
        try {
          if (new URL(source, location.href).origin !== location.origin) return;
        } catch { /* 无法解析来源时按本页处理 */ }
      }
      result.pageErrors++;
      if (result.errorSignatures.length >= 2) return;
      const error = (event as ErrorEvent).error;
      const raw = (error && (error.stack || error.message)) || (event as ErrorEvent).message || event.type;
      const sig = signature(String(raw));
      if (sig) result.errorSignatures.push('«injected» ' + sig);
    };
    const onRejection = (event: Event) => {
      result.pageErrors++;
      if (result.errorSignatures.length >= 2) return;
      const reason = (event as PromiseRejectionEvent).reason;
      const raw = (reason && (reason.stack || reason.message)) || String(reason ?? 'unhandledrejection');
      const sig = signature(String(raw));
      if (sig) result.errorSignatures.push('«injected» REJECT ' + sig);
    };
    try {
      window.addEventListener('error', onPageError);
      window.addEventListener('unhandledrejection', onRejection);
    } catch { /* 监听失败不影响其他取样 */ }

    // 发送控件状态取“派发提交那一刻”的快照：这才是“站点是否已就绪接受提交”的信号，
    // 窗口结束时的状态可能已被站点自身改写。
    // 同时记录两个不可由合成事件伪造的原生状态：用户激活与文档焦点。它们决定了
    // “动作被站点拒绝”和“动作之后缺少真实激活才能续行”哪一种成立。
    try {
      result.userActivationActive = Boolean(
        (navigator as unknown as { userActivation?: { isActive?: boolean } }).userActivation?.isActive
      );
    } catch { /* 部分环境不暴露 userActivation */ }
    try {
      result.documentHasFocus = document.hasFocus?.() === true;
    } catch { /* 焦点查询失败时保持 false */ }
    for (const selector of sendSelectors) {
      try {
        const control = document.querySelector<HTMLElement>(selector);
        if (!control) continue;
        result.sendControlMounted = true;
        const disabled = control.hasAttribute('disabled') ||
          control.getAttribute('aria-disabled') === 'true' ||
          (control as HTMLButtonElement).disabled;
        if (!disabled) {
          result.sendControlEnabled = true;
          break;
        }
      } catch { /* 单个选择器失效不应中断取样 */ }
    }

    // 每个原语各跑一条自省链：链在窗口内推进的次数即该原语的实际投递能力。
    // 节拍固定为 STEP_MS，且每次回环都包在 try 内，单个原语失效不影响其他原语。
    const rafLoop = (): void => {
      try {
        result.rafFrames++;
        if (!over() && result.rafFrames < MAX_TURNS) raf?.(rafLoop);
      } catch { /* 后台标签页可能拒绝帧调度 */ }
    };
    if (raf) {
      try { raf(rafLoop); } catch { /* 后台可能拒绝调度 */ }
    }

    const timerChain = (): void => {
      try {
        result.timerTurns++;
        if (!over() && result.timerTurns < MAX_TURNS) setTimer(timerChain, STEP_MS);
      } catch { /* 忽略计时器异常 */ }
    };
    setTimer(timerChain, STEP_MS);

    if (idle) {
      const idleLoop = (deadline: { timeRemaining?: () => number }): void => {
        try {
          result.idleCallbacks++;
          result.idleDeadlineMs = Math.max(result.idleDeadlineMs, Math.round(deadline?.timeRemaining?.() ?? 0));
          if (!over() && result.idleCallbacks < MAX_TURNS) idle(idleLoop, { timeout: 200 });
        } catch { /* 单个空闲回调失败不中断其他原语 */ }
      };
      try { idle(idleLoop, { timeout: 200 }); } catch { /* 该环境没有 requestIdleCallback */ }
    }

    try {
      const scheduler = (window as unknown as {
        scheduler?: { postTask?: (cb: () => void, init?: { priority?: string }) => unknown };
      }).scheduler;
      const postTask = scheduler?.postTask;
      if (postTask) {
        let scheduledAt = Date.now();
        // postTask 必须绑定到 scheduler 调用，否则会返回一个被拒的 Promise
        // （Illegal invocation）；try/catch 抓不到它，会变成未处理拒绝并污染诊断。
        // 每次调用都要吃掉拒绝，取样绝不能自己制造错误。
        const schedule = () => {
          scheduledAt = Date.now();
          try {
            const pending = postTask.call(scheduler, task, { priority: 'background' });
            if (pending && typeof (pending as Promise<unknown>).catch === 'function') {
              (pending as Promise<unknown>).catch(() => { /* 取样失败不算页面错误 */ });
            }
          } catch { /* 该环境拒绝调度 */ }
        };
        const task = (): void => {
          result.postTaskCallbacks++;
          result.postTaskDelayMs = Math.max(result.postTaskDelayMs, Date.now() - scheduledAt);
          if (!over() && result.postTaskCallbacks < MAX_TURNS) schedule();
        };
        schedule();
      }
    } catch { /* 该环境没有 Prioritized Task Scheduling */ }

    if (channelCtor) {
      try {
        const channel = new channelCtor();
        channel.port1.onmessage = () => {
          try {
            result.messageTurns++;
            if (!over() && result.messageTurns < MAX_TURNS) channel.port2.postMessage(0);
          } catch { /* 忽略端口异常 */ }
        };
        channel.port2.postMessage(0);
      } catch { /* 极少数环境禁用 MessageChannel */ }
    }

    const onTransition = () => { result.transitionEvents++; };
    const onAnimation = () => { result.animationEvents++; };
    try {
      document.addEventListener('transitionend', onTransition, true);
      document.addEventListener('animationend', onAnimation, true);
    } catch { /* 监听失败不影响其他原语 */ }

    let intersectionObserver: IntersectionObserver | undefined;
    try {
      intersectionObserver = new IntersectionObserver(() => { result.intersectionCallbacks++; });
      intersectionObserver.observe(editor);
    } catch { /* 观测失败不影响提交判定 */ }

    await new Promise<void>(resolve => setTimer(resolve, PROBE_MS + 50));
    result.actualWindowMs = Math.max(0, Date.now() - started);
    try {
      document.removeEventListener('transitionend', onTransition, true);
      document.removeEventListener('animationend', onAnimation, true);
      window.removeEventListener('error', onPageError);
      window.removeEventListener('unhandledrejection', onRejection);
    } catch { /* 忽略卸载失败 */ }
    try { intersectionObserver?.disconnect(); } catch { /* 忽略卸载失败 */ }

    // 新增资源条目按路径分类，只累计数量：区分“提交请求真的发出去了”“只是错误上报”
    // 和“其它无关资源”。地址本身不进结果，避免任何 URL 或查询参数落盘。
    try {
      for (const entry of performance.getEntriesByType('resource')) {
        if (beforeResourceNames.has(entry.name)) continue;
        result.completedResourceEntries++;
        if (entry.name.includes('/BardChatUi/data')) result.completedRpcEntries++;
        else if (entry.name.includes('jserror')) result.errorBeacons++;
      }
    } catch { /* 资源计时不可用时保持 0 */ }

    try {
      const animations = typeof document.getAnimations === 'function' ? document.getAnimations() : [];
      let stalled = 0;
      for (const animation of animations) {
        if (stalled >= 100) break;
        const timing = animation.effect?.getComputedTiming?.();
        if (!timing || !Number.isFinite(timing.endTime) || timing.iterations === Infinity) continue;
        if (animation.playState === 'finished') continue;
        if (Number(animation.currentTime ?? 0) <= 0) stalled++;
      }
      result.stalledFiniteAnimations = stalled;
    } catch { /* 动画枚举失败时保持 0 */ }

    const active = document.activeElement;
    result.editorFocused = active === editor || Boolean(active && editor.contains(active));
    try {
      const selection = window.getSelection?.();
      const anchor = selection?.anchorNode ?? null;
      result.selectionInEditor = Boolean(anchor && (editor === anchor || editor.contains(anchor)));
    } catch { /* 选区在后台标签页可能不可读 */ }

    // 窗口结束时输入框是否还留着文本：站点接受提交后通常立即清空，未清空说明没被消费。
    // 只记布尔，不记内容。
    try {
      result.editorRetainedInput = readInput(editor).trim().length > 0;
    } catch { /* 读取失败时保持 false */ }

    // MAIN 桥接派发 Enter 后会把“页面是否 preventDefault 了这次按键”写到文档属性；
    // isolated 世界读不到 MAIN 的 JS 变量，但共享 DOM，所以在这里补读一次。
    try {
      const handled = document.documentElement?.getAttribute('data-qipage-gemini-enter-handled');
      if (handled === '1' || handled === '0') {
        result.enterHandledByPage = handled === '1';
        document.documentElement.removeAttribute('data-qipage-gemini-enter-handled');
      }
    } catch { /* 属性不可读时保持 null */ }

    return result;
  };

  const readGeminiMainDiagnostics = (delivery: DeliveryProbe): DeliveryProbe => {
    const root = document.documentElement;
    if (!root) return delivery;
    try {
      const raw = root.getAttribute('data-qipage-gemini-submit-receipt');
      const receipt = raw ? JSON.parse(raw) as Record<string, unknown> : null;
      if (receipt && receipt.taskId === taskId && receipt.attemptId === submissionAttemptId &&
        receipt.capability === BRIDGE_CAPABILITY) {
        delivery.bridgeReceipt = {
          protocolVersion: Number(receipt.protocolVersion) || 0,
          bridgeBuild: typeof receipt.bridgeBuild === 'string' ? receipt.bridgeBuild : 'unknown',
          capability: BRIDGE_CAPABILITY,
          taskMatched: true,
          attemptMatched: true,
          status: (['received', 'target_missing', 'target_disabled', 'click_dispatched', 'dispatch_error']
            .includes(String(receipt.status)) ? receipt.status : 'dispatch_error') as
              'received' | 'target_missing' | 'target_disabled' | 'click_dispatched' | 'dispatch_error',
          targetKind: ['inner_button', 'aria_button', 'host'].includes(String(receipt.targetKind))
            ? receipt.targetKind as 'inner_button' | 'aria_button' | 'host'
            : 'unknown',
          executionWorld: 'MAIN',
          lifecycleWakeStatus: ['not_needed', 'dispatched', 'dispatch_error'].includes(String(receipt.lifecycleWakeStatus))
            ? receipt.lifecycleWakeStatus as 'not_needed' | 'dispatched' | 'dispatch_error'
            : undefined,
          lifecycleListenerCount: Math.max(0, Number(receipt.lifecycleListenerCount) || 0),
          receivedAtMs: Math.max(0, Number(receipt.receivedAtMs) || 0),
          completedAtMs: Math.max(0, Number(receipt.completedAtMs) || 0)
        };
      }
    } catch { /* malformed or stale receipt means execution is unknown */ }
    try {
      const raw = root.getAttribute('data-qipage-gemini-network');
      const network = raw ? JSON.parse(raw) as Record<string, unknown> : null;
      if (network && network.taskId === taskId && network.attemptId === submissionAttemptId) {
        const count = (key: string) => Math.max(0, Number(network[key]) || 0);
        const failureCategories = (value: unknown): Array<'AbortError' | 'TypeError' | 'other'> =>
          Array.isArray(value) ? value.filter((entry): entry is 'AbortError' | 'TypeError' | 'other' =>
            entry === 'AbortError' || entry === 'TypeError' || entry === 'other').slice(0, 5) : [];
        const statusCategories = (value: unknown): Array<'2xx' | '3xx' | '4xx' | '5xx' | 'other'> =>
          Array.isArray(value) ? value.filter((entry): entry is '2xx' | '3xx' | '4xx' | '5xx' | 'other' =>
            ['2xx', '3xx', '4xx', '5xx', 'other'].includes(String(entry))).slice(0, 5) : [];
        delivery.networkObservation = {
          coverage: 'main_fetch_xhr',
          coverageStartedAtMs: count('coverageStartedAtMs'),
          coverageEndedAtMs: count('coverageEndedAtMs'),
          actualWindowMs: count('actualWindowMs'),
          fetchCalls: count('fetchCalls'),
          xhrCalls: count('xhrCalls'),
          streamGenerateStarted: count('streamGenerateStarted'),
          streamFetchStarted: count('streamFetchStarted'),
          streamXhrStarted: count('streamXhrStarted'),
          streamFetchHeadersReceived: count('streamFetchHeadersReceived'),
          streamFetchRejected: count('streamFetchRejected'),
          streamFetchAborted: count('streamFetchAborted'),
          streamFetchFailureCategories: failureCategories(network.streamFetchFailureCategories),
          streamFetchSignalAbortedAtStart: count('streamFetchSignalAbortedAtStart'),
          streamFetchSignalAbortedAtFailure: count('streamFetchSignalAbortedAtFailure'),
          streamFetchResponseStatusCategories: statusCategories(network.streamFetchResponseStatusCategories),
          streamXhrLoaded: count('streamXhrLoaded'),
          streamXhrErrored: count('streamXhrErrored'),
          streamXhrAborted: count('streamXhrAborted'),
          streamXhrTimedOut: count('streamXhrTimedOut'),
          streamXhrStatusCategories: statusCategories(network.streamXhrStatusCategories),
          bardRpcStarted: count('bardRpcStarted'),
          fetchHeadersReceived: count('fetchHeadersReceived'),
          xhrCompleted: count('xhrCompleted'),
          rejected: count('rejected'),
          aborted: count('aborted'),
          mainErrors: count('mainErrors'),
          mainErrorCategories: Array.isArray(network.mainErrorCategories)
            ? network.mainErrorCategories.filter((entry): entry is 'script_error' | 'resource_error' | 'unhandledrejection' =>
              entry === 'script_error' || entry === 'resource_error' || entry === 'unhandledrejection').slice(0, 4)
            : [],
          onlineAtCoverageStart: network.onlineAtCoverageStart !== false,
          completedResourceEntries: delivery.completedResourceEntries,
          truncated: network.truncated === true,
          limitations: ['cached_function', 'worker', 'other_transport'],
          lifecycleEvents: Array.isArray(network.lifecycleEvents)
            ? network.lifecycleEvents.slice(0, 32).flatMap((entry: unknown) => {
              if (!entry || typeof entry !== 'object') return [];
              const value = entry as Record<string, unknown>;
              const type = String(value.type);
              if (!['observation_started', 'visibilitychange', 'focus', 'blur', 'freeze', 'resume', 'pageshow', 'pagehide'].includes(type)) return [];
              const visibility = ['visible', 'hidden', 'prerender'].includes(String(value.visibility))
                ? value.visibility as NativeVisibility : 'unknown';
              return [{
                type: type as 'observation_started' | 'visibilitychange' | 'focus' | 'blur' | 'freeze' | 'resume' | 'pageshow' | 'pagehide',
                atMs: Math.max(0, Number(value.atMs) || 0),
                visibility,
                documentHasFocus: value.documentHasFocus === true,
                userActivationActive: value.userActivationActive === true
              }];
            }) : []
        };
      }
    } catch { /* malformed or stale summary leaves coverage unknown */ }
    try {
      const mainFrames = Number(root.getAttribute('data-qipage-main-raf-callbacks'));
      if (Number.isFinite(mainFrames)) delivery.mainRafCallbacks = Math.max(0, mainFrames);
    } catch { /* optional diagnostic */ }
    return delivery;
  };

  // 2. 服务专属选择器配置
  const configs = {
    chatgpt: {
      inputSelectors: [
        '#prompt-textarea[contenteditable="true"]',
        'div.ProseMirror#prompt-textarea',
        '#prompt-textarea',
        'div[contenteditable="true"]',
        'textarea'
      ],
      buttonSelectors: [
        'button[data-testid="send-button"]',
        '#composer-submit-button',
        'button[aria-label*="发送提示词"]',
        'button[aria-label*="发送"]',
        'button[aria-label*="Send"]',
        'form button[type="submit"]'
      ],
      loginSelectors: ['button[data-testid="login-button"]', 'a[href*="/auth/login"]'],
      answerSelectors: [
        '[data-message-author-role="assistant"] .markdown',
        '[data-message-author-role="assistant"]',
        'article[data-testid^="conversation-turn-"] .markdown'
      ]
    },
    grok: {
      inputSelectors: [
        '.query-bar-editor[contenteditable="true"]',
        'textarea[data-testid="chat-input"]',
        '.ProseMirror[contenteditable="true"]',
        'div[role="textbox"][contenteditable="true"]',
        'textarea'
      ],
      buttonSelectors: [
        'button[data-testid="chat-submit"]',
        'form button[type="submit"]',
        'button[aria-label="提交"]',
        'button[aria-label*="提交"]',
        'button[aria-label*="Submit"]',
        'button[aria-label*="Send"]'
      ],
      loginSelectors: ['a[href*="/login"]', 'button[data-testid="login"]', 'a[href*="sign-in"]'],
      answerSelectors: [
        'article[aria-label="Grok"]',
        'article[aria-label*="Grok 的回答"]',
        '[data-testid="message-bubble"][data-role="assistant"]',
        '[data-testid="message-bubble"] [data-testid="markdown"]',
        '[data-testid="markdown"]',
        '.response-content-markdown',
        '.prose'
      ]
    },
    gemini: {
      inputSelectors: [
        'rich-textarea .ql-editor[contenteditable="true"]',
        '.ql-editor[contenteditable="true"]',
        'div[contenteditable="true"][role="textbox"]',
        'div[contenteditable="true"]',
        'textarea'
      ],
      buttonSelectors: [
        'gem-icon-button.send-button.has-input.submit button[aria-label="发送"]',
        'button[aria-label="发送"]',
        'button[aria-label*="发送"]',
        'button[aria-label*="Send"]',
        'button[aria-label*="发送提示"]',
        'button[data-test-id="send-button"]',
        'button[data-testid="send-button"]',
        'button.send-button',
        'button[type="submit"]',
        'gem-icon-button.send-button.has-input.submit',
        'gem-icon-button.send-button.submit'
      ],
      loginSelectors: ['a[href*="accounts.google.com"]'],
      answerSelectors: [
        'model-response .markdown-main-panel',
        'model-response .model-response-text',
        'model-response message-content',
        'model-response'
      ]
    },
    deepseek: {
      inputSelectors: [
        '#chat-input',
        'textarea[placeholder*="DeepSeek"]',
        'textarea[placeholder*="发送消息"]',
        'textarea[placeholder*="Send a message"]',
        'textarea',
        'div[contenteditable="true"]'
      ],
      buttonSelectors: [
        // Current DeepSeek composer has an unnamed primary circle button.
        // Scope it to the textarea's container; exclude the attachment button.
        'div:has(> div > textarea) > div .ds-button--primary.ds-button--circle[role="button"]:not(.ds-button--disabled)',
        'div[role="button"][aria-label*="发送"]',
        'button[aria-label*="发送"]',
        'button[type="submit"]',
        '.chat-input-send-button',
        'div[class*="send-button"]'
      ],
      loginSelectors: [
        'a[href*="sign_in"]',
        'a[href*="login"]',
        'button[data-testid*="login"]',
        'div[class*="login"]'
      ],
      answerSelectors: [
        '.ds-assistant-message-main-content',
        '.ds-markdown:not(.ds-think-content):not(.ds-think-content *)'
      ]
    }
  };

  const currentConfig = configs[service];
  if (!currentConfig) {
    return { success: false, status: 'error', message: `未知的 AI 服务: ${service}` };
  }

  const baselineStartedAt = Date.now();
  let baselineContent = '';
  for (const selector of currentConfig.answerSelectors) {
    const answers = Array.from(document.querySelectorAll<HTMLElement>(selector))
      .filter(element => isUsable(element) && (element.textContent ?? '').trim());
    if (answers.length) {
      baselineContent = (answers[answers.length - 1].textContent ?? '').trim().slice(0, 120000);
      break;
    }
  }
  const baselineMs = Date.now() - baselineStartedAt;

  const startTime = Date.now();
  // 首次等待失败后由后台自动重载一次。首次尽早恢复，第二次给慢页面更长窗口；
  // DOM 变化仍会立即唤醒检查，不会固定等待完整时限。
  const TIMEOUT_MS = inputRetryCount > 0 ? 30000 : 18000;

  // 3. 轮询等待输入框就绪
  let inputEl: HTMLElement | null = null;
  while (Date.now() - startTime < TIMEOUT_MS) {
    for (const selector of currentConfig.inputSelectors) {
      const el = document.querySelector<HTMLElement>(selector);
      if (el && isUsable(el)) {
        inputEl = el;
        break;
      }
    }
    if (inputEl) break;

    // 只有在等待了至少 3 秒且仍未找到输入框时，才检查是否明确处于未登录状态
    if (Date.now() - startTime > 3000) {
      for (const selector of currentConfig.loginSelectors) {
        try {
          if (document.querySelector(selector)) {
            return { success: false, status: 'need_login', message: '检测到未登录，请登录后重试' };
          }
        } catch {
          // 防御性捕获
        }
      }
      const textLogin = Array.from(document.querySelectorAll('button, a')).find(el => {
        const text = (el.textContent || '').trim();
        return text === '登录' || text === 'Sign in' || text === 'Log in';
      });
      if (textLogin) {
        return { success: false, status: 'need_login', message: '检测到未登录，请登录后重试' };
      }
    }
    await waitForDomChange(600);
  }
  const inputWaitMs = Date.now() - startTime;
  const inputReadyAtMs = Math.max(0, Date.now() - taskCreatedAt);

  if (!inputEl) {
    return {
      success: false,
      status: 'input_not_found',
      message: '在指定时间内未能定位到输入框',
      baselineMs,
      inputWaitMs
    };
  }

  // 4. 输入文本
  const inputStartedAt = Date.now();
  try {
    inputEl.focus();
    // Dedicated query tabs may retain text from an earlier failed attempt. Clear it before
    // refilling so a safe retry never duplicates the prompt in the composer.
    if (readInput(inputEl).trim()) {
      if (inputEl.isContentEditable) inputEl.textContent = '';
      else if (inputEl instanceof HTMLTextAreaElement || inputEl instanceof HTMLInputElement) {
        const prototype = inputEl instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
        const nativeSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
        if (nativeSetter) nativeSetter.call(inputEl, '');
        else inputEl.value = '';
      }
      inputEl.dispatchEvent(new Event('input', { bubbles: true }));
    }
    let insertSuccess = false;
    if (document.queryCommandSupported && document.queryCommandSupported('insertText')) {
      try {
        insertSuccess = document.execCommand('insertText', false, query);
      } catch {
        insertSuccess = false;
      }
    }
    if (!insertSuccess) {
      if (inputEl.isContentEditable) {
        inputEl.dispatchEvent(new InputEvent('beforeinput', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText',
          data: query
        }));
        inputEl.textContent = query;
        inputEl.dispatchEvent(new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText',
          data: query
        }));
      } else if (inputEl instanceof HTMLTextAreaElement || inputEl instanceof HTMLInputElement) {
        const prototype = inputEl instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
        const nativeSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
        if (nativeSetter) nativeSetter.call(inputEl, query);
        else inputEl.value = query;
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
        inputEl.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
    // 部分编辑器会吞掉后台标签页里的 execCommand；确认值真正进入 DOM，
    // 否则以原生事件再写一次，让 React/Quill 能收到状态变化。
    if (!readInput(inputEl).includes(query)) {
      if (inputEl.isContentEditable) {
        inputEl.textContent = query;
        inputEl.dispatchEvent(new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText',
          data: query
        }));
      } else {
        (inputEl as HTMLTextAreaElement).value = query;
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  } catch (err) {
    return { success: false, status: 'error', message: `填充内容异常: ${String(err)}`, baselineMs, inputWaitMs };
  }
  const inputMs = Date.now() - inputStartedAt;
  const inputFilledAtMs = Math.max(0, Date.now() - taskCreatedAt);

  // 等待发送按钮状态变化（例如从 disabled 变为 enabled）
  const settleStartedAt = Date.now();
  await sleep(350);
  const schedulingDelayMs = Math.max(0, Math.min(60_000, Date.now() - settleStartedAt - 350));

  // 5. 等待站点识别输入，并按服务的真实提交路径发送
  const sendStartedAt = Date.now();
  let sendBtn: HTMLElement | null = null;
  const sendSearchStart = Date.now();
  const SEND_BUTTON_TIMEOUT_MS = service === 'gemini' ? 12000 : 8000;
  while (Date.now() - sendSearchStart < SEND_BUTTON_TIMEOUT_MS) {
    for (const selector of currentConfig.buttonSelectors) {
      const btn = document.querySelector<HTMLElement>(selector);
      if (btn && isUsable(btn)) {
        const isDisabled = btn.hasAttribute('disabled') ||
          btn.getAttribute('aria-disabled') === 'true' ||
          (btn as HTMLButtonElement).disabled;
        if (!isDisabled) {
          sendBtn = btn;
          break;
        }
      }
    }
    if (sendBtn) break;
    await waitForDomChange(500);
  }
  // Gemini 必须由具备回执能力的 MAIN 桥接执行。找不到控件也只回报事实，
  // 不再自动切换为 Enter，以免动作是否执行未知时产生第二条提交路径。

  const initialUrl = location.href;
  const answerNodesBeforeSubmit = new Map<Element, string>();
  for (const selector of currentConfig.answerSelectors) {
    try {
      document.querySelectorAll(selector).forEach(element => {
        answerNodesBeforeSubmit.set(element, normalizeText(element.textContent ?? ''));
      });
    } catch {
      // A stale selector must not prevent submission.
    }
  }
  const geminiUserSelectors = [
    'user-query .query-text',
    'user-query query-text',
    '[data-test-id="user-query"]',
    '[data-testid="user-query"]',
    '[data-message-author-role="user"]',
    'user-query'
  ];
  const geminiUserNodesBeforeSubmit = new Map<Element, string>();
  const visibilityValue = document.visibilityState;
  const nativeVisibility = visibilityValue === 'visible' || visibilityValue === 'hidden' || visibilityValue === 'prerender'
    ? visibilityValue
    : 'unknown';
  // ISOLATED world 的 Document prototype 不受 MAIN-world 活跃桥接覆盖，因此这里记录的是
  // 浏览器原生可见性枚举。桥接能力必须在持久化“已派发”之前确认。
  if (service === 'gemini') {
    const root = document.documentElement;
    const bridgeVersion = Number(root?.dataset?.qipageActivity || root?.getAttribute?.('data-qipage-activity'));
    const bridgeBuild = root?.dataset?.qipageActivityBuild || root?.getAttribute?.('data-qipage-activity-build') || 'unknown';
    const capabilities = (root?.dataset?.qipageActivityCapabilities || root?.getAttribute?.('data-qipage-activity-capabilities') || '')
      .split(',');
    if (bridgeVersion !== BRIDGE_PROTOCOL ||
      bridgeBuild !== BRIDGE_BUILD ||
      !capabilities.includes(BRIDGE_CAPABILITY) ||
      !capabilities.includes(BRIDGE_NETWORK_CAPABILITY) ||
      !capabilities.includes(BRIDGE_LIFECYCLE_CAPABILITY)) {
      return {
        success: false,
        status: 'bridge_incompatible',
        message: 'Gemini 页面桥接版本不兼容；未执行发送，也不会自动重试',
        baselineMs, inputWaitMs, inputMs, inputReadyAtMs, inputFilledAtMs,
        nativeVisibility, schedulingDelayMs,
        runnerBuild, bridgeVersion: Number.isFinite(bridgeVersion) ? bridgeVersion : 0, bridgeBuild
      };
    }
  }
  let dispatchPersisted = false;
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      const response = await chrome.runtime.sendMessage({
        type: 'AI_SUBMISSION_DISPATCHED',
        taskId,
        service,
        submissionAttemptId,
        dispatchMs: Date.now() - sendStartedAt,
        nativeVisibility,
        schedulingDelayMs
      });
      dispatchPersisted = (response as { success?: boolean } | undefined)?.success === true;
    }
  } catch {
    dispatchPersisted = false;
  }
  if (!dispatchPersisted) {
    return {
      success: false,
      status: 'dispatch_not_persisted',
      message: '提问词已填入，但提交防重状态未能保存；未执行发送，也不会自动重试',
      baselineMs,
      inputWaitMs,
      inputMs,
      nativeVisibility,
      schedulingDelayMs,
      sendMs: Date.now() - sendStartedAt
    };
  }
  if (service === 'gemini') {
    for (const selector of geminiUserSelectors) {
      try {
        document.querySelectorAll(selector).forEach(element => {
          geminiUserNodesBeforeSubmit.set(element, normalizeText(element.textContent ?? ''));
        });
      } catch {
        // Ignore a selector that is temporarily unsupported by the page.
      }
    }
  }
  let deliveryProbe: Promise<DeliveryProbe | undefined> | undefined;
  const dispatchAtMs = Math.max(0, Date.now() - taskCreatedAt);
  if (service === 'gemini') {
    // 实测（2026-09-14，真实 Gemini 页面）：合成 Enter 不产生生成请求；发送控件是站点
    // 的正确提交入口。1.1.20 同时确认，MAIN world 在原生 hidden 页面成功派发该点击后，
    // Gemini 仍可能把提交停在 StreamGenerate 之前，直到页面进入浏览器原生 visible/focus
    // 生命周期。因此此处只负责一次点击，不把动作已派发视为提交已被站点接受。
    // isolated 世界构造的 PointerEvent/MouseEvent 与页面不是同一个构造器，站点若做
    // instanceof 判断会失败；已安装活跃桥接时交给 MAIN world 派发。
    const root = document.documentElement;
    root.removeAttribute('data-qipage-gemini-submit-receipt');
    root.removeAttribute('data-qipage-gemini-network');
    root.setAttribute('data-qipage-gemini-task', taskId);
    root.setAttribute('data-qipage-gemini-started-at', String(taskCreatedAt));
    root.setAttribute('data-qipage-gemini-submit', submissionAttemptId);
    // 派发后立刻开始有界调度取样；它与接受证据窗口并行，不为成功路径增加等待。
    deliveryProbe = probeDelivery(2000, inputEl, currentConfig.buttonSelectors, null)
      .catch(() => undefined);
  } else if (sendBtn) {
    sendBtn.click();
  } else {
    dispatchEnterSequence(inputEl);
  }
  const dispatchMs = Date.now() - sendStartedAt;
  // 一旦提交动作已经派发，就写入当前文档的防重守卫。确认超时不等于可以重发。
  win.__qipage_submitted_task = taskId;
  document.body.dataset.qipageSubmittedTask = taskId;
  document.documentElement.dataset.qipageSubmitted = taskId;

  type Evidence =
    | 'new_answer'
    | 'new_user_message'
    | 'input_changed'
    | 'url_changed'
    | 'send_control_changed'
    | 'stop_control';
  const newAnswerEvidence = (): Evidence | null => {
    for (const selector of currentConfig.answerSelectors) {
      try {
        const nodes = Array.from(document.querySelectorAll(selector));
        for (const node of nodes) {
          const text = normalizeText(node.textContent ?? '');
          if (!text) continue;
          const previous = answerNodesBeforeSubmit.get(node);
          if (previous === undefined || previous !== text) return 'new_answer';
        }
      } catch {
        // Ignore one invalid or temporarily unsupported selector.
      }
    }
    return null;
  };
  const newGeminiUserMessageEvidence = (): Evidence | null => {
    const normalizedQuery = normalizeText(query);
    if (!normalizedQuery) return null;
    for (const selector of geminiUserSelectors) {
      try {
        for (const node of Array.from(document.querySelectorAll(selector))) {
          const text = normalizeText(node.textContent ?? '');
          if (text !== normalizedQuery) continue;
          const previous = geminiUserNodesBeforeSubmit.get(node);
          if (previous === undefined || previous !== text) return 'new_user_message';
        }
      } catch {
        // Ignore one invalid or temporarily unsupported selector.
      }
    }
    return null;
  };

  // 触发提交不能代表站点已经接受。Gemini 只接受本轮新增回答或本轮新增用户消息；
  // 输入清空、URL 和按钮变化在该站点都可能由编辑器或路由自身产生，不能作为确认。
  const waitForAccepted = async (timeoutMs: number) => {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      const answerEvidence = newAnswerEvidence();
      if (answerEvidence) return answerEvidence;
      if (service === 'gemini') {
        const userEvidence = newGeminiUserMessageEvidence();
        if (userEvidence) return userEvidence;
        await waitForDomChange(200);
        continue;
      }
      if (readInput(inputEl!).trim() !== query) return 'input_changed' as const;
      if (location.href !== initialUrl) return 'url_changed' as const;
      if (sendBtn && (sendBtn.isConnected === false ||
        sendBtn.hasAttribute('disabled') ||
        sendBtn.getAttribute('aria-disabled') === 'true' ||
        (sendBtn as HTMLButtonElement).disabled
      )) return 'send_control_changed' as const;
      if (document.querySelector([
        'button[data-testid="stop-button"]',
        'button[data-testid="stop-generating-button"]',
        'button[aria-label*="停止"]',
        'button[aria-label*="Stop"]'
      ].join(','))) return 'stop_control' as const;
      await waitForDomChange(200);
    }
    return null;
  };
  const PRIMARY_ACCEPT_TIMEOUT_MS = service === 'gemini' ? 30000 : service === 'grok' ? 5000 : 3000;
  let evidence = await waitForAccepted(PRIMARY_ACCEPT_TIMEOUT_MS);
  if (!evidence && service !== 'gemini' && sendBtn) {
    // Other services remain click-first. Only use Enter after the full evidence window,
    // preserving slow-submit protection while retaining the existing recovery path.
    dispatchEnterSequence(inputEl);
    evidence = await waitForAccepted(2000);
  }
  const sendMs = Date.now() - sendStartedAt;

  if (evidence) {
    const delivery = service === 'gemini'
      ? readGeminiMainDiagnostics({
        windowMs: 0, rafFrames: 0, timerTurns: 0, idleCallbacks: 0, idleDeadlineMs: 0,
        postTaskCallbacks: 0, postTaskDelayMs: 0, messageTurns: 0, intersectionCallbacks: 0,
        transitionEvents: 0, animationEvents: 0, completedResourceEntries: 0, completedRpcEntries: 0,
        errorBeacons: 0, pageErrors: 0, errorSignatures: [], enterHandledByPage: null,
        editorRetainedInput: false, stalledFiniteAnimations: 0, editorFocused: false,
        selectionInEditor: false, sendControlMounted: false, sendControlEnabled: false,
        enterDefaultPrevented: null, userActivationActive: false, documentHasFocus: false
      })
      : undefined;
    return {
      success: true,
      status: 'submitted',
      submissionEvidence: evidence,
      ...(baselineContent ? { baselineContent } : {}),
      baselineMs,
      inputWaitMs,
      inputMs,
      inputReadyAtMs,
      inputFilledAtMs,
      dispatchAtMs,
      dispatchMs,
      nativeVisibility,
      schedulingDelayMs,
      sendMs,
      acceptedAtMs: Math.max(0, Date.now() - taskCreatedAt),
      ...(evidence === 'new_user_message' ? { userMessageLength: normalizeText(query).length } : {}),
      ...(delivery ? { delivery } : {}),
      ...(service === 'gemini' ? {
        runnerBuild,
        bridgeVersion: delivery?.bridgeReceipt?.protocolVersion ?? 0,
        bridgeBuild: delivery?.bridgeReceipt?.bridgeBuild ?? 'unknown'
      } : {})
    };
  }

  if (service === 'gemini') {
    // 只有未确认路径等待取样结果：成功路径保持 1.1.8 的零额外延迟，
    // 后台取样在已返回的文档里自然结束，不影响提交语义。
    const sampled = deliveryProbe ? await deliveryProbe : undefined;
    const delivery = sampled ? readGeminiMainDiagnostics(sampled) : undefined;
    return {
      success: true,
      status: 'submitted_unconfirmed',
      message: '尚未确认发送，打开 Gemini 继续',
      ...(baselineContent ? { baselineContent } : {}),
      baselineMs,
      inputWaitMs,
      inputMs,
      inputReadyAtMs,
      inputFilledAtMs,
      dispatchAtMs,
      dispatchMs,
      nativeVisibility,
      schedulingDelayMs,
      ...(delivery ? { delivery } : {}),
      runnerBuild,
      bridgeVersion: delivery?.bridgeReceipt?.protocolVersion ?? 0,
      bridgeBuild: delivery?.bridgeReceipt?.bridgeBuild ?? 'unknown',
      sendMs
    };
  }

  return {
    success: false,
    status: 'send_failed',
    message: '提问词已填入输入框，但未能自动发送，请手动点击发送按钮',
    baselineMs,
    inputWaitMs,
    inputMs,
    inputReadyAtMs,
    inputFilledAtMs,
    dispatchAtMs,
    dispatchMs,
    nativeVisibility,
    schedulingDelayMs,
    sendMs
  };
}
