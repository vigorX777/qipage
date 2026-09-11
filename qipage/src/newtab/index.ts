import type { LibrarySelection, SearchEngine, ShortcutItem, UserConfig, ThemeMode, BackgroundType, WeatherProviderType } from '../types';
import {
  getConfig,
  normalizeConfig,
  saveConfig,
  onConfigChange,
  DEFAULT_GRADIENTS_LIGHT,
  DEFAULT_GRADIENTS_DARK
} from '../storage/config';
import { saveBackgroundImage, getBackgroundImage, removeBackgroundImage } from '../storage/idb-image';
import { normalizeUrl, isValidUrl } from '../utils/url';
import { getFaviconUrl, getFallbackLetter, getLetterColor } from '../utils/favicon';
import { processIconFile } from '../utils/icons';
import { getBrandCandidates, getOnlineFaviconChannels } from '../utils/brand-icons';
import { discoverIcons, type IconCandidate } from '../utils/icon-discovery';
import { appearance } from '../utils/appearance';
import { normalizeLayout, sameShortcuts, type ShortcutLayout } from '../utils/layout';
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
  clearCustomLocation,
  searchCityLocation,
  POPULAR_CITIES,
  type WeatherData
} from '../utils/weather';
import { renderBasmiliusIconHtml } from '../utils/weather-icons';
import { BRAND_HERO_CONFIG } from './brand-hero-config';
import { FlipTransitionController, type FlipBox, type FlipStage } from './flip-transition';
import { BookmarksBarController } from './bookmarks-bar';

// ==========================================
// 状态管理
// ==========================================
let currentConfig: UserConfig;
let bookmarksBarController: BookmarksBarController | null = null;
let currentEngine: SearchEngine = 'google';
let isComposing = false; // 中文输入法状态守卫
let editingShortcutId: string | null = null;
let deletingShortcutId: string | null = null;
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

const AI_ORIGINS: Record<'chatgpt' | 'grok' | 'gemini', string[]> = {
  chatgpt: ['https://chatgpt.com/*', 'https://*.chatgpt.com/*'],
  grok: ['https://grok.com/*', 'https://*.grok.com/*', 'https://x.com/*'],
  gemini: ['https://gemini.google.com/*']
};

const COLOR_PRESETS_LIGHT = [
  { color: '#f8fafc', name: '极简灰白' },
  { color: '#f1f5f9', name: '石板浅灰' },
  { color: '#e2e8f0', name: '冷银灰' },
  { color: '#fef3c7', name: '暖阳米杏' },
  { color: '#ecfdf5', name: '薄荷淡青' },
  { color: '#eff6ff', name: '冰川淡蓝' }
];

const COLOR_PRESETS_DARK = [
  { color: '#0f172a', name: '曜石暗黑' },
  { color: '#181825', name: '深邃夜空' },
  { color: '#111827', name: '极夜玄黑' },
  { color: '#020617', name: '纯黑之境' },
  { color: '#1e293b', name: '深岩灰蓝' },
  { color: '#1e1e2e', name: '暗幕魅影' }
];

// ==========================================
// DOM 元素引用
// ==========================================
const htmlEl = document.documentElement;
const bgLayer = document.getElementById('bg-layer') as HTMLDivElement;
const bgScrim = document.getElementById('bg-scrim') as HTMLDivElement;
const themeToggleBtn = document.getElementById('theme-toggle-btn') as HTMLButtonElement;
const iconSun = document.getElementById('icon-theme-sun') as unknown as SVGElement;
const iconMoon = document.getElementById('icon-theme-moon') as unknown as SVGElement;

const searchInput = document.getElementById('search-input') as HTMLInputElement;
const searchClearBtn = document.getElementById('search-clear-btn') as HTMLButtonElement;
const searchSubmitBtn = document.getElementById('search-submit-btn') as HTMLButtonElement;
const engineTabs = document.querySelectorAll<HTMLButtonElement>('.engine-tab');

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
const bgTypeSegmentBtns = document.querySelectorAll<HTMLButtonElement>('#bg-type-options .segment-btn');
const bgSolidPanel = document.getElementById('bg-solid-panel') as HTMLDivElement;
const bgGradientPanel = document.getElementById('bg-gradient-panel') as HTMLDivElement;
const bgImagePanel = document.getElementById('bg-image-panel') as HTMLDivElement;
const colorPalette = document.querySelector('.color-palette') as HTMLDivElement;
const customColorInput = document.getElementById('custom-color-input') as HTMLInputElement;
const gradientPalette = document.getElementById('gradient-palette') as HTMLDivElement;

