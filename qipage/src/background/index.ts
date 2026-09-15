import { isAIServiceUrl } from '../utils/ai-origin';
import { claimInputRecovery, createSessionTask, getSessionTaskByTab, removeSessionTask, cleanupExpiredTasks, updateSessionTaskStatus } from '../storage/session-tasks';
import { injectAIAdapter } from '../adapters/runner';
import { installResultCollector, pulseResultCollector, refillResultCollector, stopResultCollector } from '../adapters/result-collector';
import { armPageActivityBridge, pulsePageActivityBridge, readPageActivityDiagnostics, stopPageActivityBridge } from '../adapters/page-activity';
import {
  cleanupExpiredResultBatches,
  createResultBatch,
  deleteResultBatch,
  findLatestResultBatch,
  findResultBatchByTab,
  getResultBatch,
  updateResultItem
} from '../storage/result-batches';
import type {
  AISearchTask,
  AIService,
  DeliveryProbe,
  MultiSearchBatch,
  NativeVisibility,
  ResultDiagnostic,
  ResultStatus,
  SearchEngine,
  SearchResultLink,
  SubmissionEvidence
} from '../types';
import { hasResultPermission } from '../utils/result-permissions';

const SERVICE_URLS: Record<AIService, string> = {
  chatgpt: 'https://chatgpt.com/',
  grok: 'https://grok.com/',
  gemini: 'https://gemini.google.com/app',
  deepseek: 'https://chat.deepseek.com/'
};

const ACTIVITY_SCRIPT_MATCHES: Record<AIService, string[]> = {
  chatgpt: ['https://chatgpt.com/*'],
  grok: ['https://grok.com/*'],
  gemini: ['https://gemini.google.com/*'],
  deepseek: ['https://chat.deepseek.com/*']
};

function pageActivityUrl(url: string, token: string): string {
  const target = new URL(url);
  const fragment = new URLSearchParams(target.hash.slice(1));
  fragment.set('qipage-activity', token);
  target.hash = fragment.toString();
  return target.toString();
}

/**
 * Register a MAIN-world document_start bridge before navigating a background AI tab.
 * Runtime injection at `complete` is too late for sites that decide whether to mount
 * their composer during application bootstrap. The packaged script is marker-gated,
 * so unrelated tabs on the same service are untouched.
 */
async function ensureEarlyPageActivity(service: AIService): Promise<boolean> {
  const id = `qipage-activity-${service}`;
  try {
    const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [id] });
    const registration: chrome.scripting.RegisteredContentScript = {
      id,
      matches: ACTIVITY_SCRIPT_MATCHES[service],
      js: ['page-activity-main.js'],
      runAt: 'document_start',
      world: 'MAIN',
      persistAcrossSessions: false
    };
    if (existing.length) await chrome.scripting.updateContentScripts([registration]);
    else await chrome.scripting.registerContentScripts([registration]);
    return true;
  } catch (error) {
    console.warn('[qipage] 注册页面早期活跃桥接失败:', service, String(error));
    return false;
  }
}

const PUMP_TERMINAL_STATUSES = new Set<ResultStatus>([
  'complete', 'failed', 'closed', 'need_login', 'need_permission'
]);

function adapterDiagnostics(result: {
  status?: string;
  inputWaitMs?: number;
  inputMs?: number;
  dispatchMs?: number;
  sendMs?: number;
  nativeVisibility?: NativeVisibility;
  schedulingDelayMs?: number;
  delivery?: DeliveryProbe;
  inputReadyAtMs?: number;
  inputFilledAtMs?: number;
  dispatchAtMs?: number;
  acceptedAtMs?: number;
  userMessageLength?: number;
  submissionEvidence?: SubmissionEvidence;
} | undefined): ResultDiagnostic[] | undefined {
  if (!result) return undefined;
  const diagnostics: ResultDiagnostic[] = [];
  if (typeof result.inputWaitMs === 'number') diagnostics.push({
    stage: 'waiting_input', ms: result.inputWaitMs,
    ...(typeof result.inputReadyAtMs === 'number' ? { atMs: result.inputReadyAtMs, durationMs: result.inputWaitMs } : {})
  });
  if (typeof result.inputMs === 'number') diagnostics.push({
    stage: 'input_filled', ms: result.inputMs,
    ...(typeof result.inputFilledAtMs === 'number' ? { atMs: result.inputFilledAtMs, durationMs: result.inputMs } : {})
  });
  if (typeof result.dispatchMs === 'number') diagnostics.push({
    stage: 'submission_dispatched',
    ms: result.dispatchMs,
    nativeVisibility: result.nativeVisibility ?? 'unknown',
    schedulingDelayMs: result.schedulingDelayMs ?? 0
    ,...(typeof result.dispatchAtMs === 'number' ? { atMs: result.dispatchAtMs, durationMs: result.dispatchMs } : {})
  });
  const receipt = result.delivery?.bridgeReceipt;
  if (receipt) {
    diagnostics.push({
      stage: 'bridge_received',
      ms: receipt.receivedAtMs,
      atMs: receipt.receivedAtMs,
      durationMs: 0,
      ...(result.nativeVisibility ? { nativeVisibility: result.nativeVisibility } : {})
    });
    if (receipt.status === 'click_dispatched') diagnostics.push({
      stage: 'click_dispatched',
      ms: receipt.completedAtMs,
      atMs: receipt.completedAtMs,
      durationMs: Math.max(0, receipt.completedAtMs - receipt.receivedAtMs),
      ...(result.nativeVisibility ? { nativeVisibility: result.nativeVisibility } : {})
    });
  }
  const network = result.delivery?.networkObservation;
  if (network?.streamGenerateStarted) diagnostics.push({
    stage: 'network_started',
    ms: network.coverageStartedAtMs,
    atMs: network.coverageStartedAtMs,
    durationMs: network.actualWindowMs,
    ...(result.nativeVisibility ? { nativeVisibility: result.nativeVisibility } : {})
  });
  if (result.submissionEvidence === 'new_user_message') diagnostics.push({
    stage: 'user_message_detected',
    ms: result.acceptedAtMs ?? result.sendMs ?? 0,
    ...(typeof result.acceptedAtMs === 'number' ? { atMs: result.acceptedAtMs, durationMs: 0 } : {}),
    ...(typeof result.userMessageLength === 'number' ? { resultLength: result.userMessageLength } : {}),
    ...(result.nativeVisibility ? { nativeVisibility: result.nativeVisibility } : {})
  });
  if (typeof result.sendMs === 'number') diagnostics.push({
    stage: result.status === 'submitted_unconfirmed'
      ? 'submitted_unconfirmed'
      : result.status === 'submitted' || result.status === 'already_submitted'
        ? 'submitted'
        : 'failed',
    ms: result.sendMs,
    ...(result.nativeVisibility ? { nativeVisibility: result.nativeVisibility } : {}),
    ...(typeof result.schedulingDelayMs === 'number' ? { schedulingDelayMs: result.schedulingDelayMs } : {}),
    ...(result.delivery ? { delivery: result.delivery } : {})
    ,...(typeof result.acceptedAtMs === 'number' ? { atMs: result.acceptedAtMs, durationMs: result.sendMs } : {})
  });
  return diagnostics.length ? diagnostics : undefined;
}

