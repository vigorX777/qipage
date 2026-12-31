/**
 * 启页 (qipage) 天气服务模块
 * 提供：用户点击触发地理定位、本地城市库就近解析、Open-Meteo 无 Key 气象预测、
 * 动态矢量 SVG 动画图标、24 小时趋势与 7 天预报数据结构及本地缓存。
 */

import type { WeatherProviderType } from '../types';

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
  weatherCode: number; // 天气代码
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
  providerId?: WeatherProviderType;
  providerName?: string;
  fallbackNotice?: string;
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
 * /**
 * 获取带平滑 CSS 动画的高质感纯矢量 SVG 图标
 */
export function getWeatherIconSvg(type: WeatherConditionType, size = 52): string {
  const commonAttrs = `width="${size}" height="${size}" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" class="weather-anim-svg"`;

  switch (type) {
    case 'clear':
      // 晴阳：金芒环转 + 核心呼吸 + 光晕律动
      return `<svg ${commonAttrs}>
        <circle class="anim-sun-corona" cx="32" cy="32" r="22" fill="#f59e0b" opacity="0.18"/>
        <g class="anim-sun-spin">
          <line x1="32" y1="4" x2="32" y2="12" stroke="#f59e0b" stroke-width="3.5" stroke-linecap="round"/>
          <line x1="32" y1="52" x2="32" y2="60" stroke="#f59e0b" stroke-width="3.5" stroke-linecap="round"/>
          <line x1="4" y1="32" x2="12" y2="32" stroke="#f59e0b" stroke-width="3.5" stroke-linecap="round"/>
          <line x1="52" y1="32" x2="60" y2="32" stroke="#f59e0b" stroke-width="3.5" stroke-linecap="round"/>
          <line x1="12.2" y1="12.2" x2="17.8" y2="17.8" stroke="#f59e0b" stroke-width="3.5" stroke-linecap="round"/>
          <line x1="46.2" y1="46.2" x2="51.8" y2="51.8" stroke="#f59e0b" stroke-width="3.5" stroke-linecap="round"/>
          <line x1="12.2" y1="51.8" x2="17.8" y2="46.2" stroke="#f59e0b" stroke-width="3.5" stroke-linecap="round"/>
          <line x1="46.2" y1="17.8" x2="51.8" y2="12.2" stroke="#f59e0b" stroke-width="3.5" stroke-linecap="round"/>
        </g>
        <circle class="anim-sun-pulse" cx="32" cy="32" r="15" fill="url(#sun-gradient-rich)"/>
        <defs>
          <radialGradient id="sun-gradient-rich" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(28 28) scale(18)">
            <stop offset="0%" stop-color="#fef08a"/>
            <stop offset="50%" stop-color="#fbbf24"/>
            <stop offset="100%" stop-color="#ea580c"/>
          </radialGradient>
        </defs>
      </svg>`;

    case 'clear-night':
      // 晴夜：微光新月摇曳 + 3 颗星芒交错闪耀
      return `<svg ${commonAttrs}>
        <path class="anim-moon" d="M40 10A22 22 0 1 1 18 50a23 23 0 0 0 22-40z" fill="url(#moon-grad)" filter="drop-shadow(0 0 8px rgba(56, 189, 248, 0.4))"/>
        <path class="anim-star star-1" d="M14 14l1.5 3L19 18.5l-2.5 2.5.6 3.5-3.1-1.8-3.1 1.8.6-3.5L9 18.5l3.5-1.5z" fill="#fef08a"/>
        <path class="anim-star star-2" d="M48 20l1.2 2.4L52 23.6l-2 2 .5 2.8-2.5-1.5-2.5 1.5.5-2.8-2-2 2.8-1.2z" fill="#fef08a"/>
        <path class="anim-star star-3" d="M38 52l1 2 2.2.4-1.6 1.6.4 2.2-2-1.2-2 1.2.4-2.2-1.6-1.6 2.2-.4z" fill="#fef08a"/>
        <defs>
          <linearGradient id="moon-grad" x1="18" y1="10" x2="44" y2="50" gradientUnits="userSpaceOnUse">
            <stop stop-color="#bae6fd"/>
            <stop offset="100%" stop-color="#38bdf8"/>
          </linearGradient>
        </defs>
      </svg>`;

    case 'cloudy':
      // 多云：金阳露角微转 + 飘浮白云
      return `<svg ${commonAttrs}>
        <g class="anim-sun-peep">
          <circle cx="24" cy="22" r="12" fill="url(#sun-peep-grad)"/>
        </g>
        <g class="anim-cloud-back">
          <path d="M46 36H24a8 8 0 0 1-1.2-15.9 11 11 0 0 1 20 3.2A6.5 6.5 0 0 1 46 36z" fill="#94a3b8" opacity="0.6"/>
        </g>
        <g class="anim-cloud-float">
          <path d="M50 46H20a11 11 0 0 1-1.7-21.9A15.5 15.5 0 0 1 48 30a8.8 8.8 0 0 1 2 16z" fill="url(#cloud-grad-main)" filter="drop-shadow(0 2px 6px rgba(0,0,0,0.1))"/>
        </g>
        <defs>
          <radialGradient id="sun-peep-grad" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(22 20) scale(14)">
            <stop stop-color="#fef08a"/>
            <stop offset="100%" stop-color="#f59e0b"/>
          </radialGradient>
          <linearGradient id="cloud-grad-main" x1="12" y1="20" x2="50" y2="46" gradientUnits="userSpaceOnUse">
            <stop stop-color="#ffffff"/>
            <stop offset="100%" stop-color="#cbd5e1"/>
          </linearGradient>
        </defs>
      </svg>`;

    case 'overcast':
      // 阴天：双层厚云视差漂移
      return `<svg ${commonAttrs}>
        <g class="anim-cloud-back">
          <path d="M44 34H22a9 9 0 0 1-1.3-17.9 12.5 12.5 0 0 1 22.8 3.6A7.5 7.5 0 0 1 44 34z" fill="#64748b" opacity="0.75"/>
        </g>
        <g class="anim-cloud-float">
          <path d="M52 46H20a11 11 0 0 1-1.7-21.9A15.5 15.5 0 0 1 48 30a8.8 8.8 0 0 1 4 16z" fill="url(#overcast-grad-rich)" filter="drop-shadow(0 2px 6px rgba(0,0,0,0.15))"/>
        </g>
        <defs>
          <linearGradient id="overcast-grad-rich" x1="12" y1="20" x2="52" y2="46" gradientUnits="userSpaceOnUse">
            <stop stop-color="#cbd5e1"/>
            <stop offset="100%" stop-color="#475569"/>
          </linearGradient>
        </defs>
      </svg>`;

    case 'rain':
      // 下雨：暴风云 + 4 股流线雨丝急促降落
      return `<svg ${commonAttrs}>
        <g class="anim-cloud-float">
          <path d="M50 34H18a9 9 0 0 1-1.4-17.9 12.5 12.5 0 0 1 24.3 3.5 7.2 7.2 0 0 1 9.1 14.4z" fill="url(#rain-cloud-rich)" filter="drop-shadow(0 2px 6px rgba(0,0,0,0.18))"/>
        </g>
        <g class="anim-raindrops">
          <line class="rain-drop drop-1" x1="20" y1="40" x2="16" y2="52" stroke="#38bdf8" stroke-width="2.8" stroke-linecap="round"/>
          <line class="rain-drop drop-2" x1="29" y1="38" x2="25" y2="50" stroke="#38bdf8" stroke-width="2.8" stroke-linecap="round"/>
          <line class="rain-drop drop-3" x1="38" y1="41" x2="34" y2="53" stroke="#38bdf8" stroke-width="2.8" stroke-linecap="round"/>
          <line class="rain-drop drop-4" x1="47" y1="39" x2="43" y2="51" stroke="#38bdf8" stroke-width="2.8" stroke-linecap="round"/>
        </g>
        <defs>
          <linearGradient id="rain-cloud-rich" x1="12" y1="12" x2="50" y2="34" gradientUnits="userSpaceOnUse">
            <stop stop-color="#94a3b8"/>
            <stop offset="100%" stop-color="#334155"/>
          </linearGradient>
        </defs>
      </svg>`;

    case 'thunderstorm':
      // 雷暴：深乌云 + 金色电光爆闪 + 雨丝
      return `<svg ${commonAttrs}>
        <g class="anim-cloud-float">
          <path d="M52 34H16a9 9 0 0 1-1.4-17.9 12.5 12.5 0 0 1 24.3 3.5 7.2 7.2 0 0 1 13.1 14.4z" fill="#1e293b" filter="drop-shadow(0 2px 8px rgba(0,0,0,0.25))"/>
        </g>
        <polygon class="anim-lightning" points="34,30 24,44 32,44 28,58 42,41 34,41" fill="#facc15" filter="drop-shadow(0 0 6px #facc15)"/>
        <g class="anim-raindrops">
          <line class="rain-drop drop-1" x1="18" y1="39" x2="14" y2="49" stroke="#38bdf8" stroke-width="2.4" stroke-linecap="round"/>
          <line class="rain-drop drop-3" x1="48" y1="39" x2="44" y2="49" stroke="#38bdf8" stroke-width="2.4" stroke-linecap="round"/>
        </g>
      </svg>`;

    case 'snow':
      // 下雪：浮云 + 3 朵结晶雪花纷飞旋转
      return `<svg ${commonAttrs}>
        <g class="anim-cloud-float">
          <path d="M50 34H18a9 9 0 0 1-1.4-17.9 12.5 12.5 0 0 1 24.3 3.5 7.2 7.2 0 0 1 9.1 14.4z" fill="url(#snow-cloud-rich)"/>
        </g>
        <g class="anim-snowflakes">
          <circle class="snow-flake flake-1" cx="22" cy="44" r="3" fill="#ffffff" filter="drop-shadow(0 0 4px #e0f2fe)"/>
          <circle class="snow-flake flake-2" cx="34" cy="49" r="3.5" fill="#ffffff" filter="drop-shadow(0 0 4px #e0f2fe)"/>
          <circle class="snow-flake flake-3" cx="45" cy="43" r="2.5" fill="#ffffff" filter="drop-shadow(0 0 4px #e0f2fe)"/>
        </g>
        <defs>
          <linearGradient id="snow-cloud-rich" x1="12" y1="12" x2="50" y2="34" gradientUnits="userSpaceOnUse">
            <stop stop-color="#e2e8f0"/>
            <stop offset="100%" stop-color="#94a3b8"/>
          </linearGradient>
        </defs>
      </svg>`;

    case 'fog':
      // 雾霾：三层柔雾交替流淌
      return `<svg ${commonAttrs}>
        <g class="anim-fog-lines">
          <path class="fog-line-1" d="M10 22h44" stroke="#94a3b8" stroke-width="4.5" stroke-linecap="round"/>
          <path class="fog-line-2" d="M16 32h32" stroke="#cbd5e1" stroke-width="4.5" stroke-linecap="round"/>
          <path class="fog-line-3" d="M8 42h48" stroke="#94a3b8" stroke-width="4.5" stroke-linecap="round"/>
        </g>
      </svg>`;

    case 'wind':
    default:
      // 风：律动流线风浪
      return `<svg ${commonAttrs}>
        <g class="anim-wind-trails">
          <path class="wind-trail-1" d="M8 22h36a7 7 0 1 0-7-7" stroke="#38bdf8" stroke-width="3.5" stroke-linecap="round" fill="none"/>
          <path class="wind-trail-2" d="M14 34h38a6 6 0 1 1-6 6" stroke="#60a5fa" stroke-width="3.5" stroke-linecap="round" fill="none"/>
        </g>
      </svg>`;
  }
}

