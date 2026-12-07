import type { LibrarySelection, SearchEngine, AIService, MultiSearchBatch, ShortcutItem, UserConfig, ThemeMode, WeatherProviderType } from '../types';
import {
  getConfig,
  normalizeConfig,
  saveConfig,
  replaceConfig,
  onConfigChange,
  DEFAULT_CONFIG,
  DEFAULT_GRADIENTS_LIGHT,
  DEFAULT_GRADIENTS_DARK
} from '../storage/config';
import {
  createBackupFilename,
  createBackupPayload,
  MAX_BACKUP_FILE_BYTES,
  parseBackupJson,
  serializeBackup,
  type ParsedBackupImport
} from '../storage/backup';
import { saveBackgroundImage, getBackgroundImage, removeBackgroundImage } from '../storage/idb-image';
import { normalizeUrl, isValidUrl } from '../utils/url';
import { getFaviconUrl, getFallbackLetter, getLetterColor } from '../utils/favicon';
import { processIconFile } from '../utils/icons';
import { getBrandCandidates, getBuiltinShortcutIcon, getOnlineFaviconChannels } from '../utils/brand-icons';
import { discoverIcons, type IconCandidate } from '../utils/icon-discovery';
import { appearance } from '../utils/appearance';
import { normalizeLayout, sameShortcuts } from '../utils/layout';
import { DENSITIES, backgroundPatch, selectedBackground, themePatch } from './settings-options';
import { createShortcutGrid } from './shortcut-grid';
import {
  detectLocation,
  fetchWeather,
  getCachedWeather,
  clearWeatherCache,
  testWeatherProvider,
  calculateBarRangePercents,
  calculateCurrentTempIndicator,
  createGradientString,
  saveCustomLocation,
  getSavedLocation,
  clearCustomLocation,
  searchCityLocation,
  POPULAR_CITIES,
  type WeatherData
} from '../utils/weather';
import { renderBasmiliusIconHtml } from '../utils/weather-icons';
import { BRAND_HERO_CONFIG } from './brand-hero-config';
import { FlipTransitionController, EngineSwitchCoordinator, type FlipStage } from './flip-transition';
import {
  createShortcutMatcher,
  formatBinding,
  parseShortcut,
  stepFromEvent,
  TWO_STEP_MAX_MS,
  type ShortcutStep
} from './shortcut-binding';
import {
  createResultWorkspace,
  buildDiagnosticsReport,
  readResultPreferences,
  replaceResultPreferences
} from './result-workspace';
import { RESULT_PULSE_MAX_MS, resultBatchNeedsPulse } from './result-pulse';
import { ALL_RESULT_ORIGINS, hasResultPermission, RESULT_ORIGINS } from '../utils/result-permissions';
import { addSearchHistory, clearSearchHistory, getSearchHistory, type SearchHistoryEntry } from '../storage/search-history';

// ==========================================
// 状态管理
// ==========================================
let currentConfig: UserConfig;
let currentEngine: SearchEngine = 'google';
let isComposing = false; // 中文输入法状态守卫
let editingShortcutId: string | null = null;
let deletingShortcutId: string | null = null;
let pendingConfigImport: ParsedBackupImport | null = null;
let currentWallpaperObjectUrl: string | null = null;
let backgroundGeneration = 0;
let wallpaperRevision: string | undefined;
let iconRequest: AbortController | null = null;
let pendingWrites = 0;
let localRevision = 0;
let currentDialogCustomIcon: string | null = null;
let currentDialogLibraryIcon: LibrarySelection | undefined;
let currentDialogBgColor: string | undefined = undefined;
let currentWeatherData: WeatherData | null = null;
let multiEngineEnabled = false;
let isSubmittingSearch = false;
let lastSubmittedQuery = '';
let lastSubmittedAt = 0;
let currentNewtabId: number | undefined;
let latestResultCreatedAt = 0;
let activeResultBatch: MultiSearchBatch | null = null;
let resultPulseTimer: number | undefined;
let resultPulseRunning = false;
let resultPulseRenewal: { batchId: string; expiresAt: number } | undefined;
let acceptedResultBatchId: string | undefined;
let clearedResultBatchId: string | undefined;
const RESULT_PULSE_TIMEOUT_MS = 3500;
/** 同一问题在该时间窗内重复提交只派发一次，避免快速回车重复开页。 */
const SUBMIT_DEDUPE_MS = 1200;

// ==========================================
// DOM 元素引用
// ==========================================
const htmlEl = document.documentElement;
const bgLayer = document.getElementById('bg-layer') as HTMLDivElement;
const bgScrim = document.getElementById('bg-scrim') as HTMLDivElement;
const themeToggleBtn = document.getElementById('theme-toggle-btn') as HTMLButtonElement;
const iconSun = document.getElementById('icon-theme-sun') as unknown as SVGElement;
const iconMoon = document.getElementById('icon-theme-moon') as unknown as SVGElement;

const searchStage = document.getElementById('search-stage') as HTMLDivElement | null;
const searchBoxWrapper = document.querySelector('.search-box-wrapper') as HTMLDivElement | null;
const searchInput = document.getElementById('search-input') as HTMLTextAreaElement;
const searchClearBtn = document.getElementById('search-clear-btn') as HTMLButtonElement;
const searchMultiToggle = document.getElementById('search-multi-toggle') as HTMLButtonElement | null;
const searchSubmitBtn = document.getElementById('search-submit-btn') as HTMLButtonElement;
const searchHistoryToggle = document.getElementById('search-history-toggle') as HTMLButtonElement | null;
const searchHistoryPanel = document.getElementById('search-history-panel') as HTMLElement | null;
const searchHistoryList = document.getElementById('search-history-list') as HTMLElement | null;
const searchHistoryClear = document.getElementById('search-history-clear') as HTMLButtonElement | null;
const engineTabs = document.querySelectorAll<HTMLButtonElement>('.engine-tab');
const resultWorkspaceRoot = document.getElementById('result-workspace') as HTMLElement;
const resultWorkspaceRestore = document.getElementById('result-workspace-restore') as HTMLButtonElement | null;
const resultWorkspaceClear = document.getElementById('result-workspace-clear') as HTMLButtonElement | null;
const resultWorkspaceCollapsed = document.getElementById('result-workspace-collapsed') as HTMLElement | null;

function autoResizeSearchInput(): void {
  if (!searchInput) return;
  const hasQuery = searchInput.value.trim().length > 0;
  searchBoxWrapper?.classList.toggle('has-query', hasQuery);
  if (searchInput.value.length === 0) {
    searchInput.style.height = '';
    searchInput.style.overflowY = 'hidden';
    return;
  }
  const minHeight = Number.parseFloat(getComputedStyle(searchInput).minHeight) || 62;
  searchInput.style.height = 'auto';
  const scrollHeight = searchInput.scrollHeight;
  const targetHeight = Math.min(Math.max(scrollHeight, minHeight), 180);
  searchInput.style.height = `${targetHeight}px`;
  searchInput.style.overflowY = scrollHeight > 180 ? 'auto' : 'hidden';
}

function cloneEngineIcon(engine: SearchEngine): Node | null {
  const source = document.querySelector<HTMLElement>(`.engine-tab[data-engine="${engine}"] .engine-tab-icon`);
  if (!source) return null;
  const clone = source.cloneNode(true) as HTMLElement;
  for (const element of clone.querySelectorAll<HTMLElement>('[id]')) {
    const previous = element.id;
    const next = `${previous}-result-${engine}`;
    element.id = next;
    for (const target of clone.querySelectorAll<HTMLElement>('[fill], [stroke]')) {
      if (target.getAttribute('fill') === `url(#${previous})`) target.setAttribute('fill', `url(#${next})`);
      if (target.getAttribute('stroke') === `url(#${previous})`) target.setAttribute('stroke', `url(#${next})`);
    }
  }
  return clone;
}

const resultWorkspace = createResultWorkspace({
  root: resultWorkspaceRoot,
  restoreButton: resultWorkspaceRestore,
  clearButton: resultWorkspaceClear,
  collapsedRoot: resultWorkspaceCollapsed,
  iconFor: cloneEngineIcon,
  onOpen: (batchId, engine) => {
    void chrome.runtime.sendMessage({ type: 'ACTIVATE_RESULT_TAB', batchId, engine });
  },
  onRefreshAll: async batchId => {
    resultPulseRenewal = { batchId, expiresAt: Date.now() + RESULT_PULSE_MAX_MS };
    try {
      const response = await chrome.runtime.sendMessage({ type: 'RE_COLLECT_BATCH', batchId }) as {
        success?: boolean;
        refreshed?: number;
        failed?: number;
      } | undefined;
      if (!response?.success) {
        showToast('刷新失败：没有可读取的结果页面', 5000);
        return;
      }
      const failed = response.failed ?? 0;
      showToast(failed > 0
        ? `已刷新 ${response.refreshed ?? 0} 个页面，${failed} 个页面暂时无法读取`
        : '已重新读取全部结果页面');
    } catch {
      showToast('刷新失败，请稍后再试');
    }
  },
  onClear: async batchId => {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'CLEAR_RESULT_BATCH', batchId });
      if (!response?.success) {
        showToast('关闭失败，请稍后再试');
        return false;
      }
      clearedResultBatchId = batchId;
      activeResultBatch = null;
      acceptedResultBatchId = undefined;
      resultPulseRenewal = undefined;
      stopResultPulse();
      showToast('已清空当前多引擎结果');
      return true;
    } catch {
      showToast('关闭失败，请稍后再试');
      return false;
    }
  },
  // 一键诊断：把当前批次的阶段与取样整理成 JSON，让用户不必打开 Service Worker
  // 控制台（Chrome 还会拦截那里的粘贴）。只含计数与状态，不含问题或回答正文。
  diagnosticsReport: batch => buildDiagnosticsReport(batch, chrome.runtime.getManifest().version),
  onCopy: text => {
    navigator.clipboard.writeText(text).then(
      () => showToast('内容已复制到剪贴板'),
      () => showToast('复制失败，请手动选择内容复制')
    );
  },
  /** 结果区出现时进入阅读布局：顶部收紧、快捷方式上移，为回答腾出高度。 */
  onLayoutChange: active => {
    document.body.classList.toggle('reading-layout', active);
  }
});

const shortcutsGrid = document.getElementById('shortcuts-grid') as HTMLDivElement;
const shortcutDialog = document.getElementById('shortcut-dialog') as HTMLDialogElement;
const shortcutForm = document.getElementById('shortcut-form') as HTMLFormElement;
const shortcutDialogTitle = document.getElementById('shortcut-dialog-title') as HTMLHeadingElement;
const scNameInput = document.getElementById('sc-name-input') as HTMLInputElement;
const scUrlInput = document.getElementById('sc-url-input') as HTMLInputElement;
const scEditActions = document.getElementById('sc-edit-actions') as HTMLDivElement;
const scDeleteBtn = document.getElementById('sc-delete-btn') as HTMLButtonElement;
const dialogCancelBtn = document.getElementById('dialog-cancel-btn') as HTMLButtonElement;
const dialogCloseBtn = document.getElementById('dialog-close-btn') as HTMLButtonElement;

// 图标预览与获取/上传 DOM
const dialogIconPreviewBox = document.getElementById('dialog-icon-preview-box') as HTMLDivElement;
const btnFetchIcon = document.getElementById('btn-fetch-icon') as HTMLButtonElement;
const btnUploadIcon = document.getElementById('btn-upload-icon') as HTMLButtonElement;
const btnResetIcon = document.getElementById('btn-reset-icon') as HTMLButtonElement;
const shortcutIconFileInput = document.getElementById('shortcut-icon-file-input') as HTMLInputElement;
const shortcutColorSwatches = document.getElementById('shortcut-color-swatches') as HTMLDivElement | null;
const scBgColorInput = document.getElementById('sc-bgcolor-input') as HTMLInputElement | null;
const scBgColorResetBtn = document.getElementById('sc-bgcolor-reset-btn') as HTMLButtonElement | null;
const searchSection = document.querySelector('.search-section') as HTMLElement | null;

/** 同步搜索引擎到 <html>，驱动全页品牌环境光（.brand-page-ambient）、Hero、Switcher 与搜索框配色 */
function applyEngine(engine: SearchEngine) {
  document.documentElement.dataset.engine = engine;
  if (searchSection) searchSection.dataset.engine = engine;
}

const confirmDialog = document.getElementById('confirm-dialog') as HTMLDialogElement;
const confirmCancelBtn = document.getElementById('confirm-cancel-btn') as HTMLButtonElement;
const confirmOkBtn = document.getElementById('confirm-ok-btn') as HTMLButtonElement;

const settingsOpenBtn = document.getElementById('settings-open-btn') as HTMLButtonElement;
const settingsCloseBtn = document.getElementById('settings-close-btn') as HTMLButtonElement;
const settingsDrawer = document.getElementById('settings-drawer') as HTMLElement;
const settingsOverlay = document.getElementById('settings-overlay') as HTMLDivElement;