async function keepPageActive(tabId: number): Promise<boolean> {
  const supportsRequiredGeminiDiagnostics = (result: {
    success?: boolean;
    version?: number;
    build?: string;
    capabilities?: string[];
  } | undefined): boolean => result?.success === true && result.version === 9 && result.build === 'gemini-activation-diagnostics-v1' &&
    result.capabilities?.includes('gemini-submit-receipt') === true &&
    result.capabilities.includes('gemini-network-observer') &&
    result.capabilities.includes('gemini-lifecycle-observer');
  try {
    let results = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      injectImmediately: true,
      func: pulsePageActivityBridge
    });
    if (supportsRequiredGeminiDiagnostics(results?.[0]?.result)) return true;

    await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      injectImmediately: true,
      func: armPageActivityBridge
    });
    await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      injectImmediately: true,
      files: ['page-activity-main.js']
    });
    results = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      injectImmediately: true,
      func: pulsePageActivityBridge
    });
    return supportsRequiredGeminiDiagnostics(results?.[0]?.result);
  } catch {
    return false;
  }
}

async function restorePageActivity(tabId: number): Promise<void> {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      injectImmediately: true,
      func: stopPageActivityBridge
    });
  } catch {
    // Closed, navigating, or already restored pages need no further cleanup.
  }
}

/**
 * The visible result workspace drives each pulse. A MV3 service worker may be suspended
 * between events, so keeping the cadence in this file with setTimeout is not reliable.
 * One message wakes the worker and reads every unfinished result tab concurrently without
 * activating or focusing any of them.
 */
async function pulseResultBatch(batchId: string): Promise<{ success: boolean; pulsed: number; failed: number }> {
  let batch = await getResultBatch(batchId);
  if (!batch) return { success: false, pulsed: 0, failed: 0 };

  const gemini = batch.items.gemini;
  if (gemini.status === 'waiting' && gemini.submissionDispatchedAt &&
    Date.now() - gemini.submissionDispatchedAt >= 30_000) {
    const lastVisibility = [...(gemini.diagnostics ?? [])].reverse()
      .find(item => item.nativeVisibility)?.nativeVisibility;
    const updated = await updateResultItem(batchId, 'gemini', {
      status: 'submitted_unconfirmed',
      error: '尚未确认发送，打开 Gemini 继续',
      errorCode: 'submission_unconfirmed',
      diagnostics: [{
        stage: 'submitted_unconfirmed',
        ms: Date.now() - gemini.submissionDispatchedAt,
        atMs: Math.max(0, Date.now() - batch.createdAt),
        durationMs: 0,
        ...(lastVisibility ? { nativeVisibility: lastVisibility } : {}),
        resultLength: gemini.plainText?.length ?? gemini.content.length
      }]
    });
    if (updated) {
      batch = updated;
      broadcastBatch(updated);
      if (gemini.tabId !== undefined) await updateSessionTaskStatus(gemini.tabId, 'submitted_unconfirmed');
    }
  }

  const currentGemini = batch.items.gemini;
  if (currentGemini.status === 'submitted_unconfirmed' && currentGemini.tabId !== undefined) {
    const task = await getSessionTaskByTab(currentGemini.tabId);
    const taskStillValid = task?.batchId === batchId && task.service === 'gemini' &&
      task.status === 'submitted_unconfirmed';
    if (!taskStillValid) {
      const updated = await updateResultItem(batchId, 'gemini', {
        status: 'failed',
        error: '尚未确认发送，打开 Gemini 继续',
        errorCode: 'submission_unconfirmed_timeout',
        diagnostics: [{
          stage: 'failed',
          ms: currentGemini.submissionDispatchedAt
            ? Date.now() - currentGemini.submissionDispatchedAt
            : 10 * 60 * 1000,
          atMs: Math.max(0, Date.now() - batch.createdAt),
          durationMs: 0,
          resultLength: currentGemini.plainText?.length ?? currentGemini.content.length
        }]
      });
      if (updated) {
        batch = updated;
        broadcastBatch(updated);
      }
      await restorePageActivity(currentGemini.tabId);
      try {
        await chrome.scripting.executeScript({ target: { tabId: currentGemini.tabId }, func: stopResultCollector });
      } catch {
        // A closed or navigating page already stopped the collector with its document.
      }
    }
  }

  const targets = Object.values(batch.items).filter(item =>
    item.tabId !== undefined && (!PUMP_TERMINAL_STATUSES.has(item.status) ||
      (item.status === 'failed' && item.errorCode === 'send_failed'))
  );
  const outcomes = await Promise.all(targets.map(item => pulseResultItem(batchId, batch.query, item)));

  const pulsed = outcomes.filter(Boolean).length;
  return { success: targets.length === 0 || pulsed > 0, pulsed, failed: outcomes.length - pulsed };
}

const pulseItemInFlight = new Map<number, Promise<boolean>>();
const submitTaskInFlight = new Map<number, Promise<{ success: boolean; status: string }>>();
const submissionDispatchClaims = new Set<string>();
const PULSE_ITEM_TIMEOUT_MS = 2500;

