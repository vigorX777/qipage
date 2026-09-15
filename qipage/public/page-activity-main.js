(() => {
  const marker = 'qipage-activity';
  const sessionMarker = '__qipageActivityAllowed';
  const bridgeVersion = 9;
  const bridgeBuild = 'gemini-activation-diagnostics-v1';
  const bridgeCapabilities = ['gemini-submit-receipt', 'gemini-network-observer', 'gemini-lifecycle-observer'];
  const activityWindow = window;
  const existing = activityWindow.__qipageActivityBridge;
  const existingCompatible = existing?.version === bridgeVersion && existing.build === bridgeBuild &&
    typeof existing.pulse === 'function' && typeof existing.restore === 'function' &&
    bridgeCapabilities.every(capability => existing.capabilities?.includes(capability));
  if (existingCompatible) {
    existing.pulse();
    return;
  }

  const fragment = new URLSearchParams(location.hash.slice(1));
  const runtimeInstall = activityWindow.__qipageActivityRuntimeInstall === true;
  let sessionInstall = false;
  try { sessionInstall = sessionStorage.getItem(sessionMarker) === '1'; } catch { /* Storage can be blocked. */ }
  delete activityWindow.__qipageActivityRuntimeInstall;
  if (!fragment.has(marker) && !runtimeInstall && !sessionInstall) return;
  try { sessionStorage.setItem(sessionMarker, '1'); } catch { /* The current document still stays patched. */ }

  fragment.delete(marker);
  try {
    const suffix = fragment.toString();
    history.replaceState(history.state, '', `${location.pathname}${location.search}${suffix ? `#${suffix}` : ''}`);
  } catch {
    // Removing the internal fragment is cosmetic; activity patching still proceeds.
  }

  existing?.restore?.();
  const hiddenDescriptor = Object.getOwnPropertyDescriptor(document, 'hidden');
  const visibilityDescriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState');
  const focusDescriptor = Object.getOwnPropertyDescriptor(document, 'hasFocus');
  const nativeHiddenGetter = typeof Document === 'undefined'
    ? undefined
    : Object.getOwnPropertyDescriptor(Document.prototype, 'hidden')?.get;
  const nativeVisibilityGetter = typeof Document === 'undefined'
    ? undefined
    : Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState')?.get;
  const nativeHasFocus = typeof document.hasFocus === 'function' ? document.hasFocus.bind(document) : () => false;
  const initiallyHidden = document.hidden;
  const restoreProperty = (key, descriptor) => {
    try {
      if (descriptor) Object.defineProperty(document, key, descriptor);
      else delete document[key];
    } catch {
      // Navigation discards this document if a browser blocks restoration.
    }
  };
  const isNativelyHidden = () => {
    try {
      return nativeHiddenGetter ? nativeHiddenGetter.call(document) : initiallyHidden;
    } catch {
      return initiallyHidden;
    }
  };
  const readNativeVisibility = () => {
    try {
      const value = nativeVisibilityGetter ? nativeVisibilityGetter.call(document) : (isNativelyHidden() ? 'hidden' : 'visible');
      return ['visible', 'hidden', 'prerender'].includes(value) ? value : 'unknown';
    } catch { return isNativelyHidden() ? 'hidden' : 'visible'; }
  };

  try {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => true });
  } catch {
    return;
  }

  const nativeRequest = window.requestAnimationFrame;
  const nativeCancel = window.cancelAnimationFrame;
  const frames = new Map();
  const deliveries = new Map();
  let mainRafCallbacks = 0;
  const pulseFrames = () => {
    for (const deliver of Array.from(deliveries.values())) {
      try { deliver(); } catch { /* One site callback must not block other frames. */ }
    }
  };
  let bridgedRequest;
  let bridgedCancel;
  if (nativeRequest && nativeCancel) {
    bridgedRequest = (callback) => {
      const deliver = (time) => {
        const timer = frames.get(id);
        if (timer === undefined) return;
        frames.delete(id);
        deliveries.delete(id);
        window.clearTimeout(timer);
        nativeCancel.call(window, id);
        mainRafCallbacks++;
        callback(time);
      };
      const id = nativeRequest.call(window, deliver);
      deliveries.set(id, () => deliver(performance.now()));
      frames.set(id, window.setTimeout(() => deliver(performance.now()), 100));
      return id;
    };
    bridgedCancel = (id) => {
      window.clearTimeout(frames.get(id));
      frames.delete(id);
      deliveries.delete(id);
      nativeCancel.call(window, id);
    };
    window.requestAnimationFrame = bridgedRequest;
    window.cancelAnimationFrame = bridgedCancel;
  }

  const nativeResizeObserver = window.ResizeObserver;
  const resizeRecords = new Set();
  let bridgedResizeObserver;
  if (location.hostname === 'chat.deepseek.com' && nativeResizeObserver) {
    bridgedResizeObserver = function ResizeObserver(callback) {
      const record = {
        callback,
        observer: null,
        targets: new Map(),
        active: true,
        delivering: false
      };
      const observer = new nativeResizeObserver((entries, nativeObserver) => {
        for (const entry of entries) {
          record.targets.set(entry.target, `${entry.target.clientWidth}:${entry.target.clientHeight}:${entry.target.offsetWidth}:${entry.target.offsetHeight}`);
        }
        callback(entries, nativeObserver);
      });
      record.observer = observer;
      const nativeObserve = observer.observe.bind(observer);
      const nativeUnobserve = observer.unobserve.bind(observer);
      const nativeDisconnect = observer.disconnect.bind(observer);
      observer.observe = (target, options) => {
        record.targets.set(target, '');
        nativeObserve(target, options);
      };
      observer.unobserve = (target) => {
        record.targets.delete(target);
        nativeUnobserve(target);
      };
      observer.disconnect = () => {
        record.targets.clear();
        resizeRecords.delete(record);
        nativeDisconnect();
      };
      resizeRecords.add(record);
      return observer;
    };
    bridgedResizeObserver.prototype = nativeResizeObserver.prototype;
    window.ResizeObserver = bridgedResizeObserver;
  }

  const pulseDeepSeekResize = () => {
    if (!isNativelyHidden()) return;
    for (const record of resizeRecords) {
      if (!record.active || record.delivering) continue;
      const entries = [];
      for (const [target, lastSize] of record.targets) {
        if (!(target instanceof Element) || !target.isConnected) continue;
        if (!target.matches('.ds-virtual-list, .ds-virtual-list-items, .ds-virtual-list-visible-items')) continue;
        const size = `${target.clientWidth}:${target.clientHeight}:${target.offsetWidth}:${target.offsetHeight}`;
        if (size === lastSize || (target.clientWidth === 0 && target.clientHeight === 0)) continue;
        record.targets.set(target, size);
        const contentRect = target.getBoundingClientRect();
        entries.push({
          target,
          contentRect,
          contentBoxSize: [{ inlineSize: target.clientWidth, blockSize: target.clientHeight }],
          borderBoxSize: [{ inlineSize: target.offsetWidth, blockSize: target.offsetHeight }],
          devicePixelContentBoxSize: [{ inlineSize: target.clientWidth * devicePixelRatio, blockSize: target.clientHeight * devicePixelRatio }]
        });
      }
      if (!entries.length) continue;
      record.delivering = true;
      try { record.callback(entries, record.observer); } catch { /* Site observer failures stay isolated. */ }
      record.delivering = false;
    }
  };

  const animationSeenAt = new WeakMap();
  const completedAnimations = new WeakSet();
  /**
   * 后台标签页里有限的动画／过渡会停在 currentTime=0 且不再推进，导致依赖
   * transitionend／animationend 的站点逻辑永远不续行。这里只对“自身时长有限、
   * 且停滞时间已超过自身时长”的动画补齐终态并派发对应完成事件。
   * 返回本次处理的动画数量。
   */
  const finishStalledAnimations = (animations, limit) => {
    const now = performance.now();
    let finished = 0;
    for (const animation of animations) {
      if (finished >= limit) break;
      if (completedAnimations.has(animation) || animation.playState === 'paused' || animation.playState === 'finished') continue;
      const timing = animation.effect?.getComputedTiming?.();
      if (!timing || !Number.isFinite(timing.endTime) || timing.iterations === Infinity) continue;
      const currentTime = Number(animation.currentTime ?? 0);
      if (currentTime > 0) continue;
      const firstSeen = animationSeenAt.get(animation) ?? now;
      animationSeenAt.set(animation, firstSeen);
      if (now - firstSeen < Math.max(300, Number(timing.endTime))) continue;
      const target = animation.effect?.target;
      const isTransition = typeof CSSTransition !== 'undefined' && animation instanceof CSSTransition;
      let name = animation.animationName || '';
      if (!name && target instanceof Element) {
        name = isTransition
          ? (animation.transitionProperty || getComputedStyle(target).transitionProperty || '')
          : (getComputedStyle(target).animationName || '');
      }
      try { animation.finish(); } catch { continue; }
      completedAnimations.add(animation);
      finished++;
      if (!(target instanceof Element) || !name || name === 'none') continue;
      if (isTransition) {
        try {
          target.dispatchEvent(new TransitionEvent('transitionend', {
            propertyName: name,
            elapsedTime: Math.max(0, Number(timing.activeDuration) || 0) / 1000,
            bubbles: true
          }));
        } catch {
          target.dispatchEvent(new Event('transitionend', { bubbles: true }));
        }
      } else {
        try {
          target.dispatchEvent(new AnimationEvent('animationend', {
            animationName: name,
            bubbles: true,
            elapsedTime: Math.max(0, Number(timing.activeDuration) || 0) / 1000
          }));
        } catch {
          target.dispatchEvent(new Event('animationend', { bubbles: true }));
        }
      }
    }
    return finished;
  };

  const collectAnimations = (root) => {
    if (!root || typeof root.getAnimations !== 'function') return [];
    try { return root.getAnimations({ subtree: true }); } catch { return []; }
  };

  /**
   * 提交动作发生在任何 model-response 出现之前，所以回答区的动画补偿帮不到提交。
   * 这里额外覆盖编辑器与发送控件所在区域；两处共享同一“停滞超过自身时长才补”的判据。
   */
  const pulseGeminiAnimations = () => {
    if (location.hostname !== 'gemini.google.com' || !isNativelyHidden()) return;
    const response = Array.from(document.querySelectorAll('model-response')).at(-1);
    finishStalledAnimations(collectAnimations(response), 200);

    const composerRoots = [
      'rich-textarea',
      '.ql-editor',
      'gem-icon-button.send-button',
      'input-container',
      '[data-test-id="input-area"]',
      '[data-test-id="send-button"]',
      'button[aria-label="发送"]',
      'button[aria-label="Send"]'
    ];
    const seen = new Set();
    let budget = 200;
    for (const selector of composerRoots) {
      if (budget <= 0) break;
      let nodes;
      try { nodes = document.querySelectorAll(selector); } catch { continue; }
      for (const node of nodes) {
        if (budget <= 0) break;
        if (seen.has(node)) continue;
        seen.add(node);
        const animations = collectAnimations(node);
        budget -= finishStalledAnimations(animations.slice(0, budget), budget);
      }
    }
  };

  /**
   * 点击 Gemini 真实的发送控件。在 MAIN world 执行，因此构造出的 PointerEvent /
   * MouseEvent 与页面是同一套构造器，站点若做 instanceof 判断也能通过。
   * 同时回写一个“是否点到了可用控件”的布尔，供 isolated 世界的取样读取。
   */
  const consumedGeminiAttempts = new Set();
  const MAX_NETWORK_EVENTS = 128;
  const networkState = {
    active: null,
    sequence: 0,
    events: [],
    truncated: false,
    mainErrors: 0,
    mainErrorCategories: [],
    onlineAtCoverageStart: true,
    lifecycleEvents: []
  };
  const nativeFetch = typeof window.fetch === 'function' ? window.fetch : null;
  const nativeXhrOpen = typeof XMLHttpRequest !== 'undefined' ? XMLHttpRequest.prototype.open : null;
  const nativeXhrSend = typeof XMLHttpRequest !== 'undefined' ? XMLHttpRequest.prototype.send : null;
  const xhrMeta = new WeakMap();
  const classifyGeminiRequest = (input) => {
    let raw = '';
    try { raw = typeof input === 'string' ? input : input?.url || String(input || ''); } catch { /* unknown transport */ }
    let pathname = '';
    try { pathname = new URL(raw, location.href).pathname; } catch { pathname = raw.split('?')[0]; }
    return {
      stream: pathname.includes('BardFrontendService/StreamGenerate'),
      bardRpc: pathname.includes('/BardChatUi/data')
    };
  };
  const classifyStatus = (status) => {
    const value = Number(status);
    if (value >= 200 && value < 300) return '2xx';
    if (value >= 300 && value < 400) return '3xx';
    if (value >= 400 && value < 500) return '4xx';
    if (value >= 500 && value < 600) return '5xx';
    return 'other';
  };
  const appendNetworkEvent = (kind, classification, detail = {}) => {
    const active = networkState.active;
    if (!active) return;
    networkState.sequence++;
    if (networkState.events.length >= MAX_NETWORK_EVENTS) {
      networkState.truncated = true;
      return;
    }
    networkState.events.push({
      sequence: networkState.sequence,
      kind,
      at: Date.now(),
      stream: classification?.stream === true,
      bardRpc: classification?.bardRpc === true,
      ...(typeof detail.errorCategory === 'string' ? { errorCategory: detail.errorCategory } : {}),
      ...(typeof detail.signalAbortedAtStart === 'boolean' ? { signalAbortedAtStart: detail.signalAbortedAtStart } : {}),
      ...(typeof detail.signalAbortedAtEnd === 'boolean' ? { signalAbortedAtEnd: detail.signalAbortedAtEnd } : {}),
      ...(typeof detail.statusCategory === 'string' ? { statusCategory: detail.statusCategory } : {})
    });
  };
  const activateNetworkObservation = (taskId, attemptId, taskCreatedAt) => {
    if (networkState.active?.attemptId === attemptId) return;
    const now = Date.now();
    networkState.active = {
      taskId,
      attemptId,
      taskCreatedAt: Number(taskCreatedAt) || now,
      coverageStartedAt: now
    };
    networkState.sequence = 0;
    networkState.events = [];
    networkState.truncated = false;
    networkState.mainErrors = 0;
    networkState.mainErrorCategories = [];
    networkState.onlineAtCoverageStart = navigator.onLine !== false;
    networkState.lifecycleEvents = [];
    recordLifecycleEvent('observation_started');
  };
  const recordLifecycleEvent = (type) => {
    const active = networkState.active;
    if (!active || networkState.lifecycleEvents.length >= 32) return;
    networkState.lifecycleEvents.push({
      type,
      atMs: Math.max(0, Date.now() - active.taskCreatedAt),
      visibility: readNativeVisibility(),
      documentHasFocus: nativeHasFocus() === true,
      userActivationActive: navigator.userActivation?.isActive === true
    });
    writeNetworkSummary();
  };
  const recordMainError = (category) => {
    if (!networkState.active) return;
    networkState.mainErrors++;
    if (!networkState.mainErrorCategories.includes(category) && networkState.mainErrorCategories.length < 4) {
      networkState.mainErrorCategories.push(category);
    }
  };
  const writeNetworkSummary = () => {
    const root = document.documentElement;
    const active = networkState.active;
    if (!root || !active) return;
    const events = networkState.events;
    const count = (kind) => events.filter(event => event.kind === kind).length;
    const started = events.filter(event => event.kind === 'fetch_start' || event.kind === 'xhr_start');
    const streamEvents = events.filter(event => event.stream);
    const streamCount = (kind) => streamEvents.filter(event => event.kind === kind).length;
    const uniqueDetails = (key) => [...new Set(streamEvents.map(event => event[key]).filter(Boolean))].slice(0, 5);
    const now = Date.now();
    const summary = {
      taskId: active.taskId,
      attemptId: active.attemptId,
      coverage: 'main_fetch_xhr',
      coverageStartedAtMs: Math.max(0, active.coverageStartedAt - active.taskCreatedAt),
      coverageEndedAtMs: Math.max(0, now - active.taskCreatedAt),
      actualWindowMs: Math.max(0, now - active.coverageStartedAt),
      fetchCalls: count('fetch_start'),
      xhrCalls: count('xhr_start'),
      streamGenerateStarted: started.filter(event => event.stream).length,
      streamFetchStarted: streamCount('fetch_start'),
      streamXhrStarted: streamCount('xhr_start'),
      streamFetchHeadersReceived: streamCount('fetch_headers'),
      streamFetchRejected: streamCount('fetch_rejected'),
      streamFetchAborted: streamCount('fetch_aborted'),
      streamFetchFailureCategories: uniqueDetails('errorCategory'),
      streamFetchSignalAbortedAtStart: streamEvents.filter(event => event.kind === 'fetch_start' && event.signalAbortedAtStart).length,
      streamFetchSignalAbortedAtFailure: streamEvents.filter(event =>
        (event.kind === 'fetch_rejected' || event.kind === 'fetch_aborted') && event.signalAbortedAtEnd).length,
      streamFetchResponseStatusCategories: streamEvents
        .filter(event => event.kind === 'fetch_headers').map(event => event.statusCategory).filter(Boolean).slice(0, 5),
      streamXhrLoaded: streamCount('xhr_load'),
      streamXhrErrored: streamCount('xhr_error'),
      streamXhrAborted: streamCount('xhr_aborted'),
      streamXhrTimedOut: streamCount('xhr_timeout'),
      streamXhrStatusCategories: streamEvents
        .filter(event => ['xhr_load', 'xhr_error', 'xhr_aborted', 'xhr_timeout'].includes(event.kind))
        .map(event => event.statusCategory).filter(Boolean).slice(0, 5),
      bardRpcStarted: started.filter(event => event.bardRpc).length,
      fetchHeadersReceived: count('fetch_headers'),
      xhrCompleted: count('xhr_complete'),
      rejected: count('fetch_rejected') + count('xhr_error'),
      aborted: count('fetch_aborted') + count('xhr_aborted'),
      mainErrors: networkState.mainErrors,
      mainErrorCategories: [...networkState.mainErrorCategories],
      onlineAtCoverageStart: networkState.onlineAtCoverageStart,
      lifecycleEvents: networkState.lifecycleEvents.map(event => ({ ...event })),
      truncated: networkState.truncated,
      limitations: ['cached_function', 'worker', 'other_transport']
    };
    try { root.setAttribute('data-qipage-gemini-network', JSON.stringify(summary)); } catch { /* locked DOM */ }
    try { root.setAttribute('data-qipage-main-raf-callbacks', String(mainRafCallbacks)); } catch { /* locked DOM */ }
  };
  let bridgedFetch = null;
  let bridgedXhrOpen = null;
  let bridgedXhrSend = null;
  const onMainError = (event) => {
    recordMainError(event?.target && event.target !== window ? 'resource_error' : 'script_error');
    writeNetworkSummary();
  };
  const onMainUnhandledRejection = () => { recordMainError('unhandledrejection'); writeNetworkSummary(); };
  const lifecycleListeners = ['visibilitychange', 'focus', 'blur', 'freeze', 'resume', 'pageshow', 'pagehide'];
  const onLifecycleEvent = (event) => recordLifecycleEvent(event?.type || 'visibilitychange');
  if (location.hostname === 'gemini.google.com') {
    try {
      window.addEventListener('error', onMainError, true);
      window.addEventListener('unhandledrejection', onMainUnhandledRejection, true);
      lifecycleListeners.forEach(type => window.addEventListener(type, onLifecycleEvent, true));
    } catch { /* MAIN error observation is best-effort and never blocks the page. */ }
  }
  if (location.hostname === 'gemini.google.com' && nativeFetch) {
    bridgedFetch = function (...args) {
      const classification = classifyGeminiRequest(args[0]);
      let signal;
      try { signal = args[1]?.signal || args[0]?.signal; } catch { /* Request access can throw for exotic objects. */ }
      const signalAbortedAtStart = signal?.aborted === true;
      appendNetworkEvent('fetch_start', classification, { signalAbortedAtStart });
      const promise = nativeFetch.apply(this, args);
      try {
        promise.then(
          (response) => {
            appendNetworkEvent('fetch_headers', classification, {
              signalAbortedAtEnd: signal?.aborted === true,
              statusCategory: classifyStatus(response?.status)
            });
            writeNetworkSummary();
          },
          (error) => {
            const errorCategory = error?.name === 'AbortError' ? 'AbortError' : error?.name === 'TypeError' ? 'TypeError' : 'other';
            appendNetworkEvent(errorCategory === 'AbortError' ? 'fetch_aborted' : 'fetch_rejected', classification, {
              errorCategory,
              signalAbortedAtEnd: signal?.aborted === true
            });
            writeNetworkSummary();
          }
        );
      } catch { /* return the site's original promise unchanged */ }
      writeNetworkSummary();
      return promise;
    };
    window.fetch = bridgedFetch;
  }
  if (location.hostname === 'gemini.google.com' && nativeXhrOpen && nativeXhrSend) {
    bridgedXhrOpen = function (method, url, ...rest) {
      xhrMeta.set(this, classifyGeminiRequest(url));
      return nativeXhrOpen.call(this, method, url, ...rest);
    };
    bridgedXhrSend = function (...args) {
      const classification = xhrMeta.get(this) || { stream: false, bardRpc: false };
      appendNetworkEvent('xhr_start', classification);
      try {
        this.addEventListener('loadend', () => { appendNetworkEvent('xhr_complete', classification); writeNetworkSummary(); }, { once: true });
        this.addEventListener('load', () => { appendNetworkEvent('xhr_load', classification, { statusCategory: classifyStatus(this.status) }); writeNetworkSummary(); }, { once: true });
        this.addEventListener('abort', () => { appendNetworkEvent('xhr_aborted', classification, { statusCategory: classifyStatus(this.status) }); writeNetworkSummary(); }, { once: true });
        this.addEventListener('error', () => { appendNetworkEvent('xhr_error', classification, { statusCategory: classifyStatus(this.status) }); writeNetworkSummary(); }, { once: true });
        this.addEventListener('timeout', () => { appendNetworkEvent('xhr_timeout', classification, { statusCategory: classifyStatus(this.status) }); writeNetworkSummary(); }, { once: true });
      } catch { /* lifecycle coverage remains partial */ }
      writeNetworkSummary();
      return nativeXhrSend.apply(this, args);
    };
    XMLHttpRequest.prototype.open = bridgedXhrOpen;
    XMLHttpRequest.prototype.send = bridgedXhrSend;
  }

  const writeGeminiReceipt = (receipt) => {
    try { document.documentElement?.setAttribute('data-qipage-gemini-submit-receipt', JSON.stringify(receipt)); } catch { /* locked DOM */ }
  };

  const dispatchGeminiSubmit = () => {
    if (location.hostname !== 'gemini.google.com') return;
    const root = document.documentElement;
    if (!root) return;
    const attemptId = root.getAttribute('data-qipage-gemini-submit');
    const taskId = root.getAttribute('data-qipage-gemini-task');
    const taskCreatedAt = Number(root.getAttribute('data-qipage-gemini-started-at')) || Date.now();
    const relativeNow = () => Math.max(0, Date.now() - taskCreatedAt);
    if (!attemptId || !taskId) return;
    root.removeAttribute('data-qipage-gemini-submit');
    const baseReceipt = {
      protocolVersion: bridgeVersion,
      bridgeBuild,
      capability: 'gemini-submit-receipt',
      taskId,
      attemptId,
      taskMatched: true,
      attemptMatched: true,
      targetKind: 'unknown',
      executionWorld: 'MAIN',
      receivedAtMs: relativeNow()
    };
    if (consumedGeminiAttempts.has(attemptId)) {
      writeGeminiReceipt({ ...baseReceipt, status: 'received', completedAtMs: relativeNow() });
      return;
    }
    consumedGeminiAttempts.add(attemptId);
    activateNetworkObservation(taskId, attemptId, taskCreatedAt);
    writeGeminiReceipt({ ...baseReceipt, status: 'received', completedAtMs: relativeNow() });
    const candidates = [
      ['gem-icon-button.send-button button', 'inner_button'],
      ['button[aria-label="发送"]', 'aria_button'],
      ['button[aria-label="Send"]', 'aria_button'],
      ['gem-icon-button.send-button', 'host']
    ];
    let mounted = false;
    let enabled = false;
    for (const [selector, targetKind] of candidates) {
      const control = document.querySelector(selector);
      if (!control) continue;
      mounted = true;
      const disabled = control.hasAttribute('disabled') ||
        control.getAttribute('aria-disabled') === 'true' ||
        control.disabled === true;
      if (disabled) continue;
      enabled = true;
      try {
        const rect = typeof control.getBoundingClientRect === 'function' ? control.getBoundingClientRect() : null;
        const point = rect && rect.width
          ? { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 }
          : {};
        const base = {
          bubbles: true, cancelable: true, composed: true, view: window,
          button: 0, detail: 1, ...point
        };
        const Ctor = {
          PointerEvent: typeof PointerEvent === 'function' ? PointerEvent : null,
          MouseEvent
        };
        // 先走一遍指针序列，再补 click；这与真实用户点击的形态一致。
        if (Ctor.PointerEvent) {
          control.dispatchEvent(new Ctor.PointerEvent('pointerdown', { ...base, buttons: 1, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
        }
        control.dispatchEvent(new MouseEvent('mousedown', { ...base, buttons: 1 }));
        if (Ctor.PointerEvent) {
          control.dispatchEvent(new Ctor.PointerEvent('pointerup', { ...base, buttons: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
        }
        control.dispatchEvent(new MouseEvent('mouseup', { ...base, buttons: 0 }));
        // 只派发一次 click 事件。不能再补 HTMLElement.click()：那会再触发一次
        // click，等于点两次发送——正是防重规则禁止的双重提交。
        control.dispatchEvent(new MouseEvent('click', { ...base, buttons: 0 }));
        writeGeminiReceipt({ ...baseReceipt, status: 'click_dispatched', targetKind, completedAtMs: relativeNow() });
        writeNetworkSummary();
        return;
      } catch {
        writeGeminiReceipt({ ...baseReceipt, status: 'dispatch_error', targetKind, completedAtMs: relativeNow() });
        writeNetworkSummary();
        return;
      }
    }
    writeGeminiReceipt({
      ...baseReceipt,
      status: mounted && !enabled ? 'target_disabled' : 'target_missing',
      completedAtMs: relativeNow()
    });
    writeNetworkSummary();
  };

  const dispatchGeminiEnter = () => {
    if (location.hostname !== 'gemini.google.com') return;
    const root = document.documentElement;
    if (!root || root.getAttribute('data-qipage-gemini-enter') !== '1') return;
    root.removeAttribute('data-qipage-gemini-enter');
    const editor = document.querySelector('rich-textarea .ql-editor[contenteditable="true"]')
      || document.querySelector('.ql-editor[contenteditable="true"]');
    if (!editor || typeof editor.dispatchEvent !== 'function') return;
    try { editor.focus(); } catch { /* Hidden editors can still receive the key. */ }
    let accepted = true;
    try {
      accepted = editor.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true
      }));
    } catch { /* 派发失败时按未消费处理 */ }
    // dispatchEvent 返回 false 表示页面 preventDefault 了这次按键，即真正消费了 Enter。
    // 只回写布尔到 dataset，供 isolated 世界的取样读取，不暴露任何页面内容。
    try { root.setAttribute('data-qipage-gemini-enter-handled', accepted ? '0' : '1'); } catch { /* 只读文档忽略 */ }
  };

  const writeBridgeMetadata = () => {
    try {
      const root = document.documentElement;
      if (!root) return;
      root.setAttribute('data-qipage-activity', String(bridgeVersion));
      root.setAttribute('data-qipage-activity-build', bridgeBuild);
      root.setAttribute('data-qipage-activity-capabilities', bridgeCapabilities.join(','));
    } catch { /* The document may not have a writable root during navigation. */ }
  };

  const pulse = () => {
    writeBridgeMetadata();
    pulseFrames();
    pulseDeepSeekResize();
    pulseGeminiAnimations();
    dispatchGeminiSubmit();
    dispatchGeminiEnter();
    writeNetworkSummary();
  };
  let submitObserver = null;
  try {
    if (document.documentElement) {
      writeBridgeMetadata();
      if (typeof MutationObserver !== 'undefined') {
        submitObserver = new MutationObserver(() => { dispatchGeminiSubmit(); dispatchGeminiEnter(); });
        submitObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['data-qipage-gemini-enter', 'data-qipage-gemini-submit']
        });
      }
    }
  } catch { /* Tests and locked documents still respond to pulse. */ }

  activityWindow.__qipageActivityBridge = {
    version: bridgeVersion,
    build: bridgeBuild,
    capabilities: bridgeCapabilities,
    patched: true,
    pulse,
    restore: () => {
      if (nativeRequest && nativeCancel) {
        if (window.requestAnimationFrame === bridgedRequest) window.requestAnimationFrame = nativeRequest;
        if (window.cancelAnimationFrame === bridgedCancel) window.cancelAnimationFrame = nativeCancel;
        for (const timer of frames.values()) window.clearTimeout(timer);
      }
      if (bridgedResizeObserver && window.ResizeObserver === bridgedResizeObserver) {
        window.ResizeObserver = nativeResizeObserver;
      }
      for (const record of resizeRecords) {
        record.active = false;
        record.targets.clear();
      }
      resizeRecords.clear();
      try { submitObserver?.disconnect(); } catch { /* already disconnected */ }
      if (bridgedFetch && window.fetch === bridgedFetch) window.fetch = nativeFetch;
      if (bridgedXhrOpen && XMLHttpRequest.prototype.open === bridgedXhrOpen) XMLHttpRequest.prototype.open = nativeXhrOpen;
      if (bridgedXhrSend && XMLHttpRequest.prototype.send === bridgedXhrSend) XMLHttpRequest.prototype.send = nativeXhrSend;
      if (location.hostname === 'gemini.google.com') {
        try {
          window.removeEventListener('error', onMainError, true);
          window.removeEventListener('unhandledrejection', onMainUnhandledRejection, true);
          lifecycleListeners.forEach(type => window.removeEventListener(type, onLifecycleEvent, true));
        } catch { /* already removed or document is closing */ }
      }
      restoreProperty('hidden', hiddenDescriptor);
      restoreProperty('visibilityState', visibilityDescriptor);
      restoreProperty('hasFocus', focusDescriptor);
      try { sessionStorage.removeItem(sessionMarker); } catch { /* Storage can be blocked. */ }
      delete activityWindow.__qipageActivityBridge;
      try {
        document.documentElement?.removeAttribute('data-qipage-activity');
        document.documentElement?.removeAttribute('data-qipage-activity-build');
        document.documentElement?.removeAttribute('data-qipage-activity-capabilities');
        document.documentElement?.removeAttribute('data-qipage-gemini-enter');
        document.documentElement?.removeAttribute('data-qipage-gemini-enter-handled');
        document.documentElement?.removeAttribute('data-qipage-gemini-submit');
        document.documentElement?.removeAttribute('data-qipage-gemini-submit-clicked');
        document.documentElement?.removeAttribute('data-qipage-gemini-task');
        document.documentElement?.removeAttribute('data-qipage-gemini-started-at');
        document.documentElement?.removeAttribute('data-qipage-gemini-submit-receipt');
        document.documentElement?.removeAttribute('data-qipage-gemini-network');
        document.documentElement?.removeAttribute('data-qipage-main-raf-callbacks');
      } catch { /* Restoration is best-effort. */ }
      document.dispatchEvent(new Event('visibilitychange'));
    },
    diagnostics: () => ({ mainRafCallbacks })
  };
  document.dispatchEvent(new Event('visibilitychange'));
  window.dispatchEvent(new Event('focus'));
})();
