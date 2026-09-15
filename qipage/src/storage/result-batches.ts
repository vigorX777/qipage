import type {
  DeliveryProbe,
  MultiSearchBatch,
  ResultDiagnostic,
  ResultStage,
  ResultStatus,
  SearchEngine,
  SearchResultLink
} from '../types';

const BATCH_PREFIX = 'qipage_result_batch_';
const BATCH_MAX_AGE_MS = 30 * 60 * 1000;
const batchUpdateQueues = new Map<string, Promise<unknown>>();
export const RESULT_ENGINE_ORDER: SearchEngine[] = ['google', 'chatgpt', 'grok', 'gemini', 'deepseek'];
const RESULT_STAGE_ORDER: ResultStage[] = [
  'injected', 'waiting_input', 'input_filled', 'submission_dispatched',
  'bridge_received', 'click_dispatched', 'network_started', 'submitted',
  'submitted_unconfirmed', 'waiting_answer', 'user_message_detected',
  'answer_detected', 'collector_snapshot', 'background_ack',
  'workspace_rendered', 'generating', 'complete', 'failed'
];

function mergeDiagnostics(
  previous: ResultDiagnostic[] | undefined,
  incoming: ResultDiagnostic[]
): ResultDiagnostic[] {
  const bounded = (value: unknown, max: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(max, Math.round(value))) : 0;
  // 取样结果只有计数、布尔与毫秒，落盘前逐项截断并只保留白名单字段。
  const sanitizeDelivery = (probe: DeliveryProbe): DeliveryProbe => ({
    windowMs: bounded(probe.windowMs, 5000),
    ...(typeof probe.actualWindowMs === 'number' ? { actualWindowMs: bounded(probe.actualWindowMs, 10 * 60 * 1000) } : {}),
    rafFrames: bounded(probe.rafFrames, 100_000),
    timerTurns: bounded(probe.timerTurns, 100_000),
    idleCallbacks: bounded(probe.idleCallbacks, 100_000),
    idleDeadlineMs: bounded(probe.idleDeadlineMs, 50),
    postTaskCallbacks: bounded(probe.postTaskCallbacks, 100_000),
    postTaskDelayMs: bounded(probe.postTaskDelayMs, 60_000),
    messageTurns: bounded(probe.messageTurns, 100_000),
    intersectionCallbacks: bounded(probe.intersectionCallbacks, 10_000),
    transitionEvents: bounded(probe.transitionEvents, 10_000),
    animationEvents: bounded(probe.animationEvents, 10_000),
    completedResourceEntries: bounded(probe.completedResourceEntries, 10_000),
    completedRpcEntries: bounded(probe.completedRpcEntries, 10_000),
    errorBeacons: bounded(probe.errorBeacons, 1_000),
    pageErrors: bounded(probe.pageErrors, 1_000),
    errorSignatures: Array.isArray(probe.errorSignatures)
      ? probe.errorSignatures
        .filter((entry): entry is string => typeof entry === 'string')
        .slice(0, 2)
        .map(entry => entry.slice(0, 180))
      : [],
    stalledFiniteAnimations: bounded(probe.stalledFiniteAnimations, 100),
    editorFocused: probe.editorFocused === true,
    selectionInEditor: probe.selectionInEditor === true,
    sendControlMounted: probe.sendControlMounted === true,
    sendControlEnabled: probe.sendControlEnabled === true,
    enterDefaultPrevented: typeof probe.enterDefaultPrevented === 'boolean' ? probe.enterDefaultPrevented : null,
    enterHandledByPage: typeof probe.enterHandledByPage === 'boolean' ? probe.enterHandledByPage : null,
    editorRetainedInput: probe.editorRetainedInput === true,
    userActivationActive: probe.userActivationActive === true,
    documentHasFocus: probe.documentHasFocus === true
    ,...(probe.bridgeReceipt ? {
      bridgeReceipt: {
        protocolVersion: bounded(probe.bridgeReceipt.protocolVersion, 100),
        bridgeBuild: String(probe.bridgeReceipt.bridgeBuild ?? 'unknown').slice(0, 64),
        capability: 'gemini-submit-receipt',
        taskMatched: probe.bridgeReceipt.taskMatched === true,
        attemptMatched: probe.bridgeReceipt.attemptMatched === true,
        status: ['received', 'target_missing', 'target_disabled', 'click_dispatched', 'dispatch_error']
          .includes(probe.bridgeReceipt.status) ? probe.bridgeReceipt.status : 'dispatch_error',
        targetKind: ['inner_button', 'aria_button', 'host'].includes(probe.bridgeReceipt.targetKind)
          ? probe.bridgeReceipt.targetKind : 'unknown',
        executionWorld: 'MAIN',
        ...(probe.bridgeReceipt.lifecycleWakeStatus ? {
          lifecycleWakeStatus: ['not_needed', 'dispatched', 'dispatch_error'].includes(probe.bridgeReceipt.lifecycleWakeStatus)
            ? probe.bridgeReceipt.lifecycleWakeStatus : 'dispatch_error'
        } : {}),
        ...(typeof probe.bridgeReceipt.lifecycleListenerCount === 'number' ? {
          lifecycleListenerCount: bounded(probe.bridgeReceipt.lifecycleListenerCount, 10_000)
        } : {}),
        receivedAtMs: bounded(probe.bridgeReceipt.receivedAtMs, 10 * 60 * 1000),
        completedAtMs: bounded(probe.bridgeReceipt.completedAtMs, 10 * 60 * 1000)
      }
    } : {}),
    ...(probe.networkObservation ? {
      networkObservation: {
        coverage: 'main_fetch_xhr',
        coverageStartedAtMs: bounded(probe.networkObservation.coverageStartedAtMs, 10 * 60 * 1000),
        coverageEndedAtMs: bounded(probe.networkObservation.coverageEndedAtMs, 10 * 60 * 1000),
        actualWindowMs: bounded(probe.networkObservation.actualWindowMs, 10 * 60 * 1000),
        fetchCalls: bounded(probe.networkObservation.fetchCalls, 10_000),
        xhrCalls: bounded(probe.networkObservation.xhrCalls, 10_000),
        streamGenerateStarted: bounded(probe.networkObservation.streamGenerateStarted, 1_000),
        streamFetchStarted: bounded(probe.networkObservation.streamFetchStarted, 1_000),
        streamXhrStarted: bounded(probe.networkObservation.streamXhrStarted, 1_000),
        streamFetchHeadersReceived: bounded(probe.networkObservation.streamFetchHeadersReceived, 1_000),
        streamFetchRejected: bounded(probe.networkObservation.streamFetchRejected, 1_000),
        streamFetchAborted: bounded(probe.networkObservation.streamFetchAborted, 1_000),
        streamFetchFailureCategories: (Array.isArray(probe.networkObservation.streamFetchFailureCategories)
          ? probe.networkObservation.streamFetchFailureCategories : [])
          .filter((entry): entry is 'AbortError' | 'TypeError' | 'other' =>
            entry === 'AbortError' || entry === 'TypeError' || entry === 'other').slice(0, 5),
        streamFetchSignalAbortedAtStart: bounded(probe.networkObservation.streamFetchSignalAbortedAtStart, 1_000),
        streamFetchSignalAbortedAtFailure: bounded(probe.networkObservation.streamFetchSignalAbortedAtFailure, 1_000),
        streamFetchResponseStatusCategories: (Array.isArray(probe.networkObservation.streamFetchResponseStatusCategories)
          ? probe.networkObservation.streamFetchResponseStatusCategories : [])
          .filter((entry): entry is '2xx' | '3xx' | '4xx' | '5xx' | 'other' =>
            ['2xx', '3xx', '4xx', '5xx', 'other'].includes(entry)).slice(0, 5),
        streamXhrLoaded: bounded(probe.networkObservation.streamXhrLoaded, 1_000),
        streamXhrErrored: bounded(probe.networkObservation.streamXhrErrored, 1_000),
        streamXhrAborted: bounded(probe.networkObservation.streamXhrAborted, 1_000),
        streamXhrTimedOut: bounded(probe.networkObservation.streamXhrTimedOut, 1_000),
        streamXhrStatusCategories: (Array.isArray(probe.networkObservation.streamXhrStatusCategories)
          ? probe.networkObservation.streamXhrStatusCategories : [])
          .filter((entry): entry is '2xx' | '3xx' | '4xx' | '5xx' | 'other' =>
            ['2xx', '3xx', '4xx', '5xx', 'other'].includes(entry)).slice(0, 5),
        bardRpcStarted: bounded(probe.networkObservation.bardRpcStarted, 10_000),
        fetchHeadersReceived: bounded(probe.networkObservation.fetchHeadersReceived, 10_000),
        xhrCompleted: bounded(probe.networkObservation.xhrCompleted, 10_000),
        rejected: bounded(probe.networkObservation.rejected, 1_000),
        aborted: bounded(probe.networkObservation.aborted, 1_000),
        mainErrors: bounded(probe.networkObservation.mainErrors, 1_000),
        mainErrorCategories: Array.isArray(probe.networkObservation.mainErrorCategories)
          ? probe.networkObservation.mainErrorCategories
            .filter((entry): entry is 'script_error' | 'resource_error' | 'unhandledrejection' =>
              entry === 'script_error' || entry === 'resource_error' || entry === 'unhandledrejection')
            .slice(0, 4)
          : [],
        onlineAtCoverageStart: probe.networkObservation.onlineAtCoverageStart !== false,
        completedResourceEntries: bounded(probe.networkObservation.completedResourceEntries, 10_000),
        truncated: probe.networkObservation.truncated === true,
        limitations: ['cached_function', 'worker', 'other_transport'] as const,
        ...(Array.isArray(probe.networkObservation.lifecycleEvents) ? {
          lifecycleEvents: probe.networkObservation.lifecycleEvents.slice(0, 32).flatMap(event => {
            if (!event || !['observation_started', 'visibilitychange', 'focus', 'blur', 'freeze', 'resume', 'pageshow', 'pagehide'].includes(event.type)) return [];
            return [{
              type: event.type,
              atMs: bounded(event.atMs, 10 * 60 * 1000),
              visibility: ['visible', 'hidden', 'prerender', 'unknown'].includes(event.visibility) ? event.visibility : 'unknown',
              documentHasFocus: event.documentHasFocus === true,
              userActivationActive: event.userActivationActive === true
            }];
          })
        } : {})
      }
    } : {}),
    ...(typeof probe.mainRafCallbacks === 'number' ? { mainRafCallbacks: bounded(probe.mainRafCallbacks, 100_000) } : {})
  });
  const sanitize = (entry: ResultDiagnostic): ResultDiagnostic => ({
    stage: entry.stage,
    ms: Number.isFinite(entry.ms) ? Math.max(0, Math.min(10 * 60 * 1000, Math.round(entry.ms))) : 0,
    ...(typeof entry.atMs === 'number' && Number.isFinite(entry.atMs)
      ? { atMs: Math.max(0, Math.min(10 * 60 * 1000, Math.round(entry.atMs))) }
      : {}),
    ...(typeof entry.durationMs === 'number' && Number.isFinite(entry.durationMs)
      ? { durationMs: Math.max(0, Math.min(10 * 60 * 1000, Math.round(entry.durationMs))) }
      : {}),
    ...(entry.nativeVisibility && ['visible', 'hidden', 'prerender', 'unknown'].includes(entry.nativeVisibility)
      ? { nativeVisibility: entry.nativeVisibility }
      : {}),
    ...(typeof entry.schedulingDelayMs === 'number' && Number.isFinite(entry.schedulingDelayMs)
      ? { schedulingDelayMs: Math.max(0, Math.min(60_000, Math.round(entry.schedulingDelayMs))) }
      : {}),
    ...(typeof entry.resultLength === 'number' && Number.isFinite(entry.resultLength)
      ? { resultLength: Math.max(0, Math.min(200_000, Math.round(entry.resultLength))) }
      : {}),
    ...(entry.delivery ? { delivery: sanitizeDelivery(entry.delivery) } : {})
  });
  const byStage = new Map<ResultStage, ResultDiagnostic>();
  for (const entry of previous ?? []) byStage.set(entry.stage, sanitize(entry));
  for (const entry of incoming.slice(0, RESULT_STAGE_ORDER.length)) byStage.set(entry.stage, sanitize(entry));
  return RESULT_STAGE_ORDER
    .filter(stage => byStage.has(stage))
    .map(stage => byStage.get(stage)!);
}

