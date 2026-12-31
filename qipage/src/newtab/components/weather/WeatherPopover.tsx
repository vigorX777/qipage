import { useMemo, useState, type ReactNode } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Alert02Icon,
  ArrowRight01Icon,
  Location01Icon,
  RefreshIcon,
  SunriseIcon,
  SunsetIcon
} from '@hugeicons/core-free-icons';
import {
  GlassPopover,
  GlassPopoverClose,
  GlassPopoverContent,
  GlassPopoverTrigger
} from '@/components/liquid-glass/glass-popover';
import {
  buildWeatherMetrics,
  computeSunArcProgress,
  formatWeatherUpdateTime,
  getPopularCityChips,
  getWeatherIconDescriptor
} from '../../lib/weather-helpers';
import type { WeatherPopoverContentProps } from '../../types-ui';

/**
 * 扁平安全内边距余弦地平线日轨（绝不越界 1px）
 */
function CompactHorizonSunTrack({
  sunrise,
  sunset
}: {
  sunrise: string;
  sunset: string;
}) {
  const arc = useMemo(
    () => computeSunArcProgress(sunrise, sunset),
    [sunrise, sunset]
  );

  const { fullPath, activePath, sunX, sunY } = useMemo(() => {
    const startX = 10;
    const spanX = 124;
    const baseY = 20;
    const ampY = 11.5;
    const steps = 32;

    const pointAt = (t: number): [number, number] => [
      +(startX + spanX * t).toFixed(2),
      +(baseY - ampY * Math.sin(Math.PI * t)).toFixed(2)
    ];

    const fullPts: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const [x, y] = pointAt(i / steps);
      fullPts.push(`${i === 0 ? 'M' : 'L'} ${x} ${y}`);
    }

    const p = Math.max(0, Math.min(1, arc.percent / 100));
    const activeSteps = Math.max(1, Math.round(steps * p));
    const activePts: string[] = [];
    for (let i = 0; i <= activeSteps; i++) {
      const t = (p * i) / activeSteps;
      const [x, y] = pointAt(t);
      activePts.push(`${i === 0 ? 'M' : 'L'} ${x} ${y}`);
    }

    const [cx, cy] = pointAt(p);
    return {
      fullPath: fullPts.join(' '),
      activePath: p > 0.005 ? activePts.join(' ') : '',
      sunX: cx,
      sunY: cy
    };
  }, [arc.percent]);

  return (
    <div className="flex items-center justify-between gap-2 border-t border-current/10 pt-2.5 text-xs tabular-nums">
      <span className="inline-flex items-center gap-1 opacity-75">
        <HugeiconsIcon icon={SunriseIcon} className="size-3.5 text-amber-500" />
        <span>{sunrise || '--:--'}</span>
      </span>
      <div
        className="flex h-7 w-36 shrink-0 items-center justify-center overflow-hidden"
        aria-hidden="true"
      >
        <svg viewBox="0 0 144 28" width={144} height={28} className="block h-7 w-36">
          <defs>
            <linearGradient
              id="qipage-popover-sun-grad"
              x1="0%"
              y1="0%"
              x2="100%"
              y2="0%"
            >
              <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.85" />
              <stop offset="50%" stopColor="#fbbf24" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#fb923c" stopOpacity="0.88" />
            </linearGradient>
          </defs>
          <line
            x1="6"
            y1="20"
            x2="138"
            y2="20"
            stroke="currentColor"
            strokeOpacity="0.16"
            strokeWidth="1"
            strokeDasharray="2.5 2.5"
          />
          <path
            d={fullPath}
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.16"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          {arc.hasValidTimes && activePath && (
            <path
              d={activePath}
              fill="none"
              stroke="url(#qipage-popover-sun-grad)"
              strokeWidth="2"
              strokeLinecap="round"
            />
          )}
          {arc.hasValidTimes && (
            <>
              <circle
                cx={sunX}
                cy={sunY}
                r="5.5"
                fill={arc.isDaytime ? '#fbbf24' : '#94a3b8'}
                fillOpacity="0.28"
              />
              <circle
                cx={sunX}
                cy={sunY}
                r="3"
                fill={arc.isDaytime ? '#f59e0b' : '#cbd5e1'}
                stroke="#ffffff"
                strokeWidth="1.2"
              />
            </>
          )}
        </svg>
      </div>
      <span className="inline-flex items-center gap-1 opacity-75">
        <span>{sunset || '--:--'}</span>
        <HugeiconsIcon icon={SunsetIcon} className="size-3.5 text-orange-400" />
      </span>
    </div>
  );
}

/**
 * 轻量气候速览浮层内容（向后兼容导出，主入口已改为直开单卡 WeatherDialog）
 */
