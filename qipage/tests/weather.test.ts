import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  parseWmoCode,
  parseQWeatherCode,
  fetchWeatherQWeather,
  getWeatherIconSvg,
  getCachedWeather,
  saveCachedWeather,
  clearWeatherCache,
  testWeatherProvider,
  type WeatherData
} from '../src/utils/weather';

let store: Record<string, string> = {};
const mockLocalStorage = {
  getItem: (key: string) => store[key] ?? null,
  setItem: (key: string, value: string) => { store[key] = value; },
  removeItem: (key: string) => { delete store[key]; },
  clear: () => { store = {}; }
};
vi.stubGlobal('localStorage', mockLocalStorage);

describe('weather utility module', () => {
  beforeEach(() => {
    mockLocalStorage.clear();
  });

  describe('parseWmoCode', () => {
    it('correctly maps sunny day code 0', () => {
      const day = parseWmoCode(0, true);
      expect(day.text).toBe('晴');
      expect(day.type).toBe('clear');

      const night = parseWmoCode(0, false);
      expect(night.text).toBe('晴朗');
      expect(night.type).toBe('clear-night');
    });

    it('correctly maps cloudy codes 1 and 2', () => {
      const res = parseWmoCode(2, true);
      expect(res.text).toBe('多云');
      expect(res.type).toBe('cloudy');
    });

    it('correctly maps overcast code 3', () => {
      const res = parseWmoCode(3, true);
      expect(res.text).toBe('阴天');
      expect(res.type).toBe('overcast');
    });

    it('correctly maps rain codes 51-67 and 80-82', () => {
      expect(parseWmoCode(53, true).type).toBe('rain');
      expect(parseWmoCode(61, true).type).toBe('rain');
      expect(parseWmoCode(65, true).type).toBe('rain');
      expect(parseWmoCode(81, true).type).toBe('rain');
    });

    it('correctly maps snow codes 71-77 and 85-86', () => {
      expect(parseWmoCode(71, true).type).toBe('snow');
      expect(parseWmoCode(85, true).type).toBe('snow');
    });

    it('correctly maps thunderstorm code 95', () => {
      const res = parseWmoCode(95, true);
      expect(res.text).toBe('雷阵雨');
      expect(res.type).toBe('thunderstorm');
    });

    it('correctly maps fog code 45', () => {
      const res = parseWmoCode(45, true);
      expect(res.text).toBe('大雾');
      expect(res.type).toBe('fog');
    });
  });

  describe('getWeatherIconSvg', () => {
    it('generates valid svg elements for all conditions', () => {
      const conditions = [
        'clear',
        'clear-night',
        'cloudy',
        'overcast',
        'rain',
        'thunderstorm',
        'snow',
        'fog',
        'wind'
      ] as const;

      for (const cond of conditions) {
        const svg = getWeatherIconSvg(cond, 32);
        expect(svg).toContain('<svg');
        expect(svg).toContain('class="weather-anim-svg"');
        expect(svg).toContain('</svg>');
      }
    });

    it('contains sun spin animation on clear', () => {
      const svg = getWeatherIconSvg('clear', 32);
      expect(svg).toContain('anim-sun-spin');
      expect(svg).toContain('anim-sun-pulse');
    });

    it('contains raindrops on rain', () => {
      const svg = getWeatherIconSvg('rain', 32);
      expect(svg).toContain('anim-raindrops');
      expect(svg).toContain('rain-drop');
    });
  });

  describe('caching mechanism', () => {
    const mockData: WeatherData = {
      city: '上海',
      lat: 31.23,
      lon: 121.47,
      temperature: 24,
      apparentTemperature: 23,
      humidity: 60,
      windSpeed: 10,
      pressure: 1013,
      uvIndex: 4,
      precipitationProb: 0,
      weatherCode: 0,
      conditionText: '晴',
      conditionType: 'clear',
      isDay: true,
      tempMax: 27,
      tempMin: 18,
      sunrise: '05:30',
      sunset: '18:10',
      hourly: [],
      daily: [],
      updatedAt: Date.now()
    };

    it('saves and retrieves cached weather within TTL', () => {
      expect(getCachedWeather()).toBeNull();
      saveCachedWeather(mockData);

      const retrieved = getCachedWeather();
      expect(retrieved).not.toBeNull();
      expect(retrieved?.city).toBe('上海');
      expect(retrieved?.temperature).toBe(24);
    });

    it('returns null if cached weather is older than 30 minutes', () => {
      const expiredData = {
        ...mockData,
        updatedAt: Date.now() - 31 * 60 * 1000
      };
      saveCachedWeather(expiredData);
      expect(getCachedWeather()).toBeNull();
    });

    it('accepts valid weather without a saved city and rejects incomplete cache data', async () => {
      const { loadCurrentWeather } = await import('../src/newtab/lib/weather-helpers');
      saveCachedWeather(mockData);
      expect(await loadCurrentWeather({})).toMatchObject({ status: 'ok', fromCache: true, data: mockData });
      saveCachedWeather({ ...mockData, daily: null } as unknown as WeatherData);
      expect(await loadCurrentWeather({})).toMatchObject({ status: 'unconfigured', data: null });
    });
  });

  describe('location management and defaults', () => {
    it('returns null on fresh install without calling geolocation or falling back to 广州天河', async () => {
      const { detectLocation } = await import('../src/utils/weather');
      const { loadCurrentWeather } = await import('../src/newtab/lib/weather-helpers');
      const getCurrentPosition = vi.fn();
      const fetchSpy = vi.fn();
      vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } });
      vi.stubGlobal('fetch', fetchSpy);

      const loc = await detectLocation();
      expect(loc).toBeNull();
      expect(getCurrentPosition).not.toHaveBeenCalled();

      const outcome = await loadCurrentWeather({
        weatherEnabled: true,
        weatherProvider: 'open-meteo',
        qweatherApiKey: '',
        qweatherApiHost: ''
      });
      expect(outcome).toEqual({
        status: 'unconfigured',
        data: null,
        fromCache: false,
        fallbackNotice: null
      });
      expect(getCurrentPosition).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();

      vi.unstubAllGlobals();
      vi.stubGlobal('localStorage', mockLocalStorage);
    });

    it('persists and retrieves custom location correctly', async () => {
      const { getSavedLocation, saveCustomLocation, clearCustomLocation } = await import('../src/utils/weather');
      expect(getSavedLocation()).toBeNull();

      const custom = { city: '深圳', lat: 22.54, lon: 114.05 };
      saveCustomLocation(custom);

      const retrieved = getSavedLocation();
      expect(retrieved).not.toBeNull();
      expect(retrieved?.city).toBe('深圳');
      expect(retrieved?.lat).toBe(22.54);

      clearCustomLocation();
      expect(getSavedLocation()).toBeNull();
    });

    it('filters built-in cities locally with zero network requests and queries Open-Meteo on explicit search', async () => {
      const { searchLocalCities, searchCityLocation } = await import('../src/utils/weather');
      const fetchSpy = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          results: [{ name: '苏黎世', admin1: '苏黎世州', latitude: 47.3769, longitude: 8.5417 }]
        })
      });
      vi.stubGlobal('fetch', fetchSpy);

      const local = searchLocalCities('广州');
      expect(local.length).toBeGreaterThan(0);
      expect(local.some(r => r.city.includes('广州'))).toBe(true);
      expect(fetchSpy).not.toHaveBeenCalled();

      const remote = await searchCityLocation('苏黎世');
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const calledUrl = String(fetchSpy.mock.calls[0][0]);
      expect(calledUrl).toContain('geocoding-api.open-meteo.com');
      expect(calledUrl).not.toContain('nominatim.openstreetmap.org');
      expect(remote.some(r => r.city === '苏黎世 · 苏黎世州')).toBe(true);

      vi.unstubAllGlobals();
      vi.stubGlobal('localStorage', mockLocalStorage);
    });

    it('retains local matches on geocoder failure and distinguishes offline from no results', async () => {
      const { searchWeatherCities } = await import('../src/newtab/lib/weather-helpers');
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }));
      try {
        expect(await searchWeatherCities('杭州')).toMatchObject({ ok: true, results: [{ city: '杭州' }] });
        expect(await searchWeatherCities('不存在的城市')).toMatchObject({ ok: false, error: expect.stringContaining('网络') });
      } finally {
        vi.unstubAllGlobals();
        vi.stubGlobal('localStorage', mockLocalStorage);
      }
    });

    it('keeps only saved/used cities without default presets and supports removal', async () => {
      const {
        getRecentCities,
        saveCustomLocation,
        recordRecentCity,
        removeRecentCity
      } = await import('../src/utils/weather');

      expect(getRecentCities()).toEqual([]);

      saveCustomLocation({ city: '杭州', lat: 30.27, lon: 120.15 });
      recordRecentCity({ city: '东京', lat: 35.68, lon: 139.69 });
      recordRecentCity({ city: '杭州', lat: 30.27, lon: 120.15 });

      expect(getRecentCities().map(c => c.city)).toEqual(['杭州', '东京']);

      removeRecentCity('杭州');
      expect(getRecentCities().map(c => c.city)).toEqual(['东京']);

      removeRecentCity('东京');
      expect(getRecentCities()).toEqual([]);
    });

    it('strict live geolocation resolves real coordinates and retries high accuracy on timeout', async () => {
      const { detectLocation, saveCustomLocation } = await import('../src/utils/weather');
      saveCustomLocation({ city: '北京', lat: 39.9, lon: 116.4 });

      const getCurrentPosition = vi
        .fn()
        .mockImplementationOnce((_ok, err) => err({ code: 3, message: 'Timeout' }))
        .mockImplementationOnce((ok) =>
          ok({ coords: { latitude: 35.6895, longitude: 139.6917 } })
        );
      const fetchSpy = vi.fn();
      vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } });
      vi.stubGlobal('fetch', fetchSpy);

      const loc = await detectLocation({ forceLive: true, strict: true });
      expect(getCurrentPosition).toHaveBeenCalledTimes(2);
      expect(getCurrentPosition.mock.calls[0][2]).toMatchObject({
        enableHighAccuracy: false,
        maximumAge: 0
      });
      expect(getCurrentPosition.mock.calls[1][2]).toMatchObject({
        enableHighAccuracy: true,
        maximumAge: 0
      });
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(loc?.city).toBe('东京');
      expect(loc?.lat).toBeCloseTo(35.6895, 3);
      vi.unstubAllGlobals();
      vi.stubGlobal('localStorage', mockLocalStorage);
    });

    it('uses the configured QWeather geo endpoint only after an explicit location request', async () => {
      const { detectLocation } = await import('../src/utils/weather');
      const getCurrentPosition = vi.fn(success => success({ coords: { latitude: 30.27, longitude: 120.15 } }));
      const request = vi.fn().mockResolvedValue({
        ok: true, json: async () => ({ code: '200', location: [{ adm2: '杭州', name: '西湖区' }] })
      });
      vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } });
      vi.stubGlobal('fetch', request);
      const weatherOptions = {
        provider: 'qweather' as const, qweatherApiKey: 'fixture-key', qweatherApiHost: 'fixture.xy.qweatherapi.com'
      };
      try {
        expect(await detectLocation({ weatherOptions })).toBeNull();
        expect(getCurrentPosition).not.toHaveBeenCalled();
        expect(request).not.toHaveBeenCalled();
        expect(await detectLocation({ forceLive: true, weatherOptions })).toEqual({
          city: '杭州西湖', lat: 30.27, lon: 120.15
        });
        expect(request).toHaveBeenCalledTimes(1);
        expect(request).toHaveBeenCalledWith(
          'https://fixture.xy.qweatherapi.com/geo/v2/city/lookup?location=120.15,30.27&lang=zh',
          expect.objectContaining({ headers: { 'X-QW-Api-Key': 'fixture-key' }, redirect: 'error' })
        );
      } finally {
        vi.unstubAllGlobals();
        vi.stubGlobal('localStorage', mockLocalStorage);
      }
    });

    it('strict live geolocation throws clear error on permission denied instead of falling back to 广州天河', async () => {
      const { detectLocation } = await import('../src/utils/weather');
      const getCurrentPosition = vi.fn((_ok, err) => err({ code: 1, message: 'Denied' }));
      vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } });

      await expect(detectLocation({ forceLive: true, strict: true })).rejects.toThrow('定位权限未开启');
      expect(getCurrentPosition).toHaveBeenCalledTimes(1);
      vi.unstubAllGlobals();
      vi.stubGlobal('localStorage', mockLocalStorage);
    });

    it('strict live geolocation never lies with 广州天河 when reverse geocode fails on distant coordinates', async () => {
      const { detectLocation } = await import('../src/utils/weather');
      const getCurrentPosition = vi.fn((ok) =>
        ok({ coords: { latitude: 64.1466, longitude: -21.9426 } })
      );
      vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } });
      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);

      const loc = await detectLocation({ forceLive: true, strict: true });
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(loc?.city).toBe('当前位置');
      expect(loc?.lat).toBeCloseTo(64.1466, 3);
      vi.unstubAllGlobals();
      vi.stubGlobal('localStorage', mockLocalStorage);
    });
  });

  describe('cinematic card helpers', () => {
    it('formats sun status text for day and night', async () => {
      const { getSunStatusText } = await import('../src/utils/weather');
      const dayData = { isDay: true, sunset: '18:08', sunrise: '06:12' } as any;
      expect(getSunStatusText(dayData)).toBe('Sunset at 18:08');

      const nightData = { isDay: false, sunset: '18:08', sunrise: '06:12' } as any;
      expect(getSunStatusText(nightData)).toBe('Sunrise at 06:12');
    });

    it('maps condition to correct card theme class', async () => {
      const { getCardThemeClass } = await import('../src/utils/weather');
      expect(getCardThemeClass('clear', true)).toBe('weather-card-sunny');
      expect(getCardThemeClass('clear', false)).toBe('weather-card-night');
      expect(getCardThemeClass('clear-night', false)).toBe('weather-card-night');
      expect(getCardThemeClass('rain', true)).toBe('weather-card-rainy');
      expect(getCardThemeClass('thunderstorm', true)).toBe('weather-card-thunder');
      expect(getCardThemeClass('cloudy', true)).toBe('weather-card-cloudy');
    });

    it('generates valid cinematic scene svg for sunny, night and rain', async () => {
      const { getCinematicSceneHtml } = await import('../src/utils/weather');
      const sunScene = getCinematicSceneHtml('clear', true);
      expect(sunScene).toContain('scene-sun');
      expect(sunScene).toContain('anim-sun-pulse');

      const moonScene = getCinematicSceneHtml('clear', false);
      expect(moonScene).toContain('scene-moon');
      expect(moonScene).toContain('anim-moon');

      const rainScene = getCinematicSceneHtml('rain', true);
      expect(rainScene).toContain('scene-rain');
      expect(rainScene).toContain('anim-rain-streaks');
    });
  });

  describe('Clock-Weather-Card Math & Gradient Engine', () => {
    it('calculates bar range percentages accurately', async () => {
      const { calculateBarRangePercents } = await import('../src/utils/weather');
      // Global range: 10°C to 30°C. Day range: 15°C to 25°C.
      const res = calculateBarRangePercents(10, 30, 15, 25);
      expect(res.startPercent).toBe(25);
      expect(res.endPercent).toBe(75);

      // Handle equal min and max
      const singleTemp = calculateBarRangePercents(20, 20, 20, 20);
      expect(singleTemp.startPercent).toBe(0);
      expect(singleTemp.endPercent).toBe(100);
    });

    it('calculates current temperature indicator position', async () => {
      const { calculateCurrentTempIndicator } = await import('../src/utils/weather');
      // Day range: 10°C to 20°C, current: 15°C
      const res = calculateCurrentTempIndicator(10, 20, 15);
      expect(res).not.toBeNull();
      expect(res?.indicatorPosition).toBe(50);
      expect(res?.moveRight).toBe(0.5);

      // Null when current temp is null
      expect(calculateCurrentTempIndicator(10, 20, null)).toBeNull();

      // Clamped when current temp is slightly outside
      const clamped = calculateCurrentTempIndicator(10, 20, 25);
      expect(clamped?.indicatorPosition).toBe(100);
    });

    it('creates linear gradient string based on temperature range', async () => {
      const { createGradientString } = await import('../src/utils/weather');
      const grad = createGradientString(15, 28);
      expect(grad).toContain('rgb(');
      expect(grad).toContain('0%');
      expect(grad).toContain('100%');

      // Equal temperatures
      const singleGrad = createGradientString(20, 20);
      expect(singleGrad).toContain('0%');
      expect(singleGrad).toContain('100%');
    });
  });

  describe('QWeather parser and cache provider filtering', () => {
    it('correctly maps QWeather codes to condition types', () => {
      expect(parseQWeatherCode('100', true).type).toBe('clear');
      expect(parseQWeatherCode('100', false).type).toBe('clear-night');
      expect(parseQWeatherCode('150').type).toBe('clear-night');
      expect(parseQWeatherCode('101', true).type).toBe('cloudy');
      expect(parseQWeatherCode('104').type).toBe('overcast');
      expect(parseQWeatherCode('302').type).toBe('thunderstorm');
      expect(parseQWeatherCode('305').type).toBe('rain');
      expect(parseQWeatherCode('400').type).toBe('snow');
      expect(parseQWeatherCode('501').type).toBe('fog');
    });

    it('invalidates cache when expectedProvider does not match cached provider', () => {
      const sampleData: WeatherData = {
        city: '广州天河',
        lat: 23.1271,
        lon: 113.3564,
        temperature: 26,
        apparentTemperature: 28,
        humidity: 60,
        windSpeed: 10,
        pressure: 1012,
        uvIndex: 5,
        precipitationProb: 0,
        weatherCode: 0,
        conditionText: '晴',
        conditionType: 'clear',
        isDay: true,
        tempMax: 30,
        tempMin: 22,
        sunrise: '06:00',
        sunset: '18:30',
        hourly: [],
        daily: [],
        updatedAt: Date.now(),
        providerId: 'open-meteo'
      };

      saveCachedWeather(sampleData);
      // Same provider matches
      expect(getCachedWeather('open-meteo')).not.toBeNull();
      // Different provider returns null to trigger fresh fetch
      expect(getCachedWeather('qweather')).toBeNull();

      // Clear cache works
      clearWeatherCache();
      expect(getCachedWeather()).toBeNull();
    });

    it('rejects missing and foreign hosts before sending credentials', async () => {
      const fetcher = vi.fn();
      vi.stubGlobal('fetch', fetcher);
      for (const host of ['', 'evil.example', 'valid.qweatherapi.com.evil.example', 'valid.qweatherapi.com@evil.example']) {
        await expect(fetchWeatherQWeather(23, 113, 'Fixture', 'fixture-key', host)).rejects.toThrow('API Host');
      }
      expect(fetcher).not.toHaveBeenCalled();
    });
    it('keeps credentials out of URLs and rejects redirects', async () => {
      const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ code: '401' }) });
      vi.stubGlobal('fetch', fetcher);
      await expect(fetchWeatherQWeather(23, 113, 'Fixture', 'fixture-key', 'fixture.xy.qweatherapi.com')).rejects.toThrow('401');
      expect(fetcher).toHaveBeenCalledTimes(3);
      for (const [url, options] of fetcher.mock.calls) {
        expect(url).not.toContain('fixture-key');
        expect(options.headers['X-QW-Api-Key']).toBe('fixture-key');
        expect(options.redirect).toBe('error');
      }
    });

    it('validates required keys when testing providers', async () => {
      const qRes = await testWeatherProvider('qweather', { qweatherApiKey: '' });
      expect(qRes.success).toBe(false);
      expect(qRes.message).toContain('请先输入和风天气 API Key');

    });
  });
});


