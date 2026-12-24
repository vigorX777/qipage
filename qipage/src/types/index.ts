import type { ShortcutLayout } from '../utils/layout';
export type SearchEngine = 'google' | 'chatgpt' | 'grok' | 'gemini' | 'deepseek';
export type AIService = Exclude<SearchEngine, 'google'>;

export type ResultStatus =
  | 'opening'
  | 'waiting'
  | 'submitted_unconfirmed'
  | 'streaming'
  | 'complete'
  | 'need_permission'
  | 'need_login'
  | 'failed'
  | 'closed';

/** 采集阶段：只用于诊断进度，不包含问题、回答或账号信息。 */
export type ResultStage =
  | 'injected'
  | 'waiting_input'
  | 'input_filled'
  | 'submission_dispatched'
  | 'bridge_received'
  | 'click_dispatched'
  | 'network_started'
  | 'submitted'
  | 'submitted_unconfirmed'
  | 'waiting_answer'
  | 'user_message_detected'
  | 'answer_detected'
  | 'collector_snapshot'
  | 'background_ack'
  | 'workspace_rendered'
  | 'generating'
  | 'complete'
  | 'failed';

/** 有界的提交确认信号；不得包含问题、回答或账号信息。 */
export type SubmissionEvidence =
  | 'new_answer'
  | 'new_user_message'
  | 'input_changed'
  | 'url_changed'
  | 'send_control_changed'
  | 'stop_control';

export type NativeVisibility = 'visible' | 'hidden' | 'prerender' | 'unknown';

export type GeminiBridgeReceiptStatus =
  | 'received'
  | 'target_missing'
  | 'target_disabled'
  | 'click_dispatched'
  | 'dispatch_error';

export interface GeminiBridgeReceipt {
  protocolVersion: number;
  bridgeBuild: string;
  capability: 'gemini-submit-receipt';
  taskMatched: boolean;
  attemptMatched: boolean;
  status: GeminiBridgeReceiptStatus;
  targetKind: 'inner_button' | 'aria_button' | 'host' | 'unknown';
  executionWorld: 'MAIN';
  lifecycleWakeStatus?: 'not_needed' | 'dispatched' | 'dispatch_error';
  lifecycleListenerCount?: number;
  receivedAtMs: number;
  completedAtMs: number;
}

export interface GeminiNetworkObservation {
  coverage: 'main_fetch_xhr';
  coverageStartedAtMs: number;
  coverageEndedAtMs: number;
  actualWindowMs: number;
  fetchCalls: number;
  xhrCalls: number;
  streamGenerateStarted: number;
  streamFetchStarted: number;
  streamXhrStarted: number;
  streamFetchHeadersReceived: number;
  streamFetchRejected: number;
  streamFetchAborted: number;
  streamFetchFailureCategories: Array<'AbortError' | 'TypeError' | 'other'>;
  streamFetchSignalAbortedAtStart: number;
  streamFetchSignalAbortedAtFailure: number;
  streamFetchResponseStatusCategories: Array<'2xx' | '3xx' | '4xx' | '5xx' | 'other'>;
  streamXhrLoaded: number;
  streamXhrErrored: number;
  streamXhrAborted: number;
  streamXhrTimedOut: number;
  streamXhrStatusCategories: Array<'2xx' | '3xx' | '4xx' | '5xx' | 'other'>;
  bardRpcStarted: number;
  fetchHeadersReceived: number;
  xhrCompleted: number;
  rejected: number;
  aborted: number;
  /** MAIN world page error count observed while this task was active. */
  mainErrors: number;
  /** MAIN world error categories only; no stack or message is retained. */
  mainErrorCategories: Array<'script_error' | 'resource_error' | 'unhandledrejection'>;
  onlineAtCoverageStart: boolean;
  completedResourceEntries: number;
  truncated: boolean;
  limitations: Array<'cached_function' | 'worker' | 'other_transport'>;
  /** 原生生命周期事件，仅含类型、相对时间和布尔状态。 */
  lifecycleEvents?: Array<{
    type: 'observation_started' | 'visibilitychange' | 'focus' | 'blur' | 'freeze' | 'resume' | 'pageshow' | 'pagehide';
    atMs: number;
    visibility: NativeVisibility;
    documentHasFocus: boolean;
    userActivationActive: boolean;
  }>;
}

/**
 * 提交动作派发后的有界调度取样：用于区分“站点否决了动作”与“动作之后的续行被后台饿死”。
 * 只有计数、布尔和毫秒，不含正文、URL、选择器或账号信息。
 */
