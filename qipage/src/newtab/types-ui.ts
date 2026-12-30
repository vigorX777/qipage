import type {
  BackgroundType,
  MultiSearchBatch,
  SearchEngine,
  ShortcutItem,
  ThemeMode,
  UserConfig,
  WeatherProviderType
} from '../types';
import type { SearchHistoryEntry } from '../storage/search-history';
import type { ParsedBackupImport } from '../storage/backup';
import type { LocationResult, WeatherData } from '../utils/weather';
import type { ResultViewPreferences } from './result-workspace';
import type { ShortcutLayout } from '../utils/layout';

/** Liquid Glass 动效节拍偏好（本机独立存储，不污染 UserConfig Schema） */
export type OpticalTempo = 'quick' | 'default';

/** 本机光学展示偏好，持久化至 localStorage `qipage_optical_prefs_v1` */
export interface OpticalPrefs {
  opticalGrid: boolean;
  tempo: OpticalTempo;
  /** 呼吸柔雾持续动态漂移（默认开启） */
  mistBreathing: boolean;
  /** 呼吸柔雾鼠标跟随效果（默认开启） */
  mistCursorFollow: boolean;
}

export const OPTICAL_PREFS_STORAGE_KEY = 'qipage_optical_prefs_v1';

export const DEFAULT_OPTICAL_PREFS: OpticalPrefs = {
  opticalGrid: false,
  tempo: 'quick',
  mistBreathing: true,
  mistCursorFollow: true
};

/** 实际生效的深浅主题 */
export type EffectiveTheme = 'light' | 'dark';

/** 多引擎结果工作区三视图模式 */
export type ResultViewMode = 'compare' | 'focus' | 'tiles';

/** 快捷方式布局密度预设 */
export type ShortcutDensityPreset = 'relaxed' | 'balanced' | 'compact';

/** 全局通知参数（映射到 GlassToaster） */
export interface QipageToastAction {
  label: string;
  onClick: () => void;
}

export interface QipageToastOptions {
  title?: string;
  description?: string;
  variant?: 'default' | 'success' | 'warning' | 'error';
  duration?: number;
  /** 重要节点开启页面倾伏涟漪；高频微动作传 false 保持克制 */
  gather?: boolean;
  action?: QipageToastAction;
}

export type ShowToastFn = (message: string, options?: QipageToastOptions) => void;

/** 快捷方式编辑器弹窗状态 */
export interface ShortcutEditorState {
  open: boolean;
  mode: 'create' | 'edit';
  shortcut: ShortcutItem | null;
}

/** 天气连接测试结果 */
export interface WeatherTestResult {
  success: boolean;
  message: string;
}

/** 批量刷新结果反馈 */
export interface RefreshBatchOutcome {
  success: boolean;
  refreshed: number;
  failed: number;
}

/** 单条壁纸状态 */
export interface WallpaperState {
  objectUrl: string | null;
  hasLocalWallpaper: boolean;
  revision?: string;
  loading: boolean;
}

/** 天气运行时状态 */
export interface WeatherState {
  data: WeatherData | null;
  loading: boolean;
  error: string | null;
  customLocation: LocationResult | null;
}

/** 多引擎结果工作区运行时状态 */
export interface ResultBatchState {
  batch: MultiSearchBatch | null;
  collapsed: boolean;
  refreshing: boolean;
  viewMode: ResultViewMode;
  focusedEngine: SearchEngine;
  preferences: ResultViewPreferences;
}

// ============================================================================
// 全局 AppStore 接口（由 useQipageStore 提供）
// ============================================================================

export interface QipageStore {
  // --- 核心配置与主题 ---
  config: UserConfig;
  configLoaded: boolean;
  effectiveTheme: EffectiveTheme;
  systemDark: boolean;
  opticalPrefs: OpticalPrefs;
  currentTabId: number | undefined;
  appVersion: string;

  // --- 交互与面板状态 ---
  currentEngine: SearchEngine;
  multiEngineEnabled: boolean;
  multiEngineTargets: SearchEngine[];
  readingLayoutActive: boolean;
  shortcutsHidden: boolean;

  // --- 壁纸 ---
  wallpaper: WallpaperState;

  // --- 搜索历史 ---
  searchHistory: SearchHistoryEntry[];
  searchHistoryLoading: boolean;

  // --- 多引擎结果工作区 ---
  resultState: ResultBatchState;

  // --- 天气 ---
  weather: WeatherState;

  // --- 配置导入待确认 ---
  pendingBackupImport: ParsedBackupImport | null;

  // --- 配置与外观操作 ---
  updateConfig: (patch: Partial<UserConfig>) => Promise<UserConfig>;
  setTheme: (theme: ThemeMode, triggerEl?: HTMLElement | null) => Promise<void>;
  toggleThemeQuickly: (triggerEl?: HTMLElement | null) => Promise<void>;
  selectBackgroundChoice: (choice: string) => Promise<void>;
  setBgType: (bgType: BackgroundType) => Promise<void>;
  updateLayout: (patch: Partial<ShortcutLayout>) => Promise<void>;
  updateOpticalPrefs: (patch: Partial<OpticalPrefs>) => void;