const uploadDropzone = document.getElementById('upload-dropzone') as HTMLDivElement;
const imageFileInput = document.getElementById('image-file-input') as HTMLInputElement;
const imagePreviewWrapper = document.getElementById('image-preview-wrapper') as HTMLDivElement;
const imagePreview = document.getElementById('image-preview') as HTMLImageElement;
const removeImageBtn = document.getElementById('remove-image-btn') as HTMLButtonElement;
const bgMaskOpacitySlider = document.getElementById('bg-mask-opacity-slider') as HTMLInputElement | null;
const bgMaskOpacityValue = document.getElementById('bg-mask-opacity-value') as HTMLOutputElement | null;
const toastContainer = document.getElementById('toast-container') as HTMLDivElement;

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
const cwcLiveClock = document.getElementById('cwc-live-clock') as HTMLDivElement | null;
const cwcLiveDate = document.getElementById('cwc-live-date') as HTMLDivElement | null;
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
const providerPanelAMap = document.getElementById('provider-panel-amap') as HTMLDivElement | null;
const qweatherKeyInput = document.getElementById('qweather-key-input') as HTMLInputElement | null;
const qweatherHostInput = document.getElementById('qweather-host-input') as HTMLInputElement | null;
const toggleQweatherKeyBtn = document.getElementById('toggle-qweather-key-btn') as HTMLButtonElement | null;
const amapKeyInput = document.getElementById('amap-key-input') as HTMLInputElement | null;
const toggleAmapKeyBtn = document.getElementById('toggle-amap-key-btn') as HTMLButtonElement | null;
const providerVerifyFeedback = document.getElementById('provider-verify-feedback') as HTMLDivElement | null;
const testWeatherProviderBtn = document.getElementById('test-weather-provider-btn') as HTMLButtonElement | null;
const saveWeatherProviderBtn = document.getElementById('save-weather-provider-btn') as HTMLButtonElement | null;