const themeSegmentBtns = document.querySelectorAll<HTMLButtonElement>('#theme-options .segment-btn');
const backgroundCards = document.querySelectorAll<HTMLButtonElement>('[data-background]');
const backgroundCustom = document.getElementById('background-custom')!;
const bgImagePanel = document.getElementById('bg-image-panel')!;
const customColorInput = document.getElementById('custom-color-input') as HTMLInputElement;
const weatherEnabledInput = document.getElementById('weather-enabled') as HTMLInputElement;
const searchHistoryEnabledInput = document.getElementById('search-history-enabled') as HTMLInputElement | null;
let customBackgroundOpen = false;
let hasSavedWallpaper = false;
let weatherDraftDirty = false;
let weatherInitialized = false;
let weatherGeneration = 0;

const uploadDropzone = document.getElementById('upload-dropzone') as HTMLDivElement;
const imageFileInput = document.getElementById('image-file-input') as HTMLInputElement;
const imagePreviewWrapper = document.getElementById('image-preview-wrapper') as HTMLDivElement;
const imagePreview = document.getElementById('image-preview') as HTMLImageElement;
const removeImageBtn = document.getElementById('remove-image-btn') as HTMLButtonElement;
const bgMaskOpacitySlider = document.getElementById('bg-mask-opacity-slider') as HTMLInputElement | null;
const bgMaskOpacityValue = document.getElementById('bg-mask-opacity-value') as HTMLOutputElement | null;
const toastContainer = document.getElementById('toast-container') as HTMLDivElement;

const multiEngineShortcutInput = document.getElementById('multi-engine-shortcut-input') as HTMLInputElement | null;
const multiEngineShortcutClearBtn = document.getElementById('multi-engine-shortcut-clear') as HTMLButtonElement | null;
let isRecordingShortcut = false;
let recordingFirstStep: ShortcutStep | null = null;
let recordingTimer: number | null = null;
let shortcutMatcher = createShortcutMatcher(null);

// 天气卡片与详情弹窗 DOM
const weatherWidget = document.getElementById('weather-widget') as HTMLDivElement | null;
const weatherLoading = document.getElementById('weather-loading') as HTMLDivElement | null;
const weatherContent = document.getElementById('weather-content') as HTMLDivElement | null;
const weatherCompactIcon = document.getElementById('weather-compact-icon') as HTMLDivElement | null;
const weatherLiveTime = document.getElementById('weather-live-time') as HTMLSpanElement | null;
const weatherLiveDate = document.getElementById('weather-live-date') as HTMLSpanElement | null;
const weatherCompactTemp = document.getElementById('weather-compact-temp') as HTMLSpanElement | null;
const weatherCompactDesc = document.getElementById('weather-compact-desc') as HTMLSpanElement | null;
const weatherCompactCity = document.getElementById('weather-compact-city') as HTMLSpanElement | null;

const weatherDialog = document.getElementById('weather-dialog') as HTMLDialogElement | null;
const weatherDialogCloseBtn = document.getElementById('weather-dialog-close-btn') as HTMLButtonElement | null;
const weatherRefreshBtn = document.getElementById('weather-refresh-btn') as HTMLButtonElement | null;
const weatherRelocateBtn = document.getElementById('weather-relocate-btn') as HTMLButtonElement | null;

const weatherCitySearchInput = document.getElementById('weather-city-search-input') as HTMLInputElement | null;
const weatherCitySearchBtn = document.getElementById('weather-city-search-btn') as HTMLButtonElement | null;
const weatherCityChips = document.getElementById('weather-city-chips') as HTMLDivElement | null;
const weatherCitySearchResults = document.getElementById('weather-city-search-results') as HTMLDivElement | null;

const weatherDetailCity = document.getElementById('weather-detail-city') as HTMLSpanElement | null;
const weatherUpdateTime = document.getElementById('weather-update-time') as HTMLSpanElement | null;

// Clock-Weather-Card Modal DOM
const cwcTodayIcon = document.getElementById('cwc-today-icon') as HTMLDivElement | null;
const cwcTodayDesc = document.getElementById('cwc-today-desc') as HTMLSpanElement | null;
const cwcTodayTemp = document.getElementById('cwc-today-temp') as HTMLSpanElement | null;
const cwcForecastList = document.getElementById('cwc-forecast-list') as HTMLDivElement | null;

const metricApparent = document.getElementById('metric-apparent') as HTMLElement | null;
const metricHumidity = document.getElementById('metric-humidity') as HTMLElement | null;
const metricWind = document.getElementById('metric-wind') as HTMLElement | null;
const metricPrecipitation = document.getElementById('metric-precipitation') as HTMLElement | null;

const sunRiseTime = document.getElementById('sun-rise-time') as HTMLSpanElement | null;
const sunSetTime = document.getElementById('sun-set-time') as HTMLSpanElement | null;

// 天气数据源设置与展示 DOM
const weatherProviderBadge = document.getElementById('weather-provider-badge') as HTMLButtonElement | null;
const weatherProviderBadgeText = document.getElementById('weather-provider-badge-text') as HTMLSpanElement | null;
const weatherNoticeBanner = document.getElementById('weather-notice-banner') as HTMLDivElement | null;
const currentWeatherProviderTag = document.getElementById('current-weather-provider-tag') as HTMLSpanElement | null;
const weatherProviderBtns = document.querySelectorAll<HTMLButtonElement>('#weather-provider-options .segment-btn');
const providerPanelOpenMeteo = document.getElementById('provider-panel-open-meteo') as HTMLDivElement | null;
const providerPanelQWeather = document.getElementById('provider-panel-qweather') as HTMLDivElement | null;
const qweatherKeyInput = document.getElementById('qweather-key-input') as HTMLInputElement | null;
const qweatherHostInput = document.getElementById('qweather-host-input') as HTMLInputElement | null;
const toggleQweatherKeyBtn = document.getElementById('toggle-qweather-key-btn') as HTMLButtonElement | null;
const providerVerifyFeedback = document.getElementById('provider-verify-feedback') as HTMLDivElement | null;
const testWeatherProviderBtn = document.getElementById('test-weather-provider-btn') as HTMLButtonElement | null;
const saveWeatherProviderBtn = document.getElementById('save-weather-provider-btn') as HTMLButtonElement | null;

// 配置迁移（导出 / 导入）DOM
const exportConfigBtn = document.getElementById('export-config-btn') as HTMLButtonElement | null;
const importConfigBtn = document.getElementById('import-config-btn') as HTMLButtonElement | null;
const importConfigFileInput = document.getElementById('import-config-file-input') as HTMLInputElement | null;
const importConfigDialog = document.getElementById('import-config-dialog') as HTMLDialogElement | null;
const importDialogCloseBtn = document.getElementById('import-dialog-close-btn') as HTMLButtonElement | null;
const importCancelBtn = document.getElementById('import-cancel-btn') as HTMLButtonElement | null;
const importConfirmBtn = document.getElementById('import-confirm-btn') as HTMLButtonElement | null;
const importSummaryList = document.getElementById('import-summary-list') as HTMLDListElement | null;
const importWarningsList = document.getElementById('import-warnings-list') as HTMLUListElement | null;

// ==========================================
// 初始化流程
// ==========================================
async function init() {
  currentConfig = await getConfig();
  try {
    currentNewtabId = (await chrome.tabs.getCurrent())?.id;
  } catch {
    currentNewtabId = undefined;
  }

  // 1. 初始化主题与背景
  applyTheme(currentConfig.theme);
  await applyBackground(currentConfig);

  // 2. 初始化搜索板块
  initSearch();

  // 3. 初始化快捷方式网格（高清版）
  renderShortcuts();

  // 4. 初始化设置抽屉
  initSettings();

  // 5. 初始化弹窗内图标操作
  initShortcutDialogIconHandlers();

  requestAnimationFrame(() => requestAnimationFrame(() => htmlEl.classList.add('appearance-ready')));
  window.addEventListener('unhandledrejection', event => {
    showToast(`操作失败：${event.reason instanceof Error ? event.reason.message : String(event.reason)}`);
  });
  // 6. 监听多标签页同步
  onConfigChange(newConfig => { if (!pendingWrites) receiveConfig(newConfig); });

  // 7. 系统深浅色联动监听
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (currentConfig.theme === 'system') receiveConfig(currentConfig);
  });

  // 8. 初始化天气服务
  initWeather();

  // 9. 恢复当前启页最近一次仍有效的多引擎结果。
  void restoreLatestResultBatch();
}

// ==========================================
// 主题控制（与首屏缓存同步）
// ==========================================
function applyTheme(theme: ThemeMode) {
  const effectiveTheme = appearance.resolve({ theme }, window.matchMedia('(prefers-color-scheme: dark)').matches).theme;
  htmlEl.setAttribute('data-theme', effectiveTheme);
  htmlEl.style.colorScheme = effectiveTheme;
  if (effectiveTheme === 'dark') {
    iconSun.classList.add('hidden');
    iconMoon.classList.remove('hidden');
  } else {
    iconSun.classList.remove('hidden');
    iconMoon.classList.add('hidden');
  }
}

function receiveConfig(next: UserConfig) {
  const shortcutChanged = currentConfig.multiEngineShortcut !== next.multiEngineShortcut;
  const weatherChanged = currentConfig.weatherEnabled !== next.weatherEnabled || currentConfig.weatherProvider !== next.weatherProvider ||
    currentConfig.qweatherApiKey !== next.qweatherApiKey || currentConfig.qweatherApiHost !== next.qweatherApiHost;
  const gridChanged = !sameShortcuts(currentConfig.shortcuts, next.shortcuts) ||
    (['iconSize', 'iconRadius', 'rows', 'columns'] as const).some(key => currentConfig.layout[key] !== next.layout[key]);
  currentConfig = next;
  const historyEnabled = next.searchHistoryEnabled !== false;
  searchHistoryToggle?.classList.toggle('hidden', !historyEnabled);
  if (!historyEnabled) {
    searchHistoryPanel?.classList.add('hidden');
    searchHistoryToggle?.setAttribute('aria-expanded', 'false');
  }
  if (shortcutChanged) shortcutMatcher = createShortcutMatcher(parseShortcut(next.multiEngineShortcut));
  weatherWidget?.classList.toggle('hidden', next.weatherEnabled === false);
  if (weatherChanged) {
    weatherGeneration++;
    currentWeatherData = null;
    weatherContent?.classList.add('hidden');
    weatherLoading?.classList.remove('hidden');
    if (weatherInitialized && next.weatherEnabled !== false) void loadWeather();
  }
  applyTheme(next.theme);
  void applyBackground(next).then(() => { if (currentConfig === next) syncSettingsUI(); });
  if (gridChanged) renderShortcuts();
  syncSettingsUI();
}
/** Preview immediately; writes remain ordered and stale completions never overwrite newer input. */
async function updateConfig(patch: Partial<UserConfig>) {
  const revision = ++localRevision;
  pendingWrites++;
  receiveConfig(normalizeConfig({ ...currentConfig, ...patch }));
  try {
    const saved = await saveConfig(patch);
    if (revision === localRevision) receiveConfig(saved);
  } finally {
    pendingWrites--;
    if (!pendingWrites) {
      const latest = await getConfig();
      if (!pendingWrites && revision === localRevision) receiveConfig(latest);
    }
  }
}
async function toggleThemeQuickly() {
  await updateConfig({ theme: htmlEl.getAttribute('data-theme') === 'dark' ? 'light' : 'dark', ...(currentConfig.bgType === 'browser' ? { bgType: 'solid' as const } : {}) });
}

function applyScrimOpacity(opacity: number) {
  const safe = Math.max(0, Math.min(100, opacity));
  if (safe === 0) {
    bgScrim.style.display = 'none';
    htmlEl.setAttribute('data-scrim-zero', 'true');
  } else {
    bgScrim.style.display = 'block';
    htmlEl.removeAttribute('data-scrim-zero');
    document.documentElement.style.setProperty('--scrim-opacity', String(safe / 100));
  }
}

// ==========================================
// 背景控制（自动匹配当前深浅主题）
// ==========================================
async function applyBackground(config: UserConfig) {
  const generation = ++backgroundGeneration;
  htmlEl.dataset.bgType = config.bgType;
  appearance.cache(config);
  const resolved = appearance.resolve(config, matchMedia('(prefers-color-scheme: dark)').matches);
  htmlEl.style.background = resolved.background;
  htmlEl.style.setProperty('--initial-background', resolved.background);
  if (config.bgType !== 'image') {
    bgLayer.style.background = resolved.background;
    bgScrim.style.display = 'none';
    htmlEl.removeAttribute('data-scrim-zero');
    if (currentWallpaperObjectUrl) URL.revokeObjectURL(currentWallpaperObjectUrl);
    currentWallpaperObjectUrl = null;
    wallpaperRevision = undefined;
    return;
  }
  if (currentWallpaperObjectUrl && wallpaperRevision === config.wallpaperRevision) {
    applyScrimOpacity(config.bgMaskOpacity ?? 0);
    return;
  }
  applyScrimOpacity(config.bgMaskOpacity ?? 0);
  const blob = await getBackgroundImage();
  if (generation !== backgroundGeneration) return;
  if (!blob) {
    if (currentWallpaperObjectUrl) URL.revokeObjectURL(currentWallpaperObjectUrl);
    currentWallpaperObjectUrl = null; wallpaperRevision = undefined;
    bgLayer.style.background = resolved.color;
    bgScrim.style.display = 'none';
    htmlEl.removeAttribute('data-scrim-zero');
    return;
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image(); image.src = url; await image.decode();
    if (generation !== backgroundGeneration) { URL.revokeObjectURL(url); return; }
    const previous = currentWallpaperObjectUrl;
    currentWallpaperObjectUrl = url; wallpaperRevision = config.wallpaperRevision;
    bgLayer.style.background = `url("${url}") center/cover no-repeat`;
    applyScrimOpacity(config.bgMaskOpacity ?? 0);
    imagePreview.src = url;
    if (!appearance.hasWallpaperPreview(config.wallpaperRevision)) {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 320 / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
      appearance.cacheWallpaper(canvas.toDataURL('image/webp', .7), config.wallpaperRevision);
    }
    if (previous) URL.revokeObjectURL(previous);
  } catch {
    URL.revokeObjectURL(url);
    if (generation === backgroundGeneration) showToast('背景图片无法解码');
  }
}