async function pulseResultItem(
  batchId: string,
  query: string,
  item: MultiSearchBatch['items'][SearchEngine]
): Promise<boolean> {
  const tabId = item.tabId;
  if (tabId === undefined || pulseItemInFlight.has(tabId)) return false;
  const operation = (async () => {
    const tabId = item.tabId!;
    try {
      // Drive pending site frames from the visible workspace, even when the
      // target page's native frames AND fallback timers have been throttled.
      if (item.engine !== 'google') await keepPageActive(tabId);
      if (item.engine === 'gemini' && (item.status === 'waiting' || item.status === 'submitted_unconfirmed')) {
        const task = await getSessionTaskByTab(tabId);
        if (task?.taskId && task.submissionAttemptId) {
          const snapshots = await chrome.scripting.executeScript({
            target: { tabId },
            injectImmediately: true,
            func: readPageActivityDiagnostics,
            args: [task.taskId, task.submissionAttemptId, task.createdAt]
          });
          const snapshot = snapshots?.[0]?.result as Pick<DeliveryProbe, 'bridgeReceipt' | 'networkObservation' | 'mainRafCallbacks'> | undefined;
          if (snapshot && (snapshot.bridgeReceipt || snapshot.networkObservation)) {
            const previousDelivery = [...(item.diagnostics ?? [])].reverse().find(entry => entry.delivery)?.delivery;
            const fingerprint = (value: typeof snapshot | undefined) => JSON.stringify({
              receipt: value?.bridgeReceipt?.status,
              target: value?.bridgeReceipt?.targetKind,
              lifecycleWake: value?.bridgeReceipt?.lifecycleWakeStatus,
              lifecycleListeners: value?.bridgeReceipt?.lifecycleListenerCount,
              fetch: value?.networkObservation?.fetchCalls,
              xhr: value?.networkObservation?.xhrCalls,
              stream: value?.networkObservation?.streamGenerateStarted,
              streamFetch: value?.networkObservation?.streamFetchStarted,
              streamXhr: value?.networkObservation?.streamXhrStarted,
              streamFetchHeaders: value?.networkObservation?.streamFetchHeadersReceived,
              streamFetchRejected: value?.networkObservation?.streamFetchRejected,
              streamFetchAborted: value?.networkObservation?.streamFetchAborted,
              streamFetchFailures: value?.networkObservation?.streamFetchFailureCategories,
              streamFetchSignalAtStart: value?.networkObservation?.streamFetchSignalAbortedAtStart,
              streamFetchSignalAtFailure: value?.networkObservation?.streamFetchSignalAbortedAtFailure,
              streamFetchStatuses: value?.networkObservation?.streamFetchResponseStatusCategories,
              streamXhrLoaded: value?.networkObservation?.streamXhrLoaded,
              streamXhrErrored: value?.networkObservation?.streamXhrErrored,
              streamXhrAborted: value?.networkObservation?.streamXhrAborted,
              streamXhrTimedOut: value?.networkObservation?.streamXhrTimedOut,
              streamXhrStatuses: value?.networkObservation?.streamXhrStatusCategories,
              rpc: value?.networkObservation?.bardRpcStarted,
              headers: value?.networkObservation?.fetchHeadersReceived,
              complete: value?.networkObservation?.xhrCompleted,
              rejected: value?.networkObservation?.rejected,
              aborted: value?.networkObservation?.aborted,
              mainErrors: value?.networkObservation?.mainErrors,
              mainErrorCategories: value?.networkObservation?.mainErrorCategories,
              onlineAtCoverageStart: value?.networkObservation?.onlineAtCoverageStart,
              lifecycleEvents: value?.networkObservation?.lifecycleEvents,
              truncated: value?.networkObservation?.truncated
            });
            if (fingerprint(snapshot) !== fingerprint(previousDelivery)) {
              const previousSubmission = item.diagnostics?.find(entry =>
                entry.stage === 'submission_dispatched' || entry.stage === 'submitted_unconfirmed');
              const updated = await updateResultItem(batchId, 'gemini', {
                diagnostics: [{
                  stage: item.status === 'submitted_unconfirmed' ? 'submitted_unconfirmed' : 'submission_dispatched',
                  ms: Math.max(0, Date.now() - task.createdAt),
                  atMs: Math.max(0, Date.now() - task.createdAt),
                  durationMs: 0,
                  ...(previousSubmission?.nativeVisibility
                    ? { nativeVisibility: previousSubmission.nativeVisibility }
                    : {}),
                  ...(previousSubmission?.schedulingDelayMs !== undefined
                    ? { schedulingDelayMs: previousSubmission.schedulingDelayMs }
                    : {}),
                  delivery: {
                    ...(previousDelivery ?? {
                      windowMs: 0, rafFrames: 0, timerTurns: 0, idleCallbacks: 0, idleDeadlineMs: 0,
                      postTaskCallbacks: 0, postTaskDelayMs: 0, messageTurns: 0, intersectionCallbacks: 0,
                      transitionEvents: 0, animationEvents: 0, completedResourceEntries: 0, completedRpcEntries: 0,
                      errorBeacons: 0, pageErrors: 0, errorSignatures: [], enterHandledByPage: null,
                      editorRetainedInput: false, stalledFiniteAnimations: 0, editorFocused: false,
                      selectionInEditor: false, sendControlMounted: false, sendControlEnabled: false,
                      enterDefaultPrevented: null, userActivationActive: false, documentHasFocus: false
                    }),
                    ...snapshot
                  }
                }]
              });
              if (updated) {
                item = updated.items.gemini;
                broadcastBatch(updated);
              }
            }
          }
        }
      }
      const results = await chrome.scripting.executeScript({
        target: { tabId },
        injectImmediately: true,
        func: pulseResultCollector,
        args: [batchId]
      });
      if (!results?.[0]?.result?.success) {
        // Navigation/reload destroys the old isolated world. Reinstall without turning a
        // transient loading state into a visible failure; the next pulse reads the new DOM.
        if (item.engine !== 'google') await keepPageActive(tabId);
        await installCollector(tabId, batchId, item.engine, '', false, query);
      }
      return true;
    } catch {
      // Loading, discarded, or temporarily unavailable tabs are retried by the next pulse.
      return false;
    }
  })();
  pulseItemInFlight.set(tabId, operation);
  void operation.finally(() => {
    if (pulseItemInFlight.get(tabId) === operation) pulseItemInFlight.delete(tabId);
  });
  return Promise.race([
    operation,
    new Promise<boolean>(resolve => setTimeout(() => resolve(false), PULSE_ITEM_TIMEOUT_MS))
  ]);
}

// 启动时清理过期任务
chrome.runtime.onInstalled?.addListener(() => {
  cleanupExpiredTasks();
  cleanupExpiredResultBatches();
});

chrome.runtime.onStartup?.addListener(() => {
  cleanupExpiredTasks();
  cleanupExpiredResultBatches();
});