export interface DeliveryProbe {
  windowMs: number;
  actualWindowMs?: number;
  rafFrames: number;
  timerTurns: number;
  idleCallbacks: number;
  idleDeadlineMs: number;
  postTaskCallbacks: number;
  postTaskDelayMs: number;
  messageTurns: number;
  intersectionCallbacks: number;
  transitionEvents: number;
  animationEvents: number;
  /** 取样窗口内新增的 PerformanceResourceTiming 条目数，只记数量不记地址。 */
  completedResourceEntries: number;
  /** 上述完成条目里路径属于站点 RPC 的数量（只按路径分类，不记录 URL）。 */
  completedRpcEntries: number;
  /** 上述条目里路径属于站点错误上报的数量；>0 说明页面抛过错。 */
  errorBeacons: number;
  /**
   * isolated 世界观察到的未捕获错误／未处理拒绝次数。**注意边界**：isolated 监听器
   * 看不到 MAIN 世界（站点脚本）的错误，所以这里为 0 只说明“扩展注入代码没抛错”，
   * 不能证明站点没抛错。真正的站点级异常只能靠控制台或 CDP `Log`／`Runtime` 域观察。
   */
  pageErrors: number;
  /**
   * 上述有界脱敏签名（最多 2 条，每条截断）。前缀 `«injected»` 表示来自扩展注入
   * 代码；已把问题文本替换为 `«q»`、完整 URL 压成 `文件名:行:列`。
   */
  errorSignatures: string[];
  /** MAIN 桥接派发的 Enter 是否被页面消费（defaultPrevented）；未观察到为 null。 */
  enterHandledByPage: boolean | null;
  /** 取样结束时输入框是否仍保留文本，只记布尔不记内容。 */
  editorRetainedInput: boolean;
  /** 取样窗口内仍停在起点、且自身时长有限的动画／过渡数量。 */
  stalledFiniteAnimations: number;
  editorFocused: boolean;
  selectionInEditor: boolean;
  sendControlMounted: boolean;
  sendControlEnabled: boolean;
  enterDefaultPrevented: boolean | null;
  /** 派发时刻的原生用户激活状态；不可由合成事件伪造。 */
  userActivationActive: boolean;
  /** 派发时刻的原生文档焦点；后台标签通常为 false。 */
  documentHasFocus: boolean;
  /** MAIN world 对提交请求的最终回执；缺失表示执行未知，不触发补发。 */
  bridgeReceipt?: GeminiBridgeReceipt;
  /** MAIN world 对 fetch/XHR 的有界生命周期计数；零计数不能外推到未覆盖通道。 */
  networkObservation?: GeminiNetworkObservation;
  /** MAIN 桥接实际驱动的待处理帧数量。 */
  mainRafCallbacks?: number;
}

/** 每阶段最多一项，数值在落盘前截断；不包含正文、URL 或账号字段。 */
export interface ResultDiagnostic {
  stage: ResultStage;
  ms: number;
  /** 相对批次创建时间的统一时间点；旧记录缺失时保持未知。 */
  atMs?: number;
  /** 当前阶段自身耗时；保留 ms 兼容旧报告。 */
  durationMs?: number;
  nativeVisibility?: NativeVisibility;
  schedulingDelayMs?: number;
  resultLength?: number;
  /** 仅提交阶段存在；有界计数，用于判定稀缺环节。 */
  delivery?: DeliveryProbe;
}

export interface SearchResultLink {
  title: string;
  url: string;
  snippet?: string;
}

export interface AggregatedResultItem {
  engine: SearchEngine;
  status: ResultStatus;
  tabId?: number;
  /** 结构化 Markdown 文本：用于渲染与展示。 */
  content: string;
  /** 纯文本：用于复制与旧会话兜底。 */
  plainText?: string;
  links: SearchResultLink[];
  updatedAt: number;
  error?: string;
  /** 稳定错误类别，供前端区分等待、失败与权限问题。 */
  errorCode?: string;
  /** 采集阶段与相对耗时（毫秒），仅用于诊断。 */
  diagnostics?: ResultDiagnostic[];
  /** 提交器观察到的确认信号，仅保存有限枚举。 */
  submissionEvidence?: SubmissionEvidence;
  /** 首次派发提交动作的本机会话时间，用于 30 秒展示阈值与防重恢复。 */
  submissionDispatchedAt?: number;
  diagnosticBuilds?: {
    runner: string;
    bridgeProtocol: number | 'unknown';
    bridge: string;
  };
}