// ==========================================
// 搜索区域 Brand Backdrop 背景品牌层
// 统一规范：始终为 [Logo 在左] + [Wordmark 在右] 的 Brand Lockup 形式
// Logo 视觉高度控制在文字视觉高度的 55%～65%，间距 16～24px
// ==========================================
let heroIdCounter = 0;

function createBrandBackdropItem(engine: SearchEngine, suffix?: string): HTMLDivElement {
  const cfg = BRAND_HERO_CONFIG[engine];
  const item = document.createElement('div');
  item.className = `brand-backdrop-item brand-hero-item brand-item-${engine}`;
  item.dataset.engine = engine;

  let content = '';
  if (cfg && cfg.hasLogo && cfg.svgSymbol) {
    let symbol = cfg.svgSymbol;
    if (suffix) {
      symbol = symbol.replace(/id="([^"]+)"/g, `id="$1-${suffix}"`);
      symbol = symbol.replace(/url\(#([^)]+)\)/g, `url(#$1-${suffix})`);
    }
    content += `<span class="brand-backdrop-symbol brand-hero-symbol" aria-hidden="true">${symbol}</span>`;
  }
  const wordmark = cfg ? cfg.wordmark : engine;
  const lockupClasses = engine === 'google'
    ? 'brand-hero-lockup brand-google-lockup'
    : `brand-hero-lockup brand-${engine}-lockup`;
  content += `<div class="${lockupClasses}">
    <span class="brand-backdrop-text brand-hero-wordmark">${wordmark}</span>
  </div>`;

  item.innerHTML = content;
  return item;
}

function updateBrandBackdrop(engine: SearchEngine, immediate = false) {
  const container = document.getElementById('brand-backdrop') || document.getElementById('brand-hero-stage');
  if (!container) return;

  const currentActive = container.querySelector('.brand-backdrop-item.active, .brand-hero-item.active') as HTMLElement | null;
  if (currentActive && currentActive.dataset.engine === engine) {
    return;
  }

  if (immediate || !currentActive) {
    container.innerHTML = '';
    const item = createBrandBackdropItem(engine);
    item.classList.add('active');
    container.appendChild(item);
    return;
  }

  // 立即清理任何遗留的离开中元素（防止高频快速切换时 DOM 累积）
  container.querySelectorAll('.brand-backdrop-item.leaving, .brand-hero-item.leaving').forEach(el => el.remove());

  currentActive.classList.remove('active');
  currentActive.classList.add('leaving');
  setTimeout(() => {
    currentActive.remove();
  }, 400);

  const incoming = createBrandBackdropItem(engine);
  container.appendChild(incoming);
  void incoming.offsetHeight; // 强制重绘，触发平滑 Y 轴位移与透明度过渡
  incoming.classList.add('active');
}

// ==========================================
// 搜索板块交互
// ==========================================
function initSearch() {
  const glider = document.getElementById('engine-tab-glider') as HTMLElement | null;

  function updateGlider(tab: HTMLElement | null, immediate = false) {
    if (!glider || !tab) return;
    const left = tab.offsetLeft;
    const width = tab.offsetWidth;
    if (immediate) {
      glider.style.transition = 'none';
    }
    glider.style.transform = `translateX(${left}px)`;
    glider.style.width = `${width}px`;
    if (immediate) {
      void glider.offsetHeight;
      glider.style.transition = '';
    }
  }

  if (searchSection) {
    applyEngine(currentEngine);
  }

  const initialTab = Array.from(engineTabs).find(t => t.dataset.engine === currentEngine) || engineTabs[0];
  if (initialTab) {
    engineTabs.forEach(t => {
      const isActive = t === initialTab;
      t.classList.toggle('active', isActive);
      t.setAttribute('aria-selected', String(isActive));
    });
    updateGlider(initialTab, true);
    updateBrandBackdrop(currentEngine, true);
    requestAnimationFrame(() => updateGlider(initialTab, true));
  }

  const brandHeroStage = document.getElementById('brand-backdrop') || document.getElementById('brand-hero-stage');
  const flipController = brandHeroStage ? new FlipTransitionController(brandHeroStage) : null;

  function prepareFlipStage(fromEngine: SearchEngine, toEngine: SearchEngine): FlipStage | null {
    if (!brandHeroStage) return null;
    const stageRect = brandHeroStage.getBoundingClientRect();
    if (!stageRect.width || !stageRect.height) return null;

    const id = ++heroIdCounter;
    const front = createBrandBackdropItem(fromEngine, `f${id}`);
    front.classList.add('active');
    front.removeAttribute('id');

    const back = createBrandBackdropItem(toEngine, `b${id}`);
    back.classList.add('active');
    back.removeAttribute('id');

    return { front, back };
  }

  function activateTab(engine: SearchEngine) {
    engineTabs.forEach(t => {
      const isActive = t.dataset.engine === engine;
      t.classList.toggle('active', isActive);
      t.setAttribute('aria-selected', String(isActive));
    });
    const tab = Array.from(engineTabs).find(t => t.dataset.engine === engine);
    if (tab) updateGlider(tab);
  }

  const engineCoordinator = new EngineSwitchCoordinator({
    initialEngine: currentEngine,
    flipController,
    onApplyEngine: (engine) => {
      currentEngine = engine;
      applyEngine(engine);
    },
    onActivateTab: (engine) => activateTab(engine),
    onUpdateSearchPlaceholder: () => updateSearchPlaceholder(),
    onUpdateBrandBackdrop: (engine, immediate) => updateBrandBackdrop(engine, immediate),
    onFlipStateChange: (flipping) => {
      document.documentElement.classList.toggle('flip-in-progress', flipping);
    },
    prepareFlipStage: (from, to) => prepareFlipStage(from, to)
  });

  function switchEngine(target: SearchEngine) {
    engineCoordinator.switchEngine(target);
  }

  const closeSearchHistory = (restoreFocus = false) => {
    searchHistoryPanel?.classList.add('hidden');
    searchHistoryToggle?.setAttribute('aria-expanded', 'false');
    if (restoreFocus) searchHistoryToggle?.focus();
  };

  const historyTime = new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'
  });

  let historyIconSeq = 0;
  const createHistoryIcon = (entry: SearchHistoryEntry): HTMLElement => {
    const badge = document.createElement('span');
    badge.className = `search-history-icon${entry.multiEngine ? ' is-multi' : ''}`;
    badge.setAttribute('aria-hidden', 'true');
    if (entry.multiEngine) {
      badge.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>`;
      return badge;
    }
    const source = document.querySelector<HTMLElement>(`.engine-tab[data-engine="${entry.engine}"] .engine-tab-icon svg`);
    if (source) {
      const svg = source.cloneNode(true) as SVGElement;
      const uid = ++historyIconSeq;
      for (const el of svg.querySelectorAll<HTMLElement>('[id]')) {
        const prev = el.id;
        const next = `${prev}-hist-${uid}`;
        el.id = next;
        for (const target of svg.querySelectorAll<HTMLElement>('[fill], [stroke]')) {
          if (target.getAttribute('fill') === `url(#${prev})`) target.setAttribute('fill', `url(#${next})`);
          if (target.getAttribute('stroke') === `url(#${prev})`) target.setAttribute('stroke', `url(#${next})`);
        }
      }
      badge.append(svg);
    }
    return badge;
  };

  const renderSearchHistory = (entries: SearchHistoryEntry[]) => {
    if (!searchHistoryList) return;
    searchHistoryList.replaceChildren();
    if (!entries.length) {
      const empty = document.createElement('div');
      empty.className = 'search-history-empty';
      empty.textContent = '暂无搜索历史';
      searchHistoryList.append(empty);
      return;
    }
    for (const entry of entries) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'search-history-item';
      button.title = entry.query;
      const icon = createHistoryIcon(entry);
      const query = document.createElement('span');
      query.className = 'search-history-query';
      query.textContent = entry.query;
      const meta = document.createElement('span');
      meta.className = 'search-history-meta';
      const engineName = BRAND_HERO_CONFIG[entry.engine]?.wordmark || entry.engine;
      meta.textContent = `${entry.multiEngine ? '多引擎' : engineName} · ${historyTime.format(entry.searchedAt)}`;
      button.append(icon, query, meta);
      button.addEventListener('click', () => {
        searchInput.value = entry.query;
        autoResizeSearchInput();
        searchClearBtn.classList.remove('hidden');
        switchEngine(entry.engine);
        toggleMultiEngine(entry.multiEngine, true);
        closeSearchHistory();
        searchInput.focus();
        searchInput.setSelectionRange(searchInput.value.length, searchInput.value.length);
      });
      button.addEventListener('keydown', event => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault();
        const items = [...searchHistoryList.querySelectorAll<HTMLButtonElement>('.search-history-item')];
        const idx = items.indexOf(button);
        if (idx < 0) return;
        const next = items[(idx + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
        next?.focus();
      });
      searchHistoryList.append(button);
    }
  };

  searchHistoryToggle?.classList.toggle('hidden', currentConfig.searchHistoryEnabled === false);
  searchHistoryToggle?.addEventListener('click', async () => {
    if (currentConfig.searchHistoryEnabled === false) return;
    const opening = searchHistoryPanel?.classList.contains('hidden') ?? false;
    if (!opening) {
      closeSearchHistory();
      return;
    }
    try {
      renderSearchHistory(await getSearchHistory());
    } catch {
      renderSearchHistory([]);
    }
    searchHistoryPanel?.classList.remove('hidden');
    searchHistoryToggle.setAttribute('aria-expanded', 'true');
    searchHistoryList?.querySelector<HTMLButtonElement>('.search-history-item')?.focus();
  });

  searchHistoryClear?.addEventListener('click', async () => {
    try {
      await clearSearchHistory();
      renderSearchHistory([]);
      showToast('搜索历史已清空');
    } catch {
      showToast('清空失败，请稍后再试');
    }
  });

  document.addEventListener('pointerdown', event => {
    const target = event.target as Node;
    if (searchHistoryPanel?.contains(target) || searchHistoryToggle?.contains(target)) return;
    closeSearchHistory();
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && searchHistoryPanel && !searchHistoryPanel.classList.contains('hidden')) {
      event.preventDefault();
      closeSearchHistory(true);
    }
  });

  window.addEventListener('resize', () => {
    engineCoordinator.cancel();
    autoResizeSearchInput();
    const currentActive = Array.from(engineTabs).find(t => t.classList.contains('active'));
    if (currentActive) updateGlider(currentActive, true);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      engineCoordinator.cancel();
      stopResultPulse();
    } else {
      scheduleResultPulse(0);
    }
  });

  if (document.fonts) {
    document.fonts.ready.then(() => {
      const currentActive = Array.from(engineTabs).find(t => t.classList.contains('active'));
      if (currentActive) updateGlider(currentActive, true);
    });
  }

  engineTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const engine = tab.dataset.engine as SearchEngine;
      if (!engine) return;
      switchEngine(engine);
    });
  });

  searchInput.addEventListener('compositionstart', () => {
    isComposing = true;
  });
  searchInput.addEventListener('compositionend', () => {
    isComposing = false;
    autoResizeSearchInput();
  });

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      if (isComposing || e.isComposing || (e as any).keyCode === 229) return;
      if (e.shiftKey) {
        setTimeout(autoResizeSearchInput, 0);
        return;
      }
      e.preventDefault();
      executeSearch();
    }
  });

  searchInput.addEventListener('input', () => {
    const hasText = searchInput.value.length > 0;
    searchClearBtn.classList.toggle('hidden', !hasText);
    autoResizeSearchInput();
  });

  searchClearBtn.addEventListener('click', () => {
    searchInput.value = '';
    searchClearBtn.classList.add('hidden');
    autoResizeSearchInput();
    searchInput.focus();
  });

  if (searchMultiToggle) {
    searchMultiToggle.addEventListener('click', () => {
      toggleMultiEngine();
    });
  }

  window.addEventListener('keydown', (e) => {
    const isDrawerOpen = settingsDrawer?.classList.contains('open');
    const isShortcutDialogOpen = shortcutDialog && !shortcutDialog.classList.contains('hidden') && shortcutDialog.hasAttribute('open');
    const isWeatherDialogOpen = weatherDialog && !weatherDialog.classList.contains('hidden') && weatherDialog.hasAttribute('open');
    // 设置、弹窗与输入法组合期间不参与快捷键，避免抢占按键。
    if (isDrawerOpen || isShortcutDialogOpen || isWeatherDialogOpen || e.isComposing || isRecordingShortcut) {
      shortcutMatcher.reset();
      return;
    }

    const result = shortcutMatcher.handle(e, Date.now());
    if (result.consume) e.preventDefault();
    if (result.state !== 'trigger') return;

    toggleMultiEngine();
    if (document.activeElement !== searchInput) {
      searchInput.focus();
    }
  });

  searchSubmitBtn.addEventListener('click', () => {
    executeSearch();
  });
}