function createItem(engine: SearchEngine, now: number) {
  return {
    engine,
    status: 'opening' as const,
    content: '',
    links: [],
    updatedAt: now
  };
}

export async function createResultBatch(query: string, sourceTabId?: number): Promise<MultiSearchBatch> {
  const now = Date.now();
  const items: MultiSearchBatch['items'] = {
    google: createItem('google', now),
    chatgpt: createItem('chatgpt', now),
    grok: createItem('grok', now),
    gemini: createItem('gemini', now),
    deepseek: createItem('deepseek', now)
  };
  const batch: MultiSearchBatch = {
    batchId: `batch_${now}_${Math.random().toString(36).slice(2, 8)}`,
    query,
    sourceTabId,
    createdAt: now,
    updatedAt: now,
    createdVersion: typeof chrome !== 'undefined' && chrome.runtime?.getManifest
      ? chrome.runtime.getManifest().version
      : undefined,
    items
  };
  await chrome.storage.session.set({ [`${BATCH_PREFIX}${batch.batchId}`]: batch });
  return batch;
}

export async function getResultBatch(batchId: string): Promise<MultiSearchBatch | null> {
  const key = `${BATCH_PREFIX}${batchId}`;
  const data = await chrome.storage.session.get(key);
  const batch = data[key] as MultiSearchBatch | undefined;
  if (!batch) return null;
  if (Date.now() - batch.createdAt > BATCH_MAX_AGE_MS) {
    await chrome.storage.session.remove(key);
    return null;
  }
  return batch;
}

