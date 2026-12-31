import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode
} from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Alert02Icon,
  Cancel01Icon,
  ArrowDown01Icon,
  Download01Icon,
  Image01Icon,
  KeyboardIcon,
  Tick02Icon,
  Upload01Icon,
  ViewIcon,
  ViewOffSlashIcon
} from '@hugeicons/core-free-icons';
import {
  GlassSlideToConfirm,
  type GlassSlideToConfirmProps,
  type GlassTabOption
} from '@/components/liquid-glass';
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle
} from '@/components/liquid-glass/glass-dialog';
import { pullPage } from '@/components/liquid-glass/glass-sweep';
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider';
import { Switch } from '@/components/liquid-glass/controls/Switch';
import type { ThemeMode, WeatherProviderType } from '../../../types';
import {
  DEFAULT_CONFIG,
  DEFAULT_GRADIENTS_DARK,
  DEFAULT_GRADIENTS_LIGHT
} from '../../../storage/config';
import { AI_SERVICES, ENGINE_METADATA } from '../../lib/search-actions';
import { getSearchAvailability, toggleAITarget, toggleVisibleMultiTarget } from '../../../utils/ai-launch';
import { EngineSvgIcon } from '../search/EngineSvgIcon';
import { getWeatherProviderStatus } from '../../lib/weather-helpers';
import { DENSITIES, selectedBackground } from '../../settings-options';
import {
  SOFT_MIST_PRESETS,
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
  { value: 'system', label: '自动' },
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

const SECTIONS = [
  ['appearance', '外观'],
  ['search', '搜索'],
  ['home', '首页'],
  ['data', '数据与帮助']
] as const;
type SectionId = typeof SECTIONS[number][0];
const inset = 'rounded-2xl border border-[var(--qipage-panel-border)] bg-[var(--qipage-surface-subtle)]';
const row = 'flex min-h-[44px] items-center justify-between gap-2 px-3.5 text-[13px] font-medium';
const divided = 'divide-y divide-[var(--qipage-panel-border)]';
const muted = 'text-xs font-normal leading-relaxed text-[var(--qipage-text-muted)]';
const action = 'inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[var(--qipage-panel-border)] bg-[var(--qipage-panel-bg)] px-3 text-[13px] font-medium text-[var(--qipage-accent)] enabled:hover:bg-blue-500/10 disabled:cursor-not-allowed disabled:opacity-40';
const field = 'flex min-h-9 items-center gap-2 rounded-xl border border-[var(--qipage-panel-border)] bg-[var(--qipage-panel-bg)] px-3 text-[13px] focus-within:border-blue-500';
const track = 'flex items-center rounded-xl bg-slate-900/[0.055] p-[3px] dark:bg-black/20';
const segment = 'min-h-8 min-w-0 flex-1 cursor-pointer rounded-[9px] text-[13px] font-medium whitespace-nowrap text-[var(--qipage-text-secondary)] hover:text-[var(--qipage-text)]';
const selectedSegment = 'bg-white text-slate-950 shadow-[0_1px_3px_#0f172a14] dark:bg-slate-600 dark:text-white';

function SettingSection({ id, children }: { id: SectionId; children: ReactNode }) {
  return (
    <section id={`settings-${id}`} data-testid={`settings-section-${id}`} aria-labelledby={`settings-title-${id}`}
      className="space-y-3 pt-5 pb-2 last:min-h-full last:pb-6">
      <h3 id={`settings-title-${id}`} className="px-1 text-base font-semibold">
        {SECTIONS.find(([key]) => key === id)?.[1]}
      </h3>
      {children}
    </section>
  );
}

function SwitchRow({ id, label, extra, checked, theme, onChange }: {
  id: string;
  label: string;
  extra?: ReactNode;
  checked: boolean;
  theme: SettingsInspectorProps['effectiveTheme'];
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className={row}>
      <span>{label}{extra}</span>
      <Switch label="" aria-label={label} data-testid={`settings-${id}-toggle`} name={id}
        checked={checked} onChange={onChange} size="sm" theme={theme} />
    </div>
  );
}

function Segments<Value extends string>({ id, label, value, options, onSelect, inline }: {
  id: string;
  label: string;
  value: Value;
  options: readonly GlassTabOption<Value>[];
  onSelect: (value: Value) => void;
  inline?: boolean;
}) {
  const group = (
    <div role="radiogroup" aria-label={label} data-testid={`settings-${id}`}
      className={`${track} ${inline ? 'w-[62%]' : ''}`}>
      {options.map((option, index) => (
        <button key={option.value} type="button" role="radio" aria-checked={option.value === value}
          tabIndex={option.value === value ? 0 : -1} data-testid={`settings-${id}-${option.value}`}
          className={`${segment} ${option.value === value ? selectedSegment : ''}`}
          onClick={() => onSelect(option.value)}
          onKeyDown={event => {
            const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
            if (!step) return;
            event.preventDefault();
            const next = (index + step + options.length) % options.length;
            const buttons = event.currentTarget.parentElement?.querySelectorAll('button');
            buttons?.[next].focus();
            onSelect(options[next].value);
          }}>
          {option.label}
        </button>
      ))}
    </div>
  );
  return inline ? <div className={`${row} py-2`}>{label}{group}</div> : group;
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
  const scrollRef = useRef<HTMLDivElement>(null);
  const [activeSection, setActiveSection] = useState<SectionId>('appearance');
  const [weatherExpanded, setWeatherExpanded] = useState(false);
  const syncSection = useCallback(() => {
    const root = scrollRef.current;
    if (!root) return;
    const top = root.getBoundingClientRect().top;
    let current: SectionId = 'appearance';
    for (const [key] of SECTIONS) {
      const section = root.querySelector(`#settings-${key}`);
      if (section && section.getBoundingClientRect().top <= top + 36) current = key;
    }
    setActiveSection(current);
  }, []);

  useLayoutEffect(() => {
    const root = scrollRef.current;
    if (!open || !root) {
      setWeatherExpanded(false);
      return;
    }
    syncSection();
    const observer = new ResizeObserver(syncSection);
    root.querySelectorAll('section').forEach(section => observer.observe(section));
    return () => observer.disconnect();
  }, [open, syncSection]);
  const themeAnchorRef = useRef<HTMLDivElement>(null);
  const wallpaperInputRef = useRef<HTMLInputElement>(null);
  const backupImportInputRef = useRef<HTMLInputElement>(null);

  const selectedBg = selectedBackground(config);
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
    setShowApiKey(false);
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

  const { visibleAiServices, multiEngineTargets: activeMultiTargets, canMulti } = useMemo(
    () => getSearchAvailability(config), [config]
  );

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

  useEffect(() => {
    if (!canMulti || !open) cancelShortcutRecording();
  }, [canMulti, open, cancelShortcutRecording]);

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
  const gallery = bgCategory === 'mist'
    ? SOFT_MIST_PRESETS.map(preset => ({
        choice: formatSoftMistChoice(preset.id),
        name: preset.name,
        preview: effectiveTheme === 'dark' ? preset.previewDark : preset.previewLight
      }))
    : PRESET_GRADIENT_NAMES.map((name, index) => ({ choice: String(index), name, preview: gradients[index] }));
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
          <header className="flex h-14 shrink-0 items-center justify-between px-5">
            <h2 className="text-lg font-semibold">设置</h2>
            <button type="button" aria-label="关闭设置" data-testid="settings-close" onClick={() => onOpenChange(false)}
              className="grid size-8 cursor-pointer place-items-center rounded-full bg-[var(--qipage-surface-subtle)] hover:bg-slate-500/15">
              <HugeiconsIcon icon={Cancel01Icon} className="size-4" />
            </button>
          </header>
          <nav aria-label="设置分区" data-testid="settings-nav" className="shrink-0 border-b border-[var(--qipage-panel-border)] px-4 pb-3">
            <div className={track}>
              {SECTIONS.map(([key, title]) => (
                <button key={key} type="button" data-testid={`settings-nav-${key}`} aria-controls={`settings-${key}`}
                  aria-label={title} aria-current={activeSection === key ? 'location' : undefined}
                  className={`${segment} ${activeSection === key ? selectedSegment : ''}`}
                  onClick={() => {
                    const root = scrollRef.current;
                    const section = root?.querySelector(`#settings-${key}`);
                    if (!root || !section) return;
                    root.scrollTo({
                      top: root.scrollTop + section.getBoundingClientRect().top - root.getBoundingClientRect().top,
                      behavior: reducedMotion ? 'auto' : 'smooth'
                    });
                  }}>
                  {key === 'data' ? <>数据<span className="max-[359px]:hidden">与帮助</span></> : title}
                </button>
              ))}
            </div>
          </nav>
          <div ref={scrollRef} data-testid="settings-scroll" onScroll={syncSection}
            className="qipage-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 text-[13px]">
            <SettingSection id="appearance">
              <div className={inset} ref={themeAnchorRef}>
                <Segments inline id="theme" label="主题模式" value={config.theme} options={THEME_OPTIONS} onSelect={handleThemeChange} />
              </div>
              <div className={inset}>
                <h4 className={row}>背景</h4>
                <div className="px-3 pb-3">
                  <Segments id="background" label="背景类型" value={bgCategory} options={BACKGROUND_CATEGORY_OPTIONS} onSelect={setBgCategory} />
                </div>
                {(bgCategory === 'mist' || bgCategory === 'silk') && (
                  <div role="group" aria-label={bgCategory === 'mist' ? '柔雾背景画廊' : '丝绸背景画廊'}
                    data-testid={`settings-${bgCategory}-gallery`} className="grid grid-cols-2 gap-2 px-3 pb-3">
                    {gallery.map(({ name, choice, preview }) => (
                      <button key={choice} type="button" aria-pressed={selectedBg === choice}
                        data-testid={`settings-background-${choice}`} onClick={() => handleBackgroundCardClick(choice)}
                        className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-[var(--qipage-panel-border)] bg-[var(--qipage-panel-bg)] px-2 text-xs font-medium hover:border-blue-400/60 aria-pressed:border-blue-500 aria-pressed:bg-blue-500/[0.07] aria-pressed:text-[var(--qipage-accent)]">
                        <span className="h-7 w-[36%] shrink-0 rounded-lg ring-1 ring-black/5 ring-inset" style={{ background: preview }} />
                        {name}
                        {selectedBg === choice && <HugeiconsIcon icon={Tick02Icon} className="ml-auto size-4 max-[359px]:hidden" />}
                      </button>
                    ))}
                  </div>
                )}
                {bgCategory === 'mist' && (
                  <div className={`${divided} border-t border-[var(--qipage-panel-border)]`}>
                    <SwitchRow id="mist-breathing" label="持续呼吸" theme={effectiveTheme} checked={opticalPrefs.mistBreathing}
                      onChange={mistBreathing => onUpdateOpticalPrefs({ mistBreathing })} />
                    <SwitchRow id="mist-cursor-follow" label="鼠标微光" theme={effectiveTheme} checked={opticalPrefs.mistCursorFollow}
                      onChange={mistCursorFollow => onUpdateOpticalPrefs({ mistCursorFollow })} />
                    {reducedMotion && <p className={`${muted} px-3.5 py-2`}>系统已减弱动态效果</p>}
                  </div>
                )}
                {bgCategory === 'solid' && (
                  <div className={divided}>
                    <button type="button" className={`${row} w-full cursor-pointer`} data-testid="settings-solid-default"
                      aria-pressed={selectedBg === 'default'} onClick={() => handleBackgroundCardClick('default')}>
                      默认纯色
                      {selectedBg === 'default' && <HugeiconsIcon icon={Tick02Icon} className="ml-auto size-4 text-[var(--qipage-accent)]" />}
                      <span className="size-6 rounded-full border border-[var(--qipage-panel-border)]"
                        style={{ background: effectiveTheme === 'dark' ? DEFAULT_CONFIG.bgColorDark : DEFAULT_CONFIG.bgColorLight }} />
                    </button>
                    <label className={row}>
                      自定义纯色
                      <span className={`${muted} ml-auto font-mono`}>{currentSolidColor}</span>
                      <input data-testid="settings-solid-color" type="color" className="size-7 cursor-pointer" value={currentSolidColor} onChange={handleCustomColorChange} />
                    </label>
                  </div>
                )}
                {bgCategory === 'image' && (
                  <div className="space-y-3 px-3 pb-3" data-testid="settings-wallpaper">
                    <div className="relative grid h-28 place-items-center overflow-hidden rounded-xl bg-[var(--qipage-surface-subtle)]">
                      {wallpaper.objectUrl ? (
                        <>
                          <img src={wallpaper.objectUrl} alt="当前自定义壁纸预览" className="absolute inset-0 size-full object-cover" />
                          <div className="absolute inset-0 bg-white dark:bg-black" style={{ opacity: (config.bgMaskOpacity ?? 0) / 100 }} />
                        </>
                      ) : <HugeiconsIcon icon={Image01Icon} className="size-7 opacity-40" />}
                      <span className="absolute bottom-2 left-2 rounded-lg bg-[var(--qipage-panel-bg)] px-2 py-1 text-xs">
                        {wallpaper.hasLocalWallpaper ? config.bgType === 'image' ? '正在使用' : '已保存在本机' : '未上传'}
                      </span>
                    </div>
                    <input type="file" className="hidden" ref={wallpaperInputRef} data-testid="settings-wallpaper-file"
                      accept="image/jpeg,image/png,image/webp,image/*" onChange={handleWallpaperFileChange} />
                    <div className="grid auto-cols-fr grid-flow-col gap-2">
                      <button type="button" className={action} data-testid="settings-wallpaper-upload" onClick={() => wallpaperInputRef.current?.click()}>上传</button>
                      {wallpaper.hasLocalWallpaper && config.bgType !== 'image' && (
                        <button type="button" className={action} data-testid="settings-wallpaper-reuse" onClick={() => void onUpdateConfig({ bgType: 'image' })}>复用</button>
                      )}
                      {wallpaper.hasLocalWallpaper && (
                        <button type="button" className={action} data-testid="settings-wallpaper-remove" onClick={handleRemoveWallpaper}>移除</button>
                      )}
                    </div>
                    {config.bgType === 'image' && (
                      <div data-testid="settings-wallpaper-mask">
                        <RangeSlider value={config.bgMaskOpacity ?? 0} min={0} max={100} step={1} label="壁纸遮罩浓度 (%)" showValue
                          onChange={value => void onUpdateConfig({ bgMaskOpacity: Math.round(value) })}
                          size="md" color="#2563eb" startIcon="sun" endIcon="moon" theme={effectiveTheme} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </SettingSection>
            <SettingSection id="search">
              <div className={inset}>
                <h4 className={`${row} font-semibold`}>AI 助手</h4>
                <SwitchRow id="search-tabs" label="显示搜索栏 AI 标签" theme={effectiveTheme} checked={config.searchTabsEnabled !== false}
                  onChange={searchTabsEnabled => void onUpdateConfig({ searchTabsEnabled })} />
                {config.searchTabsEnabled !== false && (
                  <div role="group" aria-label="显示的 AI 标签" data-testid="settings-ai-list" className="px-3.5 pb-1">
                    <div className={`${muted} flex items-center justify-between border-b border-[var(--qipage-panel-border)] py-1.5`}>
                      <span>搜索栏显示</span><span className="w-16 text-right">多 AI 并发</span>
                    </div>
                    <div className={divided}>
                      {AI_SERVICES.map(service => {
                        const { name } = ENGINE_METADATA[service];
                        const enabled = visibleAiServices.includes(service);
                        const targets = toggleVisibleMultiTarget(config, service);
                        const lastTarget = enabled && canMulti && !targets;
                        return (
                          <div key={service} data-testid={`settings-ai-row-${service}`} className="flex items-center justify-between gap-2">
                            <button type="button" role="checkbox" aria-checked={enabled} aria-label={name} data-testid={`settings-ai-display-${service}`}
                              onClick={() => void onUpdateConfig({ enabledAiServices: toggleAITarget(visibleAiServices, service) })}
                              className="flex min-h-12 flex-1 cursor-pointer items-center gap-2.5 text-[13px] font-medium hover:text-[var(--qipage-accent)]">
                              <span className={`grid size-[18px] place-items-center rounded-full ${enabled ? 'bg-blue-600 text-white dark:bg-blue-500' : 'border border-slate-400'}`}>
                                {enabled && <HugeiconsIcon icon={Tick02Icon} className="size-3.5" strokeWidth={2.5} />}
                              </span>
                              <EngineSvgIcon engine={service} size={19} />
                              {name}
                            </button>
                            <span className="flex w-16 justify-end" title={lastTarget ? '至少保留 1 个并发 AI 平台' : undefined}>
                              <Switch size="sm" label="" aria-label={`${name} 参与多 AI 并发`} data-testid={`settings-ai-multi-${service}`}
                                checked={activeMultiTargets.includes(service)} theme={effectiveTheme} disabled={!targets}
                                onChange={() => targets && void onUpdateConfig({ multiEngineTargets: targets })} />
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    {!visibleAiServices.length && <p className={`${muted} py-2`}>未启用 AI 时仅保留网页搜索</p>}
                  </div>
                )}
              </div>
              <div className={inset}>
                <h4 className={`${row} font-semibold`}>快捷与历史</h4>
                <div className="space-y-2 px-3.5 pb-3">
                  <label htmlFor="settings-shortcut" className="font-medium">多 AI 并发快捷键</label>
                  {canMulti ? (
                    <div className={`${field} mt-2`}>
                      <HugeiconsIcon icon={KeyboardIcon} className="size-4 opacity-60" />
                      <input id="settings-shortcut" data-testid="settings-shortcut" readOnly aria-label="多 AI 并发快捷键录入框"
                        className="h-9 min-w-0 flex-1 cursor-pointer caret-transparent outline-none" placeholder="已禁用"
                        value={isRecordingShortcut ? recordingHint || '请按下按键…' : formattedShortcut}
                        onFocus={() => setIsRecordingShortcut(true)} onBlur={cancelShortcutRecording} onKeyDown={handleShortcutKeyDown} />
                      {formattedShortcut && !isRecordingShortcut && (
                        <button type="button" className="grid size-7 cursor-pointer place-items-center rounded-full hover:bg-slate-500/10"
                          aria-label="清空并禁用多 AI 并发快捷键" data-testid="settings-shortcut-clear" onClick={handleClearShortcut}>
                          <HugeiconsIcon icon={Cancel01Icon} className="size-4" />
                        </button>
                      )}
                    </div>
                  ) : <p className={muted}>启用至少 2 个 AI 后可用</p>}
                  {isRecordingShortcut && <p className={muted}>请按下组合键或连按两键，按 Esc 取消</p>}
                </div>
                <div className="border-t border-[var(--qipage-panel-border)]">
                  <SwitchRow id="history" label="保存搜索历史" theme={effectiveTheme} checked={config.searchHistoryEnabled !== false}
                    extra={<span className="ml-2 font-mono text-[11px] text-[var(--qipage-text-muted)]">{searchHistoryCount}/100</span>}
                    onChange={searchHistoryEnabled => void onUpdateConfig({ searchHistoryEnabled })} />
                </div>
              </div>
            </SettingSection>
            <SettingSection id="home">
              <div className={inset}>
                <h4 className={`${row} font-semibold`}>快捷入口</h4>
                <div className={divided}>
                  <Segments inline id="icon-size" label="图标大小" value={iconSizePreset} options={ICON_SIZE_OPTIONS}
                    onSelect={value => void onUpdateLayout({ iconSize: Number(value) })} />
                  <Segments inline id="density" label="网格密度" value={densityPreset} options={DENSITY_OPTIONS}
                    onSelect={value => void onUpdateLayout(DENSITIES[value])} />
                  <Segments inline id="icon-radius" label="圆角风格" value={iconRadiusPreset} options={ICON_RADIUS_OPTIONS}
                    onSelect={value => void onUpdateLayout({ iconRadius: Number(value) })} />
                </div>
              </div>
              <div className={inset}>
                <h4 className={`${row} font-semibold`}>时钟与天气</h4>
                <div className={divided}>
                  <SwitchRow id="weather" label="显示天气与时钟" theme={effectiveTheme} checked={config.weatherEnabled !== false}
                    onChange={weatherEnabled => void onUpdateConfig({ weatherEnabled })} />
                  <div className={`${row} py-2.5`} data-testid="settings-weather-city">
                    <div className="min-w-0">
                      <div className="truncate" title={weatherStatus.cityLabel}><span className="sr-only">当前城市：</span>{weatherStatus.cityLabel}</div>
                      <div className={muted}>{weatherStatus.isFallback ? '暂用 Open-Meteo' : weatherStatus.configuredName}
                        {weatherStatus.statusLabel === '待配置' && ' · 待配置'}
                      </div>
                    </div>
                    <button type="button" className={`${action} shrink-0`} data-testid="settings-weather-location"
                      disabled={config.weatherEnabled === false} onClick={onOpenWeatherDialog}>更改位置</button>
                  </div>
                  <div>
                    <button type="button" className={`${row} w-full cursor-pointer`} data-testid="settings-weather-source"
                      aria-expanded={weatherExpanded} onClick={() => setWeatherExpanded(previous => !previous)}>
                      天气数据源
                      <HugeiconsIcon icon={ArrowDown01Icon} className={`size-4 ${weatherExpanded ? 'rotate-180' : ''}`} />
                    </button>
                    {weatherExpanded && (
                      <div className="space-y-3 px-3.5 pb-3.5">
                        <Segments id="weather-provider" label="气象数据源" value={weatherProviderDraft} options={WEATHER_PROVIDER_OPTIONS}
                          onSelect={value => {
                            setWeatherProviderDraft(value);
                            setWeatherTestState({ status: 'idle', message: '' });
                          }} />
                        {weatherProviderDraft === 'qweather' && (
                          <>
                            <label htmlFor="settings-weather-key" className="block">和风天气 API Key</label>
                            <div className={field}>
                              <input type={showApiKey ? 'text' : 'password'} value={qweatherKeyDraft} autoComplete="off" placeholder="输入 API Key"
                                id="settings-weather-key" data-testid="settings-weather-key" className="h-9 min-w-0 flex-1 outline-none"
                                onChange={event => setQweatherKeyDraft(event.target.value)} />
                              <button type="button" aria-label={showApiKey ? '隐藏 API Key' : '显示 API Key'} data-testid="settings-weather-key-visibility"
                                className="grid size-7 cursor-pointer place-items-center" onClick={() => setShowApiKey(previous => !previous)}>
                                <HugeiconsIcon icon={showApiKey ? ViewOffSlashIcon : ViewIcon} className="size-4" />
                              </button>
                            </div>
                            <label htmlFor="settings-weather-host" className="block">专属 API Host</label>
                            <input id="settings-weather-host" data-testid="settings-weather-host" className={`${field} w-full outline-none focus:border-blue-500`}
                              value={qweatherHostDraft} onChange={event => setQweatherHostDraft(event.target.value)}
                              autoComplete="off" placeholder="如 xxxxx.re.qweatherapi.com" />
                          </>
                        )}
                        {weatherTestState.message && (
                          <p role="status" className={weatherTestState.status === 'success' ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}>
                            {weatherTestState.message}
                          </p>
                        )}
                        <div className="grid grid-cols-2 gap-2">
                          <button type="button" className={action} data-testid="settings-weather-test" onClick={handleTestWeather}>连接测试</button>
                          <button type="button" className={action} data-testid="settings-weather-save" onClick={handleSaveWeatherProvider}>保存并应用</button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </SettingSection>
            <SettingSection id="data">
              <div className={`${inset} px-3.5 pb-3.5`}>
                <h4 className="flex min-h-11 items-center font-semibold">配置备份</h4>
                <input ref={backupImportInputRef} type="file" className="hidden" data-testid="settings-import-file"
                  accept=".json,application/json" onChange={handleImportFileChange} />
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" className={action} data-testid="settings-export" onClick={handleExportBackup}>
                    <HugeiconsIcon icon={Download01Icon} className="size-4" />导出配置
                  </button>
                  <button type="button" className={action} data-testid="settings-import" onClick={() => backupImportInputRef.current?.click()}>
                    <HugeiconsIcon icon={Upload01Icon} className="size-4" />导入配置
                  </button>
                </div>
                <p className={`${muted} mt-2.5`}>导出配置不含和风天气 API Key、本地壁纸与搜索历史。</p>
              </div>
              <div className={inset}>
                <h4 className={`${row} font-semibold`}>帮助与关于</h4>
                <div className="px-3.5 pb-3.5">
                  <h5 className="mb-1 font-medium">书签栏显示说明</h5>
                  <p className={muted}>Chrome 148+ 使用扩展新标签页时，原生「仅在新标签页显示书签栏」可能不生效。可按 <kbd className="whitespace-nowrap text-[var(--qipage-text-secondary)]">⌘/Ctrl + Shift + B</kbd> 切换，或将书签栏设为始终显示。</p>
                </div>
                <div className={`${row} border-t border-[var(--qipage-panel-border)] text-[var(--qipage-text-muted)]`}>
                  本地优先 · 零追踪
                  <span data-testid="settings-version" className="font-mono text-xs">v{globalThis.chrome?.runtime?.getManifest?.().version || '3.3.0'}</span>
                </div>
              </div>
            </SettingSection>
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