function toggleMultiEngine(forcedState?: boolean, silent = false) {
  multiEngineEnabled = forcedState !== undefined ? forcedState : !multiEngineEnabled;
  if (searchMultiToggle) {
    searchMultiToggle.classList.toggle('active', multiEngineEnabled);
    searchMultiToggle.setAttribute('aria-checked', String(multiEngineEnabled));
  }
  searchStage?.classList.toggle('is-multi-engine', multiEngineEnabled);
  updateSearchPlaceholder();
  if (!silent) {
    if (multiEngineEnabled) {
      showToast('已开启多引擎并发搜索（一次发送到 5 个引擎）');
    } else {
      showToast('已关闭多引擎并发搜索（单引擎搜索）');
    }
  }
}

chrome.runtime.onMessage?.addListener((message) => {
  if (message?.type === 'RESULT_BATCH_UPDATED' && message.batch) {
    renderResultBatchIfCurrent(message.batch as MultiSearchBatch);
    return;
  }
  if (message?.type !== 'AI_TASK_STATUS_UPDATE') return;
  const serviceName = BRAND_HERO_CONFIG[message.service as SearchEngine]?.wordmark || message.service;
  const copyQuestion = () => {
    if (!lastSubmittedQuery) return;
    navigator.clipboard.writeText(lastSubmittedQuery).then(
      () => showToast('问题已复制到剪贴板'),
      () => showToast('复制失败，请手动选择文本复制')
    );
  };

  if (message.status === 'need_login') {
    showToast(`${serviceName}：检测到未登录，请登录后重试`, 6000, { label: '复制问题', onClick: copyQuestion });
  } else if (message.status === 'send_failed') {
    showToast(`${serviceName}：${message.message || '已填入问题但未自动发送，请手动提交'}`, 6000, { label: '复制问题', onClick: copyQuestion });
  } else if (message.status === 'error' || message.status === 'input_not_found') {
    showToast(`${serviceName}：${message.message || '自动发送失败'}`, 6000, { label: '复制问题', onClick: copyQuestion });
  }
});

function renderResultBatchIfCurrent(batch: MultiSearchBatch) {
  if (batch.batchId === clearedResultBatchId) return;
  const isAcceptedBatch = batch.batchId === acceptedResultBatchId || batch.batchId === activeResultBatch?.batchId;
  if (!isAcceptedBatch && (currentNewtabId === undefined || batch.sourceTabId !== currentNewtabId)) return;
  if (batch.createdAt < latestResultCreatedAt) return;
  latestResultCreatedAt = batch.createdAt;
  activeResultBatch = batch;
  resultWorkspace.render(batch);
  scheduleResultPulse(0);
}

function activeBatchNeedsPulse(batch: MultiSearchBatch | null): batch is MultiSearchBatch {
  const renewalExpiresAt = batch && resultPulseRenewal?.batchId === batch.batchId
    ? resultPulseRenewal.expiresAt
    : 0;
  return resultBatchNeedsPulse(batch, renewalExpiresAt);
}

function stopResultPulse() {
  if (resultPulseTimer === undefined) return;
  window.clearTimeout(resultPulseTimer);
  resultPulseTimer = undefined;
}

/**
 * Keep the cadence in the visible new-tab page. MV3 service workers can be suspended between
 * events, while this page is the surface the user is actively watching. One pulse wakes the
 * worker and asks it to read all unfinished result tabs concurrently.
 */
function scheduleResultPulse(delay?: number) {
  if (document.hidden || resultPulseRunning || resultPulseTimer !== undefined || !activeBatchNeedsPulse(activeResultBatch)) {
    if (!activeBatchNeedsPulse(activeResultBatch)) stopResultPulse();
    return;
  }
  const age = Date.now() - activeResultBatch.createdAt;
  const nextDelay = delay ?? (age < 30000 ? 350 : 800);
  resultPulseTimer = window.setTimeout(() => {
    resultPulseTimer = undefined;
    void runResultPulse();
  }, nextDelay);
}

async function runResultPulse() {
  const batch = activeResultBatch;
  if (document.hidden || resultPulseRunning || !activeBatchNeedsPulse(batch)) return;
  resultPulseRunning = true;
  try {
    await Promise.race([
      chrome.runtime.sendMessage({ type: 'PULSE_RESULT_BATCH', batchId: batch.batchId }),
      new Promise(resolve => window.setTimeout(resolve, RESULT_PULSE_TIMEOUT_MS))
    ]);
  } catch {
    // Extension reloads and short service-worker restarts are recovered by the next pulse.
  } finally {
    resultPulseRunning = false;
    scheduleResultPulse();
  }
}

async function restoreLatestResultBatch() {
  try {
    // 只恢复本启页标签创建的批次；新窗口或新开启页不会继承其他标签的结果。
    const response = await chrome.runtime.sendMessage({
      type: 'GET_LATEST_RESULT_BATCH',
      sourceTabId: currentNewtabId
    });
    if (response?.success && response.batch) {
      acceptedResultBatchId = (response.batch as MultiSearchBatch).batchId;
      renderResultBatchIfCurrent(response.batch as MultiSearchBatch);
    }
  } catch {
    // Background can briefly be unavailable during extension reload.
  }
}

const SEARCH_PLACEHOLDERS: Record<SearchEngine, string> = {
  google: '搜索 Google 或输入网址...',
  chatgpt: '向 ChatGPT 提问并自动发送...',
  grok: '向 Grok 提问并自动发送...',
  gemini: '向 Gemini 提问并自动发送...',
  deepseek: '向 DeepSeek 提问并自动发送...'
};

function updateSearchPlaceholder() {
  searchInput.placeholder = multiEngineEnabled
    ? '同时向 5 个引擎提问并聚合结果...'
    : (SEARCH_PLACEHOLDERS[currentEngine] || '请输入搜索内容...');
}

const FALLBACK_URLS: Record<AIService, string> = {
  chatgpt: 'https://chatgpt.com/',
  grok: 'https://grok.com/',
  gemini: 'https://gemini.google.com/app',
  deepseek: 'https://chat.deepseek.com/'
};

/** 打开新标签页；优先使用扩展 API，非扩展环境降级 window.open。 */
function openNewTab(url: string, active = true) {
  if (chrome.tabs?.create) {
    return chrome.tabs.create({ url, active });
  }
  window.open(url, '_blank');
  return undefined;
}

/**
 * 非阻塞地申请可选权限。授权弹窗不保证返回，超时或异常都不影响页面打开。
 */
function requestOriginsInBackground(origins: string[]) {
  if (!origins.length || !chrome.permissions?.request) return;
  try {
    const pending = chrome.permissions.request({ origins });
    if (pending?.catch) pending.catch(() => {});
  } catch {
    // 忽略：权限未获准不影响已打开的目标页
  }
}

/** 复制问题失败时的兜底提示（不自动覆盖剪贴板）。 */
function toastCopyFailure(query: string, serviceName: string) {
  showToast(`${serviceName}：未能自动发送，已打开首页。可手动复制问题后粘贴重试`, 6000, {
    label: '复制问题',
    onClick: () => {
      navigator.clipboard.writeText(query).then(
        () => showToast('问题已复制到剪贴板'),
        () => showToast('复制失败，请手动选择文本复制')
      );
    }
  });
}

async function executeSearch() {
  const query = searchInput.value.trim();
  if (!query || isSubmittingSearch) return;

  // 快速重复提交防抖：同一问题在短时间内只派发一次。
  const now = Date.now();
  if (query === lastSubmittedQuery && now - lastSubmittedAt < SUBMIT_DEDUPE_MS) return;
  lastSubmittedQuery = query;
  lastSubmittedAt = now;
  if (currentConfig.searchHistoryEnabled !== false) {
    void addSearchHistory(query, currentEngine, multiEngineEnabled, now).catch(() => {});
  }
  searchHistoryPanel?.classList.add('hidden');
  searchHistoryToggle?.setAttribute('aria-expanded', 'false');

  if (multiEngineEnabled) {
    isSubmittingSearch = true;
    try {
      const engines: SearchEngine[] = ['google', 'chatgpt', 'grok', 'gemini', 'deepseek'];
      // Invoke the permission request directly from the submit gesture. Chrome
      // resolves immediately when these origins were already granted.
      try {
        await chrome.permissions.request({ origins: ALL_RESULT_ORIGINS });
      } catch {
        // Re-check below and leave denied engines available as manual result pages.
      }

      const authorizedEngines: SearchEngine[] = [];
      for (const engine of engines) {
        try {
          if (await hasResultPermission(engine)) authorizedEngines.push(engine);
        } catch {
          // Denied or unavailable permissions are represented in the result card.
        }
      }

      const resp = await chrome.runtime.sendMessage({
        type: 'START_MULTI_AI_QUERY',
        query,
        selectedEngine: currentEngine,
        authorizedEngines
      });

      if (!resp?.success) {
        showToast(`多引擎分发失败：${resp?.error || '未知错误'}`, 5000);
        return;
      }
      acceptedResultBatchId = resp.batchId;
      clearedResultBatchId = undefined;

      // 分别反馈：打开页面 / 自动发送两条独立结果。
      // Google 只打开搜索结果页、没有自动发送，因此自动发送只统计四个 AI 引擎。
      const results = (resp.results || {}) as Record<string, { opened: boolean; taskCreated: boolean; error?: string }>;
      const openedCount = Object.values(results).filter(r => r.opened).length;
      const failedEngines = Object.entries(results).filter(([, r]) => !r.opened).map(([k]) => k);
      const aiOpened = ['chatgpt', 'grok', 'gemini', 'deepseek'].filter(k => results[k]?.opened);
      const aiSubmitted = aiOpened.filter(k => results[k]?.taskCreated);
      const manualEngines = aiOpened.filter(k => !results[k]?.taskCreated);

      if (failedEngines.length > 0) {
        const names = failedEngines.map(k => BRAND_HERO_CONFIG[k as SearchEngine]?.wordmark || k).join('、');
        showToast(`已打开 ${openedCount}/5 个引擎，${names} 打开失败`, 6000, {
          label: '复制问题',
          onClick: () => {
            navigator.clipboard.writeText(query).then(
              () => showToast('问题已复制到剪贴板'),
              () => showToast('复制失败，请手动选择文本复制')
            );
          }
        });
      } else if (manualEngines.length > 0) {
        const names = manualEngines.map(k => BRAND_HERO_CONFIG[k as SearchEngine]?.wordmark || k).join('、');
        showToast(`已打开 5 个页面，${aiSubmitted.length}/4 个 AI 已开始自动发送；${names} 需手动提交`, 6000, {
          label: '复制问题',
          onClick: () => {
            navigator.clipboard.writeText(query).then(
              () => showToast('问题已复制到剪贴板'),
              () => showToast('复制失败，请手动选择文本复制')
            );
          }
        });
      } else {
        showToast('已打开 5 个页面，4 个 AI 开始自动发送');
      }

      const unauthorizedEngines = engines.filter(engine => !authorizedEngines.includes(engine));
      if (unauthorizedEngines.length > 0) {
        const names = unauthorizedEngines.map(engine => BRAND_HERO_CONFIG[engine]?.wordmark || engine).join('、');
        showToast(`${names} 未授权，已打开原页但无法带回答案`, 5000);
      }

      searchInput.value = '';
      autoResizeSearchInput();
      searchClearBtn.classList.add('hidden');
      await restoreLatestResultBatch();
    } catch (err) {
      console.error('[qipage] 多引擎分发异常:', err);
      showToast(`分发异常：${String(err)}`);
    } finally {
      setTimeout(() => { isSubmittingSearch = false; }, 800);
    }
    return;
  }

  // 单引擎模式：始终在新标签页打开，保留当前启页
  if (currentEngine === 'google') {
    const targetUrl = (/^(https?:\/\/|[a-zA-Z0-9-]+\.[a-zA-Z]{2,})/i.test(query) && !query.includes(' '))
      ? normalizeUrl(query)
      : `https://www.google.com/search?q=${encodeURIComponent(query)}`;

    openNewTab(targetUrl);
    searchInput.value = '';
    autoResizeSearchInput();
    searchClearBtn.classList.add('hidden');
    return;
  }

  const origins = RESULT_ORIGINS[currentEngine];
  const serviceName = BRAND_HERO_CONFIG[currentEngine]?.wordmark || currentEngine.toUpperCase();
  const targetUrl = FALLBACK_URLS[currentEngine] || FALLBACK_URLS.deepseek;

  isSubmittingSearch = true;
  try {
    let hasPerm = false;
    try {
      hasPerm = await chrome.permissions.contains({ origins });
    } catch {
      hasPerm = false;
    }

    if (!hasPerm) {
      // 未授权：仍打开目标首页，并给出可复制的失败提示。
      requestOriginsInBackground(origins);
      openNewTab(targetUrl);
      toastCopyFailure(query, serviceName);
      searchInput.value = '';
      autoResizeSearchInput();
      searchClearBtn.classList.add('hidden');
      return;
    }

    // 已授权：后台按“创建新标签页 → 绑定任务 → 导航”派发，避免页面早于任务加载。
    const resp = await chrome.runtime.sendMessage({
      type: 'START_AI_QUERY',
      service: currentEngine,
      query
    });

    if (!resp?.success) {
      openNewTab(targetUrl);
      toastCopyFailure(query, serviceName);
    }
    searchInput.value = '';
    autoResizeSearchInput();
    searchClearBtn.classList.add('hidden');
  } catch (err) {
    console.error('[qipage] AI 查询派发异常:', err);
    // 任何异常都保证新标签页打开，不影响原启页。
    openNewTab(targetUrl);
    toastCopyFailure(query, serviceName);
    searchInput.value = '';
    autoResizeSearchInput();
    searchClearBtn.classList.add('hidden');
  } finally {
    setTimeout(() => { isSubmittingSearch = false; }, 800);
  }
}