export async function updateResultItem(
  batchId: string,
  engine: SearchEngine,
  patch: {
    status?: ResultStatus;
    tabId?: number;
    content?: string;
    plainText?: string;
    links?: SearchResultLink[];
    error?: string;
    errorCode?: string;
    diagnostics?: ResultDiagnostic[];
    submissionEvidence?: MultiSearchBatch['items'][SearchEngine]['submissionEvidence'];
    submissionDispatchedAt?: number;
    diagnosticBuilds?: MultiSearchBatch['items'][SearchEngine]['diagnosticBuilds'];
  }
): Promise<MultiSearchBatch | null> {
  // Four result pages can report within the same event-loop turn. A plain
  // read-modify-write lets two handlers read the same snapshot and the later
  // storage.set then erases the other engine's update. Serialize mutations per
  // batch so every patch is merged onto the latest committed snapshot.
  const previousQueue = batchUpdateQueues.get(batchId) ?? Promise.resolve();
  const operation = previousQueue.catch(() => undefined).then(async () => {
    const batch = await getResultBatch(batchId);
    if (!batch) return null;
    const previous = batch.items[engine];
    const now = Date.now();
    const diagnostics = patch.diagnostics === undefined
      ? previous.diagnostics
      : mergeDiagnostics(previous.diagnostics, patch.diagnostics);
    batch.items[engine] = {
      ...previous,
      ...patch,
      content: patch.content === undefined ? previous.content : patch.content,
      links: patch.links === undefined ? previous.links : patch.links,
      ...(diagnostics ? { diagnostics } : {}),
      updatedAt: now
    };
    // A diagnostics-only patch must retain the current error state. Callers clear an
    // error deliberately by including the property with an explicit undefined value.
    if (Object.prototype.hasOwnProperty.call(patch, 'error') && patch.error === undefined) {
      delete batch.items[engine].error;
    }
    if (Object.prototype.hasOwnProperty.call(patch, 'errorCode') && patch.errorCode === undefined) {
      delete batch.items[engine].errorCode;
    }
    batch.updatedAt = now;
    await chrome.storage.session.set({ [`${BATCH_PREFIX}${batchId}`]: batch });
    return batch;
  });
  batchUpdateQueues.set(batchId, operation);
  try {
    return await operation;
  } finally {
    if (batchUpdateQueues.get(batchId) === operation) batchUpdateQueues.delete(batchId);
  }
}