// ==========================================
// 初始化流程
// ==========================================
async function init() {
  currentConfig = await getConfig();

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

  // 9. 初始化顶部书签栏
  const bookmarksBarContainer = document.getElementById('bookmarks-bar');
  if (bookmarksBarContainer) {
    bookmarksBarController = new BookmarksBarController(bookmarksBarContainer);
    void bookmarksBarController.init().then(() => {
      bookmarksBarController?.setVisible(currentConfig.showBookmarksBar ?? true);
    });
  }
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
  const gridChanged = !sameShortcuts(currentConfig.shortcuts, next.shortcuts) ||
    (['iconSize', 'iconRadius', 'rows', 'columns'] as const).some(key => currentConfig.layout[key] !== next.layout[key]);
  currentConfig = next;
  applyTheme(next.theme);
  bookmarksBarController?.setVisible(next.showBookmarksBar ?? true);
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
function createBrandBackdropItem(engine: SearchEngine): HTMLDivElement {
  const cfg = BRAND_HERO_CONFIG[engine];
  const item = document.createElement('div');
  item.className = `brand-backdrop-item brand-hero-item brand-item-${engine}`;
  item.dataset.engine = engine;

  let content = '';
  if (cfg && cfg.hasLogo && cfg.svgSymbol) {
    content += `<span class="brand-backdrop-symbol brand-hero-symbol" aria-hidden="true">${cfg.svgSymbol}</span>`;
  }
  const wordmark = cfg ? cfg.wordmark : engine;
  content += `<span class="brand-backdrop-text brand-hero-wordmark">${wordmark}</span>`;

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

  window.addEventListener('resize', () => {
    const currentActive = Array.from(engineTabs).find(t => t.classList.contains('active'));
    if (currentActive) updateGlider(currentActive, true);
  });

  if (document.fonts) {
    document.fonts.ready.then(() => {
      const currentActive = Array.from(engineTabs).find(t => t.classList.contains('active'));
      if (currentActive) updateGlider(currentActive, true);
    });
  }

  const searchStage = document.getElementById('search-stage');
  const flipController = searchStage ? new FlipTransitionController(searchStage) : null;
  // 翻转时长的一半：指示器在中点滑动，视觉上滞后于点击
  const GLIDER_MIDPOINT_MS = 300;

  // 把真实元素克隆到一个绝对定位的翻转面内：slot 严格等于源元素自身的矩形
  // （left/top 为相对舞台的偏移，width/height 为源尺寸），保证克隆与真实元素逐像素对齐。
  function cloneIntoFace(face: HTMLElement, box: FlipBox, selector: string, slotClass: string) {
    const src = document.querySelector<HTMLElement>(selector);
    const slot = document.createElement('div');
    slot.className = `flip-slot ${slotClass}`;
    if (src) {
      const r = src.getBoundingClientRect();
      slot.style.left = `${r.left - box.left}px`;
      slot.style.top = `${r.top - box.top}px`;
      slot.style.width = `${r.width}px`;
      slot.style.height = `${r.height}px`;
    }
    const outer = src ? src.cloneNode(true) as HTMLElement : document.createElement('div');
    // 克隆只是视觉副本：移除 id，并清空可能带有的输入内容/清除按钮状态
    outer.removeAttribute('id');
    const input = outer.tagName === 'INPUT' ? outer as HTMLInputElement : outer.querySelector<HTMLInputElement>('input');
    if (input) { input.removeAttribute('id'); input.value = ''; }
    outer.querySelectorAll('.search-action-btn.hidden, #search-clear-btn').forEach(el => el.classList.add('hidden'));
    slot.appendChild(outer);
    face.appendChild(slot);
  }

  // 渲染某个引擎的 Hero：复用主渲染逻辑，再移除 id（避免克隆出重复 id）
  function buildHeroSlot(face: HTMLElement, box: FlipBox, engine: SearchEngine, slotClass: string) {
    const item = createBrandBackdropItem(engine);
    item.classList.add('active');
    item.removeAttribute('id');
    const slot = document.createElement('div');
    slot.className = `flip-slot ${slotClass}`;
    const src = document.querySelector<HTMLElement>('.brand-hero-stage');
    if (src) {
      const r = src.getBoundingClientRect();
      slot.style.top = `${r.top - box.top}px`;
      slot.style.left = `${r.left - box.left}px`;
      slot.style.width = `${r.width}px`;
      slot.style.height = `${r.height}px`;
    }
    slot.appendChild(item);
    face.appendChild(slot);
  }

  function prepareFlipStage(fromEngine: SearchEngine, toEngine: SearchEngine): FlipStage | null {
    if (!searchStage) return null;
    const stageRect = searchStage.getBoundingClientRect();
    if (!stageRect.width || !stageRect.height) return null;
    const box: FlipBox = { left: stageRect.left, top: stageRect.top, width: stageRect.width, height: stageRect.height };

    const front = document.createElement('div');
    buildHeroSlot(front, box, fromEngine, 'flip-slot-hero');
    cloneIntoFace(front, box, '.search-box-wrapper', 'flip-slot-search');

    const back = document.createElement('div');
    buildHeroSlot(back, box, toEngine, 'flip-slot-hero');
    cloneIntoFace(back, box, '.search-box-wrapper', 'flip-slot-search');
    // 背面取目标引擎的占位符
    const backInput = back.querySelector<HTMLInputElement>('input');
    if (backInput) backInput.placeholder = SEARCH_PLACEHOLDERS[toEngine] || '';

    return { box, front, back };
  }

  function commitEngine(engine: SearchEngine) {
    currentEngine = engine;
    applyEngine(engine);
    updateBrandBackdrop(engine, true);
    updateSearchPlaceholder();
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

  let flipping = false;
  let pendingTarget: SearchEngine | null = null;

  function beginFlip(target: SearchEngine) {
    const fromEngine = currentEngine;
    flipping = true;
    document.documentElement.classList.add('flip-in-progress');
    if (flipController) {
      flipController.executeTransition(fromEngine, target, {
        prepare: () => prepareFlipStage(fromEngine, target),
        onCommit: () => commitEngine(target),
        onDone: () => {
          document.documentElement.classList.remove('flip-in-progress');
          flipping = false;
          // 保证指示器与真实状态一致（reduced-motion 路径没有中点滑动，必须在此收口）
          activateTab(currentEngine);
          const last = Array.from(engineTabs).find(t => t.classList.contains('active'));
          if (last) updateGlider(last, true);
          if (document.activeElement === searchInput || document.body === document.activeElement) {
            searchInput.focus();
          }
          if (pendingTarget && pendingTarget !== currentEngine) {
            const next = pendingTarget;
            pendingTarget = null;
            beginFlip(next);
          } else {
            pendingTarget = null;
          }
        }
      });
    } else {
      commitEngine(target);
      activateTab(target);
      document.documentElement.classList.remove('flip-in-progress');
      flipping = false;
    }
    // 正常翻转路径：指示器在中点才滑动到目标，形成“视觉滞后于点击”的系统感
    setTimeout(() => { if (flipping) activateTab(target); }, GLIDER_MIDPOINT_MS);
  }

  engineTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const engine = tab.dataset.engine as SearchEngine;
      if (!engine || engine === currentEngine) return;
      // 动画进行中：只记住最新目标，绝不并行启动第二套翻转
      if (flipping) { pendingTarget = engine; return; }
      beginFlip(engine);
    });
  });

  searchInput.addEventListener('compositionstart', () => {
    isComposing = true;
  });
  searchInput.addEventListener('compositionend', () => {
    isComposing = false;
  });

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      if (isComposing || e.isComposing) return;
      e.preventDefault();
      executeSearch();
    }
  });

  searchInput.addEventListener('input', () => {
    const hasText = searchInput.value.length > 0;
    searchClearBtn.classList.toggle('hidden', !hasText);
  });

  searchClearBtn.addEventListener('click', () => {
    searchInput.value = '';
    searchClearBtn.classList.add('hidden');
    searchInput.focus();
  });

  searchSubmitBtn.addEventListener('click', () => {
    executeSearch();
  });
}

