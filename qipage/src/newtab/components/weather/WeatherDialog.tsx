import { useEffect, useMemo, useRef, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Alert02Icon,
  Cancel01Icon,
  Location01Icon,
  Navigation03Icon,
  RefreshIcon,
  Search01Icon,
  SunriseIcon,
  SunsetIcon
} from '@hugeicons/core-free-icons';
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogTitle
} from '@/components/liquid-glass/glass-dialog';
import { GlassInput } from '@/components/liquid-glass/glass-input';
import {
  buildForecastBarRows,
  buildWeatherMetrics,
  computeSunArcProgress,
  getRecentCities,
  getRecentCityChips,
  getWeatherIconDescriptor,
  removeRecentCity,
  searchLocalCities,
  searchWeatherCities,
  type LocationResult
} from '../../lib/weather-helpers';
import type { WeatherDialogProps } from '../../types-ui';

/**
 * 严格约束在 viewBox 安全内边距内的扁平柔和琥珀金余弦地平线日轨曲线
 * 容器固定 h-7 w-36 overflow-hidden，曲线严格限定在 y∈[8, 20]，绝不越界 1px。
 */
function HorizonSunTrack({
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

  // 采样 32 段扁平余弦曲线：x ∈ [10, 134], y = 20 - 12 * sin(π * t) ∈ [8, 20]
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
    <div
      className="flex h-7 w-36 shrink-0 items-center justify-center overflow-hidden"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 144 28"
        width={144}
        height={28}
        className="block h-7 w-36"
      >
        <defs>
          <linearGradient
            id="qipage-horizon-sun-grad"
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

        {/* 地平虚线 */}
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

        {/* 完整日轨底线 */}
        <path
          d={fullPath}
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.16"
          strokeWidth="1.5"
          strokeLinecap="round"
        />

        {/* 已走过的琥珀金日轨 */}
        {arc.hasValidTimes && activePath && (
          <path
            d={activePath}
            fill="none"
            stroke="url(#qipage-horizon-sun-grad)"
            strokeWidth="2"
            strokeLinecap="round"
          />
        )}

        {/* 当前太阳暖金光点（半径 + 光晕严格限制在安全区内） */}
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
  );
}

/**
 * 场景 5：Apple Weather 级 440px 单卡精修气象台（WeatherDialog）
 *
 * - 顶栏：城市名 + 小定位/刷新按钮 | 按需折叠城市搜索 🔍 + 低调数据源 + ✕ 关闭；
 * - 主视觉：无框舒展大图标 + 56px 纤细温度 + 一行 4 栏无框极简指标；
 * - 7 日预报：柔和渐变温度胶囊条 + 今日白点；
 * - 底栏：同行日出 / 扁平安全区余弦日轨 / 日落，零越界、零突兀大按钮。
 */