/** 只恢复来源标签页自己的最近批次；新开启页不能读取其他启页的结果。 */
export async function findLatestResultBatch(sourceTabId?: number): Promise<MultiSearchBatch | null> {
  if (sourceTabId === undefined) return null;
  const all = await chrome.storage.session.get(null);
  const now = Date.now();
  const batches = Object.entries(all)
    .filter(([key]) => key.startsWith(BATCH_PREFIX))
    .map(([, value]) => value as MultiSearchBatch)
    .filter(batch => now - batch.createdAt <= BATCH_MAX_AGE_MS)
    .sort((a, b) => b.createdAt - a.createdAt);
  return batches.find(batch => batch.sourceTabId === sourceTabId) ?? null;
}

/** 串行删除一个批次，避免并发采集更新在删除后把它重新写回。 */
export async function deleteResultBatch(batchId: string): Promise<void> {
  const previousQueue = batchUpdateQueues.get(batchId) ?? Promise.resolve();
  const operation = previousQueue.catch(() => undefined).then(async () => {
    await chrome.storage.session.remove(`${BATCH_PREFIX}${batchId}`);
  });
  batchUpdateQueues.set(batchId, operation);
  try {
    await operation;
  } finally {
    if (batchUpdateQueues.get(batchId) === operation) batchUpdateQueues.delete(batchId);
  }
}

export async function findResultBatchByTab(tabId: number): Promise<MultiSearchBatch | null> {
  const all = await chrome.storage.session.get(null);
  const now = Date.now();
  return Object.entries(all)
    .filter(([key]) => key.startsWith(BATCH_PREFIX))
    .map(([, value]) => value as MultiSearchBatch)
    .filter(batch => now - batch.createdAt <= BATCH_MAX_AGE_MS)
    .find(batch => RESULT_ENGINE_ORDER.some(engine => batch.items[engine]?.tabId === tabId)) ?? null;
}

export async function cleanupExpiredResultBatches(): Promise<void> {
  const all = await chrome.storage.session.get(null);
  const now = Date.now();
  const expired = Object.entries(all)
    .filter(([key, value]) => key.startsWith(BATCH_PREFIX) && now - (value as MultiSearchBatch).createdAt > BATCH_MAX_AGE_MS)
    .map(([key]) => key);
  if (expired.length) await chrome.storage.session.remove(expired);
}