// 监听前台消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'START_AI_QUERY') {
    handleStartAIQuery(message.service, message.query, sender.tab?.id)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ success: false, error: String(err) }));
    return true; // 异步响应
  }
  if (message.type === 'START_MULTI_AI_QUERY') {
    handleStartMultiAIQuery(message.query, message.selectedEngine, message.authorizedEngines ?? [], sender.tab?.id)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ success: false, error: String(err) }));
    return true; // 异步响应
  }
  if (message.type === 'AI_SUBMISSION_DISPATCHED') {
    handleSubmissionDispatched(message, sender.tab?.id)
      .then(success => sendResponse({ success }))
      .catch(err => sendResponse({ success: false, error: String(err) }));
    return true;
  }
  if (message.type === 'RESULT_COLLECTOR_UPDATE') {
    handleCollectorUpdate(message, sender.tab?.id)
      .then(() => sendResponse({ success: true }))
      .catch(err => sendResponse({ success: false, error: String(err) }));
    return true;
  }
  if (message.type === 'GET_LATEST_RESULT_BATCH') {
    // 只返回当前启页自身创建的批次；新开启页不会恢复其他标签页的结果。
    findLatestResultBatch(message.sourceTabId ?? sender.tab?.id)
      .then(batch => sendResponse({ success: true, batch }))
      .catch(err => sendResponse({ success: false, error: String(err) }));
    return true;
  }
  if (message.type === 'CLEAR_RESULT_BATCH') {
    clearResultBatch(message.batchId, sender.tab?.id)
      .then(success => sendResponse({ success }))
      .catch(err => sendResponse({ success: false, error: String(err) }));
    return true;
  }
  if (message.type === 'ACTIVATE_RESULT_TAB') {
    activateResultTab(message.batchId, message.engine)
      .then(success => sendResponse({ success }))
      .catch(err => sendResponse({ success: false, error: String(err) }));
    return true;
  }
  if (message.type === 'RE_COLLECT_RESULT') {
    handleReCollect(message.batchId, message.engine)
      .then(res => sendResponse(res))
      .catch(err => sendResponse({ success: false, error: String(err) }));
    return true;
  }
  if (message.type === 'RE_COLLECT_BATCH') {
    handleReCollectBatch(message.batchId)
      .then(res => sendResponse(res))
      .catch(err => sendResponse({ success: false, error: String(err) }));
    return true;
  }
  if (message.type === 'PULSE_RESULT_BATCH') {
    pulseResultBatch(message.batchId)
      .then(res => sendResponse(res))
      .catch(err => sendResponse({ success: false, pulsed: 0, failed: 0, error: String(err) }));
    return true;
  }
  if (message.type === 'RESULT_WORKSPACE_RENDERED') {
    handleWorkspaceRendered(message, sender.tab?.id)
      .then(() => sendResponse({ success: true }))
      .catch(err => sendResponse({ success: false, error: String(err) }));
    return true;
  }
});

async function handleWorkspaceRendered(
  message: { batchId: string; engine: SearchEngine; resultLength: number },
  senderTabId?: number
): Promise<void> {
  const batch = await getResultBatch(message.batchId);
  if (!batch || (batch.sourceTabId !== undefined && senderTabId !== batch.sourceTabId)) return;
  await updateResultItem(message.batchId, message.engine, {
    diagnostics: [{
      stage: 'workspace_rendered',
      ms: Math.max(0, Date.now() - batch.createdAt),
      atMs: Math.max(0, Date.now() - batch.createdAt),
      durationMs: 0,
      resultLength: Math.max(0, Math.min(200_000, Math.round(message.resultLength)))
    }]
  });
}

async function handleSubmissionDispatched(
  message: {
    taskId: string;
    service: AIService;
    submissionAttemptId: string;
    dispatchMs: number;
    nativeVisibility: NativeVisibility;
    schedulingDelayMs: number;
  },
  senderTabId?: number
): Promise<boolean> {
  if (senderTabId === undefined) return false;
  const task = await getSessionTaskByTab(senderTabId);
  const expectedAttemptId = task?.submissionAttemptId ?? `${message.taskId}-legacy`;
  if (!task || task.taskId !== message.taskId || task.service !== message.service ||
    message.submissionAttemptId !== expectedAttemptId) return false;
  if (task.status !== 'pending' && task.status !== 'submitting') return false;
  if (submissionDispatchClaims.has(task.taskId)) return false;
  submissionDispatchClaims.add(task.taskId);
  if (task.batchId) {
    const current = await getResultBatch(task.batchId);
    const item = current?.items[task.service];
    if (!current || item?.tabId !== senderTabId) {
      submissionDispatchClaims.delete(task.taskId);
      return false;
    }
  }
  await updateSessionTaskStatus(senderTabId, 'dispatched');
  if (!task.batchId) return true;
  const current = await getResultBatch(task.batchId);
  const item = current?.items[task.service];
  if (!current || item?.tabId !== senderTabId) return false;
  const updated = await updateResultItem(task.batchId, task.service, {
    submissionDispatchedAt: item.submissionDispatchedAt ?? Date.now(),
    diagnostics: [{
      stage: 'submission_dispatched',
      ms: message.dispatchMs,
      atMs: Math.max(0, Date.now() - task.createdAt),
      durationMs: message.dispatchMs,
      nativeVisibility: message.nativeVisibility,
      schedulingDelayMs: message.schedulingDelayMs,
      resultLength: item.plainText?.length ?? item.content.length
    }]
  });
  if (updated) broadcastBatch(updated);
  return Boolean(updated);
}

async function handleStartAIQuery(
  service: AIService,
  query: string,
  senderTabId?: number
): Promise<{ success: boolean; taskId?: string }> {
  const targetUrl = SERVICE_URLS[service];
  if (!targetUrl) {
    throw new Error(`未配置服务地址: ${service}`);
  }

  let baseTab: chrome.tabs.Tab | undefined;
  if (senderTabId !== undefined) {
    try {
      baseTab = await chrome.tabs.get(senderTabId);
    } catch {
      // 忽略
    }
  }
  if (!baseTab) {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    baseTab = tabs[0];
  }

  const createProps: chrome.tabs.CreateProperties = {
    url: 'about:blank',
    active: true
  };
  if (baseTab) {
    createProps.windowId = baseTab.windowId;
    createProps.index = (baseTab.index ?? 0) + 1;
  }

  // 1. 创建空白新标签页，保留当前启页
  const newTab = await chrome.tabs.create(createProps);
  if (!newTab.id) {
    throw new Error('创建新标签页失败');
  }

  // 2. 绑定任务到新标签页
  const task = await createSessionTask(service, query, newTab.id);

  // 3. 导航到目标 URL，彻底解决页面加载早于任务保存的竞态
  try {
    await ensureEarlyPageActivity(service);
    await chrome.tabs.update(newTab.id, {
      url: pageActivityUrl(targetUrl, task.taskId),
      autoDiscardable: false
    });
  } catch (err) {
    // 导航失败：清理任务并报告，交由前端打开首页兜底。
    await removeSessionTask(newTab.id);
    throw new Error(`导航到 ${service} 失败: ${String(err)}`);
  }

  return { success: true, taskId: task.taskId };
}

