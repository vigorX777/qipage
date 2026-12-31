import type { UserConfig, WeatherProviderType } from '../../types';
import {
  calculateBarRangePercents,
  calculateCurrentTempIndicator,
  clearCustomLocation,
  clearWeatherCache,
  createGradientString,
  detectLocation,
  fetchWeather,
  getCachedWeather,
  getRecentCities,
  getSavedLocation,
  KNOWN_CITIES,
  POPULAR_CITIES,
  recordRecentCity,
  removeRecentCity,
  saveCustomLocation,
  searchCityLocation,
  searchLocalCities,
  testWeatherProvider,
  type DailyForecastItem,
  type LocationResult,
  type WeatherConditionType,
  type WeatherData
} from '../../utils/weather';
import { getBasmiliusIconUrl, resolveBasmiliusIconName } from '../../utils/weather-icons';

// ============================================================================
// 基础类型与常用城市预设
// ============================================================================

export type WeatherConfigSlice = Pick<
  UserConfig,
  'weatherEnabled' | 'weatherProvider' | 'qweatherApiKey' | 'qweatherApiHost'
>;

export type WeatherGlowTheme = 'sunny' | 'night' | 'rain' | 'snow' | 'cloudy';

export const WEATHER_PROVIDER_NAMES: Record<WeatherProviderType, string> = {
  'open-meteo': 'Open-Meteo',
  qweather: '和风天气'
};

export {
  KNOWN_CITIES,
  POPULAR_CITIES,
  getCachedWeather,
  clearWeatherCache,
  getRecentCities,
  recordRecentCity,
  removeRecentCity,
  getSavedLocation,
  saveCustomLocation,
  clearCustomLocation,
  searchLocalCities,
  type LocationResult,
  type WeatherData,
  type DailyForecastItem,
  type WeatherConditionType
};

export interface PopularCityChip {
  location: LocationResult;
  active: boolean;
}

/**
 * 生成用户已保存/使用过的城市快捷列表并按当前城市名计算激活态（不混入默认预设城市）。
 */
export function getRecentCityChips(
  activeCity: string,
  cities: LocationResult[] = getRecentCities()
): PopularCityChip[] {
  const normalized = activeCity.trim();
  return cities.map(location => ({
    location,
    active:
      Boolean(normalized) &&
      (normalized === location.city ||
        normalized.includes(location.city) ||
        location.city.includes(normalized))
  }));
}

/**
 * 保留兼容导出：旧辅助函数现统一返回用户已用城市列表。
 */
export function getPopularCityChips(activeCity: string): PopularCityChip[] {
  return getRecentCityChips(activeCity);
}

// ============================================================================
// 时钟快照、天气视觉主题与日出日落弧线进度
// ============================================================================

export interface ClockSnapshot {
  hours: string;
  minutes: string;
  /** 4 位独立数字，用于翻滚数字时钟逐位过渡 */
  digits: [string, string, string, string];
  timeText: string;
  dateText: string;
  /** 渲染防抖键：`HH:MM|M月D日 周X` */
  key: string;
}

const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

export function getClockSnapshot(now = new Date()): ClockSnapshot {
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  const timeText = `${hours}:${minutes}`;
  const dateText = `${now.getMonth() + 1}月${now.getDate()}日 ${WEEKDAY_NAMES[now.getDay()]}`;
  return {
    hours,
    minutes,
    digits: [hours[0], hours[1], minutes[0], minutes[1]],
    timeText,
    dateText,
    key: `${timeText}|${dateText}`
  };
}

