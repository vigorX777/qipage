type PageActivityWindow = Window & {
  __qipageActivityBridge?: {
    version?: number;
    build?: string;
    capabilities?: string[];
    patched: boolean;
    pulse: () => void;
    restore: () => void;
  };
  __qipageActivityRuntimeInstall?: boolean;
};

/** Runs in MAIN world before the packaged bridge is injected at runtime. */
export function armPageActivityBridge(): void {
  (window as PageActivityWindow).__qipageActivityRuntimeInstall = true;
}

/** Runs in MAIN world and drives an already installed bridge. */
export function pulsePageActivityBridge(): { success: boolean; patched: boolean; version?: number; build?: string; capabilities?: string[] } {
  const bridge = (window as PageActivityWindow).__qipageActivityBridge;
  if (!bridge) return { success: false, patched: false };
  bridge.pulse();
  return {
    success: true,
    patched: bridge.patched,
    version: bridge.version,
    build: bridge.build,
    capabilities: bridge.capabilities
  };
}

/** Runs in MAIN world and restores native page behavior. */
export function stopPageActivityBridge(): boolean {
  const bridge = (window as PageActivityWindow).__qipageActivityBridge;
  if (!bridge) return false;
  bridge.restore();
  return true;
}

/** Reads only the bounded DOM bridge protocol shared between MAIN and ISOLATED worlds. */
export function readPageActivityDiagnostics(
  taskId: string,
  attemptId: string,
  _taskCreatedAt: number
): { bridgeReceipt?: unknown; networkObservation?: unknown; mainRafCallbacks?: number } {
  const root = document.documentElement;
  if (!root) return {};
  const result: { bridgeReceipt?: unknown; networkObservation?: unknown; mainRafCallbacks?: number } = {};
  try {
    const receipt = JSON.parse(root.getAttribute('data-qipage-gemini-submit-receipt') || 'null');
    if (receipt?.taskId === taskId && receipt?.attemptId === attemptId) {
      const { taskId: _task, attemptId: _attempt, ...safe } = receipt;
      void _task; void _attempt;
      result.bridgeReceipt = {
        ...safe,
        lifecycleWakeStatus: ['not_needed', 'dispatched', 'dispatch_error'].includes(String(safe.lifecycleWakeStatus))
          ? safe.lifecycleWakeStatus : undefined,
        lifecycleListenerCount: Math.max(0, Number(safe.lifecycleListenerCount) || 0),
        receivedAtMs: Math.max(0, Number(safe.receivedAtMs) || 0),
        completedAtMs: Math.max(0, Number(safe.completedAtMs) || 0)
      };
    }
  } catch { /* stale or malformed bridge state */ }
  try {
    const network = JSON.parse(root.getAttribute('data-qipage-gemini-network') || 'null');
    if (network?.taskId === taskId && network?.attemptId === attemptId) {
      const { taskId: _task, attemptId: _attempt, ...safe } = network;
      void _task; void _attempt;
      const count = (key: string) => Math.max(0, Number(safe[key]) || 0);
      const statuses = (value: unknown) => Array.isArray(value)
        ? value.filter((entry: unknown) => ['2xx', '3xx', '4xx', '5xx', 'other'].includes(String(entry))).slice(0, 5)
        : [];
      result.networkObservation = {
        ...safe,
        coverageStartedAtMs: count('coverageStartedAtMs'),
        coverageEndedAtMs: count('coverageEndedAtMs'),
        streamFetchStarted: count('streamFetchStarted'),
        streamXhrStarted: count('streamXhrStarted'),
        streamFetchHeadersReceived: count('streamFetchHeadersReceived'),
        streamFetchRejected: count('streamFetchRejected'),
        streamFetchAborted: count('streamFetchAborted'),
        streamFetchFailureCategories: Array.isArray(safe.streamFetchFailureCategories)
          ? safe.streamFetchFailureCategories.filter((entry: unknown) =>
            entry === 'AbortError' || entry === 'TypeError' || entry === 'other').slice(0, 5)
          : [],
        streamFetchSignalAbortedAtStart: count('streamFetchSignalAbortedAtStart'),
        streamFetchSignalAbortedAtFailure: count('streamFetchSignalAbortedAtFailure'),
        streamFetchResponseStatusCategories: statuses(safe.streamFetchResponseStatusCategories),
        streamXhrLoaded: count('streamXhrLoaded'),
        streamXhrErrored: count('streamXhrErrored'),
        streamXhrAborted: count('streamXhrAborted'),
        streamXhrTimedOut: count('streamXhrTimedOut'),
        streamXhrStatusCategories: statuses(safe.streamXhrStatusCategories),
        completedResourceEntries: count('completedResourceEntries'),
        mainErrors: count('mainErrors'),
        mainErrorCategories: Array.isArray(safe.mainErrorCategories)
          ? safe.mainErrorCategories.filter((entry: unknown): entry is 'script_error' | 'resource_error' | 'unhandledrejection' =>
            entry === 'script_error' || entry === 'resource_error' || entry === 'unhandledrejection').slice(0, 4)
          : [],
        onlineAtCoverageStart: safe.onlineAtCoverageStart !== false,
        lifecycleEvents: Array.isArray(safe.lifecycleEvents)
          ? safe.lifecycleEvents.slice(0, 32).flatMap((entry: unknown) => {
            if (!entry || typeof entry !== 'object') return [];
            const value = entry as Record<string, unknown>;
            const type = String(value.type);
            if (!['observation_started', 'visibilitychange', 'focus', 'blur', 'freeze', 'resume', 'pageshow', 'pagehide'].includes(type)) return [];
            const visibility = ['visible', 'hidden', 'prerender'].includes(String(value.visibility))
              ? value.visibility : 'unknown';
            return [{
              type,
              atMs: Math.max(0, Number(value.atMs) || 0),
              visibility,
              documentHasFocus: value.documentHasFocus === true,
              userActivationActive: value.userActivationActive === true
            }];
          }) : []
      };
    }
  } catch { /* stale or malformed bridge state */ }
  const frames = Number(root.getAttribute('data-qipage-main-raf-callbacks'));
  if (Number.isFinite(frames)) result.mainRafCallbacks = Math.max(0, frames);
  return result;
}
