import {
  DEFAULT_CONFIG,
  DEFAULT_GRADIENTS_DARK,
  DEFAULT_GRADIENTS_LIGHT,
  normalizeConfig
} from './config';
import {
  DEFAULT_SOFT_MIST_ID,
  DEFAULT_SOFT_MIST_PRESET,
  findSoftMistPresetById
} from '../newtab/soft-mist-presets';
import { normalizeLayout } from '../utils/layout';
import { isValidUrl, normalizeUrl } from '../utils/url';
import { formatBinding, parseShortcut } from '../newtab/shortcut-binding';
import {
  MAX_RESULT_FONT_SIZE,
  MAX_RESULT_HEIGHT,
  MIN_RESULT_FONT_SIZE,
  MIN_RESULT_HEIGHT,
  MIN_RESULT_WIDTH,
  type ResultViewPreferences
} from '../newtab/result-workspace';
import type {
  BackgroundType,
  LibrarySelection,
  ShortcutItem,
  ThemeMode,
  UserConfig,
  WeatherProviderType
} from '../types';
import type { LocationResult } from '../utils/weather';

export const BACKUP_APP = 'qipage';
export const BACKUP_SCHEMA_VERSION = 1;
export const MAX_BACKUP_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_SHORTCUTS = 500;
const MAX_CUSTOM_ICON_LENGTH = 2 * 1024 * 1024;
const MAX_GRADIENT_LENGTH = 2000;
const MAX_RESULT_WIDTH = 4000;

const VALID_THEMES: ReadonlySet<string> = new Set<ThemeMode>(['light', 'dark', 'system']);
const VALID_BG_TYPES: ReadonlySet<string> = new Set<BackgroundType>(['solid', 'gradient', 'mist', 'image', 'browser']);
const VALID_WEATHER_PROVIDERS: ReadonlySet<string> = new Set<WeatherProviderType>(['open-meteo', 'qweather']);
const VALID_ICON_COLLECTIONS: ReadonlySet<string> = new Set([
  'lucide',
  'ph',
  'flat-color-icons',
  'simple-icons',
  'ant'
]);
const ALLOWED_GRADIENT_FUNCTIONS: ReadonlySet<string> = new Set([
  'linear-gradient',
  'radial-gradient',
  'conic-gradient',
  'rgb',
  'rgba',
  'hsl',
  'hsla'
]);
const PRESET_GRADIENT_NAMES = ['霜白', '暖砂', '薄荷', '晴空', '暮霞', '极光', '星夜'];

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const FULL_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const RGB_COLOR_RE = /^rgba?\(\s*\d{1,3}(?:\s*,\s*|\s+)\d{1,3}(?:\s*,\s*|\s+)\d{1,3}(?:\s*(?:,|\/)\s*(?:0|1|0?\.\d+|\d{1,3}%))?\s*\)$/i;
const CUSTOM_ICON_DATA_URL_RE = /^data:image\/(?:png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;
const QWEATHER_HOST_RE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+qweatherapi\.com$/i;

export interface QipageBackupPayload {
  app: typeof BACKUP_APP;
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  appVersion: string;
  exportedAt: string;
  config: UserConfig;
  customLocation: LocationResult | null;
  resultViewPreferences: ResultViewPreferences;
}

export interface BackupImportSummary {
  appVersion: string;
  exportedAt: string | null;
  shortcutCount: number;
  customIconCount: number;
  themeLabel: string;
  backgroundLabel: string;
  weatherLabel: string;
  hasQWeatherCredentials: boolean;
  customLocationCity: string | null;
  hasResultViewPreferences: boolean;
  warnings: string[];
}

export interface ParsedBackupImport {
  config: UserConfig;
  customLocation: LocationResult | null;
  resultViewPreferences: ResultViewPreferences;
  summary: BackupImportSummary;
}

export interface ParseBackupOptions {
  hasLocalWallpaper?: boolean;
  localWallpaperRevision?: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : fallback;
}

function sanitizeShortcutBgColor(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed === 'transparent') return 'transparent';
  if (HEX_COLOR_RE.test(trimmed) || RGB_COLOR_RE.test(trimmed)) return trimmed;
  return undefined;
}