const SEARCH_PLACEHOLDERS: Record<SearchEngine, string> = {
  google: '搜索 Google 或输入网址...',
  chatgpt: '向 ChatGPT 提问并自动发送...',
  grok: '向 Grok 提问并自动发送...',
  gemini: '向 Gemini 提问并自动发送...'
};

function updateSearchPlaceholder() {
  searchInput.placeholder = SEARCH_PLACEHOLDERS[currentEngine] || '请输入搜索内容...';
}

async function executeSearch() {
  const query = searchInput.value.trim();
  if (!query) return;

  if (currentEngine === 'google') {
    if (/^(https?:\/\/|[a-zA-Z0-9-]+\.[a-zA-Z]{2,})/i.test(query) && !query.includes(' ')) {
      window.location.href = normalizeUrl(query);
      return;
    }
    const googleUrl = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
    window.location.href = googleUrl;
    return;
  }

  const origins = AI_ORIGINS[currentEngine];
  try {
    const hasPerm = await chrome.permissions.contains({ origins });
    if (!hasPerm) {
      const granted = await chrome.permissions.request({ origins });
      if (!granted) {
        showToast('需要授权目标网站访问权限才能实现自动发送', 4000, {
          label: '复制问题',
          onClick: () => {
            navigator.clipboard.writeText(query);
            showToast('问题已复制到剪贴板');
          }
        });
        return;
      }
    }

    showToast(`正在前往 ${currentEngine.toUpperCase()} 并自动提交...`);
    const resp = await chrome.runtime.sendMessage({
      type: 'START_AI_QUERY',
      service: currentEngine,
      query
    });

    if (!resp?.success) {
      showToast(`启动任务失败: ${resp?.error || '未知错误'}`);
    }
  } catch (err) {
    console.error('[qipage] AI 查询派发异常:', err);
    showToast(`操作异常: ${String(err)}`);
  }
}