async function handleStartMultiAIQuery(
  query: string,
  _selectedEngine: SearchEngine,
  authorizedEngines: SearchEngine[] = [],
  senderTabId?: number
): Promise<{
  success: boolean;
  batchId: string;
  results: Record<string, { opened: boolean; taskCreated: boolean; error?: string }>;
}> {
  let baseTab: chrome.tabs.Tab | undefined;
  if (senderTabId !== undefined) {
    try {
      baseTab = await chrome.tabs.get(senderTabId);
    } catch {
      // 忽略异常，降级到 query
    }
  }
  if (!baseTab) {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    baseTab = tabs[0];
  }

  const windowId = baseTab?.windowId;
  const startIndex = (baseTab?.index ?? 0) + 1;
  const previousBatch = await findLatestResultBatch(senderTabId);
  if (previousBatch) await stopBatchCollectors(previousBatch);
  const batch = await createResultBatch(query, senderTabId);

  // 顺序固定为：Google、ChatGPT、Grok、Gemini、DeepSeek
  const engines: SearchEngine[] = ['google', 'chatgpt', 'grok', 'gemini', 'deepseek'];
  const results: Record<string, { opened: boolean; taskCreated: boolean; error?: string }> = {};

  for (let i = 0; i < engines.length; i++) {
    const engine = engines[i];
    const targetIndex = startIndex + i;
    results[engine] = { opened: false, taskCreated: false };

    try {
      if (engine === 'google') {
        const googleUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
        const canCollect = authorizedEngines.includes('google') || await hasResultPermission('google');
        const tab = await chrome.tabs.create({
          windowId,
          index: targetIndex,
          url: canCollect ? 'about:blank' : googleUrl,
          active: false
        });
        if (tab.id !== undefined) {
          results.google.opened = true;
          await updateResultItem(batch.batchId, 'google', {
            tabId: tab.id,
            status: canCollect ? 'waiting' : 'need_permission',
            ...(canCollect ? {} : { error: '需要 Google 网站访问权限才能读取结果' })
          });
          if (canCollect) await chrome.tabs.update(tab.id, { url: googleUrl, autoDiscardable: false });
        }
      } else {
        const service = engine as AIService;
        const targetUrl = SERVICE_URLS[service];
        const hasPerm = authorizedEngines.includes(service) || await hasResultPermission(service);

        // 先创建空白标签页 -> 存任务 -> 导航
        const tab = await chrome.tabs.create({
          windowId,
          index: targetIndex,
          url: hasPerm ? 'about:blank' : targetUrl,
          active: false
        });

        if (tab.id !== undefined) {
          results[service].opened = true;
          await updateResultItem(batch.batchId, service, {
            tabId: tab.id,
            status: hasPerm ? 'waiting' : 'need_permission',
            ...(hasPerm ? {} : { error: '需要网站访问权限才能自动发送并读取回答' })
          });
          if (hasPerm) {
            await createSessionTask(service, query, tab.id, { batchId: batch.batchId, sourceTabId: senderTabId });
            results[service].taskCreated = true;
            await ensureEarlyPageActivity(service);
            await chrome.tabs.update(tab.id, {
              url: pageActivityUrl(targetUrl, `${batch.batchId}-${service}`),
              autoDiscardable: false
            });
          }
        }
      }
    } catch (err) {
      console.error(`[qipage] 打开引擎 ${engine} 失败:`, err);
      results[engine].error = String(err);
      await updateResultItem(batch.batchId, engine, { status: 'failed', error: `打开页面失败：${String(err)}` });
      // 单项失败不阻断后续引擎继续打开
    }
  }

  // 结果标签页保持后台加载，用户留在启页查看统一结果工作区。
  const anyOpened = Object.values(results).some(r => r.opened);
  const latestBatch = await getResultBatch(batch.batchId);
  if (latestBatch) broadcastBatch(latestBatch);
  return { success: anyOpened, batchId: batch.batchId, results };
}

async function handleCollectorUpdate(
  message: {
    batchId: string;
    engine: SearchEngine;
    status: ResultStatus;
    content?: string;
    plainText?: string;
    links?: SearchResultLink[];
    error?: string;
    errorCode?: string;
    diagnostics?: ResultDiagnostic[];
  },
  senderTabId?: number
) {
  if (senderTabId === undefined) return;
  const batch = await getResultBatch(message.batchId);
  if (!batch || batch.items[message.engine]?.tabId !== senderTabId) return;
  const previous = batch.items[message.engine];
  const hasNoCollectedAnswer = !message.content && !message.plainText;
  const preserveUnconfirmed = previous.status === 'submitted_unconfirmed' && hasNoCollectedAnswer &&
    (message.status === 'waiting' || (message.status === 'failed' && message.errorCode === 'timeout'));
  const persistedStatus = preserveUnconfirmed ? 'submitted_unconfirmed' : message.status;
  let updated = await updateResultItem(message.batchId, message.engine, {
    status: persistedStatus,
    content: message.content,
    plainText: message.plainText,
    links: message.links,
    error: preserveUnconfirmed ? previous.error : message.error,
    errorCode: preserveUnconfirmed ? previous.errorCode : message.errorCode,
    diagnostics: preserveUnconfirmed ? undefined : message.diagnostics
  });
  if (updated && message.engine === 'gemini' &&
    (persistedStatus === 'streaming' || persistedStatus === 'complete')) {
    const task = await getSessionTaskByTab(senderTabId);
    if (task?.taskId && task.submissionAttemptId && task.batchId === message.batchId) {
      try {
        const snapshots = await chrome.scripting.executeScript({
          target: { tabId: senderTabId },
          injectImmediately: true,
          func: readPageActivityDiagnostics,
          args: [task.taskId, task.submissionAttemptId, task.createdAt]
        });
        const snapshot = snapshots?.[0]?.result as Pick<DeliveryProbe, 'bridgeReceipt' | 'networkObservation' | 'mainRafCallbacks'> | undefined;
        if (snapshot && (snapshot.bridgeReceipt || snapshot.networkObservation)) {
          const item = updated.items.gemini;
          const previousDiagnostic = [...(item.diagnostics ?? [])].reverse().find(entry => entry.delivery);
          const previousSubmission = item.diagnostics?.find(entry =>
            entry.stage === 'submission_dispatched' || entry.stage === 'submitted_unconfirmed');
          updated = await updateResultItem(message.batchId, 'gemini', {
            diagnostics: [{
              stage: 'submitted_unconfirmed',
              ms: Math.max(0, Date.now() - task.createdAt),
              atMs: Math.max(0, Date.now() - task.createdAt),
              durationMs: 0,
              ...(previousSubmission?.nativeVisibility
                ? { nativeVisibility: previousSubmission.nativeVisibility }
                : {}),
              ...(previousSubmission?.schedulingDelayMs !== undefined
                ? { schedulingDelayMs: previousSubmission.schedulingDelayMs }
                : {}),
              resultLength: message.plainText?.length ?? message.content?.length ?? 0,
              delivery: {
                ...(previousDiagnostic?.delivery ?? {
                  windowMs: 0, rafFrames: 0, timerTurns: 0, idleCallbacks: 0, idleDeadlineMs: 0,
                  postTaskCallbacks: 0, postTaskDelayMs: 0, messageTurns: 0, intersectionCallbacks: 0,
                  transitionEvents: 0, animationEvents: 0, completedResourceEntries: 0, completedRpcEntries: 0,
                  errorBeacons: 0, pageErrors: 0, errorSignatures: [], enterHandledByPage: null,
                  editorRetainedInput: false, stalledFiniteAnimations: 0, editorFocused: false,
                  selectionInEditor: false, sendControlMounted: false, sendControlEnabled: false,
                  enterDefaultPrevented: null, userActivationActive: false, documentHasFocus: false
                }),
                ...snapshot
              }
            }]
          });
        }
      } catch {
        // Navigation can replace the document between the collector message and this snapshot.
      }
    }
  }
  if (updated) {
    updated = await updateResultItem(message.batchId, message.engine, {
      diagnostics: [{
        stage: 'background_ack',
        ms: Math.max(0, Date.now() - updated.createdAt),
        atMs: Math.max(0, Date.now() - updated.createdAt),
        durationMs: 0,
        resultLength: message.plainText?.length ?? message.content?.length ?? 0
      }]
    });
  }
  // Publish immediately after persistence; task bookkeeping and page cleanup
  // must not delay content delivery or let an older snapshot overtake a new one.
  if (updated) broadcastBatch(updated);
  if (message.engine !== 'google' && persistedStatus === 'complete') {
    await updateSessionTaskStatus(senderTabId, 'done');
  } else if (message.engine !== 'google' && persistedStatus === 'streaming') {
    await updateSessionTaskStatus(senderTabId, 'collecting');
  }
  if (message.engine !== 'google' && PUMP_TERMINAL_STATUSES.has(persistedStatus)) {
    await restorePageActivity(senderTabId);
  }
}