/**
 * 格式化日出或日落时刻提示（如：Sunset at 18:08 / Sunrise at 8:02）
 */
export function getSunStatusText(data: WeatherData): string {
  if (data.isDay) {
    return `Sunset at ${data.sunset}`;
  }
  return `Sunrise at ${data.sunrise}`;
}

/**
 * 获取对应气象卡片的主题色系 Class
 */
export function getCardThemeClass(type: WeatherConditionType, isDay = true): string {
  if (type === 'thunderstorm') return 'weather-card-thunder';
  if (type === 'rain') return 'weather-card-rainy';
  if (!isDay || type === 'clear-night') return 'weather-card-night';
  if (type === 'clear') return 'weather-card-sunny';
  return 'weather-card-cloudy';
}

/**
 * 获取融入背景的拟真气象动态场景矢量图 (Seamless Dynamic Weather Scene)
 */
export function getCinematicSceneHtml(type: WeatherConditionType, isDay = true): string {
  const isNight = !isDay || type === 'clear-night';

  if (!isNight && type === 'clear') {
    // 晴天：温暖大金阳，日冕环轮与光芒自转
    return `<svg class="scene-canvas scene-sun" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="sunCore" cx="35%" cy="35%" r="65%">
          <stop offset="0%" stop-color="#ffffff"/>
          <stop offset="20%" stop-color="#fef08a"/>
          <stop offset="60%" stop-color="#fbbf24"/>
          <stop offset="85%" stop-color="#f59e0b"/>
          <stop offset="100%" stop-color="#ea580c"/>
        </radialGradient>
        <radialGradient id="sunCoronaGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.32"/>
          <stop offset="60%" stop-color="#fbbf24" stop-opacity="0.14"/>
          <stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <!-- 漫射日冕 -->
      <circle cx="50" cy="50" r="46" fill="url(#sunCoronaGlow)" class="anim-sun-corona"/>
      <!-- 自转日光芒 -->
      <g class="anim-sun-spin" stroke="#f59e0b" stroke-width="3" stroke-linecap="round" opacity="0.85">
        <line x1="50" y1="6" x2="50" y2="16"/>
        <line x1="50" y1="84" x2="50" y2="94"/>
        <line x1="6" y1="50" x2="16" y2="50"/>
        <line x1="84" y1="50" x2="94" y2="50"/>
        <line x1="19" y1="19" x2="26" y2="26"/>
        <line x1="74" y1="74" x2="81" y2="81"/>
        <line x1="19" y1="81" x2="26" y2="74"/>
        <line x1="74" y1="26" x2="81" y2="19"/>
      </g>
      <!-- 核心大金阳 -->
      <circle cx="50" cy="50" r="26" fill="url(#sunCore)" class="anim-sun-pulse"/>
    </svg>`;
  }

  if (isNight) {
    // 晴夜：大质感月球，带陨石坑光影与四芒星辰
    return `<svg class="scene-canvas scene-moon" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="moonGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.32"/>
          <stop offset="65%" stop-color="#0284c7" stop-opacity="0.08"/>
          <stop offset="100%" stop-color="#0284c7" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="moonSurface" x1="22" y1="22" x2="78" y2="78" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#ffffff"/>
          <stop offset="35%" stop-color="#e2e8f0"/>
          <stop offset="70%" stop-color="#94a3b8"/>
          <stop offset="100%" stop-color="#475569"/>
        </linearGradient>
        <radialGradient id="craterGrad" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#334155" stop-opacity="0.55"/>
          <stop offset="100%" stop-color="#475569" stop-opacity="0.15"/>
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="44" fill="url(#moonGlow)"/>
      <circle cx="16" cy="22" r="2" fill="#fbbf24" opacity="0.9" class="anim-star star-1"/>
      <circle cx="84" cy="26" r="2.2" fill="#fbbf24" opacity="0.95" class="anim-star star-2"/>
      <circle cx="82" cy="76" r="1.6" fill="#fbbf24" opacity="0.8" class="anim-star star-3"/>
      <circle cx="18" cy="74" r="1.5" fill="#fbbf24" opacity="0.8" class="anim-star star-1"/>
      <!-- 月球实体 -->
      <circle cx="50" cy="50" r="28" fill="url(#moonSurface)" class="anim-moon"/>
      <!-- 月球坑纹理 -->
      <g opacity="0.5" pointer-events="none">
        <ellipse cx="42" cy="42" rx="5.5" ry="7.5" fill="url(#craterGrad)" transform="rotate(-15 42 42)"/>
        <ellipse cx="56" cy="58" rx="7" ry="5.5" fill="url(#craterGrad)"/>
        <circle cx="38" cy="58" r="3.5" fill="url(#craterGrad)"/>
        <circle cx="62" cy="44" r="4" fill="url(#craterGrad)"/>
        <circle cx="49" cy="34" r="2.8" fill="url(#craterGrad)"/>
        <circle cx="53" cy="46" r="3.2" fill="url(#craterGrad)"/>
      </g>
    </svg>`;
  }

  if (type === 'rain' || type === 'thunderstorm') {
    // 雨天/雷暴：大体积积雨云 + 倾斜下落动态雨丝 (纯净透亮无黑影)
    return `<svg class="scene-canvas scene-rain" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="cloudVolumetric" x1="16" y1="12" x2="84" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#ffffff"/>
          <stop offset="30%" stop-color="#e2e8f0"/>
          <stop offset="65%" stop-color="#94a3b8"/>
          <stop offset="100%" stop-color="#475569"/>
        </linearGradient>
      </defs>
      <!-- 倾斜动态降雨丝 -->
      <g class="anim-rain-streaks" stroke="#38bdf8" stroke-width="2.4" stroke-linecap="round" opacity="0.9">
        <line class="rain-line rline-1" x1="28" y1="56" x2="18" y2="82"/>
        <line class="rain-line rline-2" x1="42" y1="54" x2="32" y2="80"/>
        <line class="rain-line rline-3" x1="56" y1="58" x2="46" y2="84"/>
        <line class="rain-line rline-4" x1="70" y1="54" x2="60" y2="80"/>
        <line class="rain-line rline-5" x1="34" y1="68" x2="24" y2="94"/>
        <line class="rain-line rline-6" x1="64" y1="68" x2="54" y2="94"/>
      </g>
      <!-- 立体积雨云 -->
      <g class="anim-cloud-float">
        <path d="M82 54H16a14 14 0 0 1-3-27.7A22 22 0 0 1 56 14a18 18 0 0 1 25 18 13 13 0 0 1 1 22z" fill="url(#cloudVolumetric)"/>
        <path d="M22 26a17 17 0 0 1 31-4 15 15 0 0 1 22 15" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" opacity="0.8" fill="none"/>
      </g>
      ${type === 'thunderstorm' ? `
      <!-- 雷暴闪电 -->
      <polygon class="anim-lightning" points="52,38 38,56 48,56 42,74 62,50 52,50" fill="#facc15"/>
      ` : ''}
    </svg>`;
  }

  if (type === 'snow') {
    // 雪天：立体冬云 + 旋转雪花
    return `<svg class="scene-canvas scene-snow" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="snowCloud" x1="16" y1="16" x2="84" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#ffffff"/>
          <stop offset="50%" stop-color="#f1f5f9"/>
          <stop offset="100%" stop-color="#cbd5e1"/>
        </linearGradient>
      </defs>
      <g class="anim-cloud-float">
        <path d="M84 56H16a15 15 0 0 1-3.2-29.6A24 24 0 0 1 60 16a19 19 0 0 1 26 21 14 14 0 0 1-2 19z" fill="url(#snowCloud)"/>
        <path d="M22 29a19 19 0 0 1 34-4 16 16 0 0 1 24 17" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" opacity="0.85" fill="none"/>
      </g>
      <g class="anim-snowflakes">
        <circle class="snow-flake flake-1" cx="28" cy="66" r="3" fill="#38bdf8" opacity="0.9"/>
        <circle class="snow-flake flake-2" cx="52" cy="76" r="3.5" fill="#38bdf8" opacity="0.9"/>
        <circle class="snow-flake flake-3" cx="74" cy="68" r="2.8" fill="#38bdf8" opacity="0.9"/>
      </g>
    </svg>`;
  }

  // 多云 / 阴天 / 默认：大太阳探头 + 饱满立体厚云 (纯净通透，无任何灰黑阴影)
  return `<svg class="scene-canvas scene-cloudy" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="sunPeepCore" cx="30%" cy="30%" r="70%">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="25%" stop-color="#fef08a"/>
        <stop offset="65%" stop-color="#f59e0b"/>
        <stop offset="100%" stop-color="#ea580c"/>
      </radialGradient>
      <radialGradient id="sunPeepGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.35"/>
        <stop offset="60%" stop-color="#fbbf24" stop-opacity="0.12"/>
        <stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="cloudFront" x1="16" y1="16" x2="84" y2="62" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#ffffff"/>
        <stop offset="35%" stop-color="#f8fafc"/>
        <stop offset="70%" stop-color="#e2e8f0"/>
        <stop offset="100%" stop-color="#cbd5e1"/>
      </linearGradient>
    </defs>
    <!-- 多云太阳露角与暖金微晕 -->
    <circle cx="28" cy="22" r="22" fill="url(#sunPeepGlow)" class="anim-sun-corona"/>
    <circle cx="28" cy="22" r="16" fill="url(#sunPeepCore)" class="anim-sun-peep"/>
    <!-- 飘浮立体厚云 (饱满大尺寸，精致边缘，无黑阴影) -->
    <g class="anim-cloud-float">
      <path d="M84 60H16a15 15 0 0 1-3.2-29.6A24 24 0 0 1 60 18a19 19 0 0 1 26 21 14 14 0 0 1-2 21z" fill="url(#cloudFront)" stroke="rgba(148, 163, 184, 0.4)" stroke-width="1.2"/>
      <path d="M22 30a19 19 0 0 1 34-4 16 16 0 0 1 24 17" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round" opacity="0.95" fill="none"/>
    </g>
  </svg>`;
}