export function WeatherDialog({
  open,
  onOpenChange,
  weather,
  onRefresh,
  onSelectCity,
  onRelocate,
  onNotify
}: WeatherDialogProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [remoteResults, setRemoteResults] = useState<LocationResult[] | null>(null);
  const [searchNotice, setSearchNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [relocating, setRelocating] = useState(false);
  const [selectingCity, setSelectingCity] = useState<string | null>(null);
  const [recentCities, setRecentCities] = useState<LocationResult[]>(() =>
    getRecentCities()
  );
  const searchSeqRef = useRef(0);

  // 打开弹窗或天气城市变化时同步已保存/使用过的城市列表；未选城时自动展开搜索栏方便选择
  useEffect(() => {
    if (open) {
      setRecentCities(getRecentCities());
      if (!weather.data && !weather.customLocation) {
        setSearchOpen(true);
      }
    } else {
      searchSeqRef.current += 1;
      setSearchOpen(false);
      setQuery('');
      setRemoteResults(null);
      setSearchNotice(null);
      setSearching(false);
    }
  }, [open, weather.data, weather.customLocation]);

  // 输入时仅同步过滤本地内置城市库，绝不自动发起外部网络请求
  const localMatches = useMemo(() => searchLocalCities(query), [query]);
  const displayResults = remoteResults ?? localMatches;

  const handleQueryChange = (next: string) => {
    searchSeqRef.current += 1;
    setQuery(next);
    setRemoteResults(null);
    setSearchNotice(null);
    setSearching(false);
  };

  // 仅在用户按回车或点击搜索按钮时调用 Open-Meteo Geocoding API 搜索全球城市
  const handleExplicitRemoteSearch = async () => {
    const trimmed = query.trim();
    if (!trimmed || searching) return;
    const seq = ++searchSeqRef.current;
    setSearching(true);
    setSearchNotice(null);
    const outcome = await searchWeatherCities(trimmed);
    if (seq !== searchSeqRef.current) return;
    setSearching(false);
    if (!outcome.ok) {
      setRemoteResults([]);
      setSearchNotice(outcome.error);
      return;
    }
    setRemoteResults(outcome.results);
    setSearchNotice(outcome.emptyMessage ?? null);
  };

  const data = weather.data;
  const activeCity = data?.city || weather.customLocation?.city || '选择城市';
  const isQWeather = data?.providerId === 'qweather';
  const iconDesc = data
    ? getWeatherIconDescriptor(
        data.conditionType,
        data.isDay,
        true,
        data.conditionText
      )
    : null;
  const metrics = data ? buildWeatherMetrics(data) : null;
  const forecastRows = useMemo(
    () => (data ? buildForecastBarRows(data) : []),
    [data]
  );
  const recentChips = useMemo(
    () =>
      getRecentCityChips(
        data?.city || weather.customLocation?.city || '',
        recentCities
      ),
    [data?.city, weather.customLocation?.city, recentCities]
  );

  const handleSelectLocation = async (location: LocationResult) => {
    if (selectingCity) return;
    setSelectingCity(location.city);
    try {
      await onSelectCity(location);
      setRecentCities(getRecentCities());
      setQuery('');
      setRemoteResults(null);
      setSearchNotice(null);
      setSearchOpen(false);
      onNotify(`天气城市已切换为 ${location.city}`, {
        variant: 'success',
        gather: false
      });
    } catch {
      onNotify('切换城市失败，请稍后重试', {
        variant: 'error',
        gather: false
      });
    } finally {
      setSelectingCity(null);
    }
  };

  const handleRemoveRecentCity = (cityName: string) => {
    setRecentCities(removeRecentCity(cityName));
  };

  const handleRefresh = async () => {
    if (refreshing || weather.loading) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleRelocate = async () => {
    if (relocating) return;
    setRelocating(true);
    try {
      const located = await onRelocate();
      if (!located) return;
      setRecentCities(getRecentCities());
      handleQueryChange('');
      setSearchOpen(false);
      onNotify(
        located?.city ? `已定位至 ${located.city}` : '已重新定位当前位置',
        {
          variant: 'success',
          gather: false
        }
      );
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : '重新定位失败，请检查系统定位权限或手动搜索城市';
      onNotify(message, {
        variant: 'error',
        gather: false
      });
    } finally {
      setRelocating(false);
    }
  };

  const isBusy = refreshing || weather.loading;

  return (
    <GlassDialog open={open} onOpenChange={onOpenChange}>
      <GlassDialogContent className="w-[min(440px,calc(100vw-2rem))] max-h-[calc(100dvh-2.5rem)] gap-3 px-5 pt-4 pb-4">
        {/* 顶栏：📍 城市名 + 小定位/刷新 | 🔍 折叠搜索 + 低调数据源 + ✕ 关闭 */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1">
            <GlassDialogTitle className="sr-only">
              天气详情与城市管理
            </GlassDialogTitle>
            <button
              type="button"
              onClick={() => setSearchOpen(prev => !prev)}
              aria-expanded={searchOpen}
              aria-label={`当前城市 ${activeCity}，点击切换城市`}
              className="inline-flex min-w-0 cursor-pointer items-center gap-1.5 rounded-full py-1 pr-2 pl-1 text-[15px] font-semibold tracking-tight transition-colors hover:bg-current/8 focus-visible:outline-2 focus-visible:outline-[#3291FF]"
            >
              <HugeiconsIcon
                icon={Location01Icon}
                className="size-4 shrink-0 opacity-70"
              />
              <span className="truncate">{activeCity}</span>
            </button>

            <button
              type="button"
              aria-label="重新定位当前位置"
              title="重新定位"
              disabled={relocating}
              onClick={() => void handleRelocate()}
              data-glass-pick=""
              className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full opacity-65 transition-colors hover:bg-current/10 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-[#3291FF] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <HugeiconsIcon
                icon={Navigation03Icon}
                className={`size-3.5 ${relocating ? 'animate-spin' : ''}`}
              />
            </button>

            <button
              type="button"
              aria-label="刷新天气数据"
              title="刷新天气"
              disabled={isBusy || !weather.customLocation}
              onClick={() => void handleRefresh()}
              data-glass-pick=""
              className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full opacity-65 transition-colors hover:bg-current/10 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-[#3291FF] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <HugeiconsIcon
                icon={RefreshIcon}
                className={`size-3.5 ${isBusy ? 'animate-spin' : ''}`}
              />
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isQWeather ? (
              <span className="text-[11px] font-normal opacity-55">和风天气</span>
            ) : (
              <a
                href="https://open-meteo.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-normal opacity-55 underline-offset-2 transition-opacity hover:underline hover:opacity-85"
              >
                Open-Meteo (CC BY 4.0)
              </a>
            )}

            <button
              type="button"
              aria-label={searchOpen ? '收起城市搜索' : '搜索并切换城市'}
              aria-expanded={searchOpen}
              title="切换城市"
              onClick={() => setSearchOpen(prev => !prev)}
              data-glass-pick=""
              className={`inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-[#3291FF] ${
                searchOpen
                  ? 'bg-current/14 opacity-100'
                  : 'opacity-70 hover:bg-current/10 hover:opacity-100'
              }`}
            >
              <HugeiconsIcon icon={Search01Icon} className="size-3.5" />
            </button>

            <GlassDialogClose
              variant="quiet"
              aria-label="关闭天气窗口"
              className="!h-7 !w-7 !px-0 !rounded-full bg-current/8 hover:bg-current/14"
            >
              <HugeiconsIcon icon={Cancel01Icon} className="size-3.5" />
            </GlassDialogClose>
          </div>
        </div>

        {/* 按需折叠的城市搜索与快捷城市条（默认收起，不常驻占用视觉空间） */}
        {searchOpen && (
          <div className="flex flex-col gap-2 border-b border-current/10 pb-3">
            <div className="flex items-center gap-1.5">
              <GlassInput
                size="sm"
                autoFocus
                value={query}
                onValueChange={handleQueryChange}
                placeholder="输入城市筛选本地库，回车搜索全球城市…"
                aria-label="搜索天气城市"
                clearLabel="清除城市搜索"
                start={<HugeiconsIcon icon={Search01Icon} />}
                className="min-w-0 flex-1"
                onKeyDown={event => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.keyCode !== 229) {
                    event.preventDefault();
                    void handleExplicitRemoteSearch();
                  }
                }}
              />
              <button
                type="button"
                disabled={!query.trim() || searching}
                onClick={() => void handleExplicitRemoteSearch()}
                data-weather-city-search-btn=""
                className="inline-flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-current/10 px-3 text-xs font-medium transition-colors hover:bg-current/16 focus-visible:outline-2 focus-visible:outline-[#3291FF] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {searching ? '搜索中' : '搜索'}
              </button>
            </div>

            {query.trim() !== '' ? (
              <div className="max-h-36 overflow-y-auto rounded-2xl bg-current/[0.05] p-1 qipage-scrollbar">
                {searching ? (
                  <div className="px-3 py-2 text-xs opacity-60">
                    正在通过 Open-Meteo 检索全球城市…
                  </div>
                ) : displayResults.length > 0 ? (
                  <ul
                    className="flex flex-col gap-0.5"
                    role="listbox"
                    aria-label="城市搜索结果"
                  >
                    {displayResults.map(loc => {
                      const pending = selectingCity === loc.city;
                      return (
                        <li key={`${loc.city}-${loc.lat}-${loc.lon}`}>
                          <button
                            type="button"
                            disabled={Boolean(selectingCity)}
                            onClick={() => void handleSelectLocation(loc)}
                            data-glass-pick=""
                            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-current/10 focus-visible:outline-2 focus-visible:outline-[#3291FF] disabled:opacity-50"
                          >
                            <span className="inline-flex min-w-0 items-center gap-1.5">
                              <HugeiconsIcon
                                icon={Location01Icon}
                                className="size-3.5 shrink-0 opacity-55"
                              />
                              <span className="truncate font-medium">
                                {loc.city}
                              </span>
                            </span>
                            <span className="shrink-0 text-[11px] opacity-50 tabular-nums">
                              {pending
                                ? '切换中…'
                                : `${loc.lat.toFixed(1)}, ${loc.lon.toFixed(1)}`}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="px-3 py-2 text-xs opacity-60">
                    {searchNotice || '本地未匹配，按回车或点击「搜索」查询全球城市'}
                  </div>
                )}
                {!searching && remoteResults === null && displayResults.length > 0 && (
                  <div className="border-t border-current/8 px-2.5 pt-1.5 pb-1 text-[11px] opacity-55">
                    按回车或点击「搜索」可通过 Open-Meteo 查询更多全球城市
                  </div>
                )}
              </div>
            ) : recentChips.length > 0 ? (
              <div
                className="flex flex-wrap items-center gap-1.5"
                aria-label="已保存或使用过的城市"
              >
                {recentChips.map(chip => (
                  <div
                    key={`${chip.location.city}-${chip.location.lat}`}
                    className={`group/city inline-flex items-center rounded-full text-xs font-medium transition-colors ${
                      chip.active
                        ? 'bg-neutral-900 text-white group-data-[glass-tone=dark]/glass:bg-white group-data-[glass-tone=dark]/glass:text-neutral-900'
                        : 'bg-current/8 hover:bg-current/15'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={Boolean(selectingCity)}
                      onClick={() => void handleSelectLocation(chip.location)}
                      data-glass-pick=""
                      className="cursor-pointer py-1 pr-1.5 pl-2.5 focus-visible:outline-2 focus-visible:outline-[#3291FF] disabled:opacity-50"
                    >
                      {chip.location.city}
                    </button>
                    <button
                      type="button"
                      aria-label={`移除常用城市 ${chip.location.city}`}
                      title="移除"
                      onClick={e => {
                        e.stopPropagation();
                        handleRemoveRecentCity(chip.location.city);
                      }}
                      className="mr-1 inline-flex size-4 cursor-pointer items-center justify-center rounded-full opacity-45 transition-opacity hover:bg-current/15 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#3291FF]"
                    >
                      <HugeiconsIcon icon={Cancel01Icon} className="size-2.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        )}

        {/* 降级提醒横幅（若有） */}
        {data?.fallbackNotice && (
          <div className="flex items-start gap-2 rounded-2xl bg-amber-500/12 px-3 py-2 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
            <HugeiconsIcon
              icon={Alert02Icon}
              className="mt-0.5 size-3.5 shrink-0"
            />
            <span>{data.fallbackNotice}</span>
          </div>
        )}

        {/* 独立滚动主体（无粗边框、无嵌套灰盒，纯粹 Apple Weather 呼吸层次） */}
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5 qipage-scrollbar">
          {data && iconDesc && metrics ? (
            <>
              {/* 今日主视觉：开放式大动态天气图标 + 56px 纤细实时温度 */}
              <div className="flex items-center justify-center gap-3.5 py-1.5">
                <img
                  src={iconDesc.url}
                  alt={iconDesc.alt}
                  className="-my-2 size-[92px] shrink-0 select-none drop-shadow-[0_3px_10px_rgba(15,23,42,0.15)] dark:drop-shadow-none"
                />
                <div className="flex flex-col">
                  <div className="text-[56px] leading-none font-light tracking-tight tabular-nums">
                    {Math.round(data.temperature)}°
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5 text-[13px] opacity-70 tabular-nums">
                    <span className="font-medium opacity-95">
                      {data.conditionText}
                    </span>
                    <span aria-hidden="true" className="opacity-40">
                      ·
                    </span>
                    <span>最高 {Math.round(data.tempMax)}°</span>
                    <span>最低 {Math.round(data.tempMin)}°</span>
                  </div>
                </div>
              </div>

              {/* 同一行 4 栏极简无框指标（1px 极淡竖分割线，告别四个灰底小方盒） */}
              <div className="grid grid-cols-4 divide-x divide-current/10 py-1.5 text-center">
                <div className="flex flex-col items-center gap-0.5 px-1">
                  <span className="text-[11px] opacity-55">体感</span>
                  <span className="text-[13px] font-semibold tabular-nums">
                    {metrics.apparent}
                  </span>
                </div>
                <div className="flex flex-col items-center gap-0.5 px-1">
                  <span className="text-[11px] opacity-55">湿度</span>
                  <span className="text-[13px] font-semibold tabular-nums">
                    {metrics.humidity}
                  </span>
                </div>
                <div className="flex flex-col items-center gap-0.5 px-1">
                  <span className="text-[11px] opacity-55">风速</span>
                  <span className="text-[13px] font-semibold tabular-nums">
                    {metrics.wind}
                  </span>
                </div>
                <div className="flex flex-col items-center gap-0.5 px-1">
                  <span className="text-[11px] opacity-55">降水</span>
                  <span className="text-[13px] font-semibold tabular-nums">
                    {metrics.precipitation}
                  </span>
                </div>
              </div>

              {/* 7 日柔和渐变温度胶囊条 */}
              {forecastRows.length > 0 && (
                <div className="flex flex-col divide-y divide-current/8 border-t border-current/10 pt-1">
                  {forecastRows.map(row => (
                    <div
                      key={row.date}
                      className="grid grid-cols-[48px_36px_32px_minmax(0,1fr)_32px] items-center gap-2 py-2 text-[13px]"
                    >
                      <span
                        className={`truncate ${
                          row.isToday
                            ? 'font-semibold'
                            : 'font-medium opacity-75'
                        }`}
                      >
                        {row.dayLabel}
                      </span>

                      <div className="flex items-center justify-center gap-0.5">
                        <img
                          src={row.iconUrl}
                          alt={row.conditionText}
                          className="size-6 shrink-0 select-none drop-shadow-[0_1px_3px_rgba(15,23,42,0.16)] dark:drop-shadow-none"
                          loading="lazy"
                        />
                        {row.rainProb >= 15 && (
                          <span className="text-[10px] font-medium text-sky-500 tabular-nums dark:text-sky-400">
                            {row.rainProb}%
                          </span>
                        )}
                      </div>

                      <span className="text-right text-xs font-medium opacity-55 tabular-nums">
                        {Math.round(row.tempMin)}°
                      </span>

                      <div className="relative h-[5px] w-full rounded-full bg-current/12">
                        <div
                          className="absolute inset-y-0 rounded-full"
                          style={{
                            left: `${row.startPercent}%`,
                            right: `${row.rightPercent}%`,
                            background: row.gradientCss
                          }}
                        >
                          {row.todayIndicatorPercent !== null && (
                            <span
                              aria-label="当前气温位置"
                              className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-neutral-900/35 bg-white shadow-xs"
                              style={{
                                left: `${row.todayIndicatorPercent}%`
                              }}
                            />
                          )}
                        </div>
                      </div>

                      <span className="text-right text-xs font-semibold tabular-nums">
                        {Math.round(row.tempMax)}°
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 py-8 text-center text-sm">
              {weather.loading ? (
                <span className="opacity-70">正在加载天气数据…</span>
              ) : weather.error ? (
                <span className="opacity-75">{weather.error}</span>
              ) : (
                <>
                  <span className="opacity-70">
                    请选择城市或点击定位查看实时天气与 7 日预报
                  </span>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSearchOpen(true)}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-current/10 px-3.5 py-1.5 text-xs font-medium transition-colors hover:bg-current/16 focus-visible:outline-2 focus-visible:outline-[#3291FF]"
                    >
                      <HugeiconsIcon icon={Search01Icon} className="size-3.5" />
                      <span>选择城市</span>
                    </button>
                    <button
                      type="button"
                      disabled={relocating}
                      onClick={() => void handleRelocate()}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-current/10 px-3.5 py-1.5 text-xs font-medium transition-colors hover:bg-current/16 focus-visible:outline-2 focus-visible:outline-[#3291FF] disabled:opacity-45"
                    >
                      <HugeiconsIcon
                        icon={Navigation03Icon}
                        className={`size-3.5 ${relocating ? 'animate-spin' : ''}`}
                      />
                      <span>{relocating ? '定位中…' : '使用当前位置'}</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* 底栏：同行日出 / 严格内嵌不越界的扁平余弦日轨 / 日落 */}
        <div className="flex items-center justify-between gap-2 border-t border-current/10 pt-2.5 text-xs tabular-nums">
          <span className="inline-flex items-center gap-1.5 opacity-75">
            <HugeiconsIcon
              icon={SunriseIcon}
              className="size-3.5 text-amber-500"
            />
            <span>日出 {data?.sunrise || '--:--'}</span>
          </span>

          <HorizonSunTrack
            sunrise={data?.sunrise || ''}
            sunset={data?.sunset || ''}
          />

          <span className="inline-flex items-center gap-1.5 opacity-75">
            <span>日落 {data?.sunset || '--:--'}</span>
            <HugeiconsIcon
              icon={SunsetIcon}
              className="size-3.5 text-orange-400"
            />
          </span>
        </div>
      </GlassDialogContent>
    </GlassDialog>
  );
}

export default WeatherDialog;