function getBrandScaleClass(url: string, name: string, hasCustomIcon: boolean): string {
  if (hasCustomIcon) return '';
  const u = (url || '').toLowerCase();
  const n = (name || '').toLowerCase();
  const isCompact = u.includes('github.com') || u.includes('x.com') || u.includes('twitter.com') || u.includes('grok.com') || n === 'github' || n === 'x' || n === 'grok';
  if (isCompact) return 'shortcut-icon-scale-compact';
  const isExpanded = u.includes('google.') || u.includes('bilibili.com') || u.includes('v2ex.com') || u.includes('zhihu.com') || u.includes('weibo.com') || n === 'google' || n.includes('哔哩') || n === 'v2ex';
  if (isExpanded) return 'shortcut-icon-scale-expanded';
  return '';
}

// ==========================================
// 快捷方式渲染（统一高清渲染器）
// ==========================================
function renderIconIntoContainer(
  container: HTMLElement,
  url: string,
  name: string,
  customIcon?: string | null,
  bgColor?: string
) {
  const builtin = customIcon ? null : getBuiltinShortcutIcon(url);
  const candidates = [customIcon, builtin?.dataUrl, getFaviconUrl(url, 128)].filter(Boolean) as string[];
  const first = candidates[0];
  const hasCustomSolidBg = Boolean(bgColor && bgColor !== 'transparent');
  const shouldInvertDark = Boolean(builtin?.monochromeDark && !customIcon && !hasCustomSolidBg);
  const existingImg = container.querySelector<HTMLImageElement>('.shortcut-icon-img');
  if (existingImg && first && (existingImg.src === first || existingImg.getAttribute('src') === first)) {
    existingImg.alt = name;
    existingImg.classList.toggle('shortcut-icon-mono-dark', shouldInvertDark);
    return;
  }
  const fallback = document.createElement('div');
  fallback.className = 'shortcut-fallback-letter'; fallback.style.backgroundColor = getLetterColor(name || url);
  fallback.textContent = getFallbackLetter(name, url);
  const img = document.createElement('img'); img.className = 'shortcut-icon-img'; img.alt = name; img.draggable = false;
  const scaleCls = getBrandScaleClass(url, name, Boolean(customIcon));
  if (scaleCls) img.classList.add(scaleCls);
  if (shouldInvertDark) img.classList.add('shortcut-icon-mono-dark');
  let candidateIndex = 0;
  img.onload = () => { container.replaceChildren(img); };
  img.onerror = () => {
    candidateIndex++;
    if (candidateIndex < candidates.length) {
      img.classList.toggle('shortcut-icon-mono-dark', false);
      img.src = candidates[candidateIndex];
    } else {
      container.replaceChildren(fallback);
    }
  };
  if (!existingImg) {
    container.replaceChildren(fallback);
  }
  if (first) {
    img.src = first;
  } else {
    container.replaceChildren(fallback);
  }
}
const gridController = createShortcutGrid({
  grid: shortcutsGrid, pages: document.getElementById('shortcut-pages')!, status: document.getElementById('sort-status')!,
  widthSource: document.querySelector<HTMLElement>('.shortcuts-section') ?? undefined,
  renderIcon: (box, item) => {
    renderIconIntoContainer(box, item.url, item.name, item.customIcon, item.bgColor);
    const isTrans = item.bgColor === 'transparent';
    const hasCustomBg = Boolean(item.bgColor && !isTrans);
    box.classList.toggle('is-transparent', isTrans);
    box.classList.toggle('has-custom-bg', hasCustomBg);
    box.style.backgroundColor = isTrans ? 'transparent' : (item.bgColor || '');
  },
  edit: openEditShortcutDialog,
  save: async items => { await updateConfig({ shortcuts: items }); },
  error: message => showToast(message)
});
function renderShortcuts(lastPage = false) { gridController.update(currentConfig.shortcuts, currentConfig.layout, lastPage); }
document.getElementById('add-shortcut-btn')!.addEventListener('click', openAddShortcutDialog);

const iconStatus = document.getElementById('icon-status')!;
const iconCandidates = document.getElementById('icon-candidates')!;
const iconPermissions = document.getElementById('icon-permissions')!;
function cancelIconRequest() {
  iconRequest?.abort(); iconRequest = null; btnFetchIcon.disabled = false;
  iconCandidates.replaceChildren(); iconPermissions.replaceChildren(); iconStatus.textContent = '';
}
async function fetchDialogIcons(origins?: string[]) {
  const url = normalizeUrl(scUrlInput.value.trim());
  const name = scNameInput.value.trim();
  if (!scUrlInput.value.trim() || !isValidUrl(url)) {
    iconStatus.textContent = '请输入有效的 HTTP 或 HTTPS 网址';
    return;
  }
  cancelIconRequest();
  const controller = new AbortController();
  iconRequest = controller;
  btnFetchIcon.disabled = true;
  iconStatus.textContent = '正在获取图标（聚合品牌库与多源服务）…';
  iconCandidates.replaceChildren();
  iconPermissions.replaceChildren();

  try {
    // 1. 国内外品牌大库矢量匹配（涵盖主流国内平台与国际大牌）
    const brandTask = getBrandCandidates(url, name).catch(() => []);
    // 2. 主流免授权 Favicon 渠道 (Chrome 本地缓存 / Google S2 128px / DuckDuckGo / Unavatar)
    const onlineChannels = getOnlineFaviconChannels(url);

    // 3. 网站原站深度 HTML / Apple-Touch-Icon / Manifest 提取（若获得权限）
    let inPageResult: { candidates: IconCandidate[]; permissionOrigins: string[] } = { candidates: [], permissionOrigins: [] };
    let granted = false;
    try {
      granted = await chrome.permissions.request({ origins: origins || [`${new URL(url).origin}/*`] });
      if (granted && !controller.signal.aborted) {
        inPageResult = await discoverIcons(url, controller.signal);
      }
    } catch {
      // 权限未授予或用户取消时，依然保留品牌库与在线渠道
    }

    if (controller.signal.aborted) return;
    const brandCandidates = await brandTask;
    if (controller.signal.aborted) return;

    // 聚合去重：品牌官方矢量与原站深度声明优先；未发现原站深度图标时使用主流高清在线源补充
    const allCandidates: IconCandidate[] = (brandCandidates.length > 0 || inPageResult.candidates.length > 0)
      ? [...brandCandidates, ...inPageResult.candidates]
      : onlineChannels;

    const seen = new Set<string>();
    const candidates: IconCandidate[] = [];
    for (const c of allCandidates) {
      const key = c.dataUrl || c.url;
      if (!seen.has(key)) {
        seen.add(key);
        candidates.push(c);
      }
    }

    iconStatus.textContent = `${granted ? '' : '未授权网站访问；'}${candidates.length
      ? `已通过多渠道找到 ${candidates.length} 个图标方案，点击即可选用`
      : '未获取到匹配图标，可直接上传本地图片'}`;

    for (const candidate of candidates) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'icon-candidate';
      const img = document.createElement('img');
      img.src = candidate.dataUrl;
      img.alt = '';
      img.draggable = false;
      const label = document.createElement('span');
      label.textContent = `${candidate.vector ? '矢量 · ' : ''}${candidate.width || 128}×${candidate.height || 128}`;
      const source = document.createElement('small');
      source.textContent = candidate.source;
      button.title = candidate.source;
      button.setAttribute('aria-pressed', 'false');
      button.append(img, label, source);
      button.addEventListener('click', () => {
        currentDialogLibraryIcon = undefined;
        currentDialogCustomIcon = candidate.dataUrl;
        btnResetIcon.classList.remove('hidden');
        iconCandidates.querySelectorAll('button').forEach(el => el.setAttribute('aria-pressed', String(el === button)));
        renderIconIntoContainer(dialogIconPreviewBox, url, scNameInput.value, candidate.dataUrl);
      });
      iconCandidates.append(button);
    }

    for (const origin of inPageResult.permissionOrigins) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-secondary btn-sm';
      button.textContent = `授权获取 ${new URL(origin).hostname} 深度图标`;
      button.addEventListener('click', () => void fetchDialogIcons([origin]));
      iconPermissions.append(button);
    }
  } catch (err) {
    if (!controller.signal.aborted) {
      iconStatus.textContent = `获取失败：${err instanceof Error ? err.message : String(err)}`;
    }
  } finally {
    if (iconRequest === controller) btnFetchIcon.disabled = false;
  }
}

// ==========================================
// 快捷方式弹窗与增删改（支持多渠道获取与自定义上传）
// ==========================================
function initShortcutDialogIconHandlers() {
  btnFetchIcon.addEventListener('click', () => void fetchDialogIcons());
  shortcutDialog.addEventListener('close', cancelIconRequest);
  scUrlInput.addEventListener('input', () => {
    cancelIconRequest();
    currentDialogCustomIcon = null;
    currentDialogLibraryIcon = undefined;
    btnResetIcon.classList.add('hidden');
    renderIconIntoContainer(dialogIconPreviewBox, '', scNameInput.value);
  });
  // 2. 点击“上传图标”按钮
  btnUploadIcon.addEventListener('click', () => {
    shortcutIconFileInput.click();
  });

  // 3. 文件上传处理
  shortcutIconFileInput.addEventListener('change', async () => {
    const file = shortcutIconFileInput.files?.[0];
    if (!file) return;
    cancelIconRequest();
    const controller = new AbortController(); iconRequest = controller;
    try {
      showToast('正在处理图标...');
      const dataUrl = await processIconFile(file);
      if (controller.signal.aborted) return;
      currentDialogCustomIcon = dataUrl; currentDialogLibraryIcon = undefined;
      btnResetIcon.classList.remove('hidden');
      renderIconIntoContainer(
        dialogIconPreviewBox,
        scUrlInput.value.trim(),
        scNameInput.value.trim(),
        dataUrl
      );
      showToast('自定义图标上传成功');
    } catch (err) {
      showToast(String(err) || '图标上传失败');
    } finally {
      shortcutIconFileInput.value = '';
    }
  });

  // 4. 点击“恢复默认”按钮
  btnResetIcon.addEventListener('click', () => {
    cancelIconRequest();
    currentDialogCustomIcon = null; currentDialogLibraryIcon = undefined;
    btnResetIcon.classList.add('hidden');
    const rawUrl = scUrlInput.value.trim();
    const normalized = rawUrl ? normalizeUrl(rawUrl) : '';
    renderIconIntoContainer(dialogIconPreviewBox, normalized, scNameInput.value.trim(), null, currentDialogBgColor);
    showToast('已恢复自动获取');
  });

  // 5. 网址输入框失焦时若未自定义图标，自动尝试渲染预览
  scUrlInput.addEventListener('blur', () => {
    if (currentDialogCustomIcon) return;
    const rawUrl = scUrlInput.value.trim();
    if (rawUrl) {
      renderIconIntoContainer(dialogIconPreviewBox, normalizeUrl(rawUrl), scNameInput.value.trim(), null, currentDialogBgColor);
    }
  });

  // 6. 快捷方式背景色设置交互
  shortcutColorSwatches?.querySelectorAll<HTMLButtonElement>('.color-swatch-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      setDialogBgColor(btn.dataset.color || undefined);
    });
  });

  scBgColorInput?.addEventListener('input', () => {
    setDialogBgColor(scBgColorInput.value);
  });

  scBgColorResetBtn?.addEventListener('click', () => {
    setDialogBgColor(undefined);
  });
}

function setDialogBgColor(color: string | undefined) {
  currentDialogBgColor = color ? color.trim() : undefined;
  if (dialogIconPreviewBox) {
    const isTrans = currentDialogBgColor === 'transparent';
    const hasCustomBg = Boolean(currentDialogBgColor && !isTrans);
    dialogIconPreviewBox.classList.toggle('is-transparent', isTrans);
    dialogIconPreviewBox.classList.toggle('has-custom-bg', hasCustomBg);
    dialogIconPreviewBox.style.backgroundColor = isTrans ? 'transparent' : (currentDialogBgColor || '');
    const rawUrl = scUrlInput.value.trim();
    if (rawUrl) {
      renderIconIntoContainer(dialogIconPreviewBox, normalizeUrl(rawUrl), scNameInput.value.trim(), currentDialogCustomIcon, currentDialogBgColor);
    }
  }
  if (shortcutColorSwatches) {
    const buttons = shortcutColorSwatches.querySelectorAll<HTMLButtonElement>('.color-swatch-btn');
    buttons.forEach((btn) => {
      const swatchColor = btn.dataset.color || '';
      const active = (currentDialogBgColor || '') === swatchColor;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-checked', String(active));
    });
  }
  if (scBgColorInput && currentDialogBgColor && /^#[0-9a-fA-F]{6}$/.test(currentDialogBgColor)) {
    scBgColorInput.value = currentDialogBgColor;
  }
}

