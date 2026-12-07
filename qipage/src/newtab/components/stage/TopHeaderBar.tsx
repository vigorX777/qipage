import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Add01Icon,
  Moon02Icon,
  Settings02Icon,
  Sun03Icon
} from '@hugeicons/core-free-icons';
import {
  GlassButtonGroup,
  GlassButtonGroupItem
} from '@/components/liquid-glass/glass-button-group';
import {
  sweepFrom,
  sweepPage,
  warmSweep,
  type SWEEP
} from '@/components/liquid-glass/glass-sweep';
import {
  getClockSnapshot,
  getWeatherIconDescriptor,
  type ClockSnapshot
} from '../../lib/weather-helpers';
import type { TopHeaderBarProps } from '../../types-ui';

/**
 * 柔和深浅主题切换波浪参数
 */
const THEME_TURN: Partial<typeof SWEEP> = {
  look: 'band',
  gather: 620,
  hold: 1.35,
  strike: 1.35,
  soft: 1.2,
  dusk: 0.09
};

const DIGITS_0_TO_9 = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

function RollingDigit({ digit }: { digit: string }) {
  const numeric = Number(digit);
  const index =
    Number.isInteger(numeric) && numeric >= 0 && numeric <= 9 ? numeric : 0;
  return (
    <span className="qipage-clock-digit" aria-hidden="true">
      <span
        className="qipage-clock-track"
        style={{ transform: `translateY(-${index * 10}%)` }}
      >
        {DIGITS_0_TO_9.map(n => (
          <span key={n} className="qipage-clock-cell">
            {n}
          </span>
        ))}
      </span>
    </span>
  );
}

function RollingClock({
  snapshot,
  compact
}: {
  snapshot: ClockSnapshot;
  compact: boolean;
}) {
  return (
    <span
      className={`qipage-clock inline-flex items-baseline font-semibold tracking-tight leading-none ${
        compact ? 'text-[19px] sm:text-[21px]' : 'text-[20px] sm:text-[25px]'
      }`}
      aria-label={`当前时间 ${snapshot.timeText}`}
    >
      <RollingDigit digit={snapshot.digits[0]} />
      <RollingDigit digit={snapshot.digits[1]} />
      <span className="mx-[1px] opacity-65" aria-hidden="true">
        :
      </span>
      <RollingDigit digit={snapshot.digits[2]} />
      <RollingDigit digit={snapshot.digits[3]} />
    </span>
  );
}

/**
 * 场景 1：极简平衡顶栏（TopHeaderBar）
 *
 * - 左上角：开放式无框呼吸感气象时钟（大号动态天气 SVG + 上行大号翻滚时钟与日期、下行温度/天气/城市），
 *   常态完全无框透明，悬停/聚焦浮现极轻柔底光，点击一步直开唯一精修气象卡 `WeatherDialog`；
 * - 右上角：唯一一枚对称三图标 `GlassButtonGroup` 单胶囊 `[ ＋   ☀️/🌙   ⚙️ ]`，固定等宽不晃动。
 */
