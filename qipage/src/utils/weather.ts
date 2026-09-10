/**
 * 启页 (qipage) 天气服务模块
 * 提供：高精度地理定位（原生+IP降级）、Open-Meteo 无 Key 气象预测、
 * 动态矢量 SVG 动画图标、24 小时趋势与 7 天预报数据结构及本地缓存。
 */

export type WeatherConditionType =
  | 'clear'
  | 'clear-night'
  | 'cloudy'
  | 'overcast'
  | 'rain'
  | 'thunderstorm'
  | 'snow'
  | 'fog'
  | 'wind';

export interface HourlyForecastItem {
  time: string;
  temp: number;
  weatherCode: number;
  conditionType: WeatherConditionType;
  isDay: boolean;
}

export interface DailyForecastItem {
  date: string;
  weatherCode: number;
  conditionText: string;
  conditionType: WeatherConditionType;
  tempMax: number;
  tempMin: number;
  rainProb: number;
}

export interface WeatherData {
  city: string;
  lat: number;
  lon: number;
  temperature: number; // 当前气温 ℃
  apparentTemperature: number; // 体感温度 ℃
  humidity: number; // 相对湿度 %
  windSpeed: number; // 风速 km/h
  pressure: number; // 气压 hPa
  uvIndex: number; // 紫外线指数
  precipitationProb: number; // 降水概率 %
  weatherCode: number; // WMO 天气代码
  conditionText: string; // 天气文本，例如 "晴"、"多云"、"小雨"
  conditionType: WeatherConditionType;
  isDay: boolean; // 是否白昼
  tempMax: number; // 今日最高温
  tempMin: number; // 今日最低温
  sunrise: string; // 日出时间 "05:42"
  sunset: string; // 日落时间 "18:15"
  hourly: HourlyForecastItem[];
  daily: DailyForecastItem[];
  updatedAt: number; // 更新时间戳
}

const WEATHER_CACHE_KEY = 'qipage_weather_data_v1';
const CACHE_TTL = 30 * 60 * 1000; // 30 分钟缓存

/**
 * 解析 WMO 天气码为中文状态和动画图标类型
 */
export function parseWmoCode(code: number, isDay = true): { text: string; type: WeatherConditionType } {
  // 0: 晴
  if (code === 0) {
    return { text: isDay ? '晴' : '晴朗', type: isDay ? 'clear' : 'clear-night' };
  }
  // 1, 2: 晴间多云 / 多云
  if (code === 1 || code === 2) {
    return { text: isDay ? '多云' : '晴夜少云', type: isDay ? 'cloudy' : 'clear-night' };
  }
  // 3: 阴
  if (code === 3) {
    return { text: '阴天', type: 'overcast' };
  }
  // 45, 48: 雾 / 雾霾
  if (code === 45 || code === 48) {
    return { text: '大雾', type: 'fog' };
  }
  // 51, 53, 55, 56, 57: 毛毛雨 / 冻雨
  if (code >= 51 && code <= 57) {
    return { text: '毛毛细雨', type: 'rain' };
  }
  // 61, 63, 65, 66, 67: 雨
  if (code >= 61 && code <= 67) {
    const text = code === 65 ? '大暴雨' : code === 63 ? '中雨' : '小雨';
    return { text, type: 'rain' };
  }
  // 71, 73, 75, 77: 雪
  if (code >= 71 && code <= 77) {
    const text = code === 75 ? '大雪' : code === 73 ? '中雪' : '小雪';
    return { text, type: 'snow' };
  }
  // 80, 81, 82: 阵雨
  if (code >= 80 && code <= 82) {
    const text = code === 82 ? '强阵雨' : '阵雨';
    return { text, type: 'rain' };
  }
  // 85, 86: 阵雪
  if (code >= 85 && code <= 86) {
    return { text: '阵雪', type: 'snow' };
  }
  // 95, 96, 99: 雷雨
  if (code >= 95) {
    return { text: '雷阵雨', type: 'thunderstorm' };
  }
  return { text: '多云', type: 'cloudy' };
}

/**
 * 获取带平滑 CSS 动画的纯矢量 SVG 图标
 */