export interface MultiSearchBatch {
  batchId: string;
  query: string;
  sourceTabId?: number;
  createdAt: number;
  updatedAt: number;
  /** 批次创建时的扩展版本；旧批次缺失时报告 unknown。 */
  createdVersion?: string;
  items: Record<SearchEngine, AggregatedResultItem>;
}

export interface LibrarySelection { collection: string; name: string; color: string | null }

export interface ShortcutItem {
  id: string;
  name: string;
  url: string;
  customIcon?: string; // 自定义上传的图标 Data URL 或选定图标
  libraryIcon?: LibrarySelection;
  bgColor?: string; // 单独设置的快捷方式背景色（HEX、RGBA 或空）
  createdAt: number;
}

export type ThemeMode = 'light' | 'dark' | 'system';
export type BackgroundType = 'solid' | 'gradient' | 'mist' | 'image' | 'browser';

export type WeatherProviderType = 'open-meteo' | 'qweather';
export type MultiEngineShortcut = string;

export interface UserConfig {
  layout: ShortcutLayout;
  wallpaperRevision?: string;
  theme: ThemeMode;
  bgType: BackgroundType;
  bgColorLight: string;
  bgColorDark: string;
  bgColor?: string;
  bgGradientLight: string;
  bgGradientDark: string;
  bgGradient?: string;
  bgMistPreset?: string;
  bgMaskOpacity?: number; // 0 ~ 100，自定义壁纸遮罩不透明度，0 为全透明
  multiEngineShortcut?: MultiEngineShortcut;
  searchHistoryEnabled?: boolean;
  weatherEnabled?: boolean;
  weatherProvider?: WeatherProviderType;
  qweatherApiKey?: string;
  qweatherApiHost?: string; // 和风天气专属 API Host (如 xxxxx.xy.qweatherapi.com)
  shortcuts: ShortcutItem[];
}

export interface AISearchTask {
  taskId: string;
  service: AIService;
  query: string;
  targetTabId: number;
  createdAt: number;
  status: 'pending' | 'submitting' | 'dispatched' | 'submitted_unconfirmed' | 'collecting' | 'done' | 'failed';
  batchId?: string;
  sourceTabId?: number;
  error?: string;
  /** 输入框未挂载时的自动页面恢复次数；会话级且最多一次。 */
  inputRetryCount?: number;
  /** 单次页面生命周期的提交尝试标识；用于 MAIN 桥接防重。 */
  submissionAttemptId?: string;
  /** 创建任务时的 runner 构建标识。 */
  runnerBuild?: string;
}

export type RuntimeMessage =
  | { type: 'START_AI_QUERY'; service: AIService; query: string; tabId?: number }
  | { type: 'START_MULTI_AI_QUERY'; query: string; selectedEngine: SearchEngine; authorizedEngines: SearchEngine[] }
  | { type: 'AI_TASK_STATUS_UPDATE'; service: AIService; status: string; message?: string }
  | { type: 'AI_SUBMISSION_DISPATCHED'; taskId: string; service: AIService; submissionAttemptId: string; dispatchMs: number; nativeVisibility: NativeVisibility; schedulingDelayMs: number }
  | { type: 'RESULT_BATCH_UPDATED'; batch: MultiSearchBatch }
  | { type: 'RESULT_COLLECTOR_UPDATE'; batchId: string; engine: SearchEngine; status: ResultStatus; content?: string; links?: SearchResultLink[]; error?: string; errorCode?: string; stage?: ResultStage; plainText?: string; diagnostics?: ResultDiagnostic[] }
  | { type: 'GET_LATEST_RESULT_BATCH'; sourceTabId?: number }
  | { type: 'CLEAR_RESULT_BATCH'; batchId: string }
  | { type: 'ACTIVATE_RESULT_TAB'; batchId: string; engine: SearchEngine }
  | { type: 'RE_COLLECT_RESULT'; batchId: string; engine: SearchEngine }
  | { type: 'RE_COLLECT_BATCH'; batchId: string }
  | { type: 'PULSE_RESULT_BATCH'; batchId: string }
  | { type: 'RESULT_WORKSPACE_RENDERED'; batchId: string; engine: SearchEngine; resultLength: number }
  | { type: 'AI_QUERY_COMPLETED'; taskId: string; success: boolean; error?: string }
  | { type: 'GET_ACTIVE_TASK'; tabId: number };