function broadcastBatch(batch: MultiSearchBatch) {
  chrome.runtime.sendMessage({ type: 'RESULT_BATCH_UPDATED', batch }).catch(() => {});
}

async function activateResultTab(batchId: string, engine: SearchEngine): Promise<boolean> {
  const batch = await getResultBatch(batchId);
  const tabId = batch?.items[engine]?.tabId;
  if (tabId === undefined) return false;
  await chrome.tabs.update(tabId, { active: true });
  return true;
}

/**
 * 从已绑定的原标签页立即采集，不新开页面、不自动切换标签，也不调用提交器。
 * 刷新、重新打开结果区与页面恢复都只恢复采集，避免迟到提交造成重复消息。
 */
async function handleReCollect(
  batchId: string,
  engine: SearchEngine
): Promise<{ success: boolean; status?: string; error?: string }> {
  const batch = await getResultBatch(batchId);
  const item = batch?.items[engine];
  const tabId = item?.tabId;
  if (!batch || !item || tabId === undefined) {
    return { success: false, error: '找不到本次查询的结果标签页' };
  }

  let tab: chrome.tabs.Tab;
  try {
    tab = await chrome.tabs.get(tabId);
  } catch {
    const updated = await updateResultItem(batchId, engine, { status: 'closed', error: '结果页面已关闭' });
    if (updated) broadcastBatch(updated);
    return { success: false, error: '结果页面已关闭' };
  }

  const allowed = engine === 'google' ? await hasResultPermission('google') : await hasResultPermission(engine as AIService);
  if (!allowed) {
    const updated = await updateResultItem(batchId, engine, {
      status: 'need_permission',
      error: '缺少网站访问权限，无法重新读取'
    });
    if (updated) broadcastBatch(updated);
    return { success: false, error: '缺少网站访问权限' };
  }

  const urlMatches = (() => {
    if (!tab.url) return false;
    try {
      const host = new URL(tab.url).hostname;
      return engine === 'google'
        ? host === 'www.google.com' || host.endsWith('.google.com')
        : isAIServiceUrl(tab.url, engine as AIService);
    } catch {
      return false;
    }
  })();
  if (!urlMatches) {
    const updated = await updateResultItem(batchId, engine, {
      status: item.status,
      error: '原页面已跳转，无法读取回答'
    });
    if (updated) broadcastBatch(updated);
    return { success: false, error: '原页面已跳转' };
  }

  try {
    if (engine !== 'google') await keepPageActive(tabId);
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: refillResultCollector,
      args: [batchId]
    });
    const outcome = results?.[0]?.result;
    if (outcome?.success) {
      const updated = await updateResultItem(batchId, engine, item.status === 'submitted_unconfirmed'
        ? {}
        : { error: undefined, errorCode: undefined });
      if (updated) broadcastBatch(updated);
      return { success: true, status: outcome.status };
    }
    // 页面已重载导致采集器丢失：重新注入后立即读取，不重发问题。
    await installCollector(tabId, batchId, engine, '', true, batch.query);
    return { success: true, status: 'reinstalled' };
  } catch (err) {
    // 注入失败通常意味着页面正在跳转或权限被撤销；保留已有内容，仅提示可重试。
    const updated = await updateResultItem(batchId, engine, {
      status: item.status,
      error: '重新读取失败，已保留原有内容'
    });
    if (updated) broadcastBatch(updated);
    console.warn('[qipage] 重新读取失败:', engine, String(err));
    return { success: false, error: '重新读取失败，已保留原有内容' };
  }
}

/** 一次刷新当前批次的全部已绑定页面；单项失败不阻断其他引擎。 */
async function handleReCollectBatch(batchId: string): Promise<{
  success: boolean;
  refreshed: number;
  failed: number;
}> {
  const batch = await getResultBatch(batchId);
  if (!batch) return { success: false, refreshed: 0, failed: 0 };
  const outcomes = await Promise.all(
    (Object.keys(batch.items) as SearchEngine[]).map(engine => handleReCollect(batchId, engine))
  );
  const refreshed = outcomes.filter(outcome => outcome.success).length;
  return { success: refreshed > 0, refreshed, failed: outcomes.length - refreshed };
}

async function stopBatchCollectors(batch: MultiSearchBatch) {
  await Promise.all(Object.values(batch.items).map(async item => {
    if (item.tabId === undefined) return;
    if (item.engine !== 'google') await restorePageActivity(item.tabId);
    try {
      await chrome.scripting.executeScript({ target: { tabId: item.tabId }, func: stopResultCollector });
    } catch {
      // Closed, sleeping, or unpermitted pages need no further cleanup.
    }
    await removeSessionTask(item.tabId);
  }));
}