// ==========================================
// 快捷方式渲染（统一高清渲染器）
// ==========================================
function renderIconIntoContainer(container: HTMLElement, url: string, name: string, customIcon?: string | null) {
  container.replaceChildren();
  const fallback = document.createElement('div');
  fallback.className = 'shortcut-fallback-letter'; fallback.style.backgroundColor = getLetterColor(name || url);
  fallback.textContent = getFallbackLetter(name, url);
  container.append(fallback);
  const candidates = [customIcon, getFaviconUrl(url, 128)].filter(Boolean) as string[];
  const img = document.createElement('img'); img.className = 'shortcut-icon-img'; img.alt = name; img.draggable = false;
  img.onload = () => { if (container.contains(fallback)) { fallback.remove(); container.append(img); } };
  img.onerror = () => { const next = candidates.shift(); if (next) img.src = next; };
  const first = candidates.shift(); if (first) img.src = first;
}
const gridController = createShortcutGrid({
  grid: shortcutsGrid, pages: document.getElementById('shortcut-pages')!, status: document.getElementById('sort-status')!,
  widthSource: document.querySelector<HTMLElement>('.shortcuts-section') ?? undefined,
  renderIcon: (box, item) => {
    renderIconIntoContainer(box, item.url, item.name, item.customIcon);
    const isTrans = item.bgColor === 'transparent';
    box.classList.toggle('is-transparent', isTrans);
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

  try {
    // 1. 国内外品牌大库矢量匹配（涵盖主流国内平台与国际大牌）
    const brandTask = getBrandCandidates(url, name).catch(() => []);
    // 2. 主流免授权 Favicon 渠道 (Chrome 本地缓存 / Google S2 128px / DuckDuckGo / Unavatar)
    const onlineChannels = getOnlineFaviconChannels(url);

    // 3. 网站原站深度 HTML / Apple-Touch-Icon / Manifest 提取（若获得权限）
    let inPageResult: { candidates: IconCandidate[]; permissionOrigins: string[] } = { candidates: [], permissionOrigins: [] };
    try {
      const granted = await chrome.permissions.request({ origins: origins || [`${new URL(url).origin}/*`] });
      if (granted && !controller.signal.aborted) {
        inPageResult = await discoverIcons(url, controller.signal);
      }
    } catch {
      // 权限未授予或用户取消时，依然保留品牌库与在线渠道
    }

    if (controller.signal.aborted) return;
    const brandCandidates = await brandTask;
    if (controller.signal.aborted) return;

    // 聚合去重：品牌官方矢量优先，原站深度声明次之，主流高清在线源补充
    const allCandidates: IconCandidate[] = [
      ...brandCandidates,
      ...inPageResult.candidates,
      ...onlineChannels
    ];

    const seen = new Set<string>();
    const candidates: IconCandidate[] = [];
    for (const c of allCandidates) {
      const key = c.dataUrl || c.url;
      if (!seen.has(key)) {
        seen.add(key);
        candidates.push(c);
      }
    }

    iconStatus.textContent = candidates.length
      ? `已通过多渠道找到 ${candidates.length} 个图标方案，点击即可选用`
      : '未获取到匹配图标，可直接上传本地图片';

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
    renderIconIntoContainer(dialogIconPreviewBox, normalized, scNameInput.value.trim(), null);
    showToast('已恢复自动获取');
  });

  // 5. 网址输入框失焦时若未自定义图标，自动尝试渲染预览
  scUrlInput.addEventListener('blur', () => {
    if (currentDialogCustomIcon) return;
    const rawUrl = scUrlInput.value.trim();
    if (rawUrl) {
      renderIconIntoContainer(dialogIconPreviewBox, normalizeUrl(rawUrl), scNameInput.value.trim(), null);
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
    dialogIconPreviewBox.classList.toggle('is-transparent', isTrans);
    dialogIconPreviewBox.style.backgroundColor = isTrans ? 'transparent' : (currentDialogBgColor || '');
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
  setDialogBgColor(item.bgColor);
  shortcutDialogTitle.textContent = '编辑快捷方式';
  scNameInput.value = item.name;
  scUrlInput.value = item.url;
  scEditActions.classList.remove('hidden');
  btnResetIcon.classList.toggle('hidden', !item.customIcon);
  renderIconIntoContainer(dialogIconPreviewBox, item.url, item.name, item.customIcon);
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
  themeToggleBtn.addEventListener('click', toggleThemeQuickly);
  for (const key of ['iconSize', 'iconRadius', 'rows', 'columns'] as const) {
    const input = document.getElementById(`layout-${key}`) as HTMLInputElement;
    input.addEventListener('input', async () => {
      if (!input.value || !input.validity.valid) return;
      const layout: ShortcutLayout = normalizeLayout({ ...currentConfig.layout, [key]: Number(input.value) });
      await updateConfig({ layout });
    });
    input.addEventListener('change', () => { input.value = String(currentConfig.layout[key]); });
  }

  settingsOpenBtn.addEventListener('click', () => {
    settingsDrawer.classList.add('open');
    settingsDrawer.setAttribute('aria-hidden', 'false');
    settingsDrawer.inert = false;
    settingsOverlay.classList.remove('hidden');
    syncSettingsUI();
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
  settingsDrawer.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });
  settingsOverlay.addEventListener('click', closeDrawer);

  themeSegmentBtns.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const mode = btn.dataset.themeVal as ThemeMode;
      await updateConfig({ theme: mode, ...(mode !== 'system' && currentConfig.bgType === 'browser' ? { bgType: 'solid' as const } : {}) });
    });
  });

  const bookmarksSegmentBtns = document.querySelectorAll<HTMLButtonElement>('#bookmarks-bar-options .segment-btn');
  bookmarksSegmentBtns.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const shouldShow = btn.dataset.bookmarksVal === 'show';
      await updateConfig({ showBookmarksBar: shouldShow });
      bookmarksBarController?.setVisible(shouldShow);
    });
  });

  bgTypeSegmentBtns.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const type = btn.dataset.bgType as BackgroundType;
      await updateConfig({ bgType: type, ...(type === 'browser' ? { theme: 'system' as const } : {}) });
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

  // 天气数据源切换与 Key 保存
  weatherProviderBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      weatherProviderBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const p = btn.dataset.provider as WeatherProviderType;
      providerPanelOpenMeteo?.classList.toggle('hidden', p !== 'open-meteo');
      providerPanelQWeather?.classList.toggle('hidden', p !== 'qweather');
      providerPanelAMap?.classList.toggle('hidden', p !== 'amap');
      if (currentWeatherProviderTag) {
        currentWeatherProviderTag.textContent = p === 'qweather' ? '和风天气' : p === 'amap' ? '高德地图' : 'Open-Meteo';
      }
    });
  });

  toggleQweatherKeyBtn?.addEventListener('click', () => {
    if (!qweatherKeyInput) return;
    const isPass = qweatherKeyInput.type === 'password';
    qweatherKeyInput.type = isPass ? 'text' : 'password';
    toggleQweatherKeyBtn.textContent = isPass ? '隐藏' : '显示';
  });

  toggleAmapKeyBtn?.addEventListener('click', () => {
    if (!amapKeyInput) return;
    const isPass = amapKeyInput.type === 'password';
    amapKeyInput.type = isPass ? 'text' : 'password';
    toggleAmapKeyBtn.textContent = isPass ? '隐藏' : '显示';
  });

  testWeatherProviderBtn?.addEventListener('click', async () => {
    const activeBtn = document.querySelector<HTMLButtonElement>('#weather-provider-options .segment-btn.active');
    const provider = (activeBtn?.dataset.provider as WeatherProviderType) || 'open-meteo';
    const qkey = qweatherKeyInput?.value.trim() || '';
    const qhost = qweatherHostInput?.value.trim() || '';
    const akey = amapKeyInput?.value.trim() || '';

    if (!testWeatherProviderBtn) return;
    const origText = testWeatherProviderBtn.textContent;
    testWeatherProviderBtn.disabled = true;
    testWeatherProviderBtn.textContent = '测试中...';

    if (providerVerifyFeedback) {
      providerVerifyFeedback.className = 'provider-feedback';
      providerVerifyFeedback.textContent = '正在发起测试连接...';
      providerVerifyFeedback.classList.remove('hidden');
    }

    try {
      const loc = await detectLocation();
      const res = await testWeatherProvider(provider, {
        qweatherApiKey: qkey,
        qweatherApiHost: qhost,
        amapApiKey: akey,
        lat: loc.lat,
        lon: loc.lon,
        cityName: loc.city
      });

      if (providerVerifyFeedback) {
        providerVerifyFeedback.className = `provider-feedback ${res.success ? 'success' : 'error'}`;
        providerVerifyFeedback.textContent = res.success ? `✅ ${res.message}` : `❌ ${res.message}`;
        providerVerifyFeedback.classList.remove('hidden');
      }

      if (res.success) {
        showToast(`✅ ${res.message}`);
      } else {
        showToast(`❌ ${res.message}`, 6000);
      }
    } catch (e) {
      const msg = (e as Error).message || String(e);
      if (providerVerifyFeedback) {
        providerVerifyFeedback.className = 'provider-feedback error';
        providerVerifyFeedback.textContent = `❌ 测试异常: ${msg}`;
        providerVerifyFeedback.classList.remove('hidden');
      }
      showToast(`❌ 测试失败: ${msg}`, 6000);
    } finally {
      testWeatherProviderBtn.disabled = false;
      testWeatherProviderBtn.textContent = origText;
    }
  });

  saveWeatherProviderBtn?.addEventListener('click', async () => {
    const activeBtn = document.querySelector<HTMLButtonElement>('#weather-provider-options .segment-btn.active');
    const provider = (activeBtn?.dataset.provider as WeatherProviderType) || 'open-meteo';
    const qkey = qweatherKeyInput?.value.trim() || '';
    const qhost = qweatherHostInput?.value.trim() || '';
    const akey = amapKeyInput?.value.trim() || '';

    if (!saveWeatherProviderBtn) return;
    const origText = saveWeatherProviderBtn.textContent;
    saveWeatherProviderBtn.disabled = true;
    saveWeatherProviderBtn.textContent = '验证并保存中...';

    if (providerVerifyFeedback) {
      providerVerifyFeedback.className = 'provider-feedback';
      providerVerifyFeedback.textContent = '正在验证配置有效性...';
      providerVerifyFeedback.classList.remove('hidden');
    }

    try {
      const loc = await detectLocation();
      const res = await testWeatherProvider(provider, {
        qweatherApiKey: qkey,
        qweatherApiHost: qhost,
        amapApiKey: akey,
        lat: loc.lat,
        lon: loc.lon,
        cityName: loc.city
      });

      if (!res.success) {
        if (providerVerifyFeedback) {
          providerVerifyFeedback.className = 'provider-feedback error';
          providerVerifyFeedback.textContent = `❌ 保存中止: ${res.message}`;
          providerVerifyFeedback.classList.remove('hidden');
        }
        showToast(`❌ 验证未通过: ${res.message}`, 6000);
        return;
      }

      await updateConfig({
        weatherProvider: provider,
        qweatherApiKey: qkey,
        qweatherApiHost: qhost,
        amapApiKey: akey
      });

      clearWeatherCache();
      if (res.data) {
        currentWeatherData = res.data;
        renderWeatherWidget(res.data);
      } else {
        await loadWeather(true);
      }

      if (providerVerifyFeedback) {
        providerVerifyFeedback.className = 'provider-feedback success';
        providerVerifyFeedback.textContent = `✅ 配置已保存并生效！已切换至 ${provider === 'qweather' ? '和风天气' : provider === 'amap' ? '高德地图' : 'Open-Meteo'}`;
        providerVerifyFeedback.classList.remove('hidden');
      }
      showToast('✅ 天气数据源设置已生效并刷新！');
    } catch (e) {
      const msg = (e as Error).message || String(e);
      showToast(`❌ 操作失败: ${msg}`, 6000);
    } finally {
      saveWeatherProviderBtn.disabled = false;
      saveWeatherProviderBtn.textContent = origText;
    }
  });
}

