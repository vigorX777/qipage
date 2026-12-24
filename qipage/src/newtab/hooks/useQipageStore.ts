import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { setGlassTempo } from '@/components/liquid-glass';
import {
  DEFAULT_CONFIG,
  getConfig,
  normalizeConfig,
  onConfigChange,
  replaceConfig,
  saveConfig
} from '../../storage/config';
import {
  getBackgroundImage,
  removeBackgroundImage,
  saveBackgroundImage
} from '../../storage/idb-image';
import {
  addSearchHistory,
  clearSearchHistory,
  getSearchHistory,
  type SearchHistoryEntry
} from '../../storage/search-history';
import { RESULT_ENGINE_ORDER } from '../../storage/result-batches';
import {
  createBackupFilename,
  createBackupPayload,
  MAX_BACKUP_FILE_BYTES,
  parseBackupJson,
  serializeBackup,
  type ParsedBackupImport
} from '../../storage/backup';
import { backgroundPatch, themePatch } from '../settings-options';
import { DEFAULT_SOFT_MIST_PRESET, findSoftMistPresetById } from '../soft-mist-presets';
import { RESULT_PULSE_MAX_MS, resultBatchNeedsPulse } from '../result-pulse';
import {
  buildDiagnosticsReport,
  readResultPreferences,
  replaceResultPreferences,
  type ResultViewPreferences
} from '../result-workspace';
import {
  clearCustomLocation,
  clearWeatherCache,
  detectLocation,
  fetchWeather,
  getCachedWeather,
  getSavedLocation,
  recordRecentCity,
  saveCustomLocation,
  testWeatherProvider,
  type LocationResult,
  type WeatherData
} from '../../utils/weather';
import type { ShortcutLayout } from '../../utils/layout';
import type {
  BackgroundType,
  MultiSearchBatch,
  SearchEngine,
  ShortcutItem,
  ThemeMode,
  UserConfig,
  WeatherProviderType
} from '../../types';
import {
  DEFAULT_OPTICAL_PREFS,
  OPTICAL_PREFS_STORAGE_KEY,
  type EffectiveTheme,
  type OpticalPrefs,
  type QipageStore,
  type RefreshBatchOutcome,
  type ResultBatchState,
  type ResultViewMode,
  type WallpaperState,
  type WeatherState,
  type WeatherTestResult
} from '../types-ui';

const USER_CONFIG_LOCAL_KEY = 'qipage_user_config';
const APPEARANCE_CACHE_KEY = 'qipage_appearance_v1';
const SEARCH_HISTORY_STORAGE_KEY = 'qipage_search_history';
const SHORTCUTS_HIDDEN_STORAGE_KEY = 'qipage_shortcuts_hidden_v1';
const RESULT_PULSE_TIMEOUT_MS = 10_000;

function readShortcutsHiddenSync(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(SHORTCUTS_HIDDEN_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeShortcutsHiddenSync(hidden: boolean): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (hidden) {
      localStorage.setItem(SHORTCUTS_HIDDEN_STORAGE_KEY, '1');
    } else {
      localStorage.removeItem(SHORTCUTS_HIDDEN_STORAGE_KEY);
    }
  } catch {
    // Ignore quota or privacy mode errors.
  }
}

function readInitialConfigSync(): UserConfig {
  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(USER_CONFIG_LOCAL_KEY);
      const appearanceRaw = localStorage.getItem(APPEARANCE_CACHE_KEY);
      const base = raw ? (JSON.parse(raw) as Partial<UserConfig>) : DEFAULT_CONFIG;
      const appearance = appearanceRaw ? (JSON.parse(appearanceRaw) as Partial<UserConfig>) : {};
      return normalizeConfig({ ...base, ...appearance });
    } catch {
      // Ignore corrupted local cache and wait for async chrome.storage.local load.
    }
  }
  return normalizeConfig(DEFAULT_CONFIG);
}

function readOpticalPrefsSync(): OpticalPrefs {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_OPTICAL_PREFS };
  try {
    const raw = localStorage.getItem(OPTICAL_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_OPTICAL_PREFS };
    const parsed = JSON.parse(raw) as Partial<OpticalPrefs>;
    return {
      opticalGrid: typeof parsed.opticalGrid === 'boolean'
        ? parsed.opticalGrid
        : DEFAULT_OPTICAL_PREFS.opticalGrid,
      tempo: parsed.tempo === 'default' || parsed.tempo === 'quick'
        ? parsed.tempo
        : DEFAULT_OPTICAL_PREFS.tempo,
      mistBreathing: typeof parsed.mistBreathing === 'boolean'
        ? parsed.mistBreathing
        : DEFAULT_OPTICAL_PREFS.mistBreathing,
      mistCursorFollow: typeof parsed.mistCursorFollow === 'boolean'
        ? parsed.mistCursorFollow
        : DEFAULT_OPTICAL_PREFS.mistCursorFollow
    };
  } catch {
    return { ...DEFAULT_OPTICAL_PREFS };
  }
}

function writeOpticalPrefsSync(prefs: OpticalPrefs): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(OPTICAL_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota or privacy mode errors.
  }
}

function getSystemDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function resolveAppearanceSafe(config: UserConfig, systemDark: boolean): {
  theme: EffectiveTheme;
  color: string;
  background: string;
} {
  const dark = config.bgType === 'browser'
    ? systemDark
    : config.theme === 'dark' || (config.theme !== 'light' && systemDark);
  const theme: EffectiveTheme = dark ? 'dark' : 'light';
  if (config.bgType === 'browser') {
    return { theme, color: 'Canvas', background: 'Canvas' };
  }
  if (config.bgType === 'mist') {
    const mistPreset = findSoftMistPresetById(config.bgMistPreset ?? '') ?? DEFAULT_SOFT_MIST_PRESET;
    const color = dark ? mistPreset.baseDark : mistPreset.baseLight;
    return {
      theme,
      color,
      background: dark ? mistPreset.cssDark : mistPreset.cssLight
    };
  }
  if (typeof window !== 'undefined' && typeof window.QipageAppearance?.resolve === 'function') {
    return window.QipageAppearance.resolve(config, systemDark);
  }
  const color = dark ? config.bgColorDark : config.bgColorLight;
  const background = config.bgType === 'gradient'
    ? (dark ? config.bgGradientDark : config.bgGradientLight)
    : color;
  return { theme, color, background };
}

function getAppVersionSafe(): string {
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.getManifest) {
      return chrome.runtime.getManifest().version || '3.0.0';
    }
  } catch {
    // Fallback outside extension runtime.
  }
  return '3.0.0';
}

function pickInitialResultViewMode(): ResultViewMode {
  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
    return 'tiles';
  }
  return 'compare';
}