async function clearResultBatch(batchId: string, senderTabId?: number): Promise<boolean> {
  const batch = await getResultBatch(batchId);
  if (!batch || senderTabId === undefined || batch.sourceTabId !== senderTabId) return false;
  // 先删除权威批次，随后到达的采集更新会被忽略；结果原页保持打开。
  await deleteResultBatch(batchId);
  await stopBatchCollectors(batch);
  return true;
}

/** Submit one newly-created AI task. Reload and recovery paths only restore collection after dispatch. */
async function submitTaskInTab(
  tabId: number,
  tabUrl: string,
  task: AISearchTask
): Promise<{ success: boolean; status: string }> {
  const existing = submitTaskInFlight.get(tabId);
  if (existing) return existing;
  const operation = runSubmitTaskInTab(tabId, tabUrl, task).finally(() => {
    if (submitTaskInFlight.get(tabId) === operation) submitTaskInFlight.delete(tabId);
  });
  submitTaskInFlight.set(tabId, operation);
  return operation;
}

async function runSubmitTaskInTab(
  tabId: number,
  tabUrl: string,
  task: AISearchTask
): Promise<{ success: boolean; status: string }> {
  if (task.status === 'submitting') {
    return { success: false, status: task.status };
  }
  if (!isAIServiceUrl(tabUrl, task.service)) return { success: false, status: 'url_mismatch' };

  // 已完成或仍在采集：页面重载后只需恢复读取能力，绝不重复发送问题。
  if (task.status === 'failed' || task.status === 'dispatched' || task.status === 'submitted_unconfirmed' ||
    task.status === 'collecting' || task.status === 'done') {
    if (task.batchId) {
      if (task.status !== 'done') await keepPageActive(tabId);
      await installCollector(tabId, task.batchId, task.service, '', true, task.query);
      return { success: true, status: 'collector_restored' };
    }
    // Single-engine tabs have no result workspace to restore. Once an attempt has left
    // pending state, discard the task so a later page load cannot submit it again.
    await removeSessionTask(tabId);
    return { success: true, status: 'no_resend' };
  }

  const expectedOrigin = new URL(tabUrl).origin;
  await updateSessionTaskStatus(tabId, 'submitting');

  try {
    const pageActivityReady = await keepPageActive(tabId);
    // The runner also checks the DOM capability marker, but the background must
    // first prove that the actual MAIN-world bridge is live. A stale marker can
    // survive a document transition; allowing the runner past this point would
    // persist a dispatch claim without a bridge that can consume it.
    if (task.service === 'gemini' && !pageActivityReady) {
      const message = 'Gemini 页面桥接不可用；未执行发送，也不会自动重试';
      await updateSessionTaskStatus(tabId, 'failed', message);
      if (task.batchId) {
        const batch = await updateResultItem(task.batchId, task.service, {
          status: 'failed',
          error: message,
          errorCode: 'bridge_incompatible',
          diagnosticBuilds: {
            runner: task.runnerBuild ?? 'unknown',
            bridgeProtocol: 'unknown',
            bridge: 'unknown'
          }
        });
        if (batch) broadcastBatch(batch);
      }
      notifyTaskStatus(task.service, 'bridge_incompatible', message);
      return { success: false, status: 'bridge_incompatible' };
    }
    // 必须先安装采集器，再提交问题。这样快速返回的回答节点不会在采集器
    // 安装时被标记成历史内容，DeepSeek 等低延迟服务也不会漏读。
    if (task.batchId) {
      const waiting = await updateResultItem(task.batchId, task.service, {
        status: 'waiting',
        error: undefined,
        errorCode: undefined
      });
      if (waiting) broadcastBatch(waiting);
      await installCollector(tabId, task.batchId, task.service, '', false, task.query, true);
    }

    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: injectAIAdapter,
      args: [
        task.taskId,
        task.service,
        task.query,
        expectedOrigin,
        task.inputRetryCount ?? 0,
        task.createdAt,
        task.submissionAttemptId ?? `${task.taskId}-legacy`,
        task.runnerBuild ?? 'unknown'
      ]
    });
    const executionResult = results?.[0]?.result;
    const submissionDiagnostics = adapterDiagnostics(executionResult);
    if (executionResult?.success) {
      if (executionResult.status === 'already_submitted') {
        if (task.batchId) {
          await installCollector(tabId, task.batchId, task.service, executionResult.baselineContent, true, task.query);
        }
        return { success: true, status: 'already_submitted' };
      }
      if (task.batchId) {
        const current = await getResultBatch(task.batchId);
        const currentStatus = current?.items[task.service]?.status;
        const unconfirmed = executionResult.status === 'submitted_unconfirmed' &&
          currentStatus !== 'streaming' && currentStatus !== 'complete';
        await updateSessionTaskStatus(tabId,
          currentStatus === 'complete' ? 'done' : unconfirmed ? 'submitted_unconfirmed' : 'collecting');
        const batch = await updateResultItem(task.batchId, task.service, {
          ...(unconfirmed ? {
            status: 'submitted_unconfirmed' as const,
            error: '尚未确认发送，打开 Gemini 继续',
            errorCode: 'submission_unconfirmed'
          } : {}),
          diagnostics: submissionDiagnostics,
          submissionEvidence: executionResult.submissionEvidence as SubmissionEvidence | undefined,
          ...(task.service === 'gemini' ? {
            diagnosticBuilds: {
              runner: executionResult.runnerBuild ?? task.runnerBuild ?? 'unknown',
              bridgeProtocol: executionResult.bridgeVersion || 'unknown',
              bridge: executionResult.bridgeBuild ?? 'unknown'
            }
          } : {})
        });
        if (batch) broadcastBatch(batch);
        await installCollector(tabId, task.batchId, task.service, executionResult.baselineContent, true, task.query);
      } else {
        await removeSessionTask(tabId);
      }
      return { success: true, status: executionResult.status || 'submitted' };
    }

    // Submitting can navigate and destroy the isolated executeScript world without
    // throwing. The persisted dispatched state is then the only authority; do not
    // overwrite it as a failed send, and only restore collection in the new document.
    const latestTask = await getSessionTaskByTab(tabId);
    if (latestTask && (latestTask.status === 'dispatched' || latestTask.status === 'submitted_unconfirmed' ||
      latestTask.status === 'collecting' || latestTask.status === 'done')) {
      if (latestTask.batchId) {
        await keepPageActive(tabId);
        await installCollector(tabId, latestTask.batchId, latestTask.service, executionResult?.baselineContent ?? '', false, latestTask.query);
      }
      return { success: true, status: latestTask.status === 'done' ? 'submitted' : latestTask.status };
    }

    console.warn('[qipage] 适配器返回状态:', executionResult);
    const status = executionResult?.status || 'error';
    if (status === 'input_not_found' && task.batchId) {
      const recovery = await claimInputRecovery(tabId);
      if (recovery) {
        const batch = await updateResultItem(task.batchId, task.service, {
          status: 'waiting',
          error: undefined,
          errorCode: undefined,
          diagnostics: submissionDiagnostics
        });
        if (batch) broadcastBatch(batch);
        try {
          await ensureEarlyPageActivity(task.service);
          await chrome.tabs.update(tabId, {
            url: pageActivityUrl(SERVICE_URLS[task.service], `${task.taskId}-recovery`),
            autoDiscardable: false
          });
          // Changing only the fragment is a same-document navigation. Explicitly
          // reload so document_start and the pending task actually run again.
          await chrome.tabs.reload(tabId);
          return { success: false, status: 'retrying' };
        } catch (recoveryError) {
          console.warn('[qipage] 自动恢复输入框失败:', task.service, String(recoveryError));
        }
      }
    }
    await updateSessionTaskStatus(tabId, task.batchId ? 'failed' : 'pending', executionResult?.message);
    if (task.batchId) {
      const batch = await updateResultItem(task.batchId, task.service, {
        status: status === 'need_login' ? 'need_login' : 'failed',
        error: executionResult?.message || '自动发送失败',
        errorCode: status === 'need_login' ? 'login_required'
          : status === 'input_not_found' ? 'input_not_found'
          : status === 'send_failed' ? 'send_failed'
          : status === 'dispatch_not_persisted' ? 'dispatch_not_persisted'
          : 'submit_failed',
        diagnostics: submissionDiagnostics
        ,...(task.service === 'gemini' ? {
          diagnosticBuilds: {
            runner: executionResult?.runnerBuild ?? task.runnerBuild ?? 'unknown',
            bridgeProtocol: executionResult?.bridgeVersion || 'unknown',
            bridge: executionResult?.bridgeBuild ?? 'unknown'
          }
        } : {})
      });
      if (batch) broadcastBatch(batch);
    }
    notifyTaskStatus(task.service, status, executionResult?.message);
    return { success: false, status };
  } catch (err) {
    console.error('[qipage] 执行脚本注入失败:', err);
    const latestTask = await getSessionTaskByTab(tabId);
    if (latestTask?.status === 'dispatched') {
      // A submit can synchronously navigate and destroy the old executeScript context.
      // The persisted dispatched state is the authority: restore collection in the new
      // document and let the 30-second threshold downgrade the display without resending.
      if (latestTask.batchId) {
        await keepPageActive(tabId);
        await installCollector(tabId, latestTask.batchId, latestTask.service, '', false, latestTask.query);
      } else {
        await removeSessionTask(tabId);
      }
      return { success: true, status: 'submission_dispatched' };
    }
    await updateSessionTaskStatus(tabId, task.batchId ? 'failed' : 'pending', String(err));
    if (task.batchId) {
      const batch = await updateResultItem(task.batchId, task.service, {
        status: 'failed',
        error: String(err),
        errorCode: 'inject_failed'
      });
      if (batch) broadcastBatch(batch);
    }
    notifyTaskStatus(task.service, 'error', String(err));
    return { success: false, status: 'inject_failed' };
  }
}