export function isSafeCssGradient(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_GRADIENT_LENGTH) return false;
  if (!/^(?:linear|radial|conic)-gradient\(/i.test(trimmed)) return false;
  if (!/^[a-zA-Z0-9#%,.\s/+()\-]+$/.test(trimmed)) return false;

  let depth = 0;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === '(') {
      depth++;
      if (depth > 2) return false;
    } else if (ch === ')') {
      depth--;
      if (depth < 0) return false;
    }
  }
  if (depth !== 0) return false;

  const fnRegex = /([a-zA-Z-]+)\s*\(/g;
  let match: RegExpExecArray | null;
  let fnCount = 0;
  while ((match = fnRegex.exec(trimmed)) !== null) {
    fnCount++;
    if (!ALLOWED_GRADIENT_FUNCTIONS.has(match[1].toLowerCase())) return false;
  }
  return fnCount > 0;
}

function sanitizeGradient(value: unknown, fallback: string): string {
  return isSafeCssGradient(value) ? value.trim() : fallback;
}

function sanitizeLibraryIcon(value: unknown): LibrarySelection | undefined {
  if (!isPlainObject(value)) return undefined;
  const collection = typeof value.collection === 'string' ? value.collection.trim() : '';
  const name = typeof value.name === 'string' ? value.name.trim() : '';
  if (!VALID_ICON_COLLECTIONS.has(collection) || !name || name.length > 100) return undefined;
  let color: string | null = null;
  if (typeof value.color === 'string' && FULL_HEX_COLOR_RE.test(value.color.trim())) {
    color = value.color.trim();
  }
  return { collection, name, color };
}

function sanitizeCustomIcon(value: unknown): { value?: string; invalid: boolean } {
  if (value === undefined || value === null || value === '') return { value: undefined, invalid: false };
  if (typeof value !== 'string') return { value: undefined, invalid: true };
  const trimmed = value.trim();
  if (!trimmed) return { value: undefined, invalid: false };
  if (trimmed.length > MAX_CUSTOM_ICON_LENGTH || !CUSTOM_ICON_DATA_URL_RE.test(trimmed)) {
    return { value: undefined, invalid: true };
  }
  return { value: trimmed, invalid: false };
}

function sanitizeLocation(value: unknown): LocationResult | null {
  if (!isPlainObject(value)) return null;
  const city = typeof value.city === 'string' ? value.city.trim().slice(0, 80) : '';
  const lat = value.lat;
  const lon = value.lon;
  if (
    !city ||
    typeof lat !== 'number' ||
    typeof lon !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return null;
  }
  return { city, lat, lon };
}

function sanitizeResultPreferences(value: unknown): ResultViewPreferences {
  if (!isPlainObject(value)) return {};
  const result: ResultViewPreferences = {};
  if (typeof value.width === 'number' && Number.isFinite(value.width)) {
    result.width = Math.min(MAX_RESULT_WIDTH, Math.max(MIN_RESULT_WIDTH, Math.round(value.width)));
  }
  if (typeof value.height === 'number' && Number.isFinite(value.height)) {
    result.height = Math.min(MAX_RESULT_HEIGHT, Math.max(MIN_RESULT_HEIGHT, Math.round(value.height)));
  }
  if (typeof value.fontSize === 'number' && Number.isFinite(value.fontSize)) {
    result.fontSize = Math.min(MAX_RESULT_FONT_SIZE, Math.max(MIN_RESULT_FONT_SIZE, Math.round(value.fontSize)));
  }
  return result;
}

function sanitizeQWeatherHost(raw: unknown): { host: string; invalid: boolean } {
  if (raw === undefined || raw === null || raw === '') return { host: '', invalid: false };
  if (typeof raw !== 'string') return { host: '', invalid: true };
  const trimmed = raw.trim();
  if (!trimmed) return { host: '', invalid: false };
  const cleaned = trimmed.replace(/^https:\/\//i, '').replace(/\/+$/, '');
  if (!QWEATHER_HOST_RE.test(cleaned)) return { host: '', invalid: true };
  return { host: cleaned, invalid: false };
}

function sanitizeMultiEngineShortcut(raw: unknown): { value: string; invalid: boolean } {
  if (raw === undefined || raw === null) return { value: DEFAULT_CONFIG.multiEngineShortcut || 'Tab + Tab', invalid: false };
  if (raw === '' || raw === 'none') return { value: '', invalid: false };
  if (raw === 'double-tab') return { value: 'Tab + Tab', invalid: false };
  if (raw === 'alt-enter') return { value: 'Alt + Enter', invalid: false };
  if (raw === 'alt-m') return { value: 'Alt + M', invalid: false };
  if (typeof raw !== 'string') return { value: 'Tab + Tab', invalid: true };
  const trimmed = raw.trim();
  if (!trimmed) return { value: '', invalid: false };
  const parsed = parseShortcut(trimmed);
  if (!parsed) return { value: 'Tab + Tab', invalid: true };
  return { value: formatBinding(parsed), invalid: false };
}

function describeTheme(theme: ThemeMode): string {
  if (theme === 'dark') return '深色';
  if (theme === 'light') return '浅色';
  return '自动外观';
}

function describeBackground(config: UserConfig): string {
  if (config.bgType === 'browser') return '默认';
  if (config.bgType === 'image') return '本地自定义壁纸';
  if (config.bgType === 'mist') {
    const preset = findSoftMistPresetById(config.bgMistPreset ?? '') ?? DEFAULT_SOFT_MIST_PRESET;
    return `柔雾 · ${preset.name}`;
  }
  if (config.bgType === 'gradient') {
    const idx = DEFAULT_GRADIENTS_LIGHT.indexOf(config.bgGradientLight);
    if (idx >= 0 && PRESET_GRADIENT_NAMES[idx]) return `渐变 · ${PRESET_GRADIENT_NAMES[idx]}`;
    return '自定义渐变';
  }
  if (config.bgColorLight === DEFAULT_CONFIG.bgColorLight && config.bgColorDark === DEFAULT_CONFIG.bgColorDark) {
    return '默认纯色';
  }
  return `纯色 (${config.theme === 'dark' ? config.bgColorDark : config.bgColorLight})`;
}

function describeWeather(config: UserConfig): string {
  if (config.weatherEnabled === false) return '已关闭';
  return config.weatherProvider === 'qweather' ? '和风天气' : 'Open-Meteo';
}

/**
 * 构建可导出的配置快照：
 * 包含全部配置项、快捷方式（含自定义图标）、和风天气凭据、自定义天气城市与结果区排版偏好；
 * 明确不包含本地壁纸图片与搜索历史。
 */
export function createBackupPayload(params: {
  config: UserConfig;
  customLocation: LocationResult | null;
  resultViewPreferences: ResultViewPreferences;
  appVersion: string;
  now?: Date;
}): QipageBackupPayload {
  const normalized = normalizeConfig(params.config);
  const exportConfig: UserConfig = {
    layout: normalized.layout,
    theme: normalized.theme,
    bgType: normalized.bgType,
    bgColorLight: normalized.bgColorLight,
    bgColorDark: normalized.bgColorDark,
    bgGradientLight: normalized.bgGradientLight,
    bgGradientDark: normalized.bgGradientDark,
    bgMistPreset: normalized.bgMistPreset,
    bgMaskOpacity: normalized.bgMaskOpacity,
    multiEngineShortcut: normalized.multiEngineShortcut,
    searchHistoryEnabled: normalized.searchHistoryEnabled,
    weatherEnabled: normalized.weatherEnabled,
    weatherProvider: normalized.weatherProvider,
    qweatherApiKey: normalized.qweatherApiKey,
    qweatherApiHost: normalized.qweatherApiHost,
    shortcuts: structuredClone(normalized.shortcuts)
  };

  return {
    app: BACKUP_APP,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    appVersion: params.appVersion || 'unknown',
    exportedAt: (params.now ?? new Date()).toISOString(),
    config: exportConfig,
    customLocation: sanitizeLocation(params.customLocation),
    resultViewPreferences: sanitizeResultPreferences(params.resultViewPreferences)
  };
}

export function serializeBackup(payload: QipageBackupPayload): string {
  return JSON.stringify(payload, null, 2);
}

export function createBackupFilename(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const timePart = `${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `qipage-config-${datePart}-${timePart}.json`;
}

/**
 * 解析并严格校验待导入的 JSON 文本。
 * 任何顶层结构或格式不合法都会抛出明确的中文错误，绝不返回半成品。
 */
export function parseBackupJson(rawText: string, options: ParseBackupOptions = {}): ParsedBackupImport {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('配置文件内容为空');
  }
  if (rawText.length > MAX_BACKUP_FILE_BYTES) {
    throw new Error('配置文件大小超过 10MB 限制');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('配置文件不是有效的 JSON 格式');
  }

  if (!isPlainObject(parsed)) {
    throw new Error('配置文件格式无效');
  }
  if (parsed.app !== BACKUP_APP) {
    throw new Error('不是有效的启页配置文件');
  }
  if (typeof parsed.schemaVersion !== 'number' || !Number.isInteger(parsed.schemaVersion)) {
    throw new Error('配置文件缺少有效的格式版本号');
  }
  if (parsed.schemaVersion > BACKUP_SCHEMA_VERSION) {
    throw new Error(`配置文件版本（v${parsed.schemaVersion}）高于当前启页支持的版本，请先更新扩展`);
  }
  if (parsed.schemaVersion < 1) {
    throw new Error('配置文件版本不受支持');
  }
  if (!isPlainObject(parsed.config)) {
    throw new Error('配置文件缺少有效的配置项数据');
  }

  const rawConfig = parsed.config;
  if (!Array.isArray(rawConfig.shortcuts)) {
    throw new Error('配置文件中的快捷方式格式无效');
  }

  const warnings: string[] = [];

  // 1. 清洗快捷方式列表
  const rawShortcuts = rawConfig.shortcuts;
  if (rawShortcuts.length > MAX_SHORTCUTS) {
    warnings.push(`快捷方式超过 ${MAX_SHORTCUTS} 个上限，已截断超出部分`);
  }
  const seenIds = new Set<string>();
  const shortcuts: ShortcutItem[] = [];
  let skippedShortcuts = 0;
  let skippedIcons = 0;
  const nowBase = Date.now();

  rawShortcuts.slice(0, MAX_SHORTCUTS).forEach((entry, idx) => {
    if (!isPlainObject(entry)) {
      skippedShortcuts++;
      return;
    }
    const name = typeof entry.name === 'string' ? entry.name.trim().slice(0, 80) : '';
    const rawUrl = typeof entry.url === 'string' ? entry.url.trim() : '';
    const url = rawUrl ? normalizeUrl(rawUrl) : '';
    if (!name || !url || !isValidUrl(url)) {
      skippedShortcuts++;
      return;
    }

    let id = typeof entry.id === 'string' ? entry.id.trim().slice(0, 100) : '';
    if (!id || seenIds.has(id)) {
      id = `sc_import_${nowBase}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
    }
    seenIds.add(id);

    const iconResult = sanitizeCustomIcon(entry.customIcon);
    if (iconResult.invalid) skippedIcons++;
    const libraryIcon = sanitizeLibraryIcon(entry.libraryIcon);
    const bgColor = sanitizeShortcutBgColor(entry.bgColor);
    const createdAt = typeof entry.createdAt === 'number' && Number.isFinite(entry.createdAt) && entry.createdAt > 0
      ? entry.createdAt
      : nowBase + idx;

    shortcuts.push({
      id,
      name,
      url,
      ...(iconResult.value ? { customIcon: iconResult.value } : {}),
      ...(libraryIcon ? { libraryIcon } : {}),
      ...(bgColor ? { bgColor } : {}),
      createdAt
    });
  });

  if (skippedShortcuts > 0) {
    warnings.push(`已跳过 ${skippedShortcuts} 条无效或非法网址的快捷方式`);
  }
  if (skippedIcons > 0) {
    warnings.push(`有 ${skippedIcons} 个自定义图标格式无效，已恢复自动获取图标`);
  }

  // 2. 清洗外观与背景（导出不包含壁纸图片，目标无本地壁纸时自动降级纯色）
  const rawTheme = typeof rawConfig.theme === 'string' && VALID_THEMES.has(rawConfig.theme)
    ? rawConfig.theme as ThemeMode
    : DEFAULT_CONFIG.theme;
  let bgType = typeof rawConfig.bgType === 'string' && VALID_BG_TYPES.has(rawConfig.bgType)
    ? rawConfig.bgType as BackgroundType
    : DEFAULT_CONFIG.bgType;

  if (bgType === 'image' && !options.hasLocalWallpaper) {
    bgType = 'solid';
    warnings.push('导出配置不含自定义壁纸，当前浏览器无本地壁纸，已自动切换为纯色背景');
  }

  const theme: ThemeMode = bgType === 'browser' ? 'system' : rawTheme;
  const bgColorLight = sanitizeHexColor(rawConfig.bgColorLight, DEFAULT_CONFIG.bgColorLight);
  const bgColorDark = sanitizeHexColor(rawConfig.bgColorDark, DEFAULT_CONFIG.bgColorDark);
  const bgGradientLight = sanitizeGradient(rawConfig.bgGradientLight, DEFAULT_GRADIENTS_LIGHT[0]);
  const bgGradientDark = sanitizeGradient(rawConfig.bgGradientDark, DEFAULT_GRADIENTS_DARK[0]);
  const rawMistPreset = typeof rawConfig.bgMistPreset === 'string' ? rawConfig.bgMistPreset.trim() : '';
  const validMistPreset = rawMistPreset ? findSoftMistPresetById(rawMistPreset) : null;
  const bgMistPreset = validMistPreset ? validMistPreset.id : DEFAULT_SOFT_MIST_ID;
  if (bgType === 'mist' && rawMistPreset && !validMistPreset) {
    warnings.push(`柔雾背景预设无效，已恢复为默认「${DEFAULT_SOFT_MIST_PRESET.name}」。`);
  }
  const bgMaskOpacity = typeof rawConfig.bgMaskOpacity === 'number' && Number.isFinite(rawConfig.bgMaskOpacity)
    ? Math.max(0, Math.min(100, Math.round(rawConfig.bgMaskOpacity)))
    : DEFAULT_CONFIG.bgMaskOpacity;

  // 3. 清洗快捷键与功能开关
  const shortcutResult = sanitizeMultiEngineShortcut(rawConfig.multiEngineShortcut);
  if (shortcutResult.invalid) {
    warnings.push('多引擎快捷键格式无效，已恢复默认 Tab + Tab');
  }

  // 4. 清洗天气配置与和风凭据
  const weatherEnabled = rawConfig.weatherEnabled !== false;
  let weatherProvider: WeatherProviderType = typeof rawConfig.weatherProvider === 'string' && VALID_WEATHER_PROVIDERS.has(rawConfig.weatherProvider)
    ? rawConfig.weatherProvider as WeatherProviderType
    : (DEFAULT_CONFIG.weatherProvider ?? 'open-meteo');
  const qweatherApiKey = typeof rawConfig.qweatherApiKey === 'string'
    ? rawConfig.qweatherApiKey.trim().slice(0, 256)
    : '';
  const hostResult = sanitizeQWeatherHost(rawConfig.qweatherApiHost);
  if (hostResult.invalid) {
    warnings.push('和风天气 API Host 格式无效，已忽略');
  }
  const qweatherApiHost = hostResult.host;

  if (weatherProvider === 'qweather' && (!qweatherApiKey || !qweatherApiHost)) {
    weatherProvider = 'open-meteo';
    warnings.push('和风天气凭据不完整，天气源已自动切换为 Open-Meteo');
  }

  const config = normalizeConfig({
    layout: normalizeLayout(isPlainObject(rawConfig.layout) ? rawConfig.layout : {}),
    ...(options.localWallpaperRevision ? { wallpaperRevision: options.localWallpaperRevision } : {}),
    theme,
    bgType,
    bgColorLight,
    bgColorDark,
    bgGradientLight,
    bgGradientDark,
    bgMistPreset,
    bgMaskOpacity,
    multiEngineShortcut: shortcutResult.value,
    searchHistoryEnabled: rawConfig.searchHistoryEnabled !== false,
    weatherEnabled,
    weatherProvider,
    qweatherApiKey,
    qweatherApiHost,
    shortcuts
  });

  const customLocation = sanitizeLocation(parsed.customLocation);
  const resultViewPreferences = sanitizeResultPreferences(parsed.resultViewPreferences);
  const exportedAt = typeof parsed.exportedAt === 'string' && !Number.isNaN(Date.parse(parsed.exportedAt))
    ? parsed.exportedAt
    : null;
  const appVersion = typeof parsed.appVersion === 'string' && parsed.appVersion.trim()
    ? parsed.appVersion.trim().slice(0, 32)
    : '未知版本';

  const summary: BackupImportSummary = {
    appVersion,
    exportedAt,
    shortcutCount: config.shortcuts.length,
    customIconCount: config.shortcuts.filter(item => Boolean(item.customIcon)).length,
    themeLabel: describeTheme(config.theme),
    backgroundLabel: describeBackground(config),
    weatherLabel: describeWeather(config),
    hasQWeatherCredentials: Boolean(config.qweatherApiKey && config.qweatherApiHost),
    customLocationCity: customLocation?.city ?? null,
    hasResultViewPreferences: Object.keys(resultViewPreferences).length > 0,
    warnings
  };

  return {
    config,
    customLocation,
    resultViewPreferences,
    summary
  };
}