async function handleImageUpload(file: File) {
  try {
    showToast('正在解析并保存图片...');
    await saveBackgroundImage(file);
    await updateConfig({ bgType: 'image', wallpaperRevision: crypto.randomUUID() });

    showToast('背景图片上传成功');
  } catch (err) {
    showToast(String(err) || '图片上传失败');
  }
}

function syncSettingsUI() {
  const isDark = htmlEl.getAttribute('data-theme') === 'dark';

  themeSegmentBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.themeVal === currentConfig.theme);
  });

  const bookmarksSegmentBtns = document.querySelectorAll<HTMLButtonElement>('#bookmarks-bar-options .segment-btn');
  const isBookmarksBarVisible = currentConfig.showBookmarksBar ?? true;
  bookmarksSegmentBtns.forEach((btn) => {
    btn.classList.toggle('active', (btn.dataset.bookmarksVal === 'show') === isBookmarksBarVisible);
  });

  bgTypeSegmentBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.bgType === currentConfig.bgType);
  });

  document.getElementById('bg-browser-panel')!.classList.toggle('hidden', currentConfig.bgType !== 'browser');
  bgSolidPanel.classList.toggle('hidden', currentConfig.bgType !== 'solid');
  bgGradientPanel.classList.toggle('hidden', currentConfig.bgType !== 'gradient');
  bgImagePanel.classList.toggle('hidden', currentConfig.bgType !== 'image');

  // 同步壁纸遮罩调节滑块
  if (bgMaskOpacitySlider) {
    const opVal = currentConfig.bgMaskOpacity ?? 0;
    bgMaskOpacitySlider.value = String(opVal);
    if (bgMaskOpacityValue) {
      bgMaskOpacityValue.textContent = opVal === 0 ? '全透明 (0%)' : `${opVal}%`;
    }
  }

  // 同步天气数据源 UI
  const currentProvider = currentConfig.weatherProvider || 'open-meteo';
  weatherProviderBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.provider === currentProvider);
  });
  providerPanelOpenMeteo?.classList.toggle('hidden', currentProvider !== 'open-meteo');
  providerPanelQWeather?.classList.toggle('hidden', currentProvider !== 'qweather');
  providerPanelAMap?.classList.toggle('hidden', currentProvider !== 'amap');

  if (qweatherKeyInput) qweatherKeyInput.value = currentConfig.qweatherApiKey || '';
  if (qweatherHostInput) qweatherHostInput.value = currentConfig.qweatherApiHost || '';
  if (amapKeyInput) amapKeyInput.value = currentConfig.amapApiKey || '';
  providerVerifyFeedback?.classList.add('hidden');

  if (currentWeatherProviderTag) {
    const pNames: Record<WeatherProviderType, string> = {
      'open-meteo': 'Open-Meteo',
      'qweather': '和风天气',
      'amap': '高德地图'
    };
    currentWeatherProviderTag.textContent = pNames[currentProvider];
  }

  const presets = isDark ? COLOR_PRESETS_DARK : COLOR_PRESETS_LIGHT;
  colorPalette.innerHTML = '';
  const activeColor = isDark ? (currentConfig.bgColorDark || '#0f172a') : (currentConfig.bgColorLight || '#f8fafc');

  presets.forEach((p) => {
    const circle = document.createElement('button');
    circle.type = 'button';
    circle.className = `color-circle ${p.color.toLowerCase() === activeColor.toLowerCase() ? 'active' : ''}`;
    circle.style.backgroundColor = p.color;
    circle.title = p.name;
    circle.addEventListener('click', async () => {
      if (isDark) {
        await updateConfig({ bgType: 'solid', bgColorDark: p.color });
      } else {
        await updateConfig({ bgType: 'solid', bgColorLight: p.color });
      }
    });
    colorPalette.appendChild(circle);
  });

  customColorInput.value = activeColor;

  const gradients = isDark ? DEFAULT_GRADIENTS_DARK : DEFAULT_GRADIENTS_LIGHT;
  gradientPalette.innerHTML = '';
  const activeGrad = isDark ? (currentConfig.bgGradientDark || DEFAULT_GRADIENTS_DARK[0]) : (currentConfig.bgGradientLight || DEFAULT_GRADIENTS_LIGHT[0]);

  gradients.forEach((grad) => {
    const box = document.createElement('button');
    box.type = 'button'; box.setAttribute('aria-label', `渐变 ${gradients.indexOf(grad) + 1}`);
    box.className = `gradient-box ${grad === activeGrad ? 'active' : ''}`;
    box.style.background = grad;
    box.addEventListener('click', async () => {
      if (isDark) {
        await updateConfig({ bgType: 'gradient', bgGradientDark: grad });
      } else {
        await updateConfig({ bgType: 'gradient', bgGradientLight: grad });
      }
    });
    gradientPalette.appendChild(box);
  });

  imagePreviewWrapper.classList.toggle('hidden', currentConfig.bgType !== 'image' || !currentWallpaperObjectUrl);
  if (currentWallpaperObjectUrl) imagePreview.src = currentWallpaperObjectUrl;
  for (const key of ['iconSize', 'iconRadius', 'rows', 'columns'] as const) {
    const input = document.getElementById(`layout-${key}`) as HTMLInputElement;
    if (document.activeElement !== input) input.value = String(currentConfig.layout[key]);
    const output = document.getElementById(`value-${key}`);
    if (output) output.textContent = `${currentConfig.layout[key]}${key === 'iconSize' ? 'px' : '%'}`;
  }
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
  const fullDateStr = `${weekday}, ${month}月${day}日`;

  if (weatherLiveTime) weatherLiveTime.textContent = timeStr;
  if (weatherLiveDate) weatherLiveDate.textContent = dateStr;

  if (cwcLiveClock) cwcLiveClock.textContent = timeStr;
  if (cwcLiveDate) cwcLiveDate.textContent = fullDateStr;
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
      'qweather': '和风天气',
      'amap': '高德地图'
    };
    weatherProviderBadgeText.textContent = data.providerName || pNames[currentConfig.weatherProvider || 'open-meteo'];
  }

  if (weatherNoticeBanner) {
    if (data.fallbackNotice) {
      weatherNoticeBanner.textContent = `⚠️ ${data.fallbackNotice}`;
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
    const data = await fetchWeather(loc.lat, loc.lon, loc.city, {
      provider: currentConfig.weatherProvider,
      qweatherApiKey: currentConfig.qweatherApiKey,
      qweatherApiHost: currentConfig.qweatherApiHost,
      amapApiKey: currentConfig.amapApiKey
    });
    currentWeatherData = data;
    renderWeatherWidget(data);
    if (weatherDialog?.open) {
      renderWeatherDialog(data);
    }
    if (data.fallbackNotice) {
      showToast(`⚠️ ${data.fallbackNotice}`, 6000);
    }
  } catch (err) {
    console.warn('[qipage] 获取天气数据异常:', err);
    if (weatherLoading && (!weatherContent || weatherContent.classList.contains('hidden'))) {
      weatherLoading.innerHTML = '<span style="color:var(--text-muted);font-size:12px;cursor:pointer;">天气获取重试</span>';
      weatherLoading.onclick = () => loadWeather(true);
    }
  }
}

function initWeather() {
  if (!weatherWidget) return;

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