export function formatWeatherUpdateTime(updatedAt: number): string {
  const date = new Date(updatedAt);
  if (Number.isNaN(date.getTime())) return '刚刚更新';
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes} 更新`;
}

/**
 * 推导天气视觉辉光/色温主题，供顶栏微卡与完整气象台焦点卡使用。
 */
export function getWeatherGlowTheme(
  conditionType: WeatherConditionType,
  isDay: boolean
): WeatherGlowTheme {
  if (!isDay || conditionType === 'clear-night') return 'night';
  if (conditionType === 'clear') return 'sunny';
  if (conditionType === 'rain' || conditionType === 'thunderstorm') return 'rain';
  if (conditionType === 'snow') return 'snow';
  return 'cloudy';
}

export interface WeatherIconDescriptor {
  iconName: string;
  url: string;
  alt: string;
  glowTheme: WeatherGlowTheme;
}

export function getWeatherIconDescriptor(
  conditionType: WeatherConditionType,
  isDay: boolean,
  animated = true,
  alt = ''
): WeatherIconDescriptor {
  return {
    iconName: resolveBasmiliusIconName(conditionType, isDay),
    url: getBasmiliusIconUrl(conditionType, isDay, animated),
    alt: alt || conditionType,
    glowTheme: getWeatherGlowTheme(conditionType, isDay)
  };
}

export interface SunArcProgress {
  hasValidTimes: boolean;
  isDaytime: boolean;
  /** 0 ~ 100 的百分比，表示当前时刻位于日出至日落弧线上的位置 */
  percent: number;
  sunrise: string;
  sunset: string;
}

function parseClockMinutes(hhmm: string): number | null {
  const match = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

/**
 * 计算日出日落弧线进度（0~100%），供气候速览浮层绘制暖金弧线。
 */
export function computeSunArcProgress(
  sunrise: string,
  sunset: string,
  now = new Date()
): SunArcProgress {
  const riseMin = parseClockMinutes(sunrise);
  const setMin = parseClockMinutes(sunset);
  if (riseMin === null || setMin === null || setMin <= riseMin) {
    return { hasValidTimes: false, isDaytime: false, percent: 0, sunrise, sunset };
  }
  const currentMin = now.getHours() * 60 + now.getMinutes();
  const rawPercent = ((currentMin - riseMin) / (setMin - riseMin)) * 100;
  const percent = Math.max(0, Math.min(100, Math.round(rawPercent * 10) / 10));
  return {
    hasValidTimes: true,
    isDaytime: currentMin >= riseMin && currentMin <= setMin,
    percent,
    sunrise,
    sunset
  };
}

// ============================================================================
// 数据源状态标签与 7 日温度条百分比计算
// ============================================================================

export type WeatherProviderStatusCode = '已关闭' | '暂用 Open-Meteo' | '待配置' | '已配置';

export interface WeatherProviderStatusInfo {
  cityLabel: string;
  configuredProvider: WeatherProviderType;
  configuredName: string;
  activeProviderName: string;
  statusLabel: WeatherProviderStatusCode;
  /** 如 `和风天气 · 已配置`、`和风天气 · 暂用 Open-Meteo`、`Open-Meteo · 已关闭` */
  summaryTag: string;
  fallbackNotice: string | null;
  isFallback: boolean;
}

/**
 * 计算天气数据源状态标签与降级横幅状态（100% 对齐原 `syncWeatherStatus` 与 `renderWeatherDialog`）。
 */
export function getWeatherProviderStatus(
  config: WeatherConfigSlice,
  weatherData: WeatherData | null
): WeatherProviderStatusInfo {
  const configuredProvider: WeatherProviderType =
    config.weatherProvider === 'qweather' ? 'qweather' : 'open-meteo';
  const configuredName = WEATHER_PROVIDER_NAMES[configuredProvider];
  const savedLocation = getSavedLocation();
  const cityLabel = savedLocation?.city || weatherData?.city || '未选择城市';
  const fallbackNotice = weatherData?.fallbackNotice?.trim() || null;

  let statusLabel: WeatherProviderStatusCode;
  if (config.weatherEnabled === false) {
    statusLabel = '已关闭';
  } else if (fallbackNotice) {
    statusLabel = '暂用 Open-Meteo';
  } else if (
    configuredProvider === 'qweather' &&
    (!config.qweatherApiKey?.trim() || !config.qweatherApiHost?.trim())
  ) {
    statusLabel = '待配置';
  } else {
    statusLabel = '已配置';
  }

  return {
    cityLabel,
    configuredProvider,
    configuredName,
    activeProviderName: weatherData?.providerName || configuredName,
    statusLabel,
    summaryTag: `${configuredName} · ${statusLabel}`,
    fallbackNotice,
    isFallback: Boolean(fallbackNotice)
  };
}

export interface WeatherMetricsView {
  apparent: string;
  humidity: string;
  wind: string;
  precipitation: string;
  pressure: string;
  uvIndex: string;
  sunrise: string;
  sunset: string;
}

export function buildWeatherMetrics(data: WeatherData): WeatherMetricsView {
  return {
    apparent: `${data.apparentTemperature}°C`,
    humidity: `${data.humidity}%`,
    wind: `${data.windSpeed} km/h`,
    precipitation: `${data.precipitationProb}%`,
    pressure: `${data.pressure} hPa`,
    uvIndex: `${data.uvIndex}`,
    sunrise: data.sunrise,
    sunset: data.sunset
  };
}

export interface ForecastBarRow {
  date: string;
  isToday: boolean;
  dayLabel: string;
  dateSuffix: string;
  conditionText: string;
  conditionType: WeatherConditionType;
  iconUrl: string;
  tempMin: number;
  tempMax: number;
  rainProb: number;
  /** 温度条左起百分比 (0..100) */
  startPercent: number;
  /** 温度条右端位置百分比 (0..100) */
  endPercent: number;
  /** 温度条距右侧偏移百分比 (`Math.max(0, 100 - endPercent)`) */
  rightPercent: number;
  /** CSS `linear-gradient(to right, ...)` 渐变字符串 */
  gradientCss: string;
  /** 今日当前气温圆点在今日温度条内的百分比位置 (0..100)，非今日为 null */
  todayIndicatorPercent: number | null;
}

/**
 * 计算 7 日预报的 iOS 风格渐变温度条百分比定位与今日当前温度圆点位置。
 * 完整保留原 `index.ts`：全局最值包含当日实时温度 `data.temperature`。
 */
export function buildForecastBarRows(data: WeatherData): ForecastBarRow[] {
  if (!data.daily.length) return [];

  const allMins = data.daily.map(d => d.tempMin);
  const allMaxs = data.daily.map(d => d.tempMax);
  if (typeof data.temperature === 'number' && Number.isFinite(data.temperature)) {
    allMins.push(data.temperature);
    allMaxs.push(data.temperature);
  }
  const globalMin = Math.min(...allMins);
  const globalMax = Math.max(...allMaxs);

  return data.daily.map((item, idx) => {
    const isToday = idx === 0;
    const [rawDay, rawDateSuffix] = item.date.split(' · ');
    const dayLabel = isToday ? '今天' : rawDay || item.date;
    const { startPercent, endPercent } = calculateBarRangePercents(
      globalMin,
      globalMax,
      item.tempMin,
      item.tempMax
    );
    const rightPercent = Math.max(0, Math.round((100 - endPercent) * 10) / 10);
    const gradientCss = `linear-gradient(to right, ${createGradientString(item.tempMin, item.tempMax)})`;
    const indicator = isToday
      ? calculateCurrentTempIndicator(item.tempMin, item.tempMax, data.temperature)
      : null;

    return {
      date: item.date,
      isToday,
      dayLabel,
      dateSuffix: rawDateSuffix ?? '',
      conditionText: item.conditionText,
      conditionType: item.conditionType,
      iconUrl: getBasmiliusIconUrl(item.conditionType, true, false),
      tempMin: item.tempMin,
      tempMax: item.tempMax,
      rainProb: item.rainProb,
      startPercent,
      endPercent,
      rightPercent,
      gradientCss,
      todayIndicatorPercent: indicator ? indicator.indicatorPosition : null
    };
  });
}

// ============================================================================
// 天气加载、切换城市、重新定位、城市搜索与和风天气连接测试
// ============================================================================

export type LoadWeatherOutcome =
  | { status: 'disabled'; data: null; fromCache: false; fallbackNotice: null }
  | { status: 'unconfigured'; data: null; fromCache: false; fallbackNotice: null }
  | { status: 'ok'; data: WeatherData; fromCache: boolean; fallbackNotice: string | null }
  | { status: 'error'; data: null; fromCache: false; fallbackNotice: null; error: string };

/**
 * 加载当前天气：
 * - 天气功能关闭时直接返回 `disabled`；
 * - 非强制刷新时优先命中匹配当前数据源的 30 分钟本地缓存；
 * - 仅在用户已有已选城市时拉取最新天气；无已选城市且无缓存时返回 `unconfigured`，绝不静默定位。
 */
export async function loadCurrentWeather(
  config: WeatherConfigSlice,
  options?: { forceRefresh?: boolean }
): Promise<LoadWeatherOutcome> {
  if (config.weatherEnabled === false) {
    return { status: 'disabled', data: null, fromCache: false, fallbackNotice: null };
  }

  const provider: WeatherProviderType = config.weatherProvider || 'open-meteo';
  const location = getSavedLocation();
  if (!options?.forceRefresh) {
    const cached = getCachedWeather(provider);
    if (cached && (!location || (location.lat === cached.lat && location.lon === cached.lon && location.city === cached.city))) {
      return {
        status: 'ok',
        data: cached,
        fromCache: true,
        fallbackNotice: cached.fallbackNotice?.trim() || null
      };
    }
  }

  if (!location) {
    return { status: 'unconfigured', data: null, fromCache: false, fallbackNotice: null };
  }

  try {
    const data = await fetchWeather(location.lat, location.lon, location.city, {
      provider: config.weatherProvider,
      qweatherApiKey: config.qweatherApiKey,
      qweatherApiHost: config.qweatherApiHost
    });
    return {
      status: 'ok',
      data,
      fromCache: false,
      fallbackNotice: data.fallbackNotice?.trim() || null
    };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      fromCache: false,
      fallbackNotice: null,
      error: err instanceof Error ? err.message : String(err) || '天气获取失败'
    };
  }
}

/**
 * 切换为指定城市（持久化至本机并清缓存，随后强制拉取最新天气）。
 */
export async function selectWeatherCity(
  location: LocationResult,
  config: WeatherConfigSlice
): Promise<LoadWeatherOutcome> {
  saveCustomLocation(location);
  return loadCurrentWeather(config, { forceRefresh: true });
}

/**
 * 仅由用户点击触发：实时探测设备当前位置，成功后持久化坐标并刷新天气，失败不清除已有城市。
 */
export async function relocateWeather(
  config: WeatherConfigSlice,
  isCurrent: () => boolean = () => true
): Promise<LoadWeatherOutcome | null> {
  if (config.weatherEnabled === false) {
    return { status: 'disabled', data: null, fromCache: false, fallbackNotice: null };
  }
  const weatherOptions = {
    provider: config.weatherProvider,
    qweatherApiKey: config.qweatherApiKey,
    qweatherApiHost: config.qweatherApiHost
  };
  try {
    const location = await detectLocation({
      forceLive: true,
      strict: true,
      weatherOptions
    });
    if (!location) {
      return { status: 'error', data: null, fromCache: false, fallbackNotice: null, error: '无法获取当前位置' };
    }
    if (!isCurrent()) return null;
    return selectWeatherCity(location, config);
  } catch (err) {
    return {
      status: 'error',
      data: null,
      fromCache: false,
      fallbackNotice: null,
      error: err instanceof Error ? err.message : String(err) || '重新定位失败'
    };
  }
}

export type CitySearchOutcome =
  | { ok: true; results: LocationResult[]; emptyMessage?: string }
  | { ok: false; results: []; error: string };

/**
 * 显式触发的全球城市搜索（仅在用户按回车或点击搜索按钮时调用 Open-Meteo Geocoding）。
 */
export async function searchWeatherCities(query: string): Promise<CitySearchOutcome> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { ok: true, results: [] };
  }
  try {
    const results = await searchCityLocation(trimmed);
    if (results.length === 0) {
      return { ok: true, results: [], emptyMessage: '未找到该城市，请尝试其他关键词' };
    }
    return { ok: true, results };
  } catch {
    return { ok: false, results: [], error: '查询失败，请检查网络后重试' };
  }
}

export interface VerifyWeatherProviderOptions {
  provider: WeatherProviderType;
  qweatherApiKey?: string;
  qweatherApiHost?: string;
  currentWeather?: WeatherData | null;
  /** 保存 Open-Meteo 配置时可跳过连通性探测（与原 index.ts 保持一致） */
  isSaving?: boolean;
}

export interface VerifyWeatherProviderOutcome {
  success: boolean;
  message: string;
  data?: WeatherData;
  normalizedCredentials: {
    qweatherApiKey: string;
    qweatherApiHost: string;
  };
}

/**
 * 测试或保存前验证天气数据源配置（和风天气不走静默兜底，直接返回真实错误原因）。
 */
export async function verifyWeatherProviderConfig(
  options: VerifyWeatherProviderOptions
): Promise<VerifyWeatherProviderOutcome> {
  const normalizedCredentials = {
    qweatherApiKey: (options.qweatherApiKey ?? '').trim(),
    qweatherApiHost: (options.qweatherApiHost ?? '').trim()
  };

  if (options.isSaving && options.provider === 'open-meteo') {
    return {
      success: true,
      message: '已保存并应用',
      normalizedCredentials
    };
  }

  try {
    const saved = getSavedLocation();
    const loc = options.currentWeather || saved;
    const result = await testWeatherProvider(options.provider, {
      ...normalizedCredentials,
      lat: loc?.lat,
      lon: loc?.lon,
      cityName: loc?.city
    });
    if (!result.success) {
      return {
        success: false,
        message: result.message,
        normalizedCredentials
      };
    }
    return {
      success: true,
      message: options.isSaving ? '已保存并应用' : result.message,
      data: result.data,
      normalizedCredentials
    };
  } catch {
    return {
      success: false,
      message: '操作失败，请检查连接后重试',
      normalizedCredentials
    };
  }
}