  // --- 引擎与搜索态操作 ---
  setCurrentEngine: (engine: SearchEngine) => void;
  setMultiEngineEnabled: (enabled: boolean) => void;
  toggleMultiEngine: () => boolean;
  setMultiEngineTargets: (targets: SearchEngine[]) => void;
  setShortcutsHidden: (hidden: boolean) => void;
  toggleShortcutsHidden: () => boolean;

  // --- 快捷方式数据操作 ---
  addShortcut: (item: Omit<ShortcutItem, 'id' | 'createdAt'>) => Promise<ShortcutItem>;
  updateShortcut: (id: string, patch: Partial<Omit<ShortcutItem, 'id' | 'createdAt'>>) => Promise<void>;
  deleteShortcut: (id: string) => Promise<void>;
  reorderShortcuts: (nextShortcuts: ShortcutItem[]) => Promise<void>;

  // --- 壁纸操作 ---
  uploadWallpaper: (file: Blob) => Promise<void>;
  removeWallpaper: () => Promise<void>;

  // --- 搜索历史操作 ---
  reloadSearchHistory: () => Promise<SearchHistoryEntry[]>;
  recordSearchHistory: (query: string, engine: SearchEngine, multiEngine: boolean) => Promise<SearchHistoryEntry[]>;
  clearAllSearchHistory: () => Promise<void>;

  // --- 多引擎结果批次操作 ---
  acceptResultBatch: (batch: MultiSearchBatch) => void;
  restoreLatestResultBatch: () => Promise<void>;
  setResultCollapsed: (collapsed: boolean) => void;
  setResultViewMode: (mode: ResultViewMode) => void;
  setFocusedResultEngine: (engine: SearchEngine) => void;
  updateResultPreferences: (patch: ResultViewPreferences) => void;
  openResultTab: (batchId: string, engine: SearchEngine) => void;
  refreshAllResults: (batchId?: string) => Promise<RefreshBatchOutcome>;
  reCollectSingleResult: (batchId: string, engine: SearchEngine) => Promise<boolean>;
  clearResultBatch: (batchId?: string) => Promise<boolean>;
  getDiagnosticsReport: (batch?: MultiSearchBatch | null) => string | null;

  // --- 天气操作 ---
  loadWeather: (forceRefresh?: boolean) => Promise<WeatherData | null>;
  selectWeatherCity: (location: LocationResult) => Promise<WeatherData | null>;
  relocateWeather: () => Promise<WeatherData | null>;
  testWeatherConnection: (
    provider: WeatherProviderType,
    options?: { qweatherApiKey?: string; qweatherApiHost?: string }
  ) => Promise<WeatherTestResult>;

  // --- 配置导出与导入 ---
  exportConfigBackup: () => { filename: string; content: string };
  parseImportBackupFile: (file: File) => Promise<ParsedBackupImport>;
  cancelPendingBackupImport: () => void;
  confirmPendingBackupImport: () => Promise<UserConfig | null>;
}

// ============================================================================
// 七大核心业务场景 & 光学舞台组件 Props 契约
// ============================================================================

/** 场景 0：四态真实 DOM 光学折射舞台 */
export interface OpticalBackdropStageProps {
  config: UserConfig;
  effectiveTheme: EffectiveTheme;
  opticalGrid: boolean;
  mistBreathing: boolean;
  mistCursorFollow: boolean;
  wallpaperUrl: string | null;
  currentEngine: SearchEngine;
  multiEngineEnabled: boolean;
  readingLayoutActive: boolean;
  zenCentered?: boolean;
  brandHaloOffsetY?: number | null;
}

/** 场景 1：顶部 48px 黄金航线与全屏主题色浪切换 */
export interface TopHeaderBarProps {
  config: UserConfig;
  effectiveTheme: EffectiveTheme;
  opticalPrefs: OpticalPrefs;
  weather: WeatherState;
  readingLayoutActive: boolean;
  onOpenCreateShortcut: () => void;
  onToggleTheme: (triggerEl?: HTMLElement | null) => Promise<void> | void;
  onOpenSettings: () => void;
  onSelectBackgroundChoice: (choice: string) => Promise<void> | void;
  onUpdateLayout: (patch: Partial<ShortcutLayout>) => Promise<void> | void;
  onUpdateConfig: (patch: Partial<UserConfig>) => Promise<unknown> | void;
  onUpdateOpticalPrefs: (patch: Partial<OpticalPrefs>) => void;
  onRefreshWeather: () => Promise<unknown> | void;
  onSelectWeatherCity: (location: LocationResult) => Promise<unknown> | void;
  onOpenWeatherDialog: () => void;
}

