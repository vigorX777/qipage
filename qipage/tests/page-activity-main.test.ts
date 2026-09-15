import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const bridgeSource = readFileSync(resolve(process.cwd(), 'public/page-activity-main.js'), 'utf8');

describe('document-start activity bridge', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('patches only a marked task URL and removes the internal marker before app startup', () => {
    const replaceState = vi.fn();
    const events: string[] = [];
    const documentStub = {
      hidden: true,
      visibilityState: 'hidden',
      hasFocus: () => false,
      dispatchEvent: (event: Event) => { events.push(`document:${event.type}`); return true; }
    };
    const windowStub = {
      dispatchEvent: (event: Event) => { events.push(`window:${event.type}`); return true; }
    };
    vi.stubGlobal('location', { hash: '#keep=1&qipage-activity=batch-1', pathname: '/app', search: '?mode=fast', hostname: 'example.test' });
    vi.stubGlobal('history', { state: { test: true }, replaceState });
    vi.stubGlobal('document', documentStub);
    vi.stubGlobal('window', windowStub);

    new Function(bridgeSource)();

    expect(replaceState).toHaveBeenCalledWith({ test: true }, '', '/app?mode=fast#keep=1');
    expect(document.hidden).toBe(false);
    expect(document.visibilityState).toBe('visible');
    expect(document.hasFocus()).toBe(true);
    expect(events).toEqual(['document:visibilitychange', 'window:focus']);

    (windowStub as typeof windowStub & { __qipageActivityBridge: { restore: () => void } })
      .__qipageActivityBridge.restore();
    expect(document.hidden).toBe(true);
    expect(document.visibilityState).toBe('hidden');
    expect(document.hasFocus()).toBe(false);
  });

  it.each(['early', 'runtime'])('%s: delivers stalled frames once, supports cancellation and restores native scheduling', mode => {
    vi.useFakeTimers();
    let nextId = 0;
    const callbacks = new Map<number, FrameRequestCallback>();
    const request = vi.fn((callback: FrameRequestCallback) => { callbacks.set(++nextId, callback); return nextId; });
    const cancel = vi.fn((id: number) => callbacks.delete(id));
    const win = { requestAnimationFrame: request, cancelAnimationFrame: cancel,
      setTimeout, clearTimeout, dispatchEvent: vi.fn() };
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', { hidden: true, dispatchEvent: vi.fn() });
    vi.stubGlobal('location', { hash: mode === 'early' ? '#qipage-activity=test' : '', pathname: '/', search: '', hostname: 'example.test' });
    vi.stubGlobal('history', { state: null, replaceState: vi.fn() });
    if (mode === 'runtime') (win as typeof win & { __qipageActivityRuntimeInstall: boolean }).__qipageActivityRuntimeInstall = true;
    new Function(bridgeSource)();
    const driven = vi.fn();
    window.requestAnimationFrame(driven);
    // No native frame or timer fires; the extension pulse alone advances it.
    (win as typeof win & { __qipageActivityBridge: { pulse: () => void } }).__qipageActivityBridge.pulse();
    expect(driven).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(100);
    expect(driven).toHaveBeenCalledTimes(1);
    const callback = vi.fn();
    const id = window.requestAnimationFrame(callback);
    const nativeCallback = callbacks.get(id)!;
    vi.advanceTimersByTime(100);
    expect(callback).toHaveBeenCalledTimes(1);
    nativeCallback(110);
    expect(callback).toHaveBeenCalledTimes(1);
    const cancelled = vi.fn();
    window.cancelAnimationFrame(window.requestAnimationFrame(cancelled));
    vi.advanceTimersByTime(100);
    expect(cancelled).not.toHaveBeenCalled();
    const pending = vi.fn();
    const pendingId = window.requestAnimationFrame(pending);
    (win as typeof win & { __qipageActivityBridge: { restore: () => void } }).__qipageActivityBridge.restore();
    expect(window.requestAnimationFrame).toBe(request);
    vi.advanceTimersByTime(100);
    expect(pending).not.toHaveBeenCalled();
    callbacks.get(pendingId)!(300);
    expect(pending).toHaveBeenCalledTimes(1);
  });

  it('leaves ordinary service pages untouched', () => {
    const documentStub = { hidden: true, visibilityState: 'hidden', hasFocus: () => false };
    const windowStub = {};
    vi.stubGlobal('location', { hash: '', pathname: '/', search: '', hostname: 'example.test' });
    vi.stubGlobal('history', { state: null, replaceState: vi.fn() });
    vi.stubGlobal('document', documentStub);
    vi.stubGlobal('window', windowStub);

    new Function(bridgeSource)();

    expect(document.hidden).toBe(true);
    expect(windowStub).not.toHaveProperty('__qipageActivityBridge');
  });

  it('restores the bridge after same-tab navigation and clears the session marker on stop', () => {
    const values = new Map<string, string>([['__qipageActivityAllowed', '1']]);
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key)
    };
    const documentStub = {
      hidden: true,
      visibilityState: 'hidden',
      hasFocus: () => false,
      dispatchEvent: vi.fn()
    };
    const windowStub = { dispatchEvent: vi.fn() };
    vi.stubGlobal('sessionStorage', storage);
    vi.stubGlobal('location', { hash: '', pathname: '/app', search: '', hostname: 'example.test' });
    vi.stubGlobal('history', { state: null, replaceState: vi.fn() });
    vi.stubGlobal('document', documentStub);
    vi.stubGlobal('window', windowStub);

    new Function(bridgeSource)();
    expect(document.hidden).toBe(false);
    (windowStub as typeof windowStub & { __qipageActivityBridge: { restore: () => void } })
      .__qipageActivityBridge.restore();
    expect(values.has('__qipageActivityAllowed')).toBe(false);
  });

  it('delivers a missing DeepSeek virtual-list resize once per actual size', () => {
    class FakeDocument {
      get hidden() { return true; }
      dispatchEvent() { return true; }
      querySelectorAll() { return []; }
    }
    class FakeElement {
      isConnected = true;
      clientWidth = 800;
      clientHeight = 600;
      offsetWidth = 800;
      offsetHeight = 600;
      matches(selector: string) { return selector.includes('.ds-virtual-list'); }
      getBoundingClientRect() { return { width: this.clientWidth, height: this.clientHeight }; }
    }
    class NativeResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
      constructor(_callback: ResizeObserverCallback) {}
    }
    const win = { ResizeObserver: NativeResizeObserver, dispatchEvent: vi.fn() };
    vi.stubGlobal('Document', FakeDocument);
    vi.stubGlobal('Element', FakeElement);
    vi.stubGlobal('document', new FakeDocument());
    vi.stubGlobal('window', win);
    vi.stubGlobal('devicePixelRatio', 1);
    vi.stubGlobal('location', { hash: '#qipage-activity=test', pathname: '/', search: '', hostname: 'chat.deepseek.com' });
    vi.stubGlobal('history', { state: null, replaceState: vi.fn() });

    new Function(bridgeSource)();
    const callback = vi.fn();
    const observer = new window.ResizeObserver(callback);
    const target = new FakeElement() as unknown as Element;
    observer.observe(target);
    (win as typeof win & { __qipageActivityBridge: { pulse: () => void } }).__qipageActivityBridge.pulse();
    expect(callback).toHaveBeenCalledOnce();
    expect(callback.mock.calls[0][0][0].target).toBe(target);

    (win as typeof win & { __qipageActivityBridge: { pulse: () => void } }).__qipageActivityBridge.pulse();
    expect(callback).toHaveBeenCalledOnce();
    (target as unknown as FakeElement).clientHeight = 650;
    (target as unknown as FakeElement).offsetHeight = 650;
    (win as typeof win & { __qipageActivityBridge: { pulse: () => void } }).__qipageActivityBridge.pulse();
    expect(callback).toHaveBeenCalledTimes(2);
  });

  it('finishes a stalled finite Gemini response animation and emits its completion event', () => {
    vi.useFakeTimers();
    class FakeDocument {
      get hidden() { return true; }
      dispatchEvent() { return true; }
      querySelectorAll(selector: string) { return selector === 'model-response' ? [response] : []; }
    }
    class FakeElement {
      events: string[] = [];
      dispatchEvent(event: Event) { this.events.push(event.type); return true; }
    }
    const target = new FakeElement();
    const finish = vi.fn();
    const animation = {
      animationName: 'fade-in-text',
      currentTime: 0,
      playState: 'running',
      finish,
      effect: { target, getComputedTiming: () => ({ endTime: 400, activeDuration: 400, iterations: 1 }) }
    };
    const response = { getAnimations: () => [animation] };
    const win = { dispatchEvent: vi.fn() };
    vi.stubGlobal('Document', FakeDocument);
    vi.stubGlobal('Element', FakeElement);
    vi.stubGlobal('document', new FakeDocument());
    vi.stubGlobal('window', win);
    vi.stubGlobal('location', { hash: '#qipage-activity=test', pathname: '/', search: '', hostname: 'gemini.google.com' });
    vi.stubGlobal('history', { state: null, replaceState: vi.fn() });

    new Function(bridgeSource)();
    const bridge = (win as typeof win & { __qipageActivityBridge: { pulse: () => void } }).__qipageActivityBridge;
    bridge.pulse();
    vi.advanceTimersByTime(401);
    bridge.pulse();
    expect(finish).toHaveBeenCalledOnce();
    expect(target.events).toContain('animationend');
    bridge.pulse();
    expect(finish).toHaveBeenCalledOnce();
  });


  it('finishes a stalled finite Gemini composer animation and emits the completion event', () => {
    vi.useFakeTimers();
    const events: string[] = [];
    class FakeElement {
      dispatchEvent(event: Event) { events.push(event.type); return true; }
    }
    const sendButton = new FakeElement();
    const finish = vi.fn();
    class FakeTransition {}
    vi.stubGlobal('CSSTransition', FakeTransition);
    // A transition keeps its name on transitionProperty, not animationName, so the
    // compensation must recognise it as a transition to emit the right event.
    const animation = Object.assign(new FakeTransition(), {
      transitionProperty: 'opacity',
      currentTime: 0,
      playState: 'running',
      finish,
      effect: { target: sendButton, getComputedTiming: () => ({ endTime: 400, activeDuration: 400, iterations: 1 }) }
    });
    class FakeDocument {
      get hidden() { return true; }
      dispatchEvent() { return true; }
      querySelectorAll(selector: string) { return selector === 'gem-icon-button.send-button' ? [sendButton] : []; }
    }
    vi.stubGlobal('Document', FakeDocument);
    vi.stubGlobal('Element', FakeElement);
    // Only the composer root is currently animating, and only it is enumerated.
    (sendButton as unknown as { getAnimations: () => unknown[] }).getAnimations = () => [animation];
    vi.stubGlobal('document', new FakeDocument());
    vi.stubGlobal('window', { dispatchEvent: vi.fn() });
    vi.stubGlobal('TransitionEvent', class {
      type: string;
      propertyName: string;
      constructor(type: string, init: { propertyName?: string } = {}) {
        this.type = type;
        this.propertyName = init.propertyName ?? '';
      }
    });
    vi.stubGlobal('getComputedStyle', () => ({ transitionProperty: 'opacity', animationName: 'none' }));
    vi.stubGlobal('location', { hash: '#qipage-activity=test', pathname: '/app', search: '', hostname: 'gemini.google.com' });
    vi.stubGlobal('history', { state: null, replaceState: vi.fn() });

    new Function(bridgeSource)();
    const bridge = (window as unknown as { __qipageActivityBridge: { pulse: () => void } }).__qipageActivityBridge;
    // Not yet stalled long enough to be "abandoned": nothing is finished.
    bridge.pulse();
    expect(finish).not.toHaveBeenCalled();
    vi.advanceTimersByTime(401);
    bridge.pulse();
    expect(finish).toHaveBeenCalledOnce();
    expect(events).toContain('transitionend');
    bridge.pulse();
    expect(finish).toHaveBeenCalledOnce();
  });

  it('MAIN world dispatches one Gemini Enter when the isolated runner sets the flag', () => {
    const keydowns: string[] = [];
    const editor = {
      focus: vi.fn(),
      dispatchEvent(event: Event) {
        keydowns.push((event as KeyboardEvent).key);
        return true;
      }
    };
    const attrs: Record<string, string> = {};
    const documentStub = {
      hidden: true,
      visibilityState: 'hidden',
      hasFocus: () => false,
      documentElement: {
        getAttribute: (name: string) => attrs[name] ?? null,
        setAttribute: (name: string, value: string) => { attrs[name] = value; },
        removeAttribute: (name: string) => { delete attrs[name]; }
      },
      querySelector: (selector: string) => selector.includes('ql-editor') ? editor : null,
      querySelectorAll: () => [],
      dispatchEvent: () => true
    };
    const win = { dispatchEvent: vi.fn() };
    vi.stubGlobal('document', documentStub);
    vi.stubGlobal('window', win);
    vi.stubGlobal('location', { hash: '#qipage-activity=test', pathname: '/app', search: '', hostname: 'gemini.google.com' });
    vi.stubGlobal('history', { state: null, replaceState: vi.fn() });
    vi.stubGlobal('KeyboardEvent', class {
      key: string;
      constructor(_type: string, init: { key?: string } = {}) { this.key = init.key ?? ''; }
    });

    new Function(bridgeSource)();
    expect(attrs['data-qipage-activity']).toBe('9');
    documentStub.documentElement.setAttribute('data-qipage-gemini-enter', '1');
    (win as typeof win & { __qipageActivityBridge: { pulse: () => void } }).__qipageActivityBridge.pulse();
    expect(keydowns).toEqual(['Enter']);
    expect(editor.focus).toHaveBeenCalledOnce();
    expect(attrs['data-qipage-gemini-enter']).toBeUndefined();
    // dispatchEvent returned true → the page did not preventDefault → not consumed.
    expect(attrs['data-qipage-gemini-enter-handled']).toBe('0');
    (win as typeof win & { __qipageActivityBridge: { pulse: () => void } }).__qipageActivityBridge.pulse();
    expect(keydowns).toEqual(['Enter']);
  });

  it('MAIN world pointer+click submits through the real send control', () => {
    const events: string[] = [];
    const attrs: Record<string, string> = {};
    const control = {
      disabled: false,
      hasAttribute: () => false,
      getAttribute: () => null,
      getBoundingClientRect: () => ({ left: 10, top: 20, width: 32, height: 32 }),
      dispatchEvent(event: Event) { events.push(event.type); return true; },
      click() { events.push('click()'); }
    };
    const documentStub = {
      hidden: true,
      visibilityState: 'hidden',
      hasFocus: () => false,
      documentElement: {
        getAttribute: (name: string) => attrs[name] ?? null,
        setAttribute: (name: string, value: string) => { attrs[name] = value; },
        removeAttribute: (name: string) => { delete attrs[name]; }
      },
      querySelector: (selector: string) => selector.includes('send-button') ? control : null,
      querySelectorAll: () => [],
      dispatchEvent: () => true
    };
    vi.stubGlobal('document', documentStub);
    vi.stubGlobal('window', { dispatchEvent: vi.fn() });
    vi.stubGlobal('location', { hash: '#qipage-activity=test', pathname: '/app', search: '', hostname: 'gemini.google.com' });
    vi.stubGlobal('history', { state: null, replaceState: vi.fn() });
    vi.stubGlobal('MouseEvent', class { type: string; constructor(t: string) { this.type = t; } });
    vi.stubGlobal('PointerEvent', class { type: string; constructor(t: string) { this.type = t; } });

    new Function(bridgeSource)();
    documentStub.documentElement.setAttribute('data-qipage-gemini-task', 'task-1');
    documentStub.documentElement.setAttribute('data-qipage-gemini-started-at', String(Date.now()));
    documentStub.documentElement.setAttribute('data-qipage-gemini-submit', 'attempt-1');
    (window as unknown as { __qipageActivityBridge: { pulse: () => void } }).__qipageActivityBridge.pulse();
    // Exactly one click event: dispatching a click AND calling .click() would
    // submit twice, which the anti-duplicate rules forbid.
    expect(events).toEqual(['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']);
    const receipt = JSON.parse(attrs['data-qipage-gemini-submit-receipt']);
    expect(receipt).toMatchObject({
      protocolVersion: 9,
      capability: 'gemini-submit-receipt',
      taskId: 'task-1',
      attemptId: 'attempt-1',
      status: 'click_dispatched',
      executionWorld: 'MAIN'
    });
    expect(attrs['data-qipage-gemini-submit']).toBeUndefined();
    // 同一个 attempt 即使属性被再次写入，也不得再点击。
    documentStub.documentElement.setAttribute('data-qipage-gemini-submit', 'attempt-1');
    (window as unknown as { __qipageActivityBridge: { pulse: () => void } }).__qipageActivityBridge.pulse();
    expect(events).toEqual(['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']);
  });

  it('observes repeated StreamGenerate fetch lifecycles without changing promises or reading bodies', async () => {
    const attrs: Record<string, string> = {};
    const control = {
      disabled: false,
      hasAttribute: () => false,
      getAttribute: () => null,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 20, height: 20 }),
      dispatchEvent: () => true
    };
    const documentStub = {
      hidden: true,
      visibilityState: 'hidden',
      hasFocus: () => false,
      documentElement: {
        getAttribute: (name: string) => attrs[name] ?? null,
        setAttribute: (name: string, value: string) => { attrs[name] = value; },
        removeAttribute: (name: string) => { delete attrs[name]; }
      },
      querySelector: (selector: string) => selector.includes('send-button') ? control : null,
      querySelectorAll: () => [],
      dispatchEvent: () => true
    };
    const responses = [{ marker: 1, status: 200 }, { marker: 2, status: 503 }];
    const promises = responses.map(value => Promise.resolve(value));
    const abortError = Object.assign(new Error('cancelled'), { name: 'AbortError' });
    const abortedPromise = Promise.reject(abortError);
    abortedPromise.catch(() => undefined);
    const rejectedPromise = Promise.reject(Object.assign(new Error('network failed'), { name: 'TypeError' }));
    rejectedPromise.catch(() => undefined);
    const nativeFetch = vi.fn()
      .mockReturnValueOnce(promises[0])
      .mockReturnValueOnce(promises[1])
      .mockReturnValueOnce(abortedPromise)
      .mockReturnValueOnce(rejectedPromise);
    const listeners: Record<string, Array<() => void>> = {};
    const win = {
      fetch: nativeFetch,
      dispatchEvent: vi.fn(),
      addEventListener(type: string, listener: () => void) { (listeners[type] ||= []).push(listener); },
      removeEventListener(type: string, listener: () => void) {
        listeners[type] = (listeners[type] || []).filter(entry => entry !== listener);
      },
      emit(type: string) { for (const listener of listeners[type] || []) listener(); }
    };
    vi.stubGlobal('document', documentStub);
    vi.stubGlobal('window', win);
    vi.stubGlobal('location', {
      href: 'https://gemini.google.com/app', hash: '#qipage-activity=test',
      pathname: '/app', search: '', hostname: 'gemini.google.com'
    });
    vi.stubGlobal('history', { state: null, replaceState: vi.fn() });
    vi.stubGlobal('MouseEvent', class { type: string; constructor(t: string) { this.type = t; } });
    vi.stubGlobal('PointerEvent', class { type: string; constructor(t: string) { this.type = t; } });

    new Function(bridgeSource)();
    documentStub.documentElement.setAttribute('data-qipage-gemini-task', 'task-network');
    const taskCreatedAt = Date.now() - 500;
    documentStub.documentElement.setAttribute('data-qipage-gemini-started-at', String(taskCreatedAt));
    documentStub.documentElement.setAttribute('data-qipage-gemini-submit', 'attempt-network');
    (win as typeof win & { __qipageActivityBridge: { pulse: () => void; restore: () => void } })
      .__qipageActivityBridge.pulse();

    win.emit('error');
    win.emit('unhandledrejection');

    const path = '/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate';
    const first = window.fetch(path);
    const second = window.fetch(path);
    const controller = new AbortController();
    controller.abort();
    const aborted = window.fetch(path, { signal: controller.signal });
    const rejected = window.fetch(path);
    expect(first).toBe(promises[0]);
    expect(second).toBe(promises[1]);
    expect(aborted).toBe(abortedPromise);
    expect(rejected).toBe(rejectedPromise);
    await Promise.all([first, second]);
    await aborted.catch(() => undefined);
    await rejected.catch(() => undefined);
    await Promise.resolve();
    const summary = JSON.parse(attrs['data-qipage-gemini-network']);
    expect(summary).toMatchObject({
      coverage: 'main_fetch_xhr',
      fetchCalls: 4,
      streamGenerateStarted: 4,
      fetchHeadersReceived: 2,
      xhrCalls: 0,
      rejected: 1,
      aborted: 1,
      mainErrors: 2,
      streamFetchStarted: 4,
      streamXhrStarted: 0,
      streamFetchHeadersReceived: 2,
      streamFetchRejected: 1,
      streamFetchAborted: 1,
      streamFetchFailureCategories: ['AbortError', 'TypeError'],
      streamFetchSignalAbortedAtStart: 1,
      streamFetchSignalAbortedAtFailure: 1,
      streamFetchResponseStatusCategories: ['2xx', '5xx'],
      mainErrorCategories: ['script_error', 'unhandledrejection'],
      limitations: ['cached_function', 'worker', 'other_transport']
    });
    // 生命周期诊断只记录原生事件摘要，不改变页面状态或请求语义。
    win.emit('visibilitychange');
    const lifecycleSummary = JSON.parse(attrs['data-qipage-gemini-network']);
    expect(lifecycleSummary.lifecycleEvents.map((event: { type: string }) => event.type))
      .toEqual(['observation_started', 'visibilitychange']);
    expect(summary.coverageStartedAtMs).toBeGreaterThanOrEqual(500);
    expect(summary.coverageStartedAtMs).toBeLessThan(600_000);
    expect(summary.coverageEndedAtMs).toBeLessThan(600_000);
    expect(summary.actualWindowMs).toBeLessThan(1000);

    const bridge = (win as typeof win & { __qipageActivityBridge: { restore: () => void } }).__qipageActivityBridge;
    bridge.restore();
    expect(window.fetch).toBe(nativeFetch);
  });

  it('classifies StreamGenerate XHR completion and timeout without reading response bodies', () => {
    const attrs: Record<string, string> = {};
    const documentStub = {
      hidden: true, visibilityState: 'hidden', hasFocus: () => false,
      documentElement: {
        getAttribute: (name: string) => attrs[name] ?? null,
        setAttribute: (name: string, value: string) => { attrs[name] = value; },
        removeAttribute: (name: string) => { delete attrs[name]; }
      },
      querySelector: () => null, querySelectorAll: () => [], dispatchEvent: () => true
    };
    class FakeXhr {
      status = 0;
      listeners: Record<string, Array<() => void>> = {};
      open(..._args: unknown[]) { /* native contract stub */ }
      send(..._args: unknown[]) { /* native contract stub */ }
      addEventListener(type: string, listener: () => void) { (this.listeners[type] ||= []).push(listener); }
      emit(type: string) { for (const listener of this.listeners[type] || []) listener(); }
    }
    const listeners: Record<string, Array<(event?: unknown) => void>> = {};
    const win = {
      fetch: vi.fn(() => Promise.resolve({ status: 200 })), dispatchEvent: vi.fn(),
      addEventListener(type: string, listener: (event?: unknown) => void) { (listeners[type] ||= []).push(listener); },
      removeEventListener(type: string, listener: (event?: unknown) => void) {
        listeners[type] = (listeners[type] || []).filter(entry => entry !== listener);
      }
    };
    vi.stubGlobal('document', documentStub);
    vi.stubGlobal('window', win);
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    vi.stubGlobal('location', {
      href: 'https://gemini.google.com/app', hash: '#qipage-activity=test',
      pathname: '/app', search: '', hostname: 'gemini.google.com'
    });
    vi.stubGlobal('history', { state: null, replaceState: vi.fn() });

    new Function(bridgeSource)();
    documentStub.documentElement.setAttribute('data-qipage-gemini-task', 'task-xhr');
    documentStub.documentElement.setAttribute('data-qipage-gemini-started-at', String(Date.now() - 100));
    documentStub.documentElement.setAttribute('data-qipage-gemini-submit', 'attempt-xhr');
    (win as typeof win & { __qipageActivityBridge: { pulse: () => void; restore: () => void } })
      .__qipageActivityBridge.pulse();

    const path = '/BardChatUi/data/assistant.lamda.BardFrontendService/StreamGenerate';
    const loaded = new XMLHttpRequest() as unknown as FakeXhr;
    loaded.open('POST', path);
    loaded.send();
    loaded.status = 200;
    loaded.emit('load');
    loaded.emit('loadend');
    const timedOut = new XMLHttpRequest() as unknown as FakeXhr;
    timedOut.open('POST', path);
    timedOut.send();
    timedOut.emit('timeout');
    timedOut.emit('loadend');

    const summary = JSON.parse(attrs['data-qipage-gemini-network']);
    expect(summary).toMatchObject({
      streamGenerateStarted: 2,
      streamFetchStarted: 0,
      streamXhrStarted: 2,
      streamXhrLoaded: 1,
      streamXhrTimedOut: 1,
      streamXhrErrored: 0,
      streamXhrAborted: 0,
      streamXhrStatusCategories: ['2xx', 'other'],
      xhrCompleted: 2
    });
    (win as typeof win & { __qipageActivityBridge: { restore: () => void } }).__qipageActivityBridge.restore();
  });

  it('MAIN world records whether the page consumed the Gemini Enter', () => {
    const editor = {
      focus: vi.fn(),
      // Returning false models the page calling preventDefault on the key.
      dispatchEvent: () => false
    };
    const attrs: Record<string, string> = {};
    const documentStub = {
      hidden: true,
      visibilityState: 'hidden',
      hasFocus: () => false,
      documentElement: {
        getAttribute: (name: string) => attrs[name] ?? null,
        setAttribute: (name: string, value: string) => { attrs[name] = value; },
        removeAttribute: (name: string) => { delete attrs[name]; }
      },
      querySelector: (selector: string) => selector.includes('ql-editor') ? editor : null,
      querySelectorAll: () => [],
      dispatchEvent: () => true
    };
    vi.stubGlobal('document', documentStub);
    vi.stubGlobal('window', { dispatchEvent: vi.fn() });
    vi.stubGlobal('location', { hash: '#qipage-activity=test', pathname: '/app', search: '', hostname: 'gemini.google.com' });
    vi.stubGlobal('history', { state: null, replaceState: vi.fn() });
    vi.stubGlobal('KeyboardEvent', class {
      key: string;
      constructor(_type: string, init: { key?: string } = {}) { this.key = init.key ?? ''; }
    });

    new Function(bridgeSource)();
    documentStub.documentElement.setAttribute('data-qipage-gemini-enter', '1');
    (window as unknown as { __qipageActivityBridge: { pulse: () => void } }).__qipageActivityBridge.pulse();
    expect(attrs['data-qipage-gemini-enter-handled']).toBe('1');
  });

});