// 监听标签页加载完成，触发适配器执行
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (!tab.url) return;

  // Google 无需提交问题，导航一开始就预装采集器，比等待整页 complete 更早读取结果。
  if (changeInfo.status === 'loading') {
    try {
      const host = new URL(tab.url).hostname;
      if (host === 'www.google.com' || host.endsWith('.google.com')) {
        const batch = await findResultBatchByTab(tabId);
        if (batch?.items.google.tabId === tabId && batch.items.google.status !== 'need_permission') {
          await installCollector(tabId, batch.batchId, 'google', '', false, batch.query);
        }
      }
    } catch {
      // about:blank 或中间导航无需处理，complete 事件仍会兜底。
    }
    return;
  }
  if (changeInfo.status !== 'complete') return;

  const task = await getSessionTaskByTab(tabId);
  if (!task) {
    const batch = await findResultBatchByTab(tabId);
    const item = batch ? Object.values(batch.items).find(entry => entry.tabId === tabId) : undefined;
    if (batch && item && item.status !== 'need_permission' && item.status !== 'need_login') {
      // 页面重载后采集器会随旧文档一起消失；重新安装是幂等的，已完成也允许重读。
      if (item.engine !== 'google' && !PUMP_TERMINAL_STATUSES.has(item.status)) await keepPageActive(tabId);
      await installCollector(tabId, batch.batchId, item.engine, '', true, batch.query);
    }
    return;
  }
  await submitTaskInTab(tabId, tab.url, task);
});

async function installCollector(
  tabId: number,
  batchId: string,
  engine: SearchEngine,
  baselineContent = '',
  markFailure = true,
  query = '',
  captureBaseline = false
): Promise<boolean> {
  try {
    const batch = await getResultBatch(batchId);
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: installResultCollector,
      args: [batchId, engine, baselineContent, query, captureBaseline, batch?.createdAt ?? Date.now()]
    });
    const outcome = results?.[0]?.result as { success?: boolean; status?: string } | undefined;
    if (markFailure && outcome && outcome.success === false) {
      const batch = await updateResultItem(batchId, engine, {
        status: 'failed',
        error: '采集脚本未能启动，可点击刷新全部重试'
      });
      if (batch) broadcastBatch(batch);
    }
    return outcome?.success !== false;
  } catch (err) {
    // 注入失败通常意味着页面尚未就绪或权限已被撤销；保留已有内容并允许重读。
    if (markFailure) {
      const batch = await updateResultItem(batchId, engine, {
        status: 'failed',
        error: '暂时无法读取该页面，可点击刷新全部重试',
        errorCode: 'inject_failed'
      });
      if (batch) broadcastBatch(batch);
    }
    console.warn('[qipage] 安装采集器失败:', engine, String(err));
    return false;
  }
}

function notifyTaskStatus(service: AIService, status: string, message?: string) {
  chrome.runtime.sendMessage({
    type: 'AI_TASK_STATUS_UPDATE',
    service,
    status,
    message
  }).catch(() => {});
}

// 标签页关闭时清理任务
chrome.tabs.onRemoved.addListener((tabId) => {
  void (async () => {
    const batch = await findResultBatchByTab(tabId);
    if (batch) {
      const engine = Object.values(batch.items).find(item => item.tabId === tabId)?.engine;
      if (engine && batch.items[engine].status !== 'complete') {
        const updated = await updateResultItem(batch.batchId, engine, { status: 'closed', error: '结果页面已关闭' });
        if (updated) broadcastBatch(updated);
      }
    }
    await removeSessionTask(tabId);
  })();
});