function openAddShortcutDialog() {
  cancelIconRequest();
  editingShortcutId = null;
  currentDialogCustomIcon = null; currentDialogLibraryIcon = undefined;
  setDialogBgColor(undefined);
  shortcutDialogTitle.textContent = '新增快捷方式';
  scNameInput.value = '';
  scUrlInput.value = '';
  scEditActions.classList.add('hidden');
  btnResetIcon.classList.add('hidden');
  renderIconIntoContainer(dialogIconPreviewBox, '', '', null);
  shortcutDialog.showModal();
  scNameInput.focus();
}

function openEditShortcutDialog(item: ShortcutItem) {
  cancelIconRequest();
  editingShortcutId = item.id;
  currentDialogCustomIcon = item.customIcon || null;
  currentDialogLibraryIcon = item.libraryIcon;
  shortcutDialogTitle.textContent = '编辑快捷方式';
  scNameInput.value = item.name;
  scUrlInput.value = item.url;
  setDialogBgColor(item.bgColor);
  scEditActions.classList.remove('hidden');
  btnResetIcon.classList.toggle('hidden', !item.customIcon);
  renderIconIntoContainer(dialogIconPreviewBox, item.url, item.name, item.customIcon, item.bgColor);
  shortcutDialog.showModal();
  scNameInput.focus();
}

shortcutForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = scNameInput.value.trim();
  const rawUrl = scUrlInput.value.trim();

  if (!name || !rawUrl) {
    showToast('网站名称和地址不能为空');
    return;
  }

  const normalized = normalizeUrl(rawUrl);
  if (!isValidUrl(normalized)) {
    showToast('请输入有效的 HTTP 或 HTTPS 网址');
    return;
  }

  const list = [...(currentConfig.shortcuts || [])];

  if (editingShortcutId) {
    const idx = list.findIndex((s) => s.id === editingShortcutId);
    if (idx !== -1) {
      list[idx] = {
        ...list[idx],
        name,
        url: normalized,
        libraryIcon: currentDialogLibraryIcon,
        customIcon: currentDialogCustomIcon || undefined,
        bgColor: currentDialogBgColor || undefined
      };
    }
  } else {
    const newItem: ShortcutItem = {
      id: `sc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      url: normalized,
      libraryIcon: currentDialogLibraryIcon,
      customIcon: currentDialogCustomIcon || undefined,
      bgColor: currentDialogBgColor || undefined,
      createdAt: Date.now()
    };
    list.push(newItem);
  }

  await updateConfig({ shortcuts: list });
  renderShortcuts(!editingShortcutId);
  shortcutDialog.close();
  showToast(editingShortcutId ? '快捷方式已更新' : '快捷方式已添加');
});

dialogCancelBtn.addEventListener('click', () => shortcutDialog.close());
dialogCloseBtn.addEventListener('click', () => shortcutDialog.close());

scDeleteBtn.addEventListener('click', () => {
  if (!editingShortcutId) return;
  deletingShortcutId = editingShortcutId;
  shortcutDialog.close();
  confirmDialog.showModal();
});

confirmCancelBtn.addEventListener('click', () => {
  deletingShortcutId = null;
  confirmDialog.close();
});

confirmOkBtn.addEventListener('click', async () => {
  if (!deletingShortcutId) return;
  const list = (currentConfig.shortcuts || []).filter((s) => s.id !== deletingShortcutId);
  await updateConfig({ shortcuts: list });
  deletingShortcutId = null;
  confirmDialog.close();
  renderShortcuts();
  showToast('快捷方式已删除');
});

// ==========================================
// 设置抽屉交互
// ==========================================
function initSettings() {
  void getBackgroundImage().then(blob => { hasSavedWallpaper = Boolean(blob); syncSettingsUI(); });
  document.getElementById('use-saved-image-btn')!.addEventListener('click', () => updateConfig({ bgType: 'image' }));
  themeToggleBtn.addEventListener('click', toggleThemeQuickly);
  document.querySelectorAll<HTMLButtonElement>('[data-layout-key]').forEach(button => {
    button.addEventListener('click', async () => {
      const key = button.dataset.layoutKey as 'iconSize' | 'iconRadius';
      await updateConfig({ layout: normalizeLayout({ ...currentConfig.layout, [key]: Number(button.dataset.value) }) });
    });
  });
  document.querySelectorAll<HTMLButtonElement>('[data-density]').forEach(button => {
    button.addEventListener('click', async () => {
      const density = DENSITIES[button.dataset.density as keyof typeof DENSITIES];
      await updateConfig({ layout: { ...currentConfig.layout, ...density } });
    });
  });
  if (multiEngineShortcutInput) {
    const cancelRecording = () => {
      if (!isRecordingShortcut) return;
      isRecordingShortcut = false;
      if (recordingTimer) {
        window.clearTimeout(recordingTimer);
        recordingTimer = null;
      }
      recordingFirstStep = null;
      multiEngineShortcutInput.classList.remove('recording');
      multiEngineShortcutInput.value = formatBinding(parseShortcut(currentConfig.multiEngineShortcut) || []) || '已禁用';
    };

    const commitBinding = async (steps: ShortcutStep[]) => {
      const recorded = formatBinding(steps);
      isRecordingShortcut = false;
      recordingFirstStep = null;
      if (recordingTimer) {
        window.clearTimeout(recordingTimer);
        recordingTimer = null;
      }
      multiEngineShortcutInput.classList.remove('recording');
      multiEngineShortcutInput.value = recorded;
      await updateConfig({ multiEngineShortcut: recorded });
      showToast(`已设置快捷键为 ${recorded}`);
      multiEngineShortcutInput.blur();
    };

    multiEngineShortcutInput.addEventListener('click', () => {
      if (isRecordingShortcut) return;
      isRecordingShortcut = true;
      recordingFirstStep = null;
      if (recordingTimer) {
        window.clearTimeout(recordingTimer);
        recordingTimer = null;
      }
      multiEngineShortcutInput.classList.add('recording');
      multiEngineShortcutInput.value = '请按下按键...';
    });

    multiEngineShortcutInput.addEventListener('blur', () => {
      cancelRecording();
    });

    multiEngineShortcutInput.addEventListener('keydown', async (e) => {
      if (!isRecordingShortcut) return;
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        cancelRecording();
        multiEngineShortcutInput.blur();
        return;
      }
      if (e.repeat) return;

      // 仅按下修饰键本身时给出提示，等待伴随按键。
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) {
        const mods: string[] = [];
        if (e.ctrlKey || e.key === 'Control') mods.push('Ctrl');
        if (e.altKey || e.key === 'Alt') mods.push('Alt');
        if (e.shiftKey || e.key === 'Shift') mods.push('Shift');
        if (e.metaKey || e.key === 'Meta') mods.push('Meta');
        multiEngineShortcutInput.value = mods.length ? `${mods.join(' + ')} + ...` : '请按下按键...';
        return;
      }

      const step = stepFromEvent(e);
      if (!step) return;

      // 单步组合键或功能键：立即完成录入。
      if (step.ctrl || step.alt || step.shift || step.meta || /^f\d{1,2}$/.test(step.key)) {
        await commitBinding([step]);
        return;
      }

      // 裸键：等待第二步，超过 450ms 即视为两步序列。
      if (recordingFirstStep) {
        await commitBinding([recordingFirstStep, step]);
        return;
      }
      recordingFirstStep = step;
      multiEngineShortcutInput.value = `${formatBinding([step])} + (再按一次)`;
      if (recordingTimer) window.clearTimeout(recordingTimer);
      recordingTimer = window.setTimeout(() => {
        if (!recordingFirstStep) return;
        // 超时后把单个裸键保存为两步序列的重复键（如 Tab + Tab）。
        void commitBinding([recordingFirstStep, recordingFirstStep]);
      }, TWO_STEP_MAX_MS);
    });
  }

  if (multiEngineShortcutClearBtn) {
    multiEngineShortcutClearBtn.addEventListener('click', async () => {
      if (recordingTimer) {
        window.clearTimeout(recordingTimer);
        recordingTimer = null;
      }
      isRecordingShortcut = false;
      recordingFirstStep = null;
      if (multiEngineShortcutInput) {
        multiEngineShortcutInput.classList.remove('recording');
        multiEngineShortcutInput.value = '已禁用';
      }
      await updateConfig({ multiEngineShortcut: '' });
      showToast('已禁用多引擎快捷键');
    });
  }
  searchHistoryEnabledInput?.addEventListener('change', () => {
    void updateConfig({ searchHistoryEnabled: searchHistoryEnabledInput.checked });
  });
  weatherEnabledInput.addEventListener('change', () => updateConfig({ weatherEnabled: weatherEnabledInput.checked }));
  document.getElementById('settings-weather-location')!.addEventListener('click', () => {
    if (currentWeatherData) renderWeatherDialog(currentWeatherData);
    renderCityChips(currentWeatherData?.city || '');
    weatherDialog?.showModal();
    weatherCitySearchInput?.focus();
  });

  settingsOpenBtn.addEventListener('click', () => {
    settingsDrawer.classList.add('open');
    settingsDrawer.setAttribute('aria-hidden', 'false');
    settingsDrawer.inert = false;
    settingsOverlay.classList.remove('hidden');
    syncSettingsUI();
    settingsCloseBtn.focus();
  });

  const closeDrawer = () => {
    settingsDrawer.classList.remove('open');
    settingsDrawer.setAttribute('aria-hidden', 'true');
    settingsDrawer.inert = true;
    settingsOpenBtn.focus();
    settingsOverlay.classList.add('hidden');
  };

  settingsDrawer.inert = true;
  settingsCloseBtn.addEventListener('click', closeDrawer);
  settingsDrawer.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeDrawer();
    if (e.key === 'Tab') {
      const controls = [...settingsDrawer.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), a[href], summary, [tabindex="0"]')].filter(el => el.getClientRects().length > 0 && (!el.closest('details:not([open])') || el.matches('summary')));
      const first = controls[0], last = controls[controls.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }
  });
  settingsOverlay.addEventListener('click', closeDrawer);

  themeSegmentBtns.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const mode = btn.dataset.themeVal as ThemeMode;
      await updateConfig(themePatch(currentConfig, mode));
    });
  });

  backgroundCards.forEach(button => {
    button.addEventListener('click', async () => {
      const choice = button.dataset.background!;
      customBackgroundOpen = choice === 'custom';
      if (customBackgroundOpen) syncSettingsUI();
      else await updateConfig(backgroundPatch(currentConfig, choice));
    });
  });

  customColorInput.addEventListener('input', async () => {
    const color = customColorInput.value;
    const isDark = htmlEl.getAttribute('data-theme') === 'dark';
    if (isDark) {
      await updateConfig({ bgType: 'solid', bgColorDark: color });
    } else {
      await updateConfig({ bgType: 'solid', bgColorLight: color });
    }
  });

  uploadDropzone.addEventListener('click', e => { if (e.target !== imageFileInput) imageFileInput.click(); });
  uploadDropzone.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); imageFileInput.click(); } });
  uploadDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadDropzone.classList.add('dragover');
  });
  uploadDropzone.addEventListener('dragleave', () => {
    uploadDropzone.classList.remove('dragover');
  });
  uploadDropzone.addEventListener('drop', async (e) => {
    e.preventDefault();
    uploadDropzone.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) await handleImageUpload(file);
  });

  imageFileInput.addEventListener('change', async () => {
    const file = imageFileInput.files?.[0];
    if (file) await handleImageUpload(file);
    imageFileInput.value = '';
  });

  removeImageBtn.addEventListener('click', async () => {
    await removeBackgroundImage();
    hasSavedWallpaper = false;
    await updateConfig({ bgType: 'solid' });

    showToast('自定义图片已移除');
  });

  // 自定义壁纸遮罩不透明度滑块交互
  if (bgMaskOpacitySlider) {
    bgMaskOpacitySlider.addEventListener('input', () => {
      const val = Number(bgMaskOpacitySlider.value);
      applyScrimOpacity(val);
      if (bgMaskOpacityValue) {
        bgMaskOpacityValue.textContent = val === 0 ? '全透明 (0%)' : `${val}%`;
      }
    });
    bgMaskOpacitySlider.addEventListener('change', async () => {
      const val = Number(bgMaskOpacitySlider.value);
      await updateConfig({ bgMaskOpacity: val });
    });
  }

  // 高级设置为独立草稿，外观预览不覆盖未保存的凭据。
  weatherProviderBtns.forEach(button => {
    button.addEventListener('click', () => {
      weatherDraftDirty = true;
      weatherProviderBtns.forEach(item => {
        item.classList.toggle('active', item === button);
        item.setAttribute('aria-pressed', String(item === button));
      });
      providerPanelOpenMeteo?.classList.toggle('hidden', button.dataset.provider !== 'open-meteo');
      providerPanelQWeather?.classList.toggle('hidden', button.dataset.provider !== 'qweather');
    });
  });
  [qweatherKeyInput, qweatherHostInput].forEach(input => input?.addEventListener('input', () => { weatherDraftDirty = true; }));
  toggleQweatherKeyBtn?.addEventListener('click', () => {
    if (!qweatherKeyInput) return;
    const reveal = qweatherKeyInput.type === 'password';
    qweatherKeyInput.type = reveal ? 'text' : 'password';
    toggleQweatherKeyBtn.textContent = reveal ? '隐藏' : '显示';
  });
  const applyProvider = async (save: boolean) => {
    const provider = (document.querySelector<HTMLButtonElement>('#weather-provider-options .active')?.dataset.provider || 'open-meteo') as WeatherProviderType;
    const fields = document.getElementById('weather-provider-fields') as HTMLFieldSetElement;
    const credentials = { qweatherApiKey: qweatherKeyInput?.value.trim() || '', qweatherApiHost: qweatherHostInput?.value.trim() || '' };
    fields.disabled = true;
    providerVerifyFeedback!.className = 'provider-feedback';
    providerVerifyFeedback!.textContent = save ? '正在保存…' : '正在连接…';
    try {
      const loc = currentWeatherData || await detectLocation();
      const result = save && provider === 'open-meteo'
        ? { success: true, message: '已保存', data: undefined }
        : await testWeatherProvider(provider, { ...credentials, lat: loc.lat, lon: loc.lon, cityName: loc.city });
      if (!result.success) {
        providerVerifyFeedback!.className = 'provider-feedback error';
        providerVerifyFeedback!.textContent = result.message;
        return;
      }
      if (save) {
        clearWeatherCache();
        await updateConfig({ weatherProvider: provider, ...credentials });
        weatherDraftDirty = false;
        syncSettingsUI();
        if (result.data && currentConfig.weatherEnabled !== false) {
          currentWeatherData = result.data;
          renderWeatherWidget(result.data);
        }
      }
      providerVerifyFeedback!.className = 'provider-feedback success';
      providerVerifyFeedback!.textContent = save ? '已保存并应用' : result.message;
    } catch {
      providerVerifyFeedback!.className = 'provider-feedback error';
      providerVerifyFeedback!.textContent = '操作失败，请检查连接后重试';
    } finally {
      fields.disabled = false;
    }
  };
  testWeatherProviderBtn?.addEventListener('click', () => applyProvider(false));
  saveWeatherProviderBtn?.addEventListener('click', () => applyProvider(true));

  // 配置迁移：导出与导入
  exportConfigBtn?.addEventListener('click', () => {
    void handleExportConfig();
  });
  importConfigBtn?.addEventListener('click', () => {
    importConfigFileInput?.click();
  });
  importConfigFileInput?.addEventListener('change', async () => {
    const file = importConfigFileInput.files?.[0];
    importConfigFileInput.value = '';
    if (!file) return;
    await handleImportFileSelected(file);
  });
  importDialogCloseBtn?.addEventListener('click', () => importConfigDialog?.close());
  importCancelBtn?.addEventListener('click', () => importConfigDialog?.close());
  importConfigDialog?.addEventListener('click', (e) => {
    if (e.target === importConfigDialog) importConfigDialog.close();
  });
  importConfigDialog?.addEventListener('close', () => {
    pendingConfigImport = null;
  });
  importConfirmBtn?.addEventListener('click', () => {
    void applyPendingConfigImport();
  });
}

function formatExportedTime(iso: string | null): string {
  if (!iso) return '未知时间';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '未知时间';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function handleExportConfig() {
  try {
    const latestConfig = await getConfig();
    const appVersion = typeof chrome !== 'undefined' && chrome.runtime?.getManifest
      ? chrome.runtime.getManifest().version
      : 'unknown';
    const payload = createBackupPayload({
      config: latestConfig,
      customLocation: getSavedLocation(),
      resultViewPreferences: readResultPreferences(),
      appVersion
    });
    const json = serializeBackup(payload);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = createBackupFilename();
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`配置已导出（共 ${payload.config.shortcuts.length} 个快捷方式）`);
  } catch (err) {
    showToast(`导出配置失败：${err instanceof Error ? err.message : String(err)}`);
  }
}

function renderImportSummary(imported: ParsedBackupImport) {
  if (!importSummaryList || !importWarningsList) return;
  const { config, summary } = imported;
  const rows: Array<[string, string]> = [
    [
      '快捷方式',
      summary.customIconCount > 0
        ? `${summary.shortcutCount} 个（含 ${summary.customIconCount} 个自定义图标）`
        : `${summary.shortcutCount} 个`
    ],
    ['外观与背景', `${summary.themeLabel} · ${summary.backgroundLabel}`],
    ['图标布局', `${config.layout.rows} 行 × ${config.layout.columns} 列 · ${config.layout.iconSize}px`],
    ['多引擎快捷键', config.multiEngineShortcut || '已禁用'],
    [
      '天气与城市',
      `${summary.weatherLabel} · ${summary.customLocationCity ?? '自动定位'}`
    ],
    ['和风天气凭据', summary.hasQWeatherCredentials ? '已包含（将覆盖）' : '未包含'],
    ['来源版本', `v${summary.appVersion} · ${formatExportedTime(summary.exportedAt)}`]
  ];

  importSummaryList.replaceChildren();
  for (const [label, value] of rows) {
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.textContent = value;
    importSummaryList.append(dt, dd);
  }

  importWarningsList.replaceChildren();
  if (summary.warnings.length > 0) {
    for (const warning of summary.warnings) {
      const li = document.createElement('li');
      li.textContent = warning;
      importWarningsList.appendChild(li);
    }
    importWarningsList.classList.remove('hidden');
  } else {
    importWarningsList.classList.add('hidden');
  }
}

async function handleImportFileSelected(file: File) {
  if (file.size > MAX_BACKUP_FILE_BYTES) {
    showToast('配置文件大小不能超过 10MB');
    return;
  }
  try {
    const rawText = await file.text();
    const hasLocalWallpaper = Boolean(await getBackgroundImage());
    hasSavedWallpaper = hasLocalWallpaper;
    const parsed = parseBackupJson(rawText, {
      hasLocalWallpaper,
      localWallpaperRevision: currentConfig.wallpaperRevision
    });
    pendingConfigImport = parsed;
    renderImportSummary(parsed);
    importConfigDialog?.showModal();
    importConfirmBtn?.focus();
  } catch (err) {
    pendingConfigImport = null;
    showToast(err instanceof Error ? err.message : '配置文件解析失败', 4500);
  }
}

async function applyPendingConfigImport() {
  const imported = pendingConfigImport;
  if (!imported || !importConfirmBtn) return;
  importConfirmBtn.disabled = true;
  const revision = ++localRevision;
  pendingWrites++;
  const prevLocation = getSavedLocation();
  const locationChanged = JSON.stringify(prevLocation) !== JSON.stringify(imported.customLocation);
  const weatherConfigChanged =
    currentConfig.weatherEnabled !== imported.config.weatherEnabled ||
    currentConfig.weatherProvider !== imported.config.weatherProvider ||
    currentConfig.qweatherApiKey !== imported.config.qweatherApiKey ||
    currentConfig.qweatherApiHost !== imported.config.qweatherApiHost;

  try {
    const saved = await replaceConfig(imported.config);

    if (imported.customLocation) {
      saveCustomLocation(imported.customLocation);
    } else {
      clearCustomLocation();
    }
    if (weatherConfigChanged || locationChanged) {
      clearWeatherCache();
    }
    replaceResultPreferences(imported.resultViewPreferences);
    resultWorkspace.reloadPreferences();

    weatherDraftDirty = false;
    if (providerVerifyFeedback) {
      providerVerifyFeedback.className = 'provider-feedback hidden';
      providerVerifyFeedback.textContent = '';
    }
    customBackgroundOpen = false;

    if (revision === localRevision) {
      receiveConfig(saved);
      renderShortcuts();
      if (!weatherConfigChanged && locationChanged && weatherInitialized && saved.weatherEnabled !== false) {
        weatherGeneration++;
        currentWeatherData = null;
        weatherContent?.classList.add('hidden');
        weatherLoading?.classList.remove('hidden');
        void loadWeather(true);
      }
      syncWeatherStatus();
    }
    pendingConfigImport = null;
    importConfigDialog?.close();
    showToast(`配置已导入并生效（共 ${saved.shortcuts.length} 个快捷方式）`);
  } catch (err) {
    showToast(`导入配置失败：${err instanceof Error ? err.message : String(err)}`, 4500);
  } finally {
    importConfirmBtn.disabled = false;
    pendingWrites--;
    if (!pendingWrites) {
      const latest = await getConfig();
      if (!pendingWrites && revision === localRevision) receiveConfig(latest);
    }
  }
}

async function handleImageUpload(file: File) {
  try {
    showToast('正在解析并保存图片...');
    await saveBackgroundImage(file);
    hasSavedWallpaper = true;
    await updateConfig({ bgType: 'image', wallpaperRevision: crypto.randomUUID() });

    showToast('背景图片上传成功');
  } catch (err) {
    showToast(String(err) || '图片上传失败');
  }
}

function syncSettingsUI() {
  const isDark = htmlEl.getAttribute('data-theme') === 'dark';
  themeSegmentBtns.forEach(button => {
    const active = button.dataset.themeVal === currentConfig.theme;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const selected = selectedBackground(currentConfig);
  backgroundCards.forEach(button => {
    const choice = button.dataset.background!;
    button.classList.toggle('active', choice === selected);
    button.setAttribute('aria-pressed', String(choice === selected));
    if (choice === 'default') (button.firstElementChild as HTMLElement).style.background = currentConfig.theme === 'system' ? 'Canvas' : isDark ? DEFAULT_CONFIG.bgColorDark : DEFAULT_CONFIG.bgColorLight;
    if (/^\d+$/.test(choice)) (button.firstElementChild as HTMLElement).style.background = (isDark ? DEFAULT_GRADIENTS_DARK : DEFAULT_GRADIENTS_LIGHT)[Number(choice)];
  });
  if (multiEngineShortcutInput && !isRecordingShortcut) {
    multiEngineShortcutInput.value = formatBinding(parseShortcut(currentConfig.multiEngineShortcut) || []) || '已禁用';
  }
  const customVisible = customBackgroundOpen || selected === 'custom';
  backgroundCustom.classList.toggle('hidden', !customVisible);
  document.querySelector('[data-background="custom"]')!.setAttribute('aria-expanded', String(customVisible));
  customColorInput.value = isDark ? currentConfig.bgColorDark : currentConfig.bgColorLight;
  bgImagePanel.classList.toggle('hidden', currentConfig.bgType !== 'image');
  document.getElementById('use-saved-image-btn')!.classList.toggle('hidden', !hasSavedWallpaper || currentConfig.bgType === 'image');
  if (bgMaskOpacitySlider) bgMaskOpacitySlider.value = String(currentConfig.bgMaskOpacity ?? 0);
  if (bgMaskOpacityValue) bgMaskOpacityValue.textContent = `${currentConfig.bgMaskOpacity ?? 0}%`;
  imagePreviewWrapper.classList.toggle('hidden', currentConfig.bgType !== 'image' || !currentWallpaperObjectUrl);
  if (currentWallpaperObjectUrl) imagePreview.src = currentWallpaperObjectUrl;

  document.querySelectorAll<HTMLButtonElement>('[data-layout-key]').forEach(button => {
    const active = currentConfig.layout[button.dataset.layoutKey as 'iconSize' | 'iconRadius'] === Number(button.dataset.value);
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  let densityName = '当前布局';
  document.querySelectorAll<HTMLButtonElement>('[data-density]').forEach(button => {
    const density = DENSITIES[button.dataset.density as keyof typeof DENSITIES];
    const active = density.rows === currentConfig.layout.rows && density.columns === currentConfig.layout.columns;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
    if (active) densityName = button.textContent!;
  });
  document.getElementById('value-iconSize')!.textContent = `${currentConfig.layout.iconSize}px`;
  document.getElementById('value-iconRadius')!.textContent = `${currentConfig.layout.iconRadius}%`;
  document.getElementById('value-density')!.textContent = densityName;
  if (searchHistoryEnabledInput) searchHistoryEnabledInput.checked = currentConfig.searchHistoryEnabled !== false;
  weatherEnabledInput.checked = currentConfig.weatherEnabled !== false;
  syncWeatherStatus();
  if (!weatherDraftDirty) {
    const provider = currentConfig.weatherProvider || 'open-meteo';
    weatherProviderBtns.forEach(button => {
      const active = button.dataset.provider === provider;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    providerPanelOpenMeteo?.classList.toggle('hidden', provider !== 'open-meteo');
    providerPanelQWeather?.classList.toggle('hidden', provider !== 'qweather');
    if (qweatherKeyInput) qweatherKeyInput.value = currentConfig.qweatherApiKey || '';
    if (qweatherHostInput) qweatherHostInput.value = currentConfig.qweatherApiHost || '';
  }
}

function syncWeatherStatus() {
  document.getElementById('settings-weather-city')!.textContent = getSavedLocation()?.city || currentWeatherData?.city || '尚未获取位置';
  const configured = currentConfig.weatherProvider === 'qweather' ? '和风天气' : 'Open-Meteo';
  const status = currentConfig.weatherEnabled === false ? '已关闭' : currentWeatherData?.fallbackNotice
    ? '暂用 Open-Meteo' : currentConfig.weatherProvider === 'qweather' && (!currentConfig.qweatherApiKey || !currentConfig.qweatherApiHost)
      ? '待配置' : '已配置';
  if (currentWeatherProviderTag) currentWeatherProviderTag.textContent = `${configured} · ${status}`;
}

// ==========================================
// Toast 提示条
// ==========================================
function showToast(
  message: string,
  duration = 3000,
  action?: { label: string; onClick: () => void }
) {
  const toast = document.createElement('div');
  toast.className = 'toast';

  const textSpan = document.createElement('span');
  textSpan.textContent = message;
  toast.appendChild(textSpan);

  if (action) {
    const actBtn = document.createElement('button');
    actBtn.type = 'button';
    actBtn.className = 'btn btn-primary btn-sm';
    actBtn.style.marginLeft = '8px';
    actBtn.textContent = action.label;
    actBtn.addEventListener('click', () => {
      action.onClick();
      toast.remove();
    });
    toast.appendChild(actBtn);
  }

  toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(12px)';
    toast.style.transition = 'all 0.25s ease';
    setTimeout(() => toast.remove(), 250);
  }, duration);
}

// ==========================================
// 天气与时钟系统核心交互与呈现 (Clock-Weather-Card)
// ==========================================

let lastClockRenderKey = '';

function updateLiveClock() {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const timeStr = `${hours}:${minutes}`;

  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const weekday = weekdays[now.getDay()];
  const dateStr = `${month}月${day}日 ${weekday}`;
  const clockKey = `${timeStr}|${dateStr}`;
  if (clockKey === lastClockRenderKey) return;
  lastClockRenderKey = clockKey;

  if (weatherLiveTime) weatherLiveTime.textContent = timeStr;
  if (weatherLiveDate) weatherLiveDate.textContent = dateStr;
}

function renderWeatherWidget(data: WeatherData) {
  if (!weatherContent || !weatherLoading) return;

  if (weatherCompactIcon) {
    weatherCompactIcon.innerHTML = renderBasmiliusIconHtml(data.conditionType, data.isDay, true, 'compact-icon-img', data.conditionText);
    let glowTheme = 'cloudy';
    if (!data.isDay) {
      glowTheme = 'night';
    } else if (data.conditionType === 'clear') {
      glowTheme = 'sunny';
    } else if (data.conditionType === 'rain' || data.conditionType === 'thunderstorm') {
      glowTheme = 'rain';
    } else if (data.conditionType === 'snow') {
      glowTheme = 'snow';
    } else {
      glowTheme = 'cloudy';
    }
    weatherCompactIcon.setAttribute('data-weather-glow', glowTheme);
    weatherCompactIcon.className = `weather-compact-icon weather-visual-icon weather-${glowTheme}`;
  }

  if (weatherCompactTemp) weatherCompactTemp.textContent = `${data.temperature}°`;
  if (weatherCompactDesc) weatherCompactDesc.textContent = data.conditionText;
  if (weatherCompactCity) weatherCompactCity.textContent = data.city;

  updateLiveClock();

  weatherLoading.classList.add('hidden');
  weatherContent.classList.remove('hidden');
  syncWeatherStatus();
}

function renderCityChips(activeCity: string) {
  if (!weatherCityChips) return;
  weatherCityChips.replaceChildren();

  POPULAR_CITIES.forEach((item) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    const isActive = activeCity.includes(item.city) || item.city.includes(activeCity);
    chip.className = `weather-city-chip${isActive ? ' active' : ''}`;
    chip.textContent = item.city;
    chip.title = `切换城市为 ${item.city}`;
    chip.addEventListener('click', async () => {
      saveCustomLocation(item);
      showToast(`已切换城市至 ${item.city}`);
      await loadWeather(true);
    });
    weatherCityChips.appendChild(chip);
  });
}

async function handleCitySearch() {
  if (!weatherCitySearchInput) return;
  const query = weatherCitySearchInput.value.trim();
  if (!query) return;

  if (weatherCitySearchResults) {
    weatherCitySearchResults.classList.remove('hidden');
    weatherCitySearchResults.innerHTML = '<div style="padding:6px 10px;font-size:12px;color:var(--text-muted);">正在检索城市...</div>';
  }

  try {
    const results = await searchCityLocation(query);
    if (!weatherCitySearchResults) return;
    weatherCitySearchResults.replaceChildren();

    if (results.length === 0) {
      weatherCitySearchResults.innerHTML = '<div style="padding:6px 10px;font-size:12px;color:var(--text-muted);">未找到该城市，请尝试其他关键词</div>';
      return;
    }

    results.forEach((loc) => {
      const item = document.createElement('div');
      item.className = 'weather-search-item';
      item.innerHTML = `<span>${loc.city}</span><span style="font-size:11px;color:var(--accent-color);font-weight:500;">切换</span>`;
      item.addEventListener('click', async () => {
        saveCustomLocation(loc);
        weatherCitySearchResults.classList.add('hidden');
        weatherCitySearchInput.value = '';
        showToast(`已切换至 ${loc.city}`);
        await loadWeather(true);
      });
      weatherCitySearchResults.appendChild(item);
    });
  } catch {
    if (weatherCitySearchResults) {
      weatherCitySearchResults.innerHTML = '<div style="padding:6px 10px;font-size:12px;color:var(--text-muted);">查询失败，请检查网络后重试</div>';
    }
  }
}

function renderWeatherDialog(data: WeatherData) {
  if (!weatherDialog || !weatherDetailCity) return;

  weatherDetailCity.textContent = data.city;
  renderCityChips(data.city);

  if (weatherUpdateTime) {
    const timeStr = new Date(data.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    weatherUpdateTime.textContent = `${timeStr} 更新`;
  }

  if (weatherProviderBadgeText) {
    const pNames: Record<WeatherProviderType, string> = {
      'open-meteo': 'Open-Meteo',
      'qweather': '和风天气'
    };
    weatherProviderBadgeText.textContent = data.providerName || pNames[currentConfig.weatherProvider || 'open-meteo'];
  }

  if (weatherNoticeBanner) {
    if (data.fallbackNotice) {
      weatherNoticeBanner.textContent = data.fallbackNotice;
      weatherNoticeBanner.classList.remove('hidden');
    } else {
      weatherNoticeBanner.classList.add('hidden');
    }
  }

  // Today Section
  if (cwcTodayIcon) {
    cwcTodayIcon.innerHTML = renderBasmiliusIconHtml(data.conditionType, data.isDay, true, 'cwc-hero-icon-img', data.conditionText);
  }
  if (cwcTodayDesc) cwcTodayDesc.textContent = data.conditionText;
  if (cwcTodayTemp) cwcTodayTemp.textContent = `${data.temperature}°`;

  updateLiveClock();

  if (metricApparent) metricApparent.textContent = `${data.apparentTemperature}°C`;
  if (metricHumidity) metricHumidity.textContent = `${data.humidity}%`;
  if (metricWind) metricWind.textContent = `${data.windSpeed} km/h`;
  if (metricPrecipitation) metricPrecipitation.textContent = `${data.precipitationProb}%`;

  if (sunRiseTime) sunRiseTime.textContent = data.sunrise;
  if (sunSetTime) sunSetTime.textContent = data.sunset;

  // Render 7-day forecast with iOS-style gradient temperature bars
  if (cwcForecastList && data.daily.length > 0) {
    cwcForecastList.replaceChildren();

    const allMins = data.daily.map((d) => d.tempMin);
    const allMaxs = data.daily.map((d) => d.tempMax);
    if (typeof data.temperature === 'number') {
      allMins.push(data.temperature);
      allMaxs.push(data.temperature);
    }
    const globalMin = Math.min(...allMins);
    const globalMax = Math.max(...allMaxs);

    data.daily.forEach((item, idx) => {
      const isToday = idx === 0;
      const dayLabel = isToday ? '今天' : item.date.split(' · ')[0];
      const { startPercent, endPercent } = calculateBarRangePercents(globalMin, globalMax, item.tempMin, item.tempMax);
      const gradient = createGradientString(item.tempMin, item.tempMax);
      const indicator = isToday ? calculateCurrentTempIndicator(item.tempMin, item.tempMax, data.temperature) : null;
      const iconHtml = renderBasmiliusIconHtml(item.conditionType, true, false, 'cwc-forecast-icon-img', item.conditionText);

      const row = document.createElement('div');
      row.className = 'cwc-forecast-row';
      row.innerHTML = `
        <span class="cwc-col-day">${dayLabel}</span>
        <span class="cwc-col-icon">${iconHtml}</span>
        <span class="cwc-col-min">${item.tempMin}°</span>
        <div class="cwc-col-bar">
          <div class="cwc-bar-track"></div>
          <div class="cwc-bar-range" style="left: ${startPercent}%; right: ${Math.max(0, 100 - endPercent)}%; background: linear-gradient(to right, ${gradient});">
            ${indicator ? `<div class="cwc-indicator-dot" style="left: ${indicator.indicatorPosition}%;"></div>` : ''}
          </div>
        </div>
        <span class="cwc-col-max">${item.tempMax}°</span>
      `;
      cwcForecastList.appendChild(row);
    });
  }
}

async function loadWeather(forceRefresh = false) {
  if (currentConfig.weatherEnabled === false) { syncWeatherStatus(); return; }
  const generation = ++weatherGeneration;
  const currentProvider = currentConfig.weatherProvider || 'open-meteo';
  // 优先加载本地 30 分钟有效缓存（匹配当前设置的数据源）
  if (!forceRefresh) {
    const cached = getCachedWeather(currentProvider);
    if (cached) {
      currentWeatherData = cached;
      renderWeatherWidget(cached);
      return;
    }
  }

  try {
    const loc = await detectLocation();
    if (generation !== weatherGeneration) return;
    const data = await fetchWeather(loc.lat, loc.lon, loc.city, {
      provider: currentConfig.weatherProvider,
      qweatherApiKey: currentConfig.qweatherApiKey,
      qweatherApiHost: currentConfig.qweatherApiHost
    });
    if (generation !== weatherGeneration) return;
    currentWeatherData = data;
    renderWeatherWidget(data);
    if (weatherDialog?.open) {
      renderWeatherDialog(data);
    }
    if (data.fallbackNotice) {
      showToast(data.fallbackNotice, 6000);
    }
  } catch (err) {
    if (generation !== weatherGeneration) return;
    console.warn('[qipage] 获取天气数据失败');
    if (weatherLoading && (!weatherContent || weatherContent.classList.contains('hidden'))) {
      weatherLoading.innerHTML = '<span style="color:var(--text-muted);font-size:12px;cursor:pointer;">天气获取重试</span>';
      weatherLoading.onclick = () => loadWeather(true);
    }
  }
}

function initWeather() {
  if (!weatherWidget) return;
  weatherInitialized = true;
  weatherWidget.classList.toggle('hidden', currentConfig.weatherEnabled === false);

  // 0. 启动每秒秒级时钟
  updateLiveClock();
  setInterval(updateLiveClock, 1000);

  // 1. 点击天气组件打开详情弹窗
  weatherWidget.addEventListener('click', () => {
    if (currentWeatherData) {
      renderWeatherDialog(currentWeatherData);
      weatherDialog?.showModal();
    } else {
      loadWeather(true);
    }
  });

  weatherWidget.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      weatherWidget.click();
    }
  });

  // 2. 弹窗关闭按钮与背景点击
  weatherDialogCloseBtn?.addEventListener('click', () => weatherDialog?.close());
  weatherDialog?.addEventListener('click', (e) => {
    if (e.target === weatherDialog) {
      weatherDialog.close();
    }
  });

  // 2.1 点击数据源 Badge 快捷前往设置修改
  weatherProviderBadge?.addEventListener('click', () => {
    weatherDialog?.close();
    settingsDrawer.classList.add('open');
    settingsDrawer.setAttribute('aria-hidden', 'false');
    settingsDrawer.inert = false;
    settingsOverlay.classList.remove('hidden');
    syncSettingsUI();
    document.getElementById('weather-settings-section')?.scrollIntoView({ behavior: 'smooth' });
  });

  // 3. 城市搜索交互
  weatherCitySearchBtn?.addEventListener('click', handleCitySearch);
  weatherCitySearchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleCitySearch();
    }
  });

  // 4. 刷新按钮
  weatherRefreshBtn?.addEventListener('click', async () => {
    showToast('正在更新最新天气...');
    await loadWeather(true);
    showToast('天气数据已刷新');
  });

  // 5. 重新定位按钮（重置手动覆盖，恢复自动定位或广州天河默认）
  weatherRelocateBtn?.addEventListener('click', async () => {
    showToast('正在重新探测设备地理位置...');
    try {
      clearCustomLocation();
      await loadWeather(true);
      showToast('已重置并更新定位与天气');
    } catch {
      showToast('重新定位失败，已恢复默认');
    }
  });

  // 6. 初始加载天气
  loadWeather();
}

// 页面加载启动
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