export function TopHeaderBar({
  config,
  effectiveTheme,
  opticalPrefs: _opticalPrefs,
  weather,
  readingLayoutActive,
  onOpenCreateShortcut,
  onToggleTheme,
  onOpenSettings,
  onSelectBackgroundChoice: _onSelectBackgroundChoice,
  onUpdateLayout: _onUpdateLayout,
  onUpdateConfig: _onUpdateConfig,
  onUpdateOpticalPrefs: _onUpdateOpticalPrefs,
  onRefreshWeather: _onRefreshWeather,
  onSelectWeatherCity: _onSelectWeatherCity,
  onOpenWeatherDialog
}: TopHeaderBarProps) {
  const [clock, setClock] = useState<ClockSnapshot>(() => getClockSnapshot());
  const controlsWrapRef = useRef<HTMLDivElement>(null);

  // 1 秒精准时钟更新（仅分钟/日期变化时刷新，零无效重绘）
  useEffect(() => {
    const tick = () => {
      const next = getClockSnapshot();
      setClock(prev => (prev.key === next.key ? prev : next));
    };
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // 闲时预热 sweepPage 着色器，确保主题切换柔顺无卡顿
  useEffect(() => {
    let cancelWarm: (() => void) | undefined;
    let idleId = 0;
    let fallbackTimer = 0;

    const runWarm = () => {
      const btn =
        controlsWrapRef.current?.querySelector<HTMLElement>(
          '[data-qipage-theme-toggle]'
        ) ?? undefined;
      cancelWarm = warmSweep(btn, 'top');
    };

    if (typeof requestIdleCallback === 'function') {
      idleId = requestIdleCallback(runWarm, { timeout: 2500 });
    } else {
      fallbackTimer = window.setTimeout(runWarm, 1200);
    }

    return () => {
      if (idleId && typeof cancelIdleCallback === 'function') {
        cancelIdleCallback(idleId);
      }
      if (fallbackTimer) {
        window.clearTimeout(fallbackTimer);
      }
      cancelWarm?.();
    };
  }, []);

  const weatherData = weather.data;
  const showWeather = config.weatherEnabled !== false;
  const iconDesc = useMemo(() => {
    if (!weatherData) return null;
    return getWeatherIconDescriptor(
      weatherData.conditionType,
      weatherData.isDay,
      true,
      weatherData.conditionText
    );
  }, [weatherData]);

  const handleToggleThemeClick = (event: MouseEvent<HTMLButtonElement>) => {
    const btn = event.currentTarget;
    const nextTheme = effectiveTheme === 'dark' ? 'light' : 'dark';

    const played = sweepPage({
      ...sweepFrom(btn, 'top'),
      tune: THEME_TURN,
      work: Promise.resolve(),
      change: () => {
        document.documentElement.dataset.theme = nextTheme;
        document.documentElement.style.colorScheme = nextTheme;
        flushSync(() => {
          void onToggleTheme(btn);
        });
      }
    });

    if (!played) {
      void onToggleTheme(btn);
    }
  };

  const isDark = effectiveTheme === 'dark';
  const cityLabel =
    weatherData?.city ||
    weather.customLocation?.city ||
    (weather.loading ? '定位中…' : '选择城市');

  return (
    <header className="relative z-20 flex w-full items-center justify-between gap-3 px-4 pt-3.5 pb-1.5 sm:px-7 sm:pt-5 sm:pb-2">
      {/* 左上角：开放式无框呼吸感气象时钟（点击直开精修气象卡） */}
      <div className="flex min-w-0 items-center">
        {showWeather ? (
          <button
            type="button"
            onClick={onOpenWeatherDialog}
            aria-label={
              weatherData
                ? `${weatherData.city} ${Math.round(weatherData.temperature)}度 ${weatherData.conditionText}，当前时间 ${clock.timeText}，点击查看完整天气`
                : `当前时间 ${clock.timeText}，点击查看天气`
            }
            className="group -ml-2 inline-flex min-w-0 cursor-pointer items-center gap-2 rounded-2xl px-2 py-1 text-left transition-colors duration-200 hover:bg-slate-900/[0.045] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3291FF] dark:hover:bg-white/[0.07] sm:gap-3 sm:px-2.5 sm:py-1.5"
          >
            {/* 舒展开放的大号动态天气 SVG 插画（利用微负外边距自然溢出，不撑高顶栏） */}
            {iconDesc ? (
              <img
                src={iconDesc.url}
                alt=""
                aria-hidden="true"
                className={`shrink-0 select-none drop-shadow-[0_3px_8px_rgba(15,23,42,0.16)] transition-transform duration-300 group-hover:scale-105 dark:drop-shadow-none ${
                  readingLayoutActive
                    ? '-my-1.5 -ml-1 size-12 sm:size-[64px]'
                    : '-my-3 -ml-1.5 size-[60px] sm:size-[88px]'
                }`}
              />
            ) : (
              <span
                aria-hidden="true"
                className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-current/8 text-sm font-semibold opacity-70 sm:size-14"
              >
                °
              </span>
            )}

            {/* 右侧双行清晰排版：上行大号时钟 + 日期，下行温度 · 天气 · 城市 */}
            <span className="flex min-w-0 flex-col justify-center gap-0.5">
              <span className="flex items-baseline gap-2">
                <RollingClock
                  snapshot={clock}
                  compact={readingLayoutActive}
                />
                <span className="hidden text-xs font-normal tracking-tight opacity-55 sm:inline sm:text-[13px]">
                  {clock.dateText}
                </span>
              </span>

              <span className="flex items-center gap-1.5 truncate text-xs leading-tight sm:text-[13px]">
                <span className="font-semibold tabular-nums opacity-90">
                  {weatherData ? `${Math.round(weatherData.temperature)}°` : '--°'}
                </span>
                <span aria-hidden="true" className="opacity-35">
                  ·
                </span>
                <span className="opacity-70">
                  {weatherData ? weatherData.conditionText : weather.loading ? '获取中' : '点击查看'}
                </span>
                <span
                  aria-hidden="true"
                  className="hidden opacity-35 sm:inline"
                >
                  ·
                </span>
                <span className="hidden max-w-[120px] truncate opacity-65 sm:inline">
                  {cityLabel}
                </span>
              </span>
            </span>
          </button>
        ) : (
          <div className="inline-flex items-baseline gap-2.5 py-1.5 select-none">
            <RollingClock snapshot={clock} compact={readingLayoutActive} />
            <span className="hidden text-xs font-normal opacity-55 sm:inline sm:text-[13px]">
              {clock.dateText}
            </span>
          </div>
        )}
      </div>

      {/* 右上角：唯一一枚对称三图标 GlassButtonGroup 单胶囊 [ ＋  ☀️/🌙  ⚙️ ]（固定等宽不晃动） */}
      <div ref={controlsWrapRef} className="flex shrink-0 items-center">
        <GlassButtonGroup
          size="md"
          material="clear"
          aria-label="页面快捷操作"
          className="px-1.5"
        >
          <GlassButtonGroupItem
            aria-label="添加快捷方式"
            className="w-9 !px-0 sm:w-10"
            onClick={onOpenCreateShortcut}
          >
            <HugeiconsIcon icon={Add01Icon} />
          </GlassButtonGroupItem>

          <GlassButtonGroupItem
            data-qipage-theme-toggle=""
            aria-label={isDark ? '切换到浅色模式' : '切换到深色模式'}
            className="w-9 !px-0 sm:w-10"
            onClick={handleToggleThemeClick}
          >
            <HugeiconsIcon icon={isDark ? Sun03Icon : Moon02Icon} />
          </GlassButtonGroupItem>

          <GlassButtonGroupItem
            aria-label="打开完整设置"
            className="w-9 !px-0 sm:w-10"
            onClick={onOpenSettings}
          >
            <HugeiconsIcon icon={Settings02Icon} />
          </GlassButtonGroupItem>
        </GlassButtonGroup>
      </div>
    </header>
  );
}

export default TopHeaderBar;