export function useQipageStore(): QipageStore {
  const [config, setConfig] = useState<UserConfig>(() => readInitialConfigSync());
  const [configLoaded, setConfigLoaded] = useState(false);
  const [systemDark, setSystemDark] = useState<boolean>(() => getSystemDark());
  const [opticalPrefs, setOpticalPrefs] = useState<OpticalPrefs>(() => readOpticalPrefsSync());
  const [currentTabId, setCurrentTabId] = useState<number | undefined>(undefined);

  const [currentEngine, setCurrentEngine] = useState<SearchEngine>('google');
  const [multiEngineEnabled, setMultiEngineEnabled] = useState(false);
  const [multiEngineTargets, setMultiEngineTargetsState] = useState<SearchEngine[]>(() => [
    ...RESULT_ENGINE_ORDER
  ]);
  const [shortcutsHidden, setShortcutsHiddenState] = useState<boolean>(readShortcutsHiddenSync);
  const shortcutsHiddenRef = useRef<boolean>(shortcutsHidden);
  shortcutsHiddenRef.current = shortcutsHidden;

  const [wallpaper, setWallpaper] = useState<WallpaperState>({
    objectUrl: null,
    hasLocalWallpaper: false,
    revision: undefined,
    loading: false
  });

  const [searchHistory, setSearchHistory] = useState<SearchHistoryEntry[]>([]);
  const [searchHistoryLoading, setSearchHistoryLoading] = useState(false);

  const [resultState, setResultState] = useState<ResultBatchState>(() => ({
    batch: null,
    collapsed: false,
    refreshing: false,
    viewMode: pickInitialResultViewMode(),
    focusedEngine: 'google',
    preferences: typeof window !== 'undefined' ? readResultPreferences() : {}
  }));

  const [weather, setWeather] = useState<WeatherState>(() => ({
    data: null,
    loading: false,
    error: null,
    customLocation: typeof localStorage !== 'undefined' ? getSavedLocation() : null
  }));

  const [pendingBackupImport, setPendingBackupImport] = useState<ParsedBackupImport | null>(null);

  const appVersion = useMemo(() => getAppVersionSafe(), []);

  // Refs for ordered writes, async race cancellation, and pulse scheduling
  const configRef = useRef<UserConfig>(config);
  configRef.current = config;

  const localRevisionRef = useRef(0);
  const pendingWritesRef = useRef(0);

  const wallpaperGenRef = useRef(0);
  const wallpaperUrlRef = useRef<string | null>(null);
  const wallpaperRevRef = useRef<string | undefined>(undefined);

  const weatherGenRef = useRef(0);

  const currentTabIdRef = useRef<number | undefined>(currentTabId);
  currentTabIdRef.current = currentTabId;

  const activeBatchRef = useRef<MultiSearchBatch | null>(resultState.batch);
  activeBatchRef.current = resultState.batch;

  const multiEngineEnabledRef = useRef(multiEngineEnabled);
  multiEngineEnabledRef.current = multiEngineEnabled;

  const searchHistoryRef = useRef(searchHistory);
  searchHistoryRef.current = searchHistory;

  const prevWeatherConfigKeyRef = useRef<string | null>(null);

  const acceptedBatchIdRef = useRef<string | undefined>(undefined);
  const clearedBatchIdRef = useRef<string | undefined>(undefined);
  const latestBatchCreatedAtRef = useRef(0);
  const resultPulseTimerRef = useRef<number | undefined>(undefined);
  const resultPulseRunningRef = useRef(false);
  const resultPulseRenewalRef = useRef<{ batchId: string; expiresAt: number } | undefined>(undefined);

  const effectiveTheme: EffectiveTheme = useMemo(
    () => resolveAppearanceSafe(config, systemDark).theme,
    [config, systemDark]
  );

  const readingLayoutActive = Boolean(resultState.batch && !resultState.collapsed);

  // ==========================================================================
  // 1. 光学节拍同步 (setGlassTempo)
  // ==========================================================================
  useEffect(() => {
    setGlassTempo(opticalPrefs.tempo);
    writeOpticalPrefsSync(opticalPrefs);
  }, [opticalPrefs]);

  // 跨标签实时同步本机光学/柔雾动态偏好
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== OPTICAL_PREFS_STORAGE_KEY) return;
      setOpticalPrefs(readOpticalPrefsSync());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // ==========================================================================
  // 2. 系统深浅色监听 + 首屏零闪烁缓存同步 (QipageAppearance)
  // ==========================================================================
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    setSystemDark(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const resolved = resolveAppearanceSafe(config, systemDark);
    const root = document.documentElement;
    root.dataset.theme = resolved.theme;
    root.dataset.bgType = config.bgType;
    root.style.colorScheme = resolved.theme;
    root.style.background = resolved.background;
    root.style.setProperty('--initial-background', resolved.background);

    if (
      configLoaded &&
      typeof window !== 'undefined' &&
      typeof window.QipageAppearance?.cache === 'function'
    ) {
      const mistPreset = findSoftMistPresetById(config.bgMistPreset ?? '') ?? DEFAULT_SOFT_MIST_PRESET;
      window.QipageAppearance.cache(config, {
        light: mistPreset.cssLight,
        dark: mistPreset.cssDark
      });
    }
  }, [config, configLoaded, systemDark]);

  // 同步阅读布局 body class 与结果字号 CSS 变量
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.body.classList.toggle('reading-layout', readingLayoutActive);
    return () => {
      document.body.classList.remove('reading-layout');
    };
  }, [readingLayoutActive]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const fontSize = resultState.preferences.fontSize ?? 14;
    document.documentElement.style.setProperty('--result-font-size', `${fontSize}px`);
  }, [resultState.preferences.fontSize]);

  // ==========================================================================
  // 3. 初始配置读取与跨标签 chrome.storage.onChanged 同步
  // ==========================================================================
  useEffect(() => {
    let active = true;
    void getConfig().then(loaded => {
      if (!active) return;
      if (pendingWritesRef.current === 0) {
        setConfig(loaded);
      }
      setConfigLoaded(true);
    });

    const unsubscribe = onConfigChange(next => {
      if (!active || pendingWritesRef.current > 0) return;
      setConfig(next);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const updateConfig = useCallback(async (patch: Partial<UserConfig>): Promise<UserConfig> => {
    const revision = ++localRevisionRef.current;
    pendingWritesRef.current += 1;
    const optimistic = normalizeConfig({ ...configRef.current, ...patch });
    setConfig(optimistic);

    try {
      const saved = await saveConfig(patch);
      if (revision === localRevisionRef.current) {
        setConfig(saved);
      }
      return saved;
    } finally {
      pendingWritesRef.current -= 1;
      if (pendingWritesRef.current === 0) {
        const latest = await getConfig();
        if (pendingWritesRef.current === 0 && revision === localRevisionRef.current) {
          setConfig(latest);
        }
      }
    }
  }, []);

  const setTheme = useCallback(async (theme: ThemeMode): Promise<void> => {
    const patch = themePatch(configRef.current, theme);
    await updateConfig(patch);
  }, [updateConfig]);

  const toggleThemeQuickly = useCallback(async (): Promise<void> => {
    const cur = configRef.current;
    const curEffective = resolveAppearanceSafe(cur, getSystemDark()).theme;
    const nextTheme: ThemeMode = curEffective === 'dark' ? 'light' : 'dark';
    await updateConfig({
      theme: nextTheme,
      ...(cur.bgType === 'browser' ? { bgType: 'solid' as const } : {})
    });
  }, [updateConfig]);

  const selectBackgroundChoice = useCallback(async (choice: string): Promise<void> => {
    const patch = backgroundPatch(configRef.current, choice);
    if (Object.keys(patch).length > 0) {
      await updateConfig(patch);
    }
  }, [updateConfig]);

  const setBgType = useCallback(async (bgType: BackgroundType): Promise<void> => {
    await updateConfig({
      bgType,
      ...(bgType === 'browser' ? { theme: 'system' as const } : {})
    });
  }, [updateConfig]);

  const updateLayout = useCallback(async (patch: Partial<ShortcutLayout>): Promise<void> => {
    await updateConfig({
      layout: { ...configRef.current.layout, ...patch }
    });
  }, [updateConfig]);

  const updateOpticalPrefs = useCallback((patch: Partial<OpticalPrefs>) => {
    setOpticalPrefs(prev => ({ ...prev, ...patch }));
  }, []);

  const setShortcutsHidden = useCallback((hidden: boolean) => {
    shortcutsHiddenRef.current = hidden;
    setShortcutsHiddenState(hidden);
    writeShortcutsHiddenSync(hidden);
  }, []);

  const toggleShortcutsHidden = useCallback((): boolean => {
    const next = !shortcutsHiddenRef.current;
    shortcutsHiddenRef.current = next;
    setShortcutsHiddenState(next);
    writeShortcutsHiddenSync(next);
    return next;
  }, []);

  // 跨标签页同步快捷方式隐藏偏好
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== SHORTCUTS_HIDDEN_STORAGE_KEY) return;
      const next = event.newValue === '1';
      shortcutsHiddenRef.current = next;
      setShortcutsHiddenState(next);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // ==========================================================================
  // 4. 快捷方式 CRUD 与排序
  // ==========================================================================
  const addShortcut = useCallback(async (
    item: Omit<ShortcutItem, 'id' | 'createdAt'>
  ): Promise<ShortcutItem> => {
    const created: ShortcutItem = {
      ...item,
      id: `sc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAt: Date.now()
    };
    const nextShortcuts = [...configRef.current.shortcuts, created];
    await updateConfig({ shortcuts: nextShortcuts });
    if (shortcutsHiddenRef.current) {
      setShortcutsHidden(false);
    }
    return created;
  }, [updateConfig, setShortcutsHidden]);

  const updateShortcut = useCallback(async (
    id: string,
    patch: Partial<Omit<ShortcutItem, 'id' | 'createdAt'>>
  ): Promise<void> => {
    const nextShortcuts = configRef.current.shortcuts.map(item =>
      item.id === id ? { ...item, ...patch } : item
    );
    await updateConfig({ shortcuts: nextShortcuts });
  }, [updateConfig]);

  const deleteShortcut = useCallback(async (id: string): Promise<void> => {
    const nextShortcuts = configRef.current.shortcuts.filter(item => item.id !== id);
    await updateConfig({ shortcuts: nextShortcuts });
  }, [updateConfig]);

  const reorderShortcuts = useCallback(async (nextShortcuts: ShortcutItem[]): Promise<void> => {
    await updateConfig({ shortcuts: nextShortcuts });
  }, [updateConfig]);

  // ==========================================================================
  // 5. 壁纸 IDB 加载、缩略图预缓存、上传与移除
  // ==========================================================================
  const loadWallpaperFromIDB = useCallback(async (revision?: string, loadUrl = true) => {
    const generation = ++wallpaperGenRef.current;

    if (loadUrl && wallpaperUrlRef.current && wallpaperRevRef.current === revision) {
      return;
    }

    if (loadUrl) {
      setWallpaper(prev => ({ ...prev, loading: true }));
    }

    const blob = await getBackgroundImage();
    if (generation !== wallpaperGenRef.current) return;

    if (!blob) {
      if (wallpaperUrlRef.current) {
        URL.revokeObjectURL(wallpaperUrlRef.current);
        wallpaperUrlRef.current = null;
      }
      wallpaperRevRef.current = undefined;
      setWallpaper({
        objectUrl: null,
        hasLocalWallpaper: false,
        revision: undefined,
        loading: false
      });
      return;
    }

    if (!loadUrl) {
      setWallpaper(prev => ({
        ...prev,
        hasLocalWallpaper: true,
        loading: false
      }));
      return;
    }

    const url = URL.createObjectURL(blob);
    try {
      if (typeof Image !== 'undefined') {
        const img = new Image();
        img.src = url;
        await img.decode();
        if (generation !== wallpaperGenRef.current) {
          URL.revokeObjectURL(url);
          return;
        }
        // 生成低体积 320px WebP 缩略图写入 QipageAppearance 首屏零闪烁缓存
        if (
          typeof window !== 'undefined' &&
          typeof window.QipageAppearance?.cacheWallpaper === 'function' &&
          !window.QipageAppearance.hasWallpaperPreview?.(revision)
        ) {
          const canvas = document.createElement('canvas');
          const scale = Math.min(1, 320 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
          canvas.width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
          canvas.height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
          canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
          window.QipageAppearance.cacheWallpaper(canvas.toDataURL('image/webp', 0.7), revision);
        }
      }

      const previous = wallpaperUrlRef.current;
      wallpaperUrlRef.current = url;
      wallpaperRevRef.current = revision;
      setWallpaper({
        objectUrl: url,
        hasLocalWallpaper: true,
        revision,
        loading: false
      });
      if (previous) URL.revokeObjectURL(previous);
    } catch {
      URL.revokeObjectURL(url);
      if (generation === wallpaperGenRef.current) {
        setWallpaper(prev => ({ ...prev, loading: false }));
      }
    }
  }, []);

  useEffect(() => {
    if (config.bgType === 'image') {
      void loadWallpaperFromIDB(config.wallpaperRevision, true);
    } else {
      // 非图片模式时释放活跃 ObjectURL，但仍探测是否存在本地壁纸供设置页预览与导入判断
      if (wallpaperUrlRef.current) {
        URL.revokeObjectURL(wallpaperUrlRef.current);
        wallpaperUrlRef.current = null;
        wallpaperRevRef.current = undefined;
      }
      setWallpaper(prev => ({ ...prev, objectUrl: null, loading: false }));
      void loadWallpaperFromIDB(config.wallpaperRevision, false);
    }
  }, [config.bgType, config.wallpaperRevision, loadWallpaperFromIDB]);

  useEffect(() => {
    return () => {
      if (wallpaperUrlRef.current) {
        URL.revokeObjectURL(wallpaperUrlRef.current);
        wallpaperUrlRef.current = null;
      }
    };
  }, []);

  const uploadWallpaper = useCallback(async (file: Blob): Promise<void> => {
    await saveBackgroundImage(file);
    const nextRevision = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await updateConfig({
      bgType: 'image',
      wallpaperRevision: nextRevision
    });
  }, [updateConfig]);

  const removeWallpaper = useCallback(async (): Promise<void> => {
    await removeBackgroundImage();
    if (wallpaperUrlRef.current) {
      URL.revokeObjectURL(wallpaperUrlRef.current);
      wallpaperUrlRef.current = null;
      wallpaperRevRef.current = undefined;
    }
    setWallpaper({
      objectUrl: null,
      hasLocalWallpaper: false,
      revision: undefined,
      loading: false
    });
    if (configRef.current.bgType === 'image') {
      await updateConfig({
        bgType: 'solid',
        wallpaperRevision: undefined
      });
    } else if (configRef.current.wallpaperRevision) {
      await updateConfig({ wallpaperRevision: undefined });
    }
  }, [updateConfig]);

  // ==========================================================================
  // 6. 搜索历史 100 条读写与跨标签同步
  // ==========================================================================
  const reloadSearchHistory = useCallback(async (): Promise<SearchHistoryEntry[]> => {
    setSearchHistoryLoading(true);
    try {
      const entries = await getSearchHistory();
      setSearchHistory(entries);
      return entries;
    } finally {
      setSearchHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    void reloadSearchHistory();

    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return;
    const listener = (changes: { [key: string]: chrome.storage.StorageChange }, area: string) => {
      if (area === 'local' && SEARCH_HISTORY_STORAGE_KEY in changes) {
        void reloadSearchHistory();
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, [reloadSearchHistory]);

  const recordSearchHistory = useCallback(async (
    query: string,
    engine: SearchEngine,
    multiEngine: boolean
  ): Promise<SearchHistoryEntry[]> => {
    if (configRef.current.searchHistoryEnabled === false) return searchHistoryRef.current;
    const next = await addSearchHistory(query, engine, multiEngine);
    searchHistoryRef.current = next;
    setSearchHistory(next);
    return next;
  }, []);

  const clearAllSearchHistory = useCallback(async (): Promise<void> => {
    await clearSearchHistory();
    setSearchHistory([]);
  }, []);

  // ==========================================================================
  // 7. 多引擎结果批次订阅 / Pulse 保活 / 恢复 / 刷新 / 清空
  // ==========================================================================
  const stopResultPulse = useCallback(() => {
    if (resultPulseTimerRef.current !== undefined) {
      window.clearTimeout(resultPulseTimerRef.current);
      resultPulseTimerRef.current = undefined;
    }
  }, []);

  const activeBatchNeedsPulse = useCallback((batch: MultiSearchBatch | null): batch is MultiSearchBatch => {
    const renewalExpiresAt = batch && resultPulseRenewalRef.current?.batchId === batch.batchId
      ? resultPulseRenewalRef.current.expiresAt
      : 0;
    return resultBatchNeedsPulse(batch, renewalExpiresAt);
  }, []);

  const runResultPulseRef = useRef<() => Promise<void>>(async () => {});

  const scheduleResultPulse = useCallback((delay?: number) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const batch = activeBatchRef.current;
    if (document.hidden || resultPulseRunningRef.current || resultPulseTimerRef.current !== undefined || !activeBatchNeedsPulse(batch)) {
      if (!activeBatchNeedsPulse(batch)) stopResultPulse();
      return;
    }
    const age = Date.now() - batch.createdAt;
    const nextDelay = delay ?? (age < 30_000 ? 350 : 800);
    resultPulseTimerRef.current = window.setTimeout(() => {
      resultPulseTimerRef.current = undefined;
      void runResultPulseRef.current();
    }, nextDelay);
  }, [activeBatchNeedsPulse, stopResultPulse]);

  runResultPulseRef.current = async () => {
    const batch = activeBatchRef.current;
    if (typeof document === 'undefined' || document.hidden || resultPulseRunningRef.current || !activeBatchNeedsPulse(batch)) {
      return;
    }
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    resultPulseRunningRef.current = true;
    try {
      await Promise.race([
        chrome.runtime.sendMessage({ type: 'PULSE_RESULT_BATCH', batchId: batch.batchId }),
        new Promise<void>(resolve => window.setTimeout(resolve, RESULT_PULSE_TIMEOUT_MS))
      ]);
    } catch {
      // Service worker restart recovery happens on next pulse.
    } finally {
      resultPulseRunningRef.current = false;
      scheduleResultPulse();
    }
  };

  const applyIncomingBatch = useCallback((batch: MultiSearchBatch, forceAccept = false) => {
    if (batch.batchId === clearedBatchIdRef.current) return;
    const isAccepted =
      forceAccept ||
      batch.batchId === acceptedBatchIdRef.current ||
      batch.batchId === activeBatchRef.current?.batchId;
    if (!isAccepted && (currentTabIdRef.current === undefined || batch.sourceTabId !== currentTabIdRef.current)) {
      return;
    }
    if (!forceAccept && batch.createdAt < latestBatchCreatedAtRef.current) {
      return;
    }

    if (forceAccept) {
      acceptedBatchIdRef.current = batch.batchId;
    }
    latestBatchCreatedAtRef.current = Math.max(latestBatchCreatedAtRef.current, batch.createdAt);
    activeBatchRef.current = batch;

    setResultState(prev => ({
      ...prev,
      batch,
      // 新批次到来时自动展开工作区
      collapsed: prev.batch?.batchId !== batch.batchId ? false : prev.collapsed
    }));
    scheduleResultPulse(0);
  }, [scheduleResultPulse]);

  const acceptResultBatch = useCallback((batch: MultiSearchBatch) => {
    applyIncomingBatch(batch, true);
  }, [applyIncomingBatch]);

  const restoreLatestResultBatch = useCallback(async (): Promise<void> => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'GET_LATEST_RESULT_BATCH',
        sourceTabId: currentTabIdRef.current
      }) as { success?: boolean; batch?: MultiSearchBatch } | undefined;
      if (response?.success && response.batch) {
        applyIncomingBatch(response.batch, true);
      }
    } catch {
      // Background can briefly be unavailable during extension reload.
    }
  }, [applyIncomingBatch]);

  // 解析当前 tabId 并恢复当前标签页的最近批次
  useEffect(() => {
    let mounted = true;
    const initTab = async () => {
      if (typeof chrome !== 'undefined' && chrome.tabs?.getCurrent) {
        try {
          const tab = await chrome.tabs.getCurrent();
          if (!mounted) return;
          if (typeof tab?.id === 'number') {
            currentTabIdRef.current = tab.id;
            setCurrentTabId(tab.id);
          }
        } catch {
          // Non-tab context.
        }
      }
      if (mounted) {
        await restoreLatestResultBatch();
      }
    };
    void initTab();
    return () => {
      mounted = false;
    };
  }, [restoreLatestResultBatch]);

  // 订阅后台 RESULT_BATCH_UPDATED 与页面可见性恢复脉冲
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.onMessage) return;
    const onRuntimeMessage = (message: { type?: string; batch?: MultiSearchBatch }) => {
      if (message?.type === 'RESULT_BATCH_UPDATED' && message.batch) {
        applyIncomingBatch(message.batch, false);
      }
    };
    chrome.runtime.onMessage.addListener(onRuntimeMessage);

    const onVisibilityChange = () => {
      if (document.hidden) {
        stopResultPulse();
      } else {
        scheduleResultPulse(0);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      chrome.runtime.onMessage.removeListener(onRuntimeMessage);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      stopResultPulse();
    };
  }, [applyIncomingBatch, scheduleResultPulse, stopResultPulse]);

  const setResultCollapsed = useCallback((collapsed: boolean) => {
    setResultState(prev => ({ ...prev, collapsed }));
  }, []);

  const setResultViewMode = useCallback((viewMode: ResultViewMode) => {
    setResultState(prev => ({ ...prev, viewMode }));
  }, []);

  const setFocusedResultEngine = useCallback((focusedEngine: SearchEngine) => {
    setResultState(prev => ({ ...prev, focusedEngine }));
  }, []);

  const updateResultPreferences = useCallback((patch: ResultViewPreferences) => {
    setResultState(prev => {
      const merged: ResultViewPreferences = { ...prev.preferences, ...patch };
      replaceResultPreferences(merged);
      return { ...prev, preferences: readResultPreferences() };
    });
  }, []);

  const openResultTab = useCallback((batchId: string, engine: SearchEngine) => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    void chrome.runtime.sendMessage({ type: 'ACTIVATE_RESULT_TAB', batchId, engine });
  }, []);

  const refreshAllResults = useCallback(async (batchId?: string): Promise<RefreshBatchOutcome> => {
    const targetId = batchId ?? activeBatchRef.current?.batchId;
    if (!targetId || typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
      return { success: false, refreshed: 0, failed: 0 };
    }
    resultPulseRenewalRef.current = { batchId: targetId, expiresAt: Date.now() + RESULT_PULSE_MAX_MS };
    setResultState(prev => ({ ...prev, refreshing: true }));
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'RE_COLLECT_BATCH',
        batchId: targetId
      }) as { success?: boolean; refreshed?: number; failed?: number } | undefined;
      scheduleResultPulse(0);
      return {
        success: Boolean(response?.success),
        refreshed: response?.refreshed ?? 0,
        failed: response?.failed ?? 0
      };
    } catch {
      return { success: false, refreshed: 0, failed: 0 };
    } finally {
      setResultState(prev => ({ ...prev, refreshing: false }));
    }
  }, [scheduleResultPulse]);

  const reCollectSingleResult = useCallback(async (
    batchId: string,
    engine: SearchEngine
  ): Promise<boolean> => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return false;
    resultPulseRenewalRef.current = { batchId, expiresAt: Date.now() + RESULT_PULSE_MAX_MS };
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'RE_COLLECT_RESULT',
        batchId,
        engine
      }) as { success?: boolean } | undefined;
      scheduleResultPulse(0);
      return Boolean(response?.success);
    } catch {
      return false;
    }
  }, [scheduleResultPulse]);

  const clearResultBatch = useCallback(async (batchId?: string): Promise<boolean> => {
    const targetId = batchId ?? activeBatchRef.current?.batchId;
    if (!targetId || typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return false;
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'CLEAR_RESULT_BATCH',
        batchId: targetId
      }) as { success?: boolean } | undefined;
      if (!response?.success) return false;

      clearedBatchIdRef.current = targetId;
      acceptedBatchIdRef.current = undefined;
      resultPulseRenewalRef.current = undefined;
      activeBatchRef.current = null;
      stopResultPulse();
      setResultState(prev => ({
        ...prev,
        batch: null,
        collapsed: false,
        refreshing: false
      }));
      return true;
    } catch {
      return false;
    }
  }, [stopResultPulse]);

  const getDiagnosticsReport = useCallback((batch?: MultiSearchBatch | null): string | null => {
    const target = batch ?? activeBatchRef.current;
    if (!target) return null;
    return buildDiagnosticsReport(target, appVersion);
  }, [appVersion]);

  // ==========================================================================
  // 8. 天气加载 / 城市切换 / 重新定位 / 连接测试
  // ==========================================================================
  const loadWeather = useCallback(async (forceRefresh = false): Promise<WeatherData | null> => {
    const cur = configRef.current;
    if (cur.weatherEnabled === false) return null;

    const generation = ++weatherGenRef.current;
    const expectedProvider = cur.weatherProvider || 'open-meteo';

    if (!forceRefresh) {
      const cached = getCachedWeather(expectedProvider);
      if (cached) {
        setWeather(prev => ({
          ...prev,
          data: cached,
          loading: false,
          error: null,
          customLocation: getSavedLocation()
        }));
        return cached;
      }
    }

    setWeather(prev => ({ ...prev, loading: true, error: null }));

    try {
      if (forceRefresh) clearWeatherCache();
      const weatherOptions = {
        provider: expectedProvider,
        qweatherApiKey: cur.qweatherApiKey,
        qweatherApiHost: cur.qweatherApiHost
      };
      const loc = await detectLocation({ weatherOptions });
      if (generation !== weatherGenRef.current) return null;

      const data = await fetchWeather(loc.lat, loc.lon, loc.city, weatherOptions);
      if (generation !== weatherGenRef.current) return null;

      setWeather({
        data,
        loading: false,
        error: null,
        customLocation: getSavedLocation()
      });
      return data;
    } catch (err) {
      if (generation !== weatherGenRef.current) return null;
      const message = err instanceof Error ? err.message : '天气获取失败';
      setWeather(prev => ({
        ...prev,
        loading: false,
        error: message,
        customLocation: getSavedLocation()
      }));
      return null;
    }
  }, []);

  // 天气相关配置变更时自动刷新或重置
  useEffect(() => {
    if (!configLoaded) return;
    if (config.weatherEnabled === false) {
      weatherGenRef.current += 1;
      prevWeatherConfigKeyRef.current = null;
      setWeather(prev => ({ ...prev, loading: false }));
      return;
    }
    const weatherConfigKey = `${config.weatherProvider ?? 'open-meteo'}|${config.qweatherApiKey ?? ''}|${config.qweatherApiHost ?? ''}`;
    const configChanged = prevWeatherConfigKeyRef.current !== null && prevWeatherConfigKeyRef.current !== weatherConfigKey;
    prevWeatherConfigKeyRef.current = weatherConfigKey;
    void loadWeather(configChanged);
  }, [
    configLoaded,
    config.weatherEnabled,
    config.weatherProvider,
    config.qweatherApiKey,
    config.qweatherApiHost,
    loadWeather
  ]);

  const selectWeatherCity = useCallback(async (location: LocationResult): Promise<WeatherData | null> => {
    saveCustomLocation(location);
    setWeather(prev => ({ ...prev, customLocation: location }));
    return loadWeather(true);
  }, [loadWeather]);

  const relocateWeather = useCallback(async (): Promise<WeatherData | null> => {
    const cur = configRef.current;
    if (cur.weatherEnabled === false) return null;

    const generation = ++weatherGenRef.current;
    const expectedProvider = cur.weatherProvider || 'open-meteo';
    const weatherOptions = {
      provider: expectedProvider,
      qweatherApiKey: cur.qweatherApiKey,
      qweatherApiHost: cur.qweatherApiHost
    };

    setWeather(prev => ({ ...prev, loading: true, error: null }));

    try {
      // 先完成真实定位，成功后再清除手动城市覆盖，避免定位失败时破坏用户已有城市
      const loc = await detectLocation({
        forceLive: true,
        strict: true,
        weatherOptions
      });
      if (generation !== weatherGenRef.current) return null;

      clearCustomLocation();
      recordRecentCity(loc);

      const data = await fetchWeather(loc.lat, loc.lon, loc.city, weatherOptions);
      if (generation !== weatherGenRef.current) return null;

      setWeather({
        data,
        loading: false,
        error: null,
        customLocation: null
      });
      return data;
    } catch (err) {
      if (generation !== weatherGenRef.current) return null;
      setWeather(prev => ({
        ...prev,
        loading: false,
        customLocation: getSavedLocation()
      }));
      throw err instanceof Error ? err : new Error('重新定位失败，请检查系统定位权限或手动搜索城市');
    }
  }, []);

  const testWeatherConnection = useCallback(async (
    provider: WeatherProviderType,
    options?: { qweatherApiKey?: string; qweatherApiHost?: string }
  ): Promise<WeatherTestResult> => {
    const cur = configRef.current;
    const savedLoc = getSavedLocation();
    const res = await testWeatherProvider(provider, {
      qweatherApiKey: options?.qweatherApiKey ?? cur.qweatherApiKey,
      qweatherApiHost: options?.qweatherApiHost ?? cur.qweatherApiHost,
      lat: savedLoc?.lat,
      lon: savedLoc?.lon,
      cityName: savedLoc?.city
    });
    return { success: res.success, message: res.message };
  }, []);

  // ==========================================================================
  // 9. 配置导出与导入摘要确认（兼容 v2.x 备份 Schema）
  // ==========================================================================
  const exportConfigBackup = useCallback((): { filename: string; content: string } => {
    const payload = createBackupPayload({
      config: configRef.current,
      customLocation: getSavedLocation(),
      resultViewPreferences: readResultPreferences(),
      appVersion
    });
    return {
      filename: createBackupFilename(),
      content: serializeBackup(payload)
    };
  }, [appVersion]);

  const parseImportBackupFile = useCallback(async (file: File): Promise<ParsedBackupImport> => {
    if (file.size > MAX_BACKUP_FILE_BYTES) {
      throw new Error('配置文件大小不能超过 10MB');
    }
    const rawText = await file.text();
    const hasLocalWallpaper = Boolean(await getBackgroundImage());
    const parsed = parseBackupJson(rawText, {
      hasLocalWallpaper,
      localWallpaperRevision: configRef.current.wallpaperRevision
    });
    setPendingBackupImport(parsed);
    return parsed;
  }, []);

  const cancelPendingBackupImport = useCallback(() => {
    setPendingBackupImport(null);
  }, []);

  const confirmPendingBackupImport = useCallback(async (): Promise<UserConfig | null> => {
    const imported = pendingBackupImport;
    if (!imported) return null;

    const revision = ++localRevisionRef.current;
    pendingWritesRef.current += 1;

    const prevLocation = getSavedLocation();
    const locationChanged = JSON.stringify(prevLocation) !== JSON.stringify(imported.customLocation);
    const cur = configRef.current;
    const weatherConfigChanged =
      cur.weatherEnabled !== imported.config.weatherEnabled ||
      cur.weatherProvider !== imported.config.weatherProvider ||
      cur.qweatherApiKey !== imported.config.qweatherApiKey ||
      cur.qweatherApiHost !== imported.config.qweatherApiHost;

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
      setResultState(prev => ({
        ...prev,
        preferences: readResultPreferences()
      }));

      if (revision === localRevisionRef.current) {
        setConfig(saved);
        setWeather(prev => ({
          ...prev,
          customLocation: imported.customLocation
        }));
        if (!weatherConfigChanged && locationChanged && saved.weatherEnabled !== false) {
          void loadWeather(true);
        }
      }

      setPendingBackupImport(null);
      return saved;
    } finally {
      pendingWritesRef.current -= 1;
      if (pendingWritesRef.current === 0) {
        const latest = await getConfig();
        if (pendingWritesRef.current === 0 && revision === localRevisionRef.current) {
          setConfig(latest);
        }
      }
    }
  }, [pendingBackupImport, loadWeather]);

  // ==========================================================================
  // 10. 引擎与并发子集切换辅助
  // ==========================================================================
  const setMultiEngineEnabledStable = useCallback((enabled: boolean) => {
    multiEngineEnabledRef.current = enabled;
    setMultiEngineEnabled(enabled);
  }, []);

  const toggleMultiEngine = useCallback((): boolean => {
    const nextValue = !multiEngineEnabledRef.current;
    multiEngineEnabledRef.current = nextValue;
    setMultiEngineEnabled(nextValue);
    return nextValue;
  }, []);

  const setMultiEngineTargets = useCallback((targets: SearchEngine[]) => {
    // 保持标准引擎顺序，且至少保留 1 个引擎
    const ordered = RESULT_ENGINE_ORDER.filter(engine => targets.includes(engine));
    if (ordered.length > 0) {
      setMultiEngineTargetsState(ordered);
    }
  }, []);

  return {
    config,
    configLoaded,
    effectiveTheme,
    systemDark,
    opticalPrefs,
    currentTabId,
    appVersion,

    currentEngine,
    multiEngineEnabled,
    multiEngineTargets,
    readingLayoutActive,
    shortcutsHidden,

    wallpaper,
    searchHistory,
    searchHistoryLoading,
    resultState,
    weather,
    pendingBackupImport,

    updateConfig,
    setTheme,
    toggleThemeQuickly,
    selectBackgroundChoice,
    setBgType,
    updateLayout,
    updateOpticalPrefs,

    setCurrentEngine,
    setMultiEngineEnabled: setMultiEngineEnabledStable,
    toggleMultiEngine,
    setMultiEngineTargets,
    setShortcutsHidden,
    toggleShortcutsHidden,

    addShortcut,
    updateShortcut,
    deleteShortcut,
    reorderShortcuts,

    uploadWallpaper,
    removeWallpaper,

    reloadSearchHistory,
    recordSearchHistory,
    clearAllSearchHistory,

    acceptResultBatch,
    restoreLatestResultBatch,
    setResultCollapsed,
    setResultViewMode,
    setFocusedResultEngine,
    updateResultPreferences,
    openResultTab,
    refreshAllResults,
    reCollectSingleResult,
    clearResultBatch,
    getDiagnosticsReport,

    loadWeather,
    selectWeatherCity,
    relocateWeather,
    testWeatherConnection,

    exportConfigBackup,
    parseImportBackupFile,
    cancelPendingBackupImport,
    confirmPendingBackupImport
  };
}