export function WeatherPopoverContent({
  weather,
  onRefresh,
  onSelectCity,
  onOpenFullForecast
}: WeatherPopoverContentProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [selectingCity, setSelectingCity] = useState<string | null>(null);

  const data = weather.data;
  const activeCity = data?.city || weather.customLocation?.city || '';
  const iconDesc = data
    ? getWeatherIconDescriptor(
        data.conditionType,
        data.isDay,
        true,
        data.conditionText
      )
    : null;
  const metrics = data ? buildWeatherMetrics(data) : null;
  const popularChips = useMemo(
    () => getPopularCityChips(activeCity),
    [activeCity]
  );

  const handleRefresh = async () => {
    if (refreshing || weather.loading) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleSelectChip = async (chip: (typeof popularChips)[number]) => {
    if (selectingCity) return;
    setSelectingCity(chip.location.city);
    try {
      await onSelectCity(chip.location);
    } finally {
      setSelectingCity(null);
    }
  };

  const isBusy = refreshing || weather.loading;

  return (
    <div className="flex flex-col gap-3 text-current">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <HugeiconsIcon
              icon={Location01Icon}
              className="size-4 shrink-0 opacity-70"
            />
            <span className="truncate text-[15px] font-semibold tracking-tight">
              {activeCity || (weather.loading ? '定位中…' : '选择城市')}
            </span>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] opacity-55">
            {data?.providerId === 'qweather' ? (
              <span>和风天气</span>
            ) : (
              <a
                href="https://open-meteo.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="underline-offset-2 hover:underline"
              >
                Open-Meteo (CC BY 4.0)
              </a>
            )}
            {data?.updatedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {formatWeatherUpdateTime(data.updatedAt)}
                </span>
              </>
            )}
          </div>
        </div>

        <button
          type="button"
          aria-label="刷新天气数据"
          disabled={isBusy}
          onClick={() => void handleRefresh()}
          data-glass-pick=""
          className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-current/8 transition-colors hover:bg-current/14 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3291FF] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <HugeiconsIcon
            icon={RefreshIcon}
            className={`size-4 ${isBusy ? 'animate-spin' : ''}`}
          />
        </button>
      </div>

      {data?.fallbackNotice && (
        <div className="flex items-start gap-2 rounded-xl bg-amber-500/14 px-2.5 py-2 text-xs leading-snug text-amber-800 dark:text-amber-200">
          <HugeiconsIcon
            icon={Alert02Icon}
            className="mt-0.5 size-3.5 shrink-0"
          />
          <span>{data.fallbackNotice}</span>
        </div>
      )}

      {data && iconDesc && metrics ? (
        <>
          <div className="flex items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-2.5">
              <img
                src={iconDesc.url}
                alt={iconDesc.alt}
                className="size-16 shrink-0 select-none drop-shadow-[0_2px_4px_rgba(15,23,42,0.14)] dark:drop-shadow-none"
                loading="eager"
              />
              <div>
                <div className="text-4xl leading-none font-light tracking-tight tabular-nums">
                  {Math.round(data.temperature)}°
                </div>
                <div className="mt-1 text-xs font-medium opacity-75">
                  {data.conditionText}
                </div>
              </div>
            </div>
            <div className="text-right text-xs opacity-65 tabular-nums">
              <div>最高 {Math.round(data.tempMax)}°</div>
              <div className="mt-0.5">最低 {Math.round(data.tempMin)}°</div>
            </div>
          </div>

          <div className="grid grid-cols-4 divide-x divide-current/10 py-1 text-center">
            <div className="flex flex-col items-center gap-0.5">
              <span className="text-[11px] opacity-55">体感</span>
              <span className="text-xs font-semibold tabular-nums">
                {metrics.apparent}
              </span>
            </div>
            <div className="flex flex-col items-center gap-0.5">
              <span className="text-[11px] opacity-55">湿度</span>
              <span className="text-xs font-semibold tabular-nums">
                {metrics.humidity}
              </span>
            </div>
            <div className="flex flex-col items-center gap-0.5">
              <span className="text-[11px] opacity-55">风速</span>
              <span className="text-xs font-semibold tabular-nums">
                {metrics.wind}
              </span>
            </div>
            <div className="flex flex-col items-center gap-0.5">
              <span className="text-[11px] opacity-55">降水</span>
              <span className="text-xs font-semibold tabular-nums">
                {metrics.precipitation}
              </span>
            </div>
          </div>

          <CompactHorizonSunTrack sunrise={data.sunrise} sunset={data.sunset} />
        </>
      ) : (
        <div className="flex flex-col items-center justify-center gap-2 py-6 text-center text-xs opacity-70">
          {weather.loading ? (
            <span>正在获取实时天气…</span>
          ) : (
            <span>{weather.error || '暂无天气数据'}</span>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {popularChips.slice(0, 6).map(chip => (
          <button
            key={`${chip.location.city}-${chip.location.lat}`}
            type="button"
            disabled={Boolean(selectingCity)}
            onClick={() => void handleSelectChip(chip)}
            data-glass-pick=""
            className={`cursor-pointer rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
              chip.active
                ? 'bg-neutral-900 text-white group-data-[glass-tone=dark]/glass:bg-white group-data-[glass-tone=dark]/glass:text-neutral-900'
                : 'bg-current/8 hover:bg-current/15'
            }`}
          >
            {chip.location.city}
          </button>
        ))}
      </div>

      <GlassPopoverClose
        variant="quiet"
        onClick={onOpenFullForecast}
        className="w-full justify-between px-4 text-[13px]"
      >
        <span>查看 7 日趋势与城市搜索</span>
        <HugeiconsIcon icon={ArrowRight01Icon} />
      </GlassPopoverClose>
    </div>
  );
}

export interface WeatherPopoverProps extends WeatherPopoverContentProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger: ReactNode;
  triggerClassName?: string;
  triggerAriaLabel?: string;
}

export function WeatherPopover({
  open,
  onOpenChange,
  trigger,
  triggerClassName = '',
  triggerAriaLabel = '查看天气速览',
  ...contentProps
}: WeatherPopoverProps) {
  return (
    <GlassPopover open={open} onOpenChange={onOpenChange} from="top">
      <GlassPopoverTrigger
        aria-label={triggerAriaLabel}
        className={triggerClassName}
      >
        {trigger}
      </GlassPopoverTrigger>
      <GlassPopoverContent
        over="edge"
        side="bottom"
        align="start"
        className="w-[344px] max-w-[calc(100vw-1.5rem)] p-4"
      >
        <WeatherPopoverContent {...contentProps} />
      </GlassPopoverContent>
    </GlassPopover>
  );
}

export default WeatherPopover;