/**
 * 获取本地缓存的天气数据（若未过期且数据源匹配）
 */
export function getCachedWeather(expectedProvider?: WeatherProviderType): WeatherData | null {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const data: WeatherData = JSON.parse(raw);
    if (!isValidLocationResult(data) || !Number.isFinite(data.temperature) || !Array.isArray(data.daily)) {
      return null;
    }
    if (expectedProvider && data.providerId && data.providerId !== expectedProvider) {
      return null;
    }
    const age = Date.now() - data.updatedAt;
    if (age >= 0 && age < CACHE_TTL) {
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

/**
 * 清除本地天气缓存（切换数据源或手动强制重载时调用）
 */
export function clearWeatherCache(): void {
  try {
    localStorage.removeItem(WEATHER_CACHE_KEY);
  } catch {}
}

export interface LocationResult {
  lat: number;
  lon: number;
  city: string;
}

export interface KnownCityEntry extends LocationResult {
  aliases?: readonly string[];
}

/**
 * 内置常见城市经纬度库（中国主要省会/直辖市/热门地级市 + 国际主要城市），
 * 供输入时零网络本地过滤及定位后离线就近城市名解析使用。
 */
export const KNOWN_CITIES: readonly KnownCityEntry[] = [
  // 直辖市与一线/新一线城市
  { city: '北京', lat: 39.9042, lon: 116.4074, aliases: ['beijing', 'peking', 'bj'] },
  { city: '上海', lat: 31.2304, lon: 121.4737, aliases: ['shanghai', 'sh'] },
  { city: '广州', lat: 23.1291, lon: 113.2644, aliases: ['guangzhou', 'canton', 'gz'] },
  { city: '广州天河', lat: 23.1271, lon: 113.3564, aliases: ['tianhe', 'guangzhou tianhe'] },
  { city: '深圳', lat: 22.5431, lon: 114.0579, aliases: ['shenzhen', 'sz'] },
  { city: '杭州', lat: 30.2741, lon: 120.1551, aliases: ['hangzhou', 'hz'] },
  { city: '成都', lat: 30.5728, lon: 104.0668, aliases: ['chengdu', 'cd'] },
  { city: '重庆', lat: 29.563, lon: 106.5516, aliases: ['chongqing', 'cq'] },
  { city: '天津', lat: 39.0842, lon: 117.2009, aliases: ['tianjin', 'tj'] },
  { city: '南京', lat: 32.0603, lon: 118.7969, aliases: ['nanjing', 'nj'] },
  { city: '苏州', lat: 31.2989, lon: 120.5853, aliases: ['suzhou'] },
  { city: '武汉', lat: 30.5928, lon: 114.3055, aliases: ['wuhan', 'wh'] },
  { city: '西安', lat: 34.3416, lon: 108.9398, aliases: ['xian', "xi'an"] },
  { city: '长沙', lat: 28.2282, lon: 112.9388, aliases: ['changsha'] },
  { city: '郑州', lat: 34.7466, lon: 113.6254, aliases: ['zhengzhou'] },
  { city: '青岛', lat: 36.0671, lon: 120.3826, aliases: ['qingdao'] },
  { city: '大连', lat: 38.914, lon: 121.6147, aliases: ['dalian'] },
  { city: '宁波', lat: 29.8683, lon: 121.544, aliases: ['ningbo'] },
  { city: '厦门', lat: 24.4798, lon: 118.0894, aliases: ['xiamen'] },
  { city: '福州', lat: 26.0745, lon: 119.2965, aliases: ['fuzhou'] },
  { city: '济南', lat: 36.6512, lon: 117.1201, aliases: ['jinan'] },
  { city: '合肥', lat: 31.8206, lon: 117.2272, aliases: ['hefei'] },
  { city: '昆明', lat: 25.0389, lon: 102.7183, aliases: ['kunming'] },
  { city: '贵阳', lat: 26.647, lon: 106.6302, aliases: ['guiyang'] },
  { city: '南宁', lat: 22.817, lon: 108.3665, aliases: ['nanning'] },
  { city: '海口', lat: 20.044, lon: 110.1999, aliases: ['haikou'] },
  { city: '三亚', lat: 18.2528, lon: 109.512, aliases: ['sanya'] },
  { city: '哈尔滨', lat: 45.8038, lon: 126.535, aliases: ['harbin', 'haerbin'] },
  { city: '长春', lat: 43.8171, lon: 125.3235, aliases: ['changchun'] },
  { city: '沈阳', lat: 41.8057, lon: 123.4315, aliases: ['shenyang'] },
  { city: '石家庄', lat: 38.0428, lon: 114.5149, aliases: ['shijiazhuang'] },
  { city: '太原', lat: 37.8706, lon: 112.5489, aliases: ['taiyuan'] },
  { city: '呼和浩特', lat: 40.8426, lon: 111.7492, aliases: ['hohhot', 'huhehaote'] },
  { city: '兰州', lat: 36.0611, lon: 103.8343, aliases: ['lanzhou'] },
  { city: '西宁', lat: 36.6171, lon: 101.7782, aliases: ['xining'] },
  { city: '银川', lat: 38.4872, lon: 106.2309, aliases: ['yinchuan'] },
  { city: '乌鲁木齐', lat: 43.8256, lon: 87.6168, aliases: ['urumqi', 'wulumuqi'] },
  { city: '拉萨', lat: 29.65, lon: 91.1, aliases: ['lhasa', 'lasa'] },
  { city: '南昌', lat: 28.682, lon: 115.8579, aliases: ['nanchang'] },
  // 热门地级市与港澳台
  { city: '无锡', lat: 31.4912, lon: 120.3119, aliases: ['wuxi'] },
  { city: '佛山', lat: 23.0215, lon: 113.1214, aliases: ['foshan'] },
  { city: '东莞', lat: 23.0207, lon: 113.7518, aliases: ['dongguan'] },
  { city: '珠海', lat: 22.271, lon: 113.5767, aliases: ['zhuhai'] },
  { city: '中山', lat: 22.5176, lon: 113.3928, aliases: ['zhongshan'] },
  { city: '惠州', lat: 23.1118, lon: 114.4162, aliases: ['huizhou'] },
  { city: '温州', lat: 27.9943, lon: 120.6994, aliases: ['wenzhou'] },
  { city: '嘉兴', lat: 30.7468, lon: 120.7555, aliases: ['jiaxing'] },
  { city: '绍兴', lat: 30.0303, lon: 120.5802, aliases: ['shaoxing'] },
  { city: '常州', lat: 31.8112, lon: 119.9741, aliases: ['changzhou'] },
  { city: '南通', lat: 31.9802, lon: 120.8943, aliases: ['nantong'] },
  { city: '泉州', lat: 24.8741, lon: 118.6757, aliases: ['quanzhou'] },
  { city: '烟台', lat: 37.4638, lon: 121.4479, aliases: ['yantai'] },
  { city: '徐州', lat: 34.2044, lon: 117.2859, aliases: ['xuzhou'] },
  { city: '洛阳', lat: 34.6197, lon: 112.454, aliases: ['luoyang'] },
  { city: '绵阳', lat: 31.4675, lon: 104.6796, aliases: ['mianyang'] },
  { city: '香港', lat: 22.3193, lon: 114.1694, aliases: ['hong kong', 'hk', 'hongkong'] },
  { city: '澳门', lat: 22.1987, lon: 113.5439, aliases: ['macau', 'macao'] },
  { city: '台北', lat: 25.033, lon: 121.5654, aliases: ['taipei'] },
  { city: '高雄', lat: 22.6273, lon: 120.3014, aliases: ['kaohsiung'] },
  // 国际主要城市
  { city: '东京', lat: 35.6762, lon: 139.6503, aliases: ['tokyo', '东京都'] },
  { city: '大阪', lat: 34.6937, lon: 135.5023, aliases: ['osaka'] },
  { city: '京都', lat: 35.0116, lon: 135.7681, aliases: ['kyoto'] },
  { city: '首尔', lat: 37.5665, lon: 126.978, aliases: ['seoul'] },
  { city: '新加坡', lat: 1.3521, lon: 103.8198, aliases: ['singapore', 'sg'] },
  { city: '曼谷', lat: 13.7563, lon: 100.5018, aliases: ['bangkok'] },
  { city: '吉隆坡', lat: 3.139, lon: 101.6869, aliases: ['kuala lumpur', 'kl'] },
  { city: '胡志明市', lat: 10.8231, lon: 106.6297, aliases: ['ho chi minh', 'saigon'] },
  { city: '马尼拉', lat: 14.5995, lon: 120.9842, aliases: ['manila'] },
  { city: '雅加达', lat: -6.2088, lon: 106.8456, aliases: ['jakarta'] },
  { city: '悉尼', lat: -33.8688, lon: 151.2093, aliases: ['sydney'] },
  { city: '墨尔本', lat: -37.8136, lon: 144.9631, aliases: ['melbourne'] },
  { city: '奥克兰', lat: -36.8509, lon: 174.7645, aliases: ['auckland'] },
  { city: '纽约', lat: 40.7128, lon: -74.006, aliases: ['new york', 'nyc'] },
  { city: '洛杉矶', lat: 34.0522, lon: -118.2437, aliases: ['los angeles', 'la'] },
  { city: '旧金山', lat: 37.7749, lon: -122.4194, aliases: ['san francisco', 'sf'] },
  { city: '西雅图', lat: 47.6062, lon: -122.3321, aliases: ['seattle'] },
  { city: '芝加哥', lat: 41.8781, lon: -87.6298, aliases: ['chicago'] },
  { city: '波士顿', lat: 42.3601, lon: -71.0589, aliases: ['boston'] },
  { city: '多伦多', lat: 43.6532, lon: -79.3832, aliases: ['toronto'] },
  { city: '温哥华', lat: 49.2827, lon: -123.1207, aliases: ['vancouver'] },
  { city: '伦敦', lat: 51.5072, lon: -0.1276, aliases: ['london'] },
  { city: '巴黎', lat: 48.8566, lon: 2.3522, aliases: ['paris'] },
  { city: '柏林', lat: 52.52, lon: 13.405, aliases: ['berlin'] },
  { city: '慕尼黑', lat: 48.1351, lon: 11.582, aliases: ['munich'] },
  { city: '法兰克福', lat: 50.1109, lon: 8.6821, aliases: ['frankfurt'] },
  { city: '阿姆斯特丹', lat: 52.3676, lon: 4.9041, aliases: ['amsterdam'] },
  { city: '苏黎世', lat: 47.3769, lon: 8.5417, aliases: ['zurich'] },
  { city: '马德里', lat: 40.4168, lon: -3.7038, aliases: ['madrid'] },
  { city: '罗马', lat: 41.9028, lon: 12.4964, aliases: ['rome'] },
  { city: '斯德哥尔摩', lat: 59.3293, lon: 18.0686, aliases: ['stockholm'] },
  { city: '迪拜', lat: 25.2048, lon: 55.2708, aliases: ['dubai'] },
  { city: '孟买', lat: 19.076, lon: 72.8777, aliases: ['mumbai'] },
  { city: '圣保罗', lat: -23.5505, lon: -46.6333, aliases: ['sao paulo'] }
];

export const POPULAR_CITIES: LocationResult[] = KNOWN_CITIES.slice(0, 8).map(
  ({ city, lat, lon }) => ({ city, lat, lon })
);

const CUSTOM_LOCATION_KEY = 'qipage_custom_location_v1';
const RECENT_CITIES_KEY = 'qipage_weather_cities_v1';
const MAX_RECENT_CITIES = 8;

function isValidLocationResult(value: unknown): value is LocationResult {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.lat === 'number' &&
    Number.isFinite(candidate.lat) &&
    Math.abs(candidate.lat) <= 90 &&
    typeof candidate.lon === 'number' &&
    Number.isFinite(candidate.lon) &&
    Math.abs(candidate.lon) <= 180 &&
    typeof candidate.city === 'string' &&
    candidate.city.trim().length > 0
  );
}

/**
 * 获取用户保存过、使用过的城市历史列表（按最近使用倒序，绝不包含未使用的默认预设城市）
 */
export function getRecentCities(): LocationResult[] {
  const list: LocationResult[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: LocationResult) => {
    const city = item.city.trim();
    if (!city || city === '当前位置') return;
    const key = city.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    list.push({ city, lat: item.lat, lon: item.lon });
  };

  let hasStoredKey = false;
  try {
    const raw = localStorage.getItem(RECENT_CITIES_KEY);
    if (raw !== null) {
      hasStoredKey = true;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (isValidLocationResult(item)) {
            pushUnique(item);
          }
        }
      }
    }
  } catch {}

  // 仅在首次升级尚未写入历史列表时，兼容带入旧版已存的单个自定义城市
  if (!hasStoredKey) {
    const saved = getSavedLocation();
    if (saved) {
      pushUnique(saved);
    }
  }

  return list.slice(0, MAX_RECENT_CITIES);
}