/** 场景 2：液态多维指令中枢（Liquid Omni-Search Hub） */
export interface OmniSearchHubProps {
  config: UserConfig;
  effectiveTheme: EffectiveTheme;
  currentEngine: SearchEngine;
  multiEngineEnabled: boolean;
  multiEngineTargets: SearchEngine[];
  shortcuts: ShortcutItem[];
  searchHistory: SearchHistoryEntry[];
  readingLayoutActive: boolean;
  onSelectEngine: (engine: SearchEngine) => void;
  onSetMultiEngineEnabled: (enabled: boolean) => void;
  onSetMultiEngineTargets: (targets: SearchEngine[]) => void;
  onRecordHistory: (query: string, engine: SearchEngine, multiEngine: boolean) => Promise<unknown>;
  onBatchStarted: (batch: MultiSearchBatch) => void;
  onExecuteCommand: (commandId: 'toggle-theme' | 'open-weather' | 'open-settings' | 'create-shortcut' | 'export-config') => void;
  onClearHistoryRequest?: () => void;
  onNotify: ShowToastFn;
}

/** 场景 3：悬浮晶体快捷阵列（Crystal Shortcut Dock） */
export interface CrystalShortcutDockProps {
  shortcuts: ShortcutItem[];
  layout: ShortcutLayout;
  effectiveTheme: EffectiveTheme;
  readingLayoutActive: boolean;
  onReorderShortcuts: (nextShortcuts: ShortcutItem[]) => Promise<void> | void;
  onEditShortcut: (shortcut: ShortcutItem) => void;
  onUpdateShortcutBg: (id: string, bgColor?: string) => Promise<void> | void;
  onDeleteShortcut: (shortcut: ShortcutItem) => Promise<void> | void;
  onNotify: ShowToastFn;
}

/** 场景 4：多引擎并发结果工作区（5-AI Reading Studio） */
export interface MultiEngineStudioProps {
  resultState: ResultBatchState;
  effectiveTheme: EffectiveTheme;
  appVersion: string;
  onSetCollapsed: (collapsed: boolean) => void;
  onSetViewMode: (mode: ResultViewMode) => void;
  onSetFocusedEngine: (engine: SearchEngine) => void;
  onUpdatePreferences: (patch: ResultViewPreferences) => void;
  onOpenOriginalTab: (batchId: string, engine: SearchEngine) => void;
  onRefreshAll: (batchId: string) => Promise<RefreshBatchOutcome>;
  onReCollectEngine: (batchId: string, engine: SearchEngine) => Promise<boolean>;
  onClearBatch: (batchId: string) => Promise<boolean>;
  onGetDiagnosticsReport: (batch: MultiSearchBatch) => string | null;
  onNotify: ShowToastFn;
}

/** 场景 5A：气候速览浮层（GlassPopover 内容） */
export interface WeatherPopoverContentProps {
  weather: WeatherState;
  onRefresh: () => Promise<unknown> | void;
  onSelectCity: (location: LocationResult) => Promise<unknown> | void;
  onOpenFullForecast: () => void;
}

/** 场景 5B：完整 7 日气象台弹窗（GlassDialog） */
export interface WeatherDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  weather: WeatherState;
  onRefresh: () => Promise<unknown> | void;
  onSelectCity: (location: LocationResult) => Promise<unknown> | void;
  onRelocate: () => Promise<WeatherData | null | void> | void;
  onNotify: ShowToastFn;
}

/** 场景 6：快捷方式编辑器与 15,705 离线图标库（Apple HIG GlassDialog） */
export interface ShortcutEditorDialogProps {
  open: boolean;
  mode: 'create' | 'edit';
  shortcut: ShortcutItem | null;
  effectiveTheme: EffectiveTheme;
  onOpenChange: (open: boolean) => void;
  onSave: (payload: {
    id?: string;
    name: string;
    url: string;
    customIcon?: string;
    libraryIcon?: ShortcutItem['libraryIcon'];
    bgColor?: string;
  }) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  onNotify: ShowToastFn;
}

/** 场景 7：右侧 420px 光学设置检查器（Liquid Inspector） */
export interface SettingsInspectorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: UserConfig;
  effectiveTheme: EffectiveTheme;
  opticalPrefs: OpticalPrefs;
  wallpaper: WallpaperState;
  weather: WeatherState;
  searchHistoryCount: number;
  pendingBackupImport: ParsedBackupImport | null;
  onUpdateConfig: (patch: Partial<UserConfig>) => Promise<unknown>;
  onSetTheme: (theme: ThemeMode, triggerEl?: HTMLElement | null) => Promise<void>;
  onSelectBackgroundChoice: (choice: string) => Promise<void>;
  onUpdateLayout: (patch: Partial<ShortcutLayout>) => Promise<void>;
  onUpdateOpticalPrefs: (patch: Partial<OpticalPrefs>) => void;
  onUploadWallpaper: (file: Blob) => Promise<void>;
  onRemoveWallpaper: () => Promise<void>;
  onOpenWeatherDialog: () => void;
  onTestWeatherProvider: (
    provider: WeatherProviderType,
    options?: { qweatherApiKey?: string; qweatherApiHost?: string }
  ) => Promise<WeatherTestResult>;
  onExportBackup: () => { filename: string; content: string };
  onSelectImportFile: (file: File) => Promise<ParsedBackupImport>;
  onCancelPendingImport: () => void;
  onConfirmPendingImport: () => Promise<UserConfig | null>;
  onClearSearchHistory: () => Promise<void>;
  onNotify: ShowToastFn;
}