export function getWeatherIconSvg(type: WeatherConditionType, size = 32): string {
  const commonAttrs = `width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" class="weather-anim-svg"`;

  switch (type) {
    case 'clear':
      // 晴阳：光芒旋转 + 核心呼吸
      return `<svg ${commonAttrs}>
        <g class="anim-sun-spin">
          <line x1="32" y1="6" x2="32" y2="13" stroke="#f59e0b" stroke-width="4" stroke-linecap="round"/>
          <line x1="32" y1="51" x2="32" y2="58" stroke="#f59e0b" stroke-width="4" stroke-linecap="round"/>
          <line x1="6" y1="32" x2="13" y2="32" stroke="#f59e0b" stroke-width="4" stroke-linecap="round"/>
          <line x1="51" y1="32" x2="58" y2="32" stroke="#f59e0b" stroke-width="4" stroke-linecap="round"/>
          <line x1="13.63" y1="13.63" x2="18.58" y2="18.58" stroke="#f59e0b" stroke-width="4" stroke-linecap="round"/>
          <line x1="45.42" y1="45.42" x2="50.37" y2="50.37" stroke="#f59e0b" stroke-width="4" stroke-linecap="round"/>
          <line x1="13.63" y1="50.37" x2="18.58" y2="45.42" stroke="#f59e0b" stroke-width="4" stroke-linecap="round"/>
          <line x1="45.42" y1="18.58" x2="50.37" y2="13.63" stroke="#f59e0b" stroke-width="4" stroke-linecap="round"/>
        </g>
        <circle class="anim-sun-pulse" cx="32" cy="32" r="14" fill="url(#sun-gradient)"/>
        <defs>
          <radialGradient id="sun-gradient" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(32 32) scale(14)">
            <stop stop-color="#fbbf24"/>
            <stop offset="1" stop-color="#f59e0b"/>
          </radialGradient>
        </defs>
      </svg>`;

    case 'clear-night':
      // 晴夜：新月微光 + 闪烁星芒
      return `<svg ${commonAttrs}>
        <path class="anim-moon" d="M38 12A20 20 0 1 1 20 48a21 21 0 0 0 18-36z" fill="#38bdf8"/>
        <path class="anim-star star-1" d="M16 16l1.2 2.5L20 19.5l-2 2 .5 2.8-2.5-1.5-2.5 1.5.5-2.8-2-2 2.8-.5z" fill="#fef08a"/>
        <path class="anim-star star-2" d="M46 22l1 2 2.2.4-1.6 1.6.4 2.2-2-1.2-2 1.2.4-2.2-1.6-1.6 2.2-.4z" fill="#fef08a"/>
      </svg>`;

    case 'cloudy':
      // 多云：太阳伴随白云微幅漂浮
      return `<svg ${commonAttrs}>
        <g class="anim-sun-peep">
          <circle cx="24" cy="24" r="11" fill="#f59e0b"/>
        </g>
        <g class="anim-cloud-float">
          <path d="M48 44H20a10 10 0 0 1-1.5-19.9A14 14 0 0 1 45.4 28 8 8 0 0 1 48 44z" fill="url(#cloud-grad-light)" stroke="rgba(255,255,255,0.4)" stroke-width="1.5"/>
        </g>
        <defs>
          <linearGradient id="cloud-grad-light" x1="10" y1="20" x2="48" y2="44" gradientUnits="userSpaceOnUse">
            <stop stop-color="#ffffff"/>
            <stop offset="1" stop-color="#cbd5e1"/>
          </linearGradient>
        </defs>
      </svg>`;

    case 'overcast':
      // 阴天：深浅层叠双云
      return `<svg ${commonAttrs}>
        <g class="anim-cloud-back">
          <path d="M42 36H24a8 8 0 0 1-1.2-15.9 11 11 0 0 1 20 3.2A6.5 6.5 0 0 1 42 36z" fill="#94a3b8" opacity="0.75"/>
        </g>
        <g class="anim-cloud-float">
          <path d="M52 46H22a11 11 0 0 1-1.7-21.9A15.5 15.5 0 0 1 50 30a8.8 8.8 0 0 1 2 16z" fill="url(#overcast-grad)"/>
        </g>
        <defs>
          <linearGradient id="overcast-grad" x1="12" y1="22" x2="52" y2="46" gradientUnits="userSpaceOnUse">
            <stop stop-color="#cbd5e1"/>
            <stop offset="1" stop-color="#64748b"/>
          </linearGradient>
        </defs>
      </svg>`;

    case 'rain':
      // 下雨：云层 + 倾斜下落雨丝动画
      return `<svg ${commonAttrs}>
        <g class="anim-cloud-float">
          <path d="M48 34H18a9 9 0 0 1-1.4-17.9 12.5 12.5 0 0 1 24.3 3.5 7.2 7.2 0 0 1 7.1 14.4z" fill="url(#rain-cloud-grad)"/>
        </g>
        <g class="anim-raindrops">
          <line class="rain-drop drop-1" x1="22" y1="40" x2="19" y2="49" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round"/>
          <line class="rain-drop drop-2" x1="33" y1="38" x2="30" y2="47" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round"/>
          <line class="rain-drop drop-3" x1="44" y1="41" x2="41" y2="50" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round"/>
        </g>
        <defs>
          <linearGradient id="rain-cloud-grad" x1="10" y1="14" x2="48" y2="34" gradientUnits="userSpaceOnUse">
            <stop stop-color="#94a3b8"/>
            <stop offset="1" stop-color="#475569"/>
          </linearGradient>
        </defs>
      </svg>`;

    case 'thunderstorm':
      // 雷阵雨：暗色积雨云 + 金色闪电光斑 + 雨丝
      return `<svg ${commonAttrs}>
        <g class="anim-cloud-float">
          <path d="M50 34H16a9 9 0 0 1-1.4-17.9 12.5 12.5 0 0 1 24.3 3.5 7.2 7.2 0 0 1 11.1 14.4z" fill="#334155"/>
        </g>
        <polygon class="anim-lightning" points="33,32 24,44 31,44 28,56 40,41 33,41" fill="#facc15"/>
        <g class="anim-raindrops">
          <line class="rain-drop drop-1" x1="18" y1="39" x2="15" y2="47" stroke="#38bdf8" stroke-width="2.2" stroke-linecap="round"/>
          <line class="rain-drop drop-3" x1="46" y1="39" x2="43" y2="47" stroke="#38bdf8" stroke-width="2.2" stroke-linecap="round"/>
        </g>
      </svg>`;

    case 'snow':
      // 下雪：云层 + 飘落雪花旋转
      return `<svg ${commonAttrs}>
        <g class="anim-cloud-float">
          <path d="M48 34H18a9 9 0 0 1-1.4-17.9 12.5 12.5 0 0 1 24.3 3.5 7.2 7.2 0 0 1 7.1 14.4z" fill="url(#snow-cloud-grad)"/>
        </g>
        <g class="anim-snowflakes">
          <circle class="snow-flake flake-1" cx="22" cy="44" r="2.5" fill="#ffffff"/>
          <circle class="snow-flake flake-2" cx="33" cy="48" r="3" fill="#ffffff"/>
          <circle class="snow-flake flake-3" cx="44" cy="43" r="2" fill="#ffffff"/>
        </g>
        <defs>
          <linearGradient id="snow-cloud-grad" x1="10" y1="14" x2="48" y2="34" gradientUnits="userSpaceOnUse">
            <stop stop-color="#cbd5e1"/>
            <stop offset="1" stop-color="#94a3b8"/>
          </linearGradient>
        </defs>
      </svg>`;

    case 'fog':
      // 雾天：上下流动的柔雾条
      return `<svg ${commonAttrs}>
        <g class="anim-fog-lines">
          <path class="fog-line-1" d="M12 24h40" stroke="#94a3b8" stroke-width="4" stroke-linecap="round"/>
          <path class="fog-line-2" d="M16 32h32" stroke="#cbd5e1" stroke-width="4" stroke-linecap="round"/>
          <path class="fog-line-3" d="M10 40h44" stroke="#94a3b8" stroke-width="4" stroke-linecap="round"/>
        </g>
      </svg>`;

    case 'wind':
    default:
      // 风：动感流线风浪
      return `<svg ${commonAttrs}>
        <g class="anim-wind-trails">
          <path class="wind-trail-1" d="M10 24h32a6 6 0 1 0-6-6" stroke="#38bdf8" stroke-width="3" stroke-linecap="round" fill="none"/>
          <path class="wind-trail-2" d="M14 34h36a5 5 0 1 1-5 5" stroke="#60a5fa" stroke-width="3" stroke-linecap="round" fill="none"/>
        </g>
      </svg>`;
  }
}