/**
 * 记录一次用户主动选择或定位成功的城市至已用城市列表
 */
export function recordRecentCity(loc: LocationResult): LocationResult[] {
  const city = loc.city.trim();
  if (!city || city === '当前位置' || !Number.isFinite(loc.lat) || !Number.isFinite(loc.lon)) {
    return getRecentCities();
  }
  const existing = getRecentCities().filter(
    item => item.city.trim().toLowerCase() !== city.toLowerCase()
  );
  const next = [{ city, lat: loc.lat, lon: loc.lon }, ...existing].slice(0, MAX_RECENT_CITIES);
  try {
    localStorage.setItem(RECENT_CITIES_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

/**
 * 从已用城市列表中移除指定城市
 */
export function removeRecentCity(cityName: string): LocationResult[] {
  const key = cityName.trim().toLowerCase();
  const next = getRecentCities().filter(item => item.city.trim().toLowerCase() !== key);
  try {
    localStorage.setItem(RECENT_CITIES_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

/**
 * 获取用户手动设定的自定义城市位置
 */
export function getSavedLocation(): LocationResult | null {
  try {
    const raw = localStorage.getItem(CUSTOM_LOCATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (isValidLocationResult(parsed)) {
      return parsed;
    }
  } catch {}
  return null;
}

/**
 * 保存用户选定的自定义城市，同步记录到已用城市列表，并清除旧天气缓存以触发即时刷新
 */
export function saveCustomLocation(loc: LocationResult): void {
  try {
    localStorage.setItem(CUSTOM_LOCATION_KEY, JSON.stringify(loc));
    localStorage.removeItem(WEATHER_CACHE_KEY);
  } catch {}
  recordRecentCity(loc);
}

/**
 * 清除用户自定义城市设置
 */
export function clearCustomLocation(): void {
  try {
    localStorage.removeItem(CUSTOM_LOCATION_KEY);
    localStorage.removeItem(WEATHER_CACHE_KEY);
  } catch {}
}

/**
 * 同步本地城市库即时过滤（绝不发起任何外部网络请求）。
 */
export function searchLocalCities(query: string): LocationResult[] {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const lower = trimmed.toLowerCase();
  const exact: LocationResult[] = [];
  const partial: LocationResult[] = [];
  const seen = new Set<string>();

  for (const entry of KNOWN_CITIES) {
    const cityLower = entry.city.toLowerCase();
    const aliasMatch = entry.aliases?.some(alias => alias.toLowerCase().includes(lower));
    const isExact =
      cityLower === lower || entry.aliases?.some(alias => alias.toLowerCase() === lower);
    const isPartial =
      cityLower.includes(lower) || lower.includes(cityLower) || Boolean(aliasMatch);

    if (!isExact && !isPartial) continue;
    if (seen.has(cityLower)) continue;
    seen.add(cityLower);
    const item: LocationResult = { city: entry.city, lat: entry.lat, lon: entry.lon };
    if (isExact) exact.push(item);
    else partial.push(item);
  }

  return [...exact, ...partial].slice(0, 10);
}

/**
 * 显式触发的全球城市搜索：结合本地城市库与 Open-Meteo Geocoding API（仅在用户按回车或点击搜索时调用）。
 */
export async function searchCityLocation(query: string): Promise<LocationResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const localMatches = searchLocalCities(trimmed);
  const merged: LocationResult[] = [...localMatches];
  const seen = new Set(merged.map(item => `${item.city.toLowerCase()}|${item.lat.toFixed(2)}|${item.lon.toFixed(2)}`));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(trimmed)}&count=8&language=zh&format=json`,
      { signal: controller.signal }
    );
    if (!res.ok) throw new Error('全球城市查询失败');
    const json = await res.json();
    if (Array.isArray(json.results)) {
      for (const item of json.results) {
        const lat = item?.latitude;
        const lon = item?.longitude;
        const rawName = String(item?.name || '').trim();
        const admin1 = String(item?.admin1 || '').trim();
        if (!isValidLocationResult({ city: rawName, lat, lon })) continue;
        const city = admin1 && !rawName.includes(admin1) ? `${rawName} · ${admin1}` : rawName;
        const key = `${city.toLowerCase()}|${lat.toFixed(2)}|${lon.toFixed(2)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push({ lat, lon, city });
      }
    }
    return merged;
  } catch (error) {
    if (localMatches.length) return localMatches;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export interface LocateOptions {
  /** 是否由用户主动点击触发实时定位；默认 false，绝不静默调用 geolocation */
  forceLive?: boolean;
  /** 严格模式（手动点击定位时开启）：失败直接抛出明确原因，不静默回退至默认城市 */
  strict?: boolean;
  /** 可选天气数据源配置：若已配置和风天气，优先使用其 Geo API 进行国内高精度逆地理编码 */
  weatherOptions?: WeatherFetchOptions;
}

/**
 * 本地离线就近城市名解析（基于内置经纬度库 + 用户已用城市），超阈值返回 null。
 */
export function findNearestKnownCity(lat: number, lon: number, maxDeg = 0.6): string | null {
  const candidates: LocationResult[] = [...getRecentCities(), ...KNOWN_CITIES];
  let bestCity: string | null = null;
  let bestDist = maxDeg;
  for (const item of candidates) {
    const dist = Math.hypot(item.lat - lat, item.lon - lon);
    if (dist < bestDist) {
      bestDist = dist;
      bestCity = item.city;
    }
  }
  return bestCity;
}

async function reverseGeocodeQWeather(
  lat: number,
  lon: number,
  options?: WeatherFetchOptions
): Promise<string | null> {
  if (options?.provider !== 'qweather') return null;
  const key = options.qweatherApiKey?.trim();
  const cleanHost = (options.qweatherApiHost?.trim() || '').replace(/^https:\/\//, '').replace(/\/$/, '');
  if (!key || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+qweatherapi\.com$/i.test(cleanHost)) {
    return null;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const loc = `${lon.toFixed(2)},${lat.toFixed(2)}`;
    const res = await fetch(`https://${cleanHost}/geo/v2/city/lookup?location=${loc}&lang=zh`, {
      signal: controller.signal,
      headers: { 'X-QW-Api-Key': key },
      redirect: 'error'
    });
    if (!res.ok) return null;
    const json = await res.json();
    const first = Array.isArray(json?.location) ? json.location[0] : null;
    if (json?.code === '200' && first) {
      const name = String(first.name || '').trim();
      const adm2 = String(first.adm2 || '').trim();
      if (adm2 && name && adm2 !== name && !name.includes(adm2)) {
        return `${adm2}${name}`.replace(/(市|区|县|特别行政区)$/, '');
      }
      if (name || adm2) {
        return (name || adm2).replace(/(市|区|县|特别行政区)$/, '') || name || adm2;
      }
    }
  } catch {
  } finally {
    clearTimeout(timer);
  }
  return null;
}

/**
 * 逆地理编码获取城市名称：
 * - 已配置和风天气时使用和风 Geo API；
 * - 否则完全基于内置常见城市库离线解析就近城市名，超阈值回退「当前位置」。
 */
async function reverseGeocode(
  lat: number,
  lon: number,
  weatherOptions?: WeatherFetchOptions
): Promise<string> {
  const qwCity = await reverseGeocodeQWeather(lat, lon, weatherOptions);
  if (qwCity) return qwCity;

  const nearest = findNearestKnownCity(lat, lon);
  if (nearest) return nearest;

  return '当前位置';
}

function getBrowserPosition(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

function formatGeolocationError(err: unknown): string {
  const code = typeof err === 'object' && err !== null && 'code' in err ? Number((err as { code?: unknown }).code) : 0;
  if (code === 1) {
    return '定位权限未开启，请在系统设置与 Chrome 浏览器中允许位置访问';
  }
  if (code === 2) {
    return '无法获取设备当前位置，请检查系统定位服务是否开启或手动搜索城市';
  }
  if (code === 3) {
    return '定位超时，请稍后重试或手动搜索城市';
  }
  return '无法获取当前位置，请检查定位权限或手动搜索城市';
}

/**
 * 探测地理位置：
 * - 默认模式 (`forceLive` 未开启)：仅返回用户已保存的城市，绝不静默调用浏览器定位，也不伪造任何默认城市；
 * - 主动点击定位 (`forceLive: true`)：调用浏览器 geolocation，使用真实坐标 + 本地离线就近解析（或和风 Geo API），
 *   定位失败抛出明确错误，绝不回落至广州天河。
 */
export async function detectLocation(options?: LocateOptions): Promise<LocationResult | null> {
  const forceLive = Boolean(options?.forceLive);

  // 1. 非用户主动触发定位：绝不静默调用 geolocation，直接返回已保存位置或 null
  if (!forceLive) {
    return getSavedLocation();
  }

  // 2. 仅在用户主动触发定位时调用浏览器原生定位
  if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
    try {
      let pos: GeolocationPosition;
      try {
        // 桌面端优先使用非高精度定位（Wi-Fi / 系统定位更快且不易因无 GPS 硬件超时）
        pos = await getBrowserPosition({
          timeout: 8000,
          maximumAge: 0,
          enableHighAccuracy: false
        });
      } catch (firstErr) {
        const code =
          typeof firstErr === 'object' && firstErr !== null && 'code' in firstErr
            ? Number((firstErr as { code?: unknown }).code)
            : 0;
        if (code === 1) {
          throw firstErr;
        }
        pos = await getBrowserPosition({
          timeout: 10000,
          maximumAge: 0,
          enableHighAccuracy: true
        });
      }

      const lat = pos.coords.latitude;
      const lon = pos.coords.longitude;
      const city = await reverseGeocode(lat, lon, options?.weatherOptions);
      return { lat, lon, city };
    } catch (err) {
      throw new Error(formatGeolocationError(err));
    }
  }

  throw new Error('当前浏览器不支持地理定位，请手动搜索城市');
}

/**
 * 解析和风天气 (QWeather) 图标代码与气象类型
 */
export function parseQWeatherCode(icon: string | number, isDay = true): { text: string; type: WeatherConditionType } {
  const code = Number(icon);
  if (code === 100) {
    return { text: isDay ? '晴' : '晴朗', type: isDay ? 'clear' : 'clear-night' };
  }
  if (code === 150) {
    return { text: '晴夜', type: 'clear-night' };
  }
  if (code >= 101 && code <= 103) {
    return { text: isDay ? '多云' : '晴夜多云', type: isDay ? 'cloudy' : 'clear-night' };
  }
  if (code >= 151 && code <= 153) {
    return { text: '多云', type: 'cloudy' };
  }
  if (code === 104) {
    return { text: '阴天', type: 'overcast' };
  }
  if (code >= 300 && code <= 304) {
    return { text: code >= 302 ? '雷阵雨' : '阵雨', type: code >= 302 ? 'thunderstorm' : 'rain' };
  }
  if (code >= 305 && code <= 399) {
    const text = code === 305 ? '小雨' : code === 306 ? '中雨' : code === 307 ? '大雨' : code === 308 ? '暴雨' : '雨';
    return { text, type: 'rain' };
  }
  if (code >= 400 && code <= 499) {
    const text = code === 400 ? '小雪' : code === 401 ? '中雪' : code === 402 ? '大雪' : code === 403 ? '暴雪' : '雪';
    return { text, type: 'snow' };
  }
  if (code >= 500 && code <= 502) {
    return { text: code === 502 ? '霾' : '雾', type: 'fog' };
  }
  if (code >= 503 && code <= 515) {
    return { text: '扬沙浮尘', type: 'wind' };
  }
  return { text: '多云', type: 'cloudy' };
}

/**
 * 1. Open-Meteo 全球卫星数值气象数据源（免 Key 默认兜底）
 */
export async function fetchWeatherOpenMeteo(
  lat: number,
  lon: number,
  cityName: string,
  options?: { skipCache?: boolean }
): Promise<WeatherData> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,surface_pressure&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max&hourly=temperature_2m,weather_code,is_day&timezone=auto`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  const res = await fetch(url, { signal: controller.signal });
  clearTimeout(timer);

  if (!res.ok) {
    throw new Error(`Open-Meteo 气象数据获取失败 (${res.status})`);
  }

  const json = await res.json();
  const current = json.current || {};
  const daily = json.daily || {};
  const hourly = json.hourly || {};

  const isDay = current.is_day !== 0;
  const weatherCode = Number(current.weather_code ?? 0);
  const parsed = parseWmoCode(weatherCode, isDay);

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
    updatedAt: Date.now(),
    providerId: 'open-meteo',
    providerName: 'Open-Meteo'
  };

  if (!options?.skipCache) {
    saveCachedWeather(weatherData);
  }
  return weatherData;
}

/**
 * 2. 和风天气 (QWeather) - 中国气象局 CMA 官方站点实况与精准预报
 */
export async function fetchWeatherQWeather(
  lat: number,
  lon: number,
  cityName: string,
  apiKey: string,
  apiHost?: string,
  options?: { skipCache?: boolean }
): Promise<WeatherData> {
  const loc = `${lon.toFixed(2)},${lat.toFixed(2)}`;
  const cleanHost = (apiHost?.trim() || '').replace(/^https:\/\//, '').replace(/\/$/, '');
  if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+qweatherapi\.com$/i.test(cleanHost)) {
    throw new Error('请填写有效的和风专属 API Host（qweatherapi.com 域名）');
  }
  const baseUrl = `https://${cleanHost}/v7`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const [nowRes, hourlyRes, dailyRes] = await Promise.all([
      fetch(`${baseUrl}/weather/now?location=${loc}`, { signal: controller.signal, headers: { 'X-QW-Api-Key': apiKey }, redirect: 'error' }),
      fetch(`${baseUrl}/weather/24h?location=${loc}`, { signal: controller.signal, headers: { 'X-QW-Api-Key': apiKey }, redirect: 'error' }),
      fetch(`${baseUrl}/weather/7d?location=${loc}`, { signal: controller.signal, headers: { 'X-QW-Api-Key': apiKey }, redirect: 'error' })
    ]);
    clearTimeout(timer);

    if (!nowRes.ok || !dailyRes.ok) {
      throw new Error(`和风天气请求失败 (HTTP ${!nowRes.ok ? nowRes.status : dailyRes.status})`);
    }

    const [nowJson, hourlyJson, dailyJson] = await Promise.all([
      nowRes.json(),
      hourlyRes.json(),
      dailyRes.json()
    ]);

    if (nowJson.code !== '200') {
      const errMap: Record<string, string> = {
        '401': '和风天气 Key 无效或未启用 (401)',
        '402': '超过和风天气每日调用配额 (402)',
        '403': '和风天气未授权该接口或专属 API Host 错误 (403)',
        '404': '未查询到对应位置的气象站数据 (404)'
      };
      throw new Error(errMap[nowJson.code] || '和风天气返回无效数据');
    }

    const now = nowJson.now || {};
    const dailyList: any[] = dailyJson.daily || [];
    const hourlyList: any[] = hourlyJson.hourly || [];

    const nowHour = new Date().getHours();
    const isDay = nowHour >= 6 && nowHour < 18;
    const parsed = parseQWeatherCode(now.icon || '101', isDay);

    const formattedHourly: HourlyForecastItem[] = hourlyList.slice(0, 24).map((h: any) => {
      const fxTime = String(h.fxTime || '');
      const timeStr = fxTime.includes('T') ? fxTime.split('T')[1].slice(0, 5) : fxTime.slice(0, 5);
      const hourNum = parseInt(timeStr.slice(0, 2), 10);
      const hourIsDay = hourNum >= 6 && hourNum < 18;
      const hParsed = parseQWeatherCode(h.icon || '101', hourIsDay);
      return {
        time: timeStr,
        temp: Math.round(Number(h.temp ?? 0)),
        weatherCode: Number(h.icon ?? 0),
        conditionType: hParsed.type,
        isDay: hourIsDay
      };
    });

    const weekDayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const formattedDaily: DailyForecastItem[] = dailyList.slice(0, 7).map((d: any, idx: number) => {
      const dateStr = String(d.fxDate || '');
      const dateObj = new Date(dateStr + 'T00:00:00');
      const dayLabel = idx === 0 ? '今天' : idx === 1 ? '明天' : weekDayNames[dateObj.getDay()];
      const dParsed = parseQWeatherCode(d.iconDay || '101', true);
      const rainEstimate = d.precip ? Math.min(100, Math.round(Number(d.precip) * 20)) : 0;
      return {
        date: `${dayLabel} · ${dateStr.slice(5)}`,
        weatherCode: Number(d.iconDay ?? 0),
        conditionText: d.textDay || dParsed.text,
        conditionType: dParsed.type,
        tempMax: Math.round(Number(d.tempMax ?? 0)),
        tempMin: Math.round(Number(d.tempMin ?? 0)),
        rainProb: rainEstimate
      };
    });

    const todayDaily = dailyList[0] || {};
    const weatherData: WeatherData = {
      city: cityName,
      lat,
      lon,
      temperature: Math.round(Number(now.temp ?? 0)),
      apparentTemperature: Math.round(Number(now.feelsLike ?? now.temp ?? 0)),
      humidity: Math.round(Number(now.humidity ?? 0)),
      windSpeed: Math.round(Number(now.windSpeed ?? 0)),
      pressure: Math.round(Number(now.pressure ?? 1013)),
      uvIndex: Math.round(Number(todayDaily.uvIndex ?? 0)),
      precipitationProb: Math.round(Number(hourlyList[0]?.pop ?? (todayDaily.precip ? 25 : 0))),
      weatherCode: Number(now.icon ?? 0),
      conditionText: now.text || parsed.text,
      conditionType: parsed.type,
      isDay,
      tempMax: Math.round(Number(todayDaily.tempMax ?? now.temp ?? 0)),
      tempMin: Math.round(Number(todayDaily.tempMin ?? now.temp ?? 0)),
      sunrise: todayDaily.sunrise || '--:--',
      sunset: todayDaily.sunset || '--:--',
      hourly: formattedHourly,
      daily: formattedDaily,
      updatedAt: Date.now(),
      providerId: 'qweather',
      providerName: '和风天气'
    };

    if (!options?.skipCache) {
      saveCachedWeather(weatherData);
    }
    return weatherData;
  } finally {
    clearTimeout(timer);
  }
}

export interface WeatherFetchOptions {
  provider?: WeatherProviderType;
  qweatherApiKey?: string;
  qweatherApiHost?: string;
}

/**
 * 统一气象数据调度中心：根据用户设定路由至和风或 Open-Meteo，并支持自动平滑兜底
 */
export async function fetchWeather(
  lat: number,
  lon: number,
  cityName: string,
  options?: WeatherFetchOptions
): Promise<WeatherData> {
  const provider = options?.provider || 'open-meteo';

  if (provider === 'qweather') {
    const key = options?.qweatherApiKey?.trim();
    const host = options?.qweatherApiHost?.trim();
    if (key) {
      try {
        return await fetchWeatherQWeather(lat, lon, cityName, key, host);
      } catch (err) {
        console.warn('[qipage] 和风天气不可用，使用 Open-Meteo');
        const fallback = await fetchWeatherOpenMeteo(lat, lon, cityName);
        fallback.fallbackNotice = `和风天气暂不可用 (${(err as Error).message})，已切换 Open-Meteo 兜底`;
        return fallback;
      }
    } else {
      const fallback = await fetchWeatherOpenMeteo(lat, lon, cityName);
      fallback.fallbackNotice = '未配置和风 API Key，已使用 Open-Meteo 默认数据源';
      return fallback;
    }
  }


  return await fetchWeatherOpenMeteo(lat, lon, cityName);
}

/**
 * 直接测试验证指定的天气服务配置（不走静默兜底，向用户直接反馈真实结果）
 */
export async function testWeatherProvider(
  provider: WeatherProviderType,
  options: {
    qweatherApiKey?: string;
    qweatherApiHost?: string;
    lat?: number;
    lon?: number;
    cityName?: string;
  }
): Promise<{ success: boolean; message: string; data?: WeatherData }> {
  const lat = options.lat ?? 39.9042;
  const lon = options.lon ?? 116.4074;
  const cityName = options.cityName ?? '北京';

  if (provider === 'open-meteo') {
    try {
      const data = await fetchWeatherOpenMeteo(lat, lon, cityName, { skipCache: true });
      return { success: true, message: 'Open-Meteo 连接成功', data };
    } catch (e) {
      return { success: false, message: `Open-Meteo 连接异常: ${(e as Error).message}` };
    }
  }

  if (provider === 'qweather') {
    const key = options.qweatherApiKey?.trim();
    if (!key) {
      return { success: false, message: '请先输入和风天气 API Key' };
    }
    try {
      const data = await fetchWeatherQWeather(lat, lon, cityName, key, options.qweatherApiHost, { skipCache: true });
      return { success: true, message: '和风天气连接成功', data };
    } catch (e) {
      return { success: false, message: (e as Error).message };
    }
  }


  return { success: false, message: '未知的天气服务商' };
}

/**
 * =========================================================================
 * Clock-Weather-Card iOS 风格温度渐变条与指标计算引擎
 * =========================================================================
 */

export class Rgb {
  constructor(public r: number, public g: number, public b: number) {}
  toRgbString(): string {
    return `rgb(${this.r}, ${this.g}, ${this.b})`;
  }
}

export const GRADIENT_STOPS: [number, Rgb][] = [
  [-20, new Rgb(0, 60, 98)],     // dark blue
  [-10, new Rgb(120, 162, 204)], // colder blue
  [0,   new Rgb(164, 195, 210)], // ice blue
  [10,  new Rgb(121, 210, 179)], // turquoise / mint
  [20,  new Rgb(252, 245, 112)], // warm yellow
  [30,  new Rgb(255, 150, 79)],  // orange
  [40,  new Rgb(255, 192, 159)]  // coral / red
];

export function linearizeColor(temp: number, left: [number, Rgb], right: [number, Rgb]): Rgb {
  const [tempLeft, colorLeft] = left;
  const [tempRight, colorRight] = right;
  const ratio = Math.max(0, Math.min(1, (temp - tempLeft) / (tempRight - tempLeft)));
  return new Rgb(
    Math.round(colorLeft.r + ratio * (colorRight.r - colorLeft.r)),
    Math.round(colorLeft.g + ratio * (colorRight.g - colorLeft.g)),
    Math.round(colorLeft.b + ratio * (colorRight.b - colorLeft.b))
  );
}

export function getColorForTemperature(temp: number): Rgb {
  if (temp <= GRADIENT_STOPS[0][0]) return GRADIENT_STOPS[0][1];
  if (temp >= GRADIENT_STOPS[GRADIENT_STOPS.length - 1][0]) return GRADIENT_STOPS[GRADIENT_STOPS.length - 1][1];
  for (let i = 1; i < GRADIENT_STOPS.length; i++) {
    if (temp <= GRADIENT_STOPS[i][0]) {
      return linearizeColor(temp, GRADIENT_STOPS[i - 1], GRADIENT_STOPS[i]);
    }
  }
  return GRADIENT_STOPS[GRADIENT_STOPS.length - 1][1];
}

export function calculateBarRangePercents(
  minTemp: number,
  maxTemp: number,
  minTempDay: number,
  maxTempDay: number
): { startPercent: number; endPercent: number } {
  if (maxTemp === minTemp) {
    return { startPercent: 0, endPercent: 100 };
  }
  const startPercent = (100 / (maxTemp - minTemp)) * (minTempDay - minTemp);
  const endPercent = (100 / (maxTemp - minTemp)) * (maxTempDay - minTemp);
  return {
    startPercent: Math.max(0, Math.min(100, Math.round(startPercent * 10) / 10)),
    endPercent: Math.max(0, Math.min(100, Math.round(endPercent * 10) / 10))
  };
}

export function calculateCurrentTempIndicator(
  minTempDay: number,
  maxTempDay: number,
  currentTemp: number | null
): { indicatorPosition: number; moveRight: number } | null {
  if (currentTemp === null) return null;
  const clampedTemp = Math.max(minTempDay, Math.min(maxTempDay, currentTemp));
  if (maxTempDay === minTempDay) {
    return { indicatorPosition: 50, moveRight: 0.5 };
  }
  const indicatorPosition = (100 / (maxTempDay - minTempDay)) * (clampedTemp - minTempDay);
  const moveRight = (clampedTemp - minTempDay) / (maxTempDay - minTempDay);
  return {
    indicatorPosition: Math.round(indicatorPosition * 10) / 10,
    moveRight: Math.round(moveRight * 100) / 100
  };
}

export function createGradientString(minTempDay: number, maxTempDay: number): string {
  if (minTempDay === maxTempDay) {
    const c = getColorForTemperature(minTempDay);
    return `${c.toRgbString()} 0%, ${c.toRgbString()} 100%`;
  }
  const cStart = getColorForTemperature(minTempDay);
  const cEnd = getColorForTemperature(maxTempDay);

  const intermediateStops: { pos: number; color: Rgb }[] = [];
  for (const [t, color] of GRADIENT_STOPS) {
    if (t > minTempDay && t < maxTempDay) {
      const pos = ((t - minTempDay) / (maxTempDay - minTempDay)) * 100;
      intermediateStops.push({ pos: Math.round(pos), color });
    }
  }

  const parts = [`${cStart.toRgbString()} 0%`];
  for (const stop of intermediateStops) {
    parts.push(`${stop.color.toRgbString()} ${stop.pos}%`);
  }
  parts.push(`${cEnd.toRgbString()} 100%`);
  return parts.join(', ');
}

