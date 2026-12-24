import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent
} from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Alert02Icon,
  Cancel01Icon,
  CloudIcon,
  Delete02Icon,
  Download01Icon,
  Image01Icon,
  KeyboardIcon,
  Location01Icon,
  Upload01Icon,
  ViewIcon,
  ViewOffSlashIcon
} from '@hugeicons/core-free-icons';
import {
  GlassButton,
  GlassSlideToConfirm,
  GlassTabs,
  type GlassSlideToConfirmProps,
  type GlassTabOption
} from '@/components/liquid-glass';
import {
  GlassAccordion,
  GlassAccordionContent,
  GlassAccordionItem,
  GlassAccordionTrigger
} from '@/components/liquid-glass/glass-accordion';
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle
} from '@/components/liquid-glass/glass-dialog';
import { GlassInput } from '@/components/liquid-glass/glass-input';
import { pullPage } from '@/components/liquid-glass/glass-sweep';
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider';
import { Switch } from '@/components/liquid-glass/controls/Switch';
import type { ThemeMode, WeatherProviderType } from '../../../types';
import {
  DEFAULT_CONFIG,
  DEFAULT_GRADIENTS_DARK,
  DEFAULT_GRADIENTS_LIGHT
} from '../../../storage/config';
import { getWeatherProviderStatus } from '../../lib/weather-helpers';
import { DENSITIES, selectedBackground } from '../../settings-options';
import {
  DEFAULT_SOFT_MIST_PRESET,
  SOFT_MIST_PRESETS,
  findSoftMistPresetById,
  formatSoftMistChoice
} from '../../soft-mist-presets';
import {
  formatBinding,
  parseShortcut,
  stepFromEvent,
  TWO_STEP_MAX_MS,
  type ShortcutStep
} from '../../shortcut-binding';
import type { SettingsInspectorProps, ShortcutDensityPreset } from '../../types-ui';

const PRESET_GRADIENT_NAMES = ['霜白', '暖砂', '薄荷', '晴空', '暮霞', '极光', '星夜'] as const;

type BackgroundCategory = 'mist' | 'silk' | 'solid' | 'image';
const BACKGROUND_CATEGORY_OPTIONS: readonly GlassTabOption<BackgroundCategory>[] = [
  { value: 'mist', label: '柔雾' },
  { value: 'silk', label: '丝绸' },
  { value: 'solid', label: '纯色' },
  { value: 'image', label: '壁纸' }
];

function resolveBackgroundCategory(bgType: SettingsInspectorProps['config']['bgType']): BackgroundCategory {
  if (bgType === 'mist') return 'mist';
  if (bgType === 'gradient') return 'silk';
  if (bgType === 'image') return 'image';
  return 'solid';
}

const THEME_OPTIONS: readonly GlassTabOption<ThemeMode>[] = [
  { value: 'system', label: '自动外观' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' }
];

type IconSizePreset = '40' | '52' | '68';
const ICON_SIZE_OPTIONS: readonly GlassTabOption<IconSizePreset>[] = [
  { value: '40', label: '小' },
  { value: '52', label: '中' },
  { value: '68', label: '大' }
];

const DENSITY_OPTIONS: readonly GlassTabOption<ShortcutDensityPreset>[] = [
  { value: 'relaxed', label: '宽松' },
  { value: 'balanced', label: '适中' },
  { value: 'compact', label: '紧凑' }
];

type IconRadiusPreset = '12' | '33' | '50';
const ICON_RADIUS_OPTIONS: readonly GlassTabOption<IconRadiusPreset>[] = [
  { value: '12', label: '微圆' },
  { value: '33', label: '圆角' },
  { value: '50', label: '圆形' }
];

const WEATHER_PROVIDER_OPTIONS: readonly GlassTabOption<WeatherProviderType>[] = [
  { value: 'open-meteo', label: 'Open-Meteo' },
  { value: 'qweather', label: '和风天气' }
];

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function resolveIconSizePreset(iconSize: number): IconSizePreset {
  if (iconSize <= 44) return '40';
  if (iconSize >= 60) return '68';
  return '52';
}

function resolveIconRadiusPreset(iconRadius: number): IconRadiusPreset {
  if (iconRadius <= 22) return '12';
  if (iconRadius >= 45) return '50';
  return '33';
}

function resolveDensityPreset(rows: number, columns: number): ShortcutDensityPreset {
  if (rows <= 2 && columns <= 4) return 'relaxed';
  if (rows >= 4 || columns >= 8) return 'compact';
  return 'balanced';
}

/** 封装带 pullPage 物理倾伏联动的滑动确认条 */
function SlideConfirmWithPull(props: GlassSlideToConfirmProps) {
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const slider = wrapRef.current?.querySelector<HTMLElement>('[role="slider"]') ?? null;
    if (!slider || prefersReducedMotion()) return;
    const stopPull = pullPage(slider, 'center');
    return () => {
      stopPull();
    };
  }, []);

  return (
    <div ref={wrapRef} data-sweep-keep="" className="w-full py-1">
      <GlassSlideToConfirm {...props} />
    </div>
  );
}