/**
 * 获取本地缓存的天气数据（若未过期）
 */
export function getCachedWeather(): WeatherData | null {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const data: WeatherData = JSON.parse(raw);
    if (Date.now() - data.updatedAt < CACHE_TTL) {
      return data;
    }
  } catch {}
  return null;
}

/**
 * 缓存天气数据到本地
 */
export function saveCachedWeather(data: WeatherData): void {
  try {
    localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(data));
  } catch {}
}

export interface LocationResult {
  lat: number;
  lon: number;
  city: string;
}

/**
 * 逆地理编码获取本地中文城市名称
 */
async function reverseGeocode(lat: number, lon: number): Promise<string> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json&accept-language=zh`,
      {
        signal: controller.signal,
        headers: { 'User-Agent': 'qipage-chrome-startpage/1.0' }
      }
    );
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      const addr = data.address || {};
      const rawName = addr.city || addr.town || addr.county || addr.state || addr.district;
      if (rawName) {
        return String(rawName).replace(/(市|区|县|特别行政区)$/, '');
      }
    }
  } catch {}
  return '当前位置';
}

/**
 * 探测地理位置：优先系统定位，被拒或超时静默降级为 IP 定位
 */
export async function detectLocation(): Promise<LocationResult> {
  // 1. 尝试浏览器原生定位
  if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          timeout: 4500,
          maximumAge: 600000,
          enableHighAccuracy: false
        });
      });
      const lat = pos.coords.latitude;
      const lon = pos.coords.longitude;
      const city = await reverseGeocode(lat, lon);
      return { lat, lon, city };
    } catch {
      // 原生定位被拒或超时，降级进入 IP 方案
    }
  }

  // 2. IP 降级方案：ipwho.is（HTTPS、免费免密、支持 CORS）
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch('https://ipwho.is/', { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      if (data && data.success) {
        const rawCity = data.city || data.region || '本地';
        return {
          lat: Number(data.latitude),
          lon: Number(data.longitude),
          city: String(rawCity).replace(/(市|区|县)$/, '')
        };
      }
    }
  } catch {}

  // 3. 兜底默认（北京）
  return { lat: 39.9042, lon: 116.4074, city: '北京' };
}

/**
 * 根据经纬度查询 Open-Meteo 实时与趋势气象数据
 */
export async function fetchWeather(lat: number, lon: number, cityName: string): Promise<WeatherData> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,surface_pressure&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max&hourly=temperature_2m,weather_code,is_day&timezone=auto`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  const res = await fetch(url, { signal: controller.signal });
  clearTimeout(timer);

  if (!res.ok) {
    throw new Error(`气象数据获取失败 (${res.status})`);
  }

  const json = await res.json();
  const current = json.current || {};
  const daily = json.daily || {};
  const hourly = json.hourly || {};

  const isDay = current.is_day !== 0;
  const weatherCode = Number(current.weather_code ?? 0);
  const parsed = parseWmoCode(weatherCode, isDay);

  // 解析未来 24 小时预报
  const nowIsoHour = current.time ? String(current.time).slice(0, 13) : '';
  const hourlyTimes: string[] = hourly.time || [];
  let startIdx = hourlyTimes.findIndex(t => t.startsWith(nowIsoHour));
  if (startIdx === -1) startIdx = 0;

  const formattedHourly: HourlyForecastItem[] = hourlyTimes
    .slice(startIdx, startIdx + 24)
    .map((t: string, i: number) => {
      const idx = startIdx + i;
      const hourIsDay = hourly.is_day && hourly.is_day[idx] !== undefined ? hourly.is_day[idx] === 1 : true;
      const code = Number(hourly.weather_code?.[idx] ?? 0);
      const p = parseWmoCode(code, hourIsDay);
      const rawHour = t.split('T')[1] || t;
      return {
        time: rawHour.slice(0, 5),
        temp: Math.round(hourly.temperature_2m?.[idx] ?? 0),
        weatherCode: code,
        conditionType: p.type,
        isDay: hourIsDay
      };
    });

  // 解析未来 7 天每日预报
  const dailyTimes: string[] = daily.time || [];
  const weekDayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const formattedDaily: DailyForecastItem[] = dailyTimes.slice(0, 7).map((d: string, idx: number) => {
    const dateObj = new Date(d + 'T00:00:00');
    const dayLabel = idx === 0 ? '今天' : idx === 1 ? '明天' : weekDayNames[dateObj.getDay()];
    const code = Number(daily.weather_code?.[idx] ?? 0);
    const p = parseWmoCode(code, true);
    return {
      date: `${dayLabel} · ${d.slice(5)}`,
      weatherCode: code,
      conditionText: p.text,
      conditionType: p.type,
      tempMax: Math.round(daily.temperature_2m_max?.[idx] ?? 0),
      tempMin: Math.round(daily.temperature_2m_min?.[idx] ?? 0),
      rainProb: Math.round(daily.precipitation_probability_max?.[idx] ?? 0)
    };
  });

  const weatherData: WeatherData = {
    city: cityName,
    lat,
    lon,
    temperature: Math.round(current.temperature_2m ?? 0),
    apparentTemperature: Math.round(current.apparent_temperature ?? 0),
    humidity: Math.round(current.relative_humidity_2m ?? 0),
    windSpeed: Math.round(current.wind_speed_10m ?? 0),
    pressure: Math.round(current.surface_pressure ?? 1013),
    uvIndex: Math.round(daily.uv_index_max?.[0] ?? 0),
    precipitationProb: Math.round(daily.precipitation_probability_max?.[0] ?? 0),
    weatherCode,
    conditionText: parsed.text,
    conditionType: parsed.type,
    isDay,
    tempMax: Math.round(daily.temperature_2m_max?.[0] ?? 0),
    tempMin: Math.round(daily.temperature_2m_min?.[0] ?? 0),
    sunrise: daily.sunrise?.[0]?.split('T')[1] || '--:--',
    sunset: daily.sunset?.[0]?.split('T')[1] || '--:--',
    hourly: formattedHourly,
    daily: formattedDaily,
    updatedAt: Date.now()
  };

  saveCachedWeather(weatherData);
  return weatherData;
}
