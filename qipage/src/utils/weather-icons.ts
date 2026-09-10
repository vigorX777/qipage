/**
 * Basmilius Weather Icons mapper and resolver
 * Inspired by pkissling/clock-weather-card and basmilius/weather-icons
 */

export type WeatherConditionCode =
  | 'clear'
  | 'clear-night'
  | 'cloudy'
  | 'overcast'
  | 'partlycloudy'
  | 'partly-cloudy'
  | 'rain'
  | 'rainy'
  | 'pouring'
  | 'snow'
  | 'snowy'
  | 'thunderstorm'
  | 'lightning'
  | 'fog';

/**
 * Resolves standard weather conditions or WMO conditions to the exact Basmilius icon filename.
 */
export function resolveBasmiliusIconName(condition: string, isDay = true): string {
  const norm = condition.toLowerCase().trim();

  switch (norm) {
    case 'clear':
    case 'sunny':
      return isDay ? 'clear-day' : 'clear-night';

    case 'clear-night':
      return 'clear-night';

    case 'cloudy':
    case 'partlycloudy':
    case 'partly-cloudy':
      return isDay ? 'partly-cloudy-day' : 'partly-cloudy-night';

    case 'overcast':
      return 'cloudy';

    case 'rain':
    case 'rainy':
      return isDay ? 'partly-cloudy-day-rain' : 'partly-cloudy-night-rain';

    case 'pouring':
    case 'heavy-rain':
      return 'rain';

    case 'raindrop':
      return 'raindrop';

    case 'raindrops':
      return 'raindrops';

    case 'thunderstorm':
    case 'lightning':
    case 'lightning-rainy':
      return isDay ? 'thunderstorms-day' : 'thunderstorms-night';

    case 'snow':
    case 'snowy':
    case 'snowy-rainy':
    case 'sleet':
      return 'snow';

    case 'fog':
    case 'mist':
    case 'haze':
      return isDay ? 'fog-day' : 'fog-night';

    default:
      return isDay ? 'partly-cloudy-day' : 'partly-cloudy-night';
  }
}

/**
 * Returns the public web path to the Basmilius SVG icon.
 */
export function getBasmiliusIconUrl(condition: string, isDay = true, animated = true): string {
  const folder = animated ? 'svg' : 'svg-static';
  const name = resolveBasmiliusIconName(condition, isDay);
  return `/weather-icons/fill/${folder}/${name}.svg`;
}

/**
 * Renders an img tag for the Basmilius icon.
 */
export function renderBasmiliusIconHtml(
  condition: string,
  isDay = true,
  animated = true,
  className = '',
  alt = ''
): string {
  const url = getBasmiliusIconUrl(condition, isDay, animated);
  const altAttr = alt || condition;
  return `<img src="${url}" class="${className}" alt="${altAttr}" loading="lazy" aria-hidden="true" />`;
}