export function SettingsInspector({
  open,
  onOpenChange,
  config,
  effectiveTheme,
  opticalPrefs,
  wallpaper,
  weather,
  searchHistoryCount,
  pendingBackupImport,
  onUpdateConfig,
  onSetTheme,
  onSelectBackgroundChoice,
  onUpdateLayout,
  onUpdateOpticalPrefs,
  onUploadWallpaper,
  onRemoveWallpaper,
  onOpenWeatherDialog,
  onTestWeatherProvider,
  onExportBackup,
  onSelectImportFile,
  onCancelPendingImport,
  onConfirmPendingImport,
  onClearSearchHistory: _onClearSearchHistory,
  onNotify
}: SettingsInspectorProps) {
  const themeAnchorRef = useRef<HTMLDivElement>(null);
  const wallpaperInputRef = useRef<HTMLInputElement>(null);
  const backupImportInputRef = useRef<HTMLInputElement>(null);

  const selectedBg = useMemo(() => selectedBackground(config), [config]);
  const [bgCategory, setBgCategory] = useState<BackgroundCategory>(() =>
    resolveBackgroundCategory(config.bgType)
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(prefersReducedMotion);

  useEffect(() => {
    if (!open) return;
    setBgCategory(resolveBackgroundCategory(config.bgType));
  }, [open, config.bgType]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    setReducedMotion(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  // ---- 多引擎快捷键录制状态 ----
  const [isRecordingShortcut, setIsRecordingShortcut] = useState(false);
  const [recordingHint, setRecordingHint] = useState('');
  const firstStepRef = useRef<ShortcutStep | null>(null);
  const recordTimerRef = useRef<number | null>(null);

  // ---- 天气高级数据源表单草稿 ----
  const [weatherProviderDraft, setWeatherProviderDraft] = useState<WeatherProviderType>(
    config.weatherProvider === 'qweather' ? 'qweather' : 'open-meteo'
  );
  const [qweatherKeyDraft, setQweatherKeyDraft] = useState(config.qweatherApiKey ?? '');
  const [qweatherHostDraft, setQweatherHostDraft] = useState(config.qweatherApiHost ?? '');
  const [showApiKey, setShowApiKey] = useState(false);
  const [weatherTestState, setWeatherTestState] = useState<{
    status: 'idle' | 'success' | 'error';
    message: string;
  }>({ status: 'idle', message: '' });

  // 当抽屉打开或外部配置重置时同步天气草稿
  useEffect(() => {
    setWeatherProviderDraft(config.weatherProvider === 'qweather' ? 'qweather' : 'open-meteo');
    setQweatherKeyDraft(config.qweatherApiKey ?? '');
    setQweatherHostDraft(config.qweatherApiHost ?? '');
    setWeatherTestState({ status: 'idle', message: '' });
  }, [config.weatherProvider, config.qweatherApiKey, config.qweatherApiHost, open]);

  // 清理快捷键录制定时器
  useEffect(() => {
    return () => {
      if (recordTimerRef.current !== null) window.clearTimeout(recordTimerRef.current);
    };
  }, []);

  // Esc 关闭抽屉（仅在没有打开导入确认弹窗且未录入快捷键时）
  useEffect(() => {
    if (!open || pendingBackupImport) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isRecordingShortcut) {
        event.preventDefault();
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, pendingBackupImport, isRecordingShortcut, onOpenChange]);

  const weatherStatus = useMemo(
    () => getWeatherProviderStatus(config, weather.data),
    [config, weather.data]
  );

  // ==========================================================================
  // 外观操作（轻量即刻响应，无重度全屏波浪延迟）
  // ==========================================================================
  const handleThemeChange = useCallback(
    (nextTheme: ThemeMode) => {
      if (nextTheme === config.theme) return;
      void onSetTheme(nextTheme, themeAnchorRef.current);
    },
    [config.theme, onSetTheme]
  );

  const handleBackgroundCardClick = useCallback(
    (choice: string) => {
      void onSelectBackgroundChoice(choice);
    },
    [onSelectBackgroundChoice]
  );

  const handleCustomColorChange = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const hex = event.target.value;
      if (effectiveTheme === 'dark') {
        void onUpdateConfig({ bgType: 'solid', bgColorDark: hex });
      } else {
        void onUpdateConfig({ bgType: 'solid', bgColorLight: hex });
      }
    },
    [effectiveTheme, onUpdateConfig]
  );

  const handleWallpaperFileChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        onNotify('请选择图片格式的壁纸文件', { variant: 'warning', gather: false });
        return;
      }
      try {
        await onUploadWallpaper(file);
        onNotify('自定义壁纸已应用', { variant: 'success', gather: false });
      } catch (err) {
        onNotify(err instanceof Error ? err.message : '壁纸上传失败', {
          variant: 'error',
          gather: false
        });
      }
    },
    [onUploadWallpaper, onNotify]
  );

  const handleRemoveWallpaper = useCallback(async () => {
    try {
      await onRemoveWallpaper();
      onNotify('已移除本地壁纸', { gather: false });
    } catch {
      onNotify('移除壁纸失败', { variant: 'error', gather: false });
    }
  }, [onRemoveWallpaper, onNotify]);

  // ==========================================================================
  // 多引擎快捷键录制（借助 shortcut-binding.ts，单框内嵌清空按钮无缝对齐）
  // ==========================================================================
  const formattedShortcut = useMemo(() => {
    const parsed = parseShortcut(config.multiEngineShortcut);
    return parsed ? formatBinding(parsed) : '';
  }, [config.multiEngineShortcut]);

  const clearRecordingTimer = useCallback(() => {
    if (recordTimerRef.current !== null) {
      window.clearTimeout(recordTimerRef.current);
      recordTimerRef.current = null;
    }
  }, []);

  const cancelShortcutRecording = useCallback(() => {
    clearRecordingTimer();
    firstStepRef.current = null;
    setIsRecordingShortcut(false);
    setRecordingHint('');
  }, [clearRecordingTimer]);

  const commitShortcutSteps = useCallback(
    async (steps: ShortcutStep[], inputEl?: HTMLInputElement | null) => {
      clearRecordingTimer();
      firstStepRef.current = null;
      setIsRecordingShortcut(false);
      setRecordingHint('');
      const recorded = formatBinding(steps);
      await onUpdateConfig({ multiEngineShortcut: recorded });
      onNotify(`已设置多引擎快捷键为 ${recorded}`, { variant: 'success', gather: false });
      inputEl?.blur();
    },
    [clearRecordingTimer, onUpdateConfig, onNotify]
  );

  const handleShortcutKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLInputElement>) => {
      if (!isRecordingShortcut) return;
      event.preventDefault();
      event.stopPropagation();

      const inputEl = event.currentTarget;
      if (event.key === 'Escape') {
        cancelShortcutRecording();
        inputEl.blur();
        return;
      }
      if (event.repeat) return;

      if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) {
        const mods: string[] = [];
        if (event.ctrlKey || event.key === 'Control') mods.push('Ctrl');
        if (event.altKey || event.key === 'Alt') mods.push('Alt');
        if (event.shiftKey || event.key === 'Shift') mods.push('Shift');
        if (event.metaKey || event.key === 'Meta') mods.push('Meta');
        setRecordingHint(mods.length ? `${mods.join(' + ')} + ...` : '请按下按键…');
        return;
      }

      const step = stepFromEvent({
        key: event.key,
        ctrlKey: event.ctrlKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
        metaKey: event.metaKey,
        repeat: event.repeat
      });
      if (!step) return;

      // 单步组合键或功能键：立即完成录入
      if (step.ctrl || step.alt || step.shift || step.meta || /^f\d{1,2}$/.test(step.key)) {
        void commitShortcutSteps([step], inputEl);
        return;
      }

      // 裸键：450ms 内等待第二步完成两步序列；超时自动保存为双击同一键（如 Tab + Tab）
      if (firstStepRef.current) {
        void commitShortcutSteps([firstStepRef.current, step], inputEl);
        return;
      }
      firstStepRef.current = step;
      setRecordingHint(`${formatBinding([step])} + （再按一次）`);
      clearRecordingTimer();
      recordTimerRef.current = window.setTimeout(() => {
        if (!firstStepRef.current) return;
        const first = firstStepRef.current;
        void commitShortcutSteps([first, first], inputEl);
      }, TWO_STEP_MAX_MS);
    },
    [isRecordingShortcut, cancelShortcutRecording, commitShortcutSteps, clearRecordingTimer]
  );

  const handleClearShortcut = useCallback(async () => {
    cancelShortcutRecording();
    await onUpdateConfig({ multiEngineShortcut: '' });
    onNotify('已禁用多引擎快捷键', { gather: false });
  }, [cancelShortcutRecording, onUpdateConfig, onNotify]);

  // ==========================================================================
  // 天气高级配置测试与保存
  // ==========================================================================
  const handleTestWeather = useCallback(async () => {
    setWeatherTestState({ status: 'idle', message: '' });
    const res = await onTestWeatherProvider(weatherProviderDraft, {
      qweatherApiKey: qweatherKeyDraft.trim(),
      qweatherApiHost: qweatherHostDraft.trim()
    });
    setWeatherTestState({
      status: res.success ? 'success' : 'error',
      message: res.message
    });
    onNotify(res.message, { variant: res.success ? 'success' : 'error', gather: false });
  }, [weatherProviderDraft, qweatherKeyDraft, qweatherHostDraft, onTestWeatherProvider, onNotify]);

  const handleSaveWeatherProvider = useCallback(async () => {
    const trimmedKey = qweatherKeyDraft.trim();
    const trimmedHost = qweatherHostDraft.trim();

    if (weatherProviderDraft === 'qweather') {
      if (!trimmedKey || !trimmedHost) {
        const msg = '使用和风天气前请填写完整的 API Key 和专属 API Host';
        setWeatherTestState({ status: 'error', message: msg });
        onNotify(msg, { variant: 'warning', gather: false });
        return;
      }
      const res = await onTestWeatherProvider('qweather', {
        qweatherApiKey: trimmedKey,
        qweatherApiHost: trimmedHost
      });
      if (!res.success) {
        setWeatherTestState({ status: 'error', message: res.message });
        onNotify(res.message, { variant: 'error', gather: false });
        return;
      }
    }

    await onUpdateConfig({
      weatherProvider: weatherProviderDraft,
      qweatherApiKey: trimmedKey,
      qweatherApiHost: trimmedHost
    });
    setWeatherTestState({ status: 'success', message: '天气数据源已保存并应用' });
    onNotify('天气数据源已保存并应用', { variant: 'success', gather: false });
  }, [
    weatherProviderDraft,
    qweatherKeyDraft,
    qweatherHostDraft,
    onTestWeatherProvider,
    onUpdateConfig,
    onNotify
  ]);

  // ==========================================================================
  // 配置导出与导入
  // ==========================================================================
  const handleExportBackup = useCallback(() => {
    try {
      const { filename, content } = onExportBackup();
      const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      onNotify(`配置已导出为 ${filename}`, { variant: 'success', gather: false });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : '导出配置失败', {
        variant: 'error',
        gather: false
      });
    }
  }, [onExportBackup, onNotify]);

  const handleImportFileChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;
      try {
        await onSelectImportFile(file);
      } catch (err) {
        onNotify(err instanceof Error ? err.message : '解析配置文件失败', {
          variant: 'error',
          gather: false
        });
      }
    },
    [onSelectImportFile, onNotify]
  );

  // 滑动确认：覆盖导入配置
  const handleConfirmBackupImport = useCallback(async () => {
    const saved = await onConfirmPendingImport();
    if (!saved) throw new Error('配置导入未完成');
    onNotify('配置已覆盖导入并生效', { variant: 'success', gather: false });
  }, [onConfirmPendingImport, onNotify]);

  const gradients = effectiveTheme === 'dark' ? DEFAULT_GRADIENTS_DARK : DEFAULT_GRADIENTS_LIGHT;
  const currentSolidColor = effectiveTheme === 'dark' ? config.bgColorDark : config.bgColorLight;
  const activeMistPreset = useMemo(
    () => findSoftMistPresetById(config.bgMistPreset ?? '') ?? DEFAULT_SOFT_MIST_PRESET,
    [config.bgMistPreset]
  );
  const activeBgSummary = useMemo(() => {
    if (config.bgType === 'mist') return `柔雾 · ${activeMistPreset.name}`;
    if (config.bgType === 'image') return '本地壁纸';
    if (config.bgType === 'gradient') {
      const idx = Number(selectedBg);
      return Number.isInteger(idx) && PRESET_GRADIENT_NAMES[idx]
        ? `丝绸 · ${PRESET_GRADIENT_NAMES[idx]}`
        : '自定义渐变';
    }
    return selectedBg === 'default' ? '默认纯色' : '自定义纯色';
  }, [config.bgType, activeMistPreset.name, selectedBg]);

  const iconSizePreset = resolveIconSizePreset(config.layout.iconSize);
  const densityPreset = resolveDensityPreset(config.layout.rows, config.layout.columns);
  const iconRadiusPreset = resolveIconRadiusPreset(config.layout.iconRadius);

  const importSummary = pendingBackupImport?.summary ?? null;

  return (
    <>
      {/* 透明无模糊遮罩：调整外观时可实时观察背景变化 */}
      {open && (
        <div
          aria-hidden="true"
          onClick={() => onOpenChange(false)}
          className="fixed inset-0 z-40 bg-transparent"
        />
      )}

      {/* 右侧 420px 纯结构设置检查器（严禁使用 GlassCard 包裹整栏） */}
      {open && (
        <aside
          role="dialog"
          aria-modal="false"
          aria-label="设置检查器"
          className="fixed top-0 right-0 z-50 flex h-dvh w-[420px] max-w-[100vw] flex-col border-l border-[var(--qipage-panel-border)] bg-[var(--qipage-panel-bg-strong)] text-[var(--qipage-text)] shadow-[-12px_0_36px_rgba(15,23,42,0.1)] backdrop-blur-2xl dark:shadow-[-16px_0_48px_rgba(0,0,0,0.45)]"
        >
          {/* 固定顶栏：纯粹标题「启页设置」与原生干净圆形关闭钮（避免与底层顶栏玻璃按钮跨层粘连） */}
          <header className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--qipage-panel-border)] px-5">
            <h2 className="text-base font-semibold tracking-tight">启页设置</h2>
            <button
              type="button"
              aria-label="关闭设置"
              onClick={() => onOpenChange(false)}
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full bg-slate-900/[0.06] text-slate-600 transition-colors hover:bg-slate-900/[0.12] hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3291FF] dark:bg-white/[0.09] dark:text-slate-300 dark:hover:bg-white/[0.16] dark:hover:text-white"
            >
              <HugeiconsIcon icon={Cancel01Icon} className="size-4" />
            </button>
          </header>

          {/* 独立滚动内容区：四段统一留白与左右对齐线 */}
          <div className="qipage-scrollbar min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
            {/* ================================================================
             * 1. 外观段
             * ================================================================ */}
            <section aria-labelledby="settings-appearance-heading" className="space-y-4">
              <h3
                id="settings-appearance-heading"
                className="text-xs font-semibold tracking-wider text-[var(--qipage-text-muted)] uppercase"
              >
                外观
              </h3>

              {/* 主题模式 GlassTabs */}
              <div ref={themeAnchorRef} className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium">主题模式</span>
                  <span className="text-xs text-[var(--qipage-text-muted)]">
                    {config.theme === 'system'
                      ? `跟随系统（当前${effectiveTheme === 'dark' ? '深色' : '浅色'}）`
                      : config.theme === 'dark'
                        ? '深色外观'
                        : '浅色外观'}
                  </span>
                </div>
                <GlassTabs<ThemeMode>
                  aria-label="主题模式"
                  size="md"
                  value={config.theme}
                  onValueChange={handleThemeChange}
                  options={THEME_OPTIONS}
                  className="w-full justify-between"
                />
              </div>

              {/* 四类背景风格：呼吸柔雾（新） / 丝绸渐变（经典保留） / 纯色 / 壁纸 */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium">背景风格</span>
                  <span className="text-xs text-[var(--qipage-text-muted)]">
                    {activeBgSummary}
                  </span>
                </div>

                <GlassTabs<BackgroundCategory>
                  aria-label="背景类型"
                  size="sm"
                  value={bgCategory}
                  onValueChange={setBgCategory}
                  options={BACKGROUND_CATEGORY_OPTIONS}
                  className="w-full justify-between"
                />

                {/* 类型 1：呼吸柔雾（10 套 Air Bloom + 独立呼吸/鼠标跟随双开关） */}
                {bgCategory === 'mist' && (
                  <div className="space-y-3">
                    <div
                      className="grid grid-cols-2 gap-2"
                      role="group"
                      aria-label="柔雾背景画廊"
                    >
                      {SOFT_MIST_PRESETS.map(preset => {
                        const choice = formatSoftMistChoice(preset.id);
                        const active = config.bgType === 'mist' && selectedBg === choice;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => handleBackgroundCardClick(choice)}
                            className={`group flex cursor-pointer items-center gap-2.5 rounded-2xl border p-2 text-left transition-all outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] ${
                              active
                                ? 'border-blue-500 bg-blue-500/[0.08] ring-1 ring-blue-500/40'
                                : 'border-[var(--qipage-panel-border)] bg-[var(--qipage-surface-subtle)] hover:border-blue-400/50'
                            }`}
                          >
                            <span
                              className="block h-9 w-12 shrink-0 rounded-xl border border-black/10 dark:border-white/10"
                              style={{
                                background:
                                  effectiveTheme === 'dark'
                                    ? preset.previewDark
                                    : preset.previewLight
                              }}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5">
                                <span className="truncate text-xs font-medium">{preset.name}</span>
                                {preset.recommended && (
                                  <span className="shrink-0 rounded-full bg-blue-500/12 px-1.5 py-0.5 text-[10px] leading-none font-medium text-blue-600 dark:bg-blue-400/18 dark:text-blue-300">
                                    推荐
                                  </span>
                                )}
                              </span>
                              <span className="block truncate text-[10.5px] text-[var(--qipage-text-muted)]">
                                {preset.englishName}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* 柔雾动态双独立开关 */}
                    <div className="space-y-2.5 rounded-2xl border border-[var(--qipage-panel-border)] bg-[var(--qipage-surface-subtle)] p-3.5">
                      <div
                        data-mist-toggle="breathing"
                        className="flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium">持续呼吸漂移</div>
                          <p className="text-[11px] text-[var(--qipage-text-muted)]">
                            柔雾全域缓慢流淌与呼吸，后台页自动休眠省电
                          </p>
                        </div>
                        <Switch
                          checked={opticalPrefs.mistBreathing}
                          onChange={checked => onUpdateOpticalPrefs({ mistBreathing: checked })}
                          label=""
                          name="mist-breathing"
                          size="sm"
                          theme={effectiveTheme}
                        />
                      </div>

                      <div
                        data-mist-toggle="cursor-follow"
                        className="flex items-center justify-between gap-3 border-t border-[var(--qipage-panel-border)] pt-2.5"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium">鼠标跟随微光</div>
                          <p className="text-[11px] text-[var(--qipage-text-muted)]">
                            光标牵引雾流、激荡涟漪并唤醒局部呼吸
                          </p>
                        </div>
                        <Switch
                          checked={opticalPrefs.mistCursorFollow}
                          onChange={checked => onUpdateOpticalPrefs({ mistCursorFollow: checked })}
                          label=""
                          name="mist-cursor-follow"
                          size="sm"
                          theme={effectiveTheme}
                        />
                      </div>

                      {reducedMotion && (
                        <p className="border-t border-[var(--qipage-panel-border)] pt-2 text-[11px] text-amber-600 dark:text-amber-300">
                          系统已开启「减弱动态效果」，柔雾当前以静态呈现
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* 类型 2：经典丝绸渐变（原有 7 套完整保留） */}
                {bgCategory === 'silk' && (
                  <div
                    className="grid grid-cols-3 gap-2.5"
                    role="group"
                    aria-label="丝绸背景画廊"
                  >
                    {PRESET_GRADIENT_NAMES.map((name, idx) => {
                      const choice = String(idx);
                      const active = config.bgType === 'gradient' && selectedBg === choice;
                      return (
                        <button
                          key={name}
                          type="button"
                          aria-pressed={active}
                          onClick={() => handleBackgroundCardClick(choice)}
                          className={`group flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border p-1.5 transition-all outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] ${
                            active
                              ? 'border-blue-500 bg-blue-500/[0.08] ring-1 ring-blue-500/40'
                              : 'border-[var(--qipage-panel-border)] bg-[var(--qipage-surface-subtle)] hover:border-blue-400/50'
                          }`}
                        >
                          <span
                            className="block h-11 w-full rounded-xl border border-black/10 dark:border-white/10"
                            style={{ background: gradients[idx] }}
                          />
                          <span className="text-xs font-medium">{name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* 类型 3：纯色（默认极简底色 + 自定义深浅选色器） */}
                {bgCategory === 'solid' && (
                  <div className="space-y-3.5 rounded-2xl border border-[var(--qipage-panel-border)] bg-[var(--qipage-surface-subtle)] p-3.5">
                    <button
                      type="button"
                      aria-pressed={selectedBg === 'default'}
                      onClick={() => handleBackgroundCardClick('default')}
                      className={`flex w-full cursor-pointer items-center gap-3 rounded-xl border p-2 text-left transition-all outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] ${
                        selectedBg === 'default'
                          ? 'border-blue-500 bg-blue-500/[0.08] ring-1 ring-blue-500/40'
                          : 'border-[var(--qipage-panel-border)] bg-[var(--qipage-panel-bg)] hover:border-blue-400/50'
                      }`}
                    >
                      <span
                        className="block h-9 w-12 shrink-0 rounded-lg border border-black/10 dark:border-white/10"
                        style={{
                          background:
                            effectiveTheme === 'dark'
                              ? DEFAULT_CONFIG.bgColorDark
                              : DEFAULT_CONFIG.bgColorLight
                        }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-medium">默认纯色</span>
                        <span className="block text-[11px] text-[var(--qipage-text-muted)]">
                          纯净极简底色，自动外观下跟随浏览器原色
                        </span>
                      </span>
                    </button>

                    <div className="flex items-center justify-between gap-3 border-t border-[var(--qipage-panel-border)] pt-3">
                      <label htmlFor="qipage-custom-color" className="text-xs font-medium">
                        自定义纯色（{effectiveTheme === 'dark' ? '深色' : '浅色'}）
                      </label>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-[var(--qipage-text-muted)] uppercase">
                          {currentSolidColor}
                        </span>
                        <input
                          id="qipage-custom-color"
                          type="color"
                          value={currentSolidColor}
                          onChange={handleCustomColorChange}
                          className="h-7 w-10 cursor-pointer rounded-lg border border-[var(--qipage-panel-border)] bg-transparent p-0.5"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* 类型 4：本地壁纸（上传 / 复用 / 移除 / 遮罩浓度） */}
                {bgCategory === 'image' && (
                  <div className="space-y-3 rounded-2xl border border-[var(--qipage-panel-border)] bg-[var(--qipage-surface-subtle)] p-3.5">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-medium">本地壁纸</span>
                        <span className="text-[11px] text-[var(--qipage-text-muted)]">
                          {wallpaper.hasLocalWallpaper
                            ? config.bgType === 'image'
                              ? '正在使用'
                              : '已保存在本机'
                            : '未上传'}
                        </span>
                      </div>

                      {wallpaper.objectUrl && (
                        <div className="relative h-24 w-full overflow-hidden rounded-xl border border-[var(--qipage-panel-border)]">
                          <img
                            src={wallpaper.objectUrl}
                            alt="当前自定义壁纸预览"
                            className="size-full object-cover"
                          />
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0"
                            style={{
                              backgroundColor: effectiveTheme === 'dark' ? '#000000' : '#ffffff',
                              opacity: (config.bgMaskOpacity ?? 0) / 100
                            }}
                          />
                        </div>
                      )}

                      {!wallpaper.objectUrl && (
                        <div className="flex h-20 w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-black/15 text-[var(--qipage-text-muted)] dark:border-white/15">
                          <HugeiconsIcon icon={Image01Icon} className="size-5 opacity-60" />
                          <span className="text-[11px]">支持 JPG / PNG / WebP，本地离线存储</span>
                        </div>
                      )}

                      <input
                        ref={wallpaperInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/*"
                        className="sr-only"
                        onChange={e => void handleWallpaperFileChange(e)}
                      />

                      <div className="flex flex-wrap items-center gap-2">
                        <GlassButton
                          size="sm"
                          material="tinted"
                          className="bg-blue-600 text-white"
                          icon={<HugeiconsIcon icon={Upload01Icon} />}
                          iconPosition="start"
                          onClick={() => wallpaperInputRef.current?.click()}
                        >
                          上传壁纸
                        </GlassButton>

                        {wallpaper.hasLocalWallpaper && config.bgType !== 'image' && (
                          <GlassButton
                            size="sm"
                            material="tinted"
                            className="bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white"
                            onClick={() => void onUpdateConfig({ bgType: 'image' })}
                          >
                            复用已存壁纸
                          </GlassButton>
                        )}

                        {wallpaper.hasLocalWallpaper && (
                          <GlassButton
                            size="sm"
                            material="tinted"
                            className="bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-200"
                            icon={<HugeiconsIcon icon={Delete02Icon} />}
                            iconPosition="start"
                            onClick={() => void handleRemoveWallpaper()}
                          >
                            移除
                          </GlassButton>
                        )}
                      </div>

                      {/* 原生 WebGL2 RangeSlider：壁纸遮罩浓度 0-100% */}
                      {config.bgType === 'image' && (
                        <div className="rounded-xl border border-black/8 bg-neutral-200/55 px-3 py-2.5 dark:border-white/10 dark:bg-white/[0.06]">
                          <RangeSlider
                            value={config.bgMaskOpacity ?? 0}
                            onChange={val => void onUpdateConfig({ bgMaskOpacity: Math.round(val) })}
                            min={0}
                            max={100}
                            step={1}
                            label="壁纸遮罩浓度 (%)"
                            showValue
                            size="md"
                            color="#2563eb"
                            startIcon="sun"
                            endIcon="moon"
                            theme={effectiveTheme}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>

            <hr className="border-[var(--qipage-panel-border)]" />

            {/* ================================================================
             * 2. 快捷入口段
             * ================================================================ */}
            <section aria-labelledby="settings-shortcuts-heading" className="space-y-4">
              <h3
                id="settings-shortcuts-heading"
                className="text-xs font-semibold tracking-wider text-[var(--qipage-text-muted)] uppercase"
              >
                快捷入口
              </h3>

              {/* 图标大小 */}
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium">图标大小</span>
                <GlassTabs<IconSizePreset>
                  aria-label="图标大小"
                  size="sm"
                  value={iconSizePreset}
                  onValueChange={val => void onUpdateLayout({ iconSize: Number(val) })}
                  options={ICON_SIZE_OPTIONS}
                />
              </div>

              {/* 网格密度 */}
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium">网格密度</span>
                <GlassTabs<ShortcutDensityPreset>
                  aria-label="网格密度"
                  size="sm"
                  value={densityPreset}
                  onValueChange={val => void onUpdateLayout(DENSITIES[val])}
                  options={DENSITY_OPTIONS}
                />
              </div>

              {/* 圆角风格 */}
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium">圆角风格</span>
                <GlassTabs<IconRadiusPreset>
                  aria-label="圆角风格"
                  size="sm"
                  value={iconRadiusPreset}
                  onValueChange={val => void onUpdateLayout({ iconRadius: Number(val) })}
                  options={ICON_RADIUS_OPTIONS}
                />
              </div>

              {/* 多引擎快捷键单框录入（清空按钮内嵌对齐，无右侧悬浮断开小圆球） */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium">多引擎快捷键</span>
                  <span className="text-xs text-[var(--qipage-text-muted)]">
                    {isRecordingShortcut
                      ? '按 Esc 取消'
                      : formattedShortcut
                        ? '点击重新录入'
                        : '已禁用'}
                  </span>
                </div>
                <GlassInput
                  size="md"
                  material="tinted"
                  clearable={false}
                  start={<HugeiconsIcon icon={KeyboardIcon} />}
                  end={
                    formattedShortcut && !isRecordingShortcut ? (
                      <button
                        type="button"
                        aria-label="清空并禁用多引擎快捷键"
                        title="禁用快捷键"
                        onMouseDown={e => e.preventDefault()}
                        onClick={e => {
                          e.stopPropagation();
                          void handleClearShortcut();
                        }}
                        className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-neutral-500 transition-colors hover:bg-black/8 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-white/12 dark:hover:text-white"
                      >
                        <HugeiconsIcon icon={Cancel01Icon} className="size-3.5" />
                      </button>
                    ) : undefined
                  }
                  value={isRecordingShortcut ? recordingHint || '请按下按键…' : formattedShortcut}
                  placeholder="已禁用（点击录入组合键或双键）"
                  aria-label="多引擎快捷键录入框"
                  className={`w-full bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-white ${
                    isRecordingShortcut ? 'ring-2 ring-blue-500/70' : ''
                  }`}
                  inputClassName="cursor-pointer caret-transparent"
                  onFocus={() => {
                    if (isRecordingShortcut) return;
                    clearRecordingTimer();
                    firstStepRef.current = null;
                    setIsRecordingShortcut(true);
                    setRecordingHint('请按下按键…');
                  }}
                  onClick={() => {
                    if (isRecordingShortcut) return;
                    clearRecordingTimer();
                    firstStepRef.current = null;
                    setIsRecordingShortcut(true);
                    setRecordingHint('请按下按键…');
                  }}
                  onBlur={cancelShortcutRecording}
                  onKeyDown={handleShortcutKeyDown}
                />
                <p className="text-[11px] leading-relaxed text-[var(--qipage-text-muted)]">
                  支持组合键（如 Alt + Enter）、功能键（如 F6）或 450ms 两步按键序列（如 Tab + Tab）。
                </p>
              </div>

              {/* 搜索历史开关（清空操作已收敛至搜索框历史浮层内） */}
              <div className="flex items-center justify-between gap-3 pt-1">
                <div className="min-w-0">
                  <div className="text-sm font-medium">保存搜索历史</div>
                  <p className="text-xs text-[var(--qipage-text-muted)]">
                    本机最多保留 100 条，当前已存 {searchHistoryCount} 条
                  </p>
                </div>
                <Switch
                  checked={config.searchHistoryEnabled !== false}
                  onChange={checked => void onUpdateConfig({ searchHistoryEnabled: checked })}
                  label=""
                  size="sm"
                  theme={effectiveTheme}
                />
              </div>
            </section>

            <hr className="border-[var(--qipage-panel-border)]" />

            {/* ================================================================
             * 3. 天气段
             * ================================================================ */}
            <section aria-labelledby="settings-weather-heading" className="space-y-4">
              <h3
                id="settings-weather-heading"
                className="text-xs font-semibold tracking-wider text-[var(--qipage-text-muted)] uppercase"
              >
                天气
              </h3>

              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium">显示天气与时钟</span>
                <Switch
                  checked={config.weatherEnabled !== false}
                  onChange={checked => void onUpdateConfig({ weatherEnabled: checked })}
                  label=""
                  size="sm"
                  theme={effectiveTheme}
                />
              </div>

              <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--qipage-panel-border)] bg-[var(--qipage-surface-subtle)] px-3.5 py-2.5">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 text-sm font-medium">
                    <HugeiconsIcon icon={Location01Icon} className="size-4 shrink-0 opacity-75" />
                    <span className="truncate">{weatherStatus.cityLabel}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-[var(--qipage-text-muted)]">
                    <HugeiconsIcon icon={CloudIcon} className="size-3.5 shrink-0" />
                    <span>{weatherStatus.summaryTag}</span>
                  </div>
                </div>
                <GlassButton
                  size="sm"
                  material="tinted"
                  disabled={config.weatherEnabled === false}
                  className="bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white"
                  onClick={onOpenWeatherDialog}
                >
                  更改位置
                </GlassButton>
              </div>

              {/* 高级数据源设置：官方 GlassAccordion variant="tiles" */}
              <GlassAccordion variant="tiles">
                <GlassAccordionItem value="weather-advanced">
                  <GlassAccordionTrigger className="py-3 text-sm hover:no-underline">
                    <span>高级数据源配置</span>
                  </GlassAccordionTrigger>
                  <GlassAccordionContent className="pb-4 text-current">
                    <div className="space-y-3.5 pt-1 text-[var(--qipage-text)]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium">气象数据源</span>
                        <GlassTabs<WeatherProviderType>
                          aria-label="气象数据源"
                          size="sm"
                          value={weatherProviderDraft}
                          onValueChange={val => {
                            setWeatherProviderDraft(val);
                            setWeatherTestState({ status: 'idle', message: '' });
                          }}
                          options={WEATHER_PROVIDER_OPTIONS}
                        />
                      </div>

                      {weatherProviderDraft === 'qweather' && (
                        <div className="space-y-3">
                          <div className="space-y-1.5">
                            <label className="block text-xs font-medium text-[var(--qipage-text-secondary)]">
                              和风天气 API Key
                            </label>
                            <GlassInput
                              size="md"
                              material="tinted"
                              clearable={false}
                              type={showApiKey ? 'text' : 'password'}
                              value={qweatherKeyDraft}
                              onValueChange={val => setQweatherKeyDraft(val)}
                              placeholder="输入 API Key"
                              autoComplete="off"
                              className="w-full bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-white"
                              end={
                                <button
                                  type="button"
                                  aria-label={showApiKey ? '隐藏 API Key' : '显示 API Key'}
                                  onClick={e => {
                                    e.stopPropagation();
                                    setShowApiKey(prev => !prev);
                                  }}
                                  className="inline-flex cursor-pointer items-center justify-center rounded-full p-1 hover:opacity-100"
                                >
                                  <HugeiconsIcon
                                    icon={showApiKey ? ViewOffSlashIcon : ViewIcon}
                                    className="size-4"
                                  />
                                </button>
                              }
                            />
                          </div>

                          <div className="space-y-1.5">
                            <label className="block text-xs font-medium text-[var(--qipage-text-secondary)]">
                              专属 API Host
                            </label>
                            <GlassInput
                              size="md"
                              material="tinted"
                              clearable={false}
                              value={qweatherHostDraft}
                              onValueChange={val => setQweatherHostDraft(val)}
                              placeholder="如 xxxxx.re.qweatherapi.com"
                              autoComplete="off"
                              className="w-full bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-white"
                            />
                          </div>
                        </div>
                      )}

                      {weatherTestState.message && (
                        <p
                          className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
                            weatherTestState.status === 'success'
                              ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                              : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {weatherTestState.message}
                        </p>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <GlassButton
                          size="md"
                          material="tinted"
                          className="bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white"
                          onClick={handleTestWeather}
                        >
                          连接测试
                        </GlassButton>
                        <GlassButton
                          size="md"
                          material="tinted"
                          className="bg-blue-600 text-white"
                          onClick={handleSaveWeatherProvider}
                        >
                          保存并应用
                        </GlassButton>
                      </div>
                    </div>
                  </GlassAccordionContent>
                </GlassAccordionItem>
              </GlassAccordion>
            </section>

            <hr className="border-[var(--qipage-panel-border)]" />

            {/* ================================================================
             * 4. 配置迁移段（官方 GlassAccordion variant="tiles"）
             * ================================================================ */}
            <section aria-labelledby="settings-migration-heading" className="space-y-4 pb-4">
              <h3
                id="settings-migration-heading"
                className="text-xs font-semibold tracking-wider text-[var(--qipage-text-muted)] uppercase"
              >
                配置迁移
              </h3>

              <input
                ref={backupImportInputRef}
                type="file"
                accept=".json,application/json"
                className="sr-only"
                onChange={e => void handleImportFileChange(e)}
              />

              <GlassAccordion variant="tiles">
                <GlassAccordionItem value="backup-migration">
                  <GlassAccordionTrigger className="py-3 text-sm hover:no-underline">
                    <span>导出与导入配置备份</span>
                  </GlassAccordionTrigger>
                  <GlassAccordionContent className="pb-4 text-current">
                    <div className="space-y-3 pt-1 text-[var(--qipage-text)]">
                      <p className="text-xs leading-relaxed text-[var(--qipage-text-secondary)]">
                        导出的 JSON 包含快捷方式、自定义图标、外观配色、天气设置与结果区尺寸偏好；不包含本地壁纸图片与搜索历史。
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <GlassButton
                          size="md"
                          material="tinted"
                          className="bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white"
                          icon={<HugeiconsIcon icon={Download01Icon} />}
                          iconPosition="start"
                          onClick={handleExportBackup}
                        >
                          导出配置
                        </GlassButton>
                        <GlassButton
                          size="md"
                          material="tinted"
                          className="bg-blue-600 text-white"
                          icon={<HugeiconsIcon icon={Upload01Icon} />}
                          iconPosition="start"
                          onClick={() => backupImportInputRef.current?.click()}
                        >
                          导入配置
                        </GlassButton>
                      </div>
                    </div>
                  </GlassAccordionContent>
                </GlassAccordionItem>
              </GlassAccordion>
            </section>
          </div>
        </aside>
      )}

      {/* ====================================================================
       * 高危滑动确认弹窗：配置覆盖导入摘要确认（GlassSlideToConfirm + pullPage）
       * ==================================================================== */}
      <GlassDialog
        alert
        open={Boolean(pendingBackupImport)}
        onOpenChange={next => {
          if (!next) onCancelPendingImport();
        }}
      >
        <GlassDialogContent className="w-[min(28rem,calc(100%-2rem))]">
          <GlassDialogTitle>确认覆盖导入配置？</GlassDialogTitle>
          <GlassDialogDescription>
            导入将覆盖当前快捷方式、外观主题与天气数据源设置。
          </GlassDialogDescription>

          {importSummary && (
            <div className="qipage-scrollbar max-h-[42dvh] space-y-3 overflow-y-auto pr-0.5 text-sm">
              <dl className="divide-y divide-current/10 rounded-2xl border border-current/10 bg-current/[0.04] px-3.5 py-1">
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-xs opacity-70">快捷方式</dt>
                  <dd className="text-xs font-semibold tabular-nums">
                    {importSummary.shortcutCount} 个
                    {importSummary.customIconCount > 0
                      ? `（含 ${importSummary.customIconCount} 个自定义图标）`
                      : ''}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-xs opacity-70">主题外观</dt>
                  <dd className="text-xs font-semibold">{importSummary.themeLabel}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-xs opacity-70">背景风格</dt>
                  <dd className="text-xs font-semibold">{importSummary.backgroundLabel}</dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-xs opacity-70">天气配置</dt>
                  <dd className="text-xs font-semibold">
                    {importSummary.weatherLabel}
                    {importSummary.customLocationCity ? ` · ${importSummary.customLocationCity}` : ''}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-xs opacity-70">和风凭据</dt>
                  <dd className="text-xs font-semibold">
                    {importSummary.hasQWeatherCredentials ? '已包含' : '未包含'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-xs opacity-70">备份来源版本</dt>
                  <dd className="text-xs font-semibold tabular-nums">v{importSummary.appVersion}</dd>
                </div>
              </dl>

              {importSummary.warnings.length > 0 && (
                <div className="space-y-1.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <HugeiconsIcon icon={Alert02Icon} className="size-4 shrink-0" />
                    <span>导入注意事项（{importSummary.warnings.length}）</span>
                  </div>
                  <ul className="list-disc space-y-1 pl-4 leading-relaxed opacity-90">
                    {importSummary.warnings.map((warning, idx) => (
                      <li key={idx}>{warning}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          <SlideConfirmWithPull
            size="md"
            fillClassName="bg-[#0088ff] text-white"
            pendingLabel="正在覆盖导入…"
            successLabel="已覆盖导入"
            errorLabel="导入失败，请重试"
            onConfirm={handleConfirmBackupImport}
          >
            滑动确认覆盖导入
          </SlideConfirmWithPull>

          <GlassDialogFooter>
            <GlassDialogClose variant="quiet" onClick={onCancelPendingImport}>
              取消
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </>
  );
}

export default SettingsInspector;
