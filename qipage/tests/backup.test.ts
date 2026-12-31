import { describe, it, expect } from 'vitest';
import {
  BACKUP_APP,
  BACKUP_SCHEMA_VERSION,
  MAX_BACKUP_FILE_BYTES,
  createBackupFilename,
  createBackupPayload,
  isSafeCssGradient,
  parseBackupJson,
  serializeBackup
} from '../src/storage/backup';
import {
  DEFAULT_CONFIG,
  DEFAULT_GRADIENTS_DARK,
  DEFAULT_GRADIENTS_LIGHT
} from '../src/storage/config';
import type { UserConfig } from '../src/types';

const SAMPLE_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
const SAMPLE_SVG_DATA_URL = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCI+PC9zdmc+';

function sampleConfig(overrides: Partial<UserConfig> = {}): UserConfig {
  return {
    ...DEFAULT_CONFIG,
    theme: 'dark',
    bgType: 'gradient',
    bgColorLight: '#f1f5f9',
    bgColorDark: '#111827',
    bgGradientLight: DEFAULT_GRADIENTS_LIGHT[3],
    bgGradientDark: DEFAULT_GRADIENTS_DARK[3],
    bgMaskOpacity: 35,
    wallpaperRevision: 'rev-local-only-123',
    layout: { iconSize: 68, iconRadius: 50, rows: 4, columns: 8 },
    multiEngineShortcut: 'Alt + M',
    multiEngineTargets: ['chatgpt', 'deepseek'],
    searchHistoryEnabled: false,
    weatherEnabled: true,
    weatherProvider: 'open-meteo',
    qweatherApiKey: '',
    qweatherApiHost: '',
    shortcuts: [
      {
        id: 'sc_custom_1',
        name: 'GitHub',
        url: 'https://github.com',
        customIcon: SAMPLE_PNG_DATA_URL,
        bgColor: '#1e293b',
        createdAt: 1700000001
      },
      {
        id: 'sc_custom_2',
        name: 'Docs',
        url: 'https://developer.chrome.com',
        customIcon: SAMPLE_SVG_DATA_URL,
        libraryIcon: { collection: 'lucide', name: 'book-open', color: '#3b82f6' },
        bgColor: 'transparent',
        createdAt: 1700000002
      }
    ],
    ...overrides
  };
}

describe('config backup export & import', () => {
  it('keeps the qipage backup identifier and distinguishes absent, empty and filtered AI tabs', () => {
    const payload = createBackupPayload({
      config: sampleConfig({ searchTabsEnabled: false, enabledAiServices: [] }),
      customLocation: null, appVersion: '3.3.0'
    });
    expect(payload.app).toBe('qipage');
    expect(payload.config).toMatchObject({ searchTabsEnabled: false, enabledAiServices: [] });
    expect(parseBackupJson(serializeBackup(payload)).config).toMatchObject({
      searchTabsEnabled: false, enabledAiServices: [], multiEngineTargets: ['chatgpt', 'deepseek']
    });
    delete payload.config.searchTabsEnabled;
    delete payload.config.enabledAiServices;
    const legacy = parseBackupJson(serializeBackup(payload)).config;
    expect(legacy).toMatchObject({
      searchTabsEnabled: true, enabledAiServices: ['chatgpt', 'grok', 'gemini', 'deepseek', 'claude']
    });
    expect(legacy.shortcuts).toEqual(payload.config.shortcuts);
    const parse = (fields: object) => parseBackupJson(JSON.stringify({
      ...payload, config: { ...payload.config, ...fields }
    })).config;
    expect(parse({ enabledAiServices: ['gemini', 'chatgpt', 'google', 'gemini', null] }).enabledAiServices)
      .toEqual(['chatgpt', 'gemini']);
    expect(parse({ enabledAiServices: ['other'] }).enabledAiServices).toEqual([]);
    expect(() => parse({ enabledAiServices: 'grok' })).toThrow('标签列表格式无效');
    expect(() => parse({ searchTabsEnabled: 'false' })).toThrow('标签开关格式无效');
  });

  it('round-trips config, shortcuts/icons, multiEngineTargets and location while stripping plaintext QWeather API key on export', () => {
    const now = new Date(2026, 11, 7, 16, 45, 0);
    const payload = createBackupPayload({
      config: sampleConfig({
        weatherProvider: 'qweather',
        qweatherApiKey: 'qw-test-secret-key',
        qweatherApiHost: 'demo.xy.qweatherapi.com'
      }),
      customLocation: { city: '深圳南山', lat: 22.5333, lon: 113.9304 },
      appVersion: '3.3.0',
      now
    });

    expect(payload.app).toBe(BACKUP_APP);
    expect(payload.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(payload.config.wallpaperRevision).toBeUndefined();
    expect(payload.config.qweatherApiKey).toBe('');
    expect(createBackupFilename(now)).toBe('qi-config-2026-12-07.json');

    const json = serializeBackup(payload);
    expect(json).not.toContain('qw-test-secret-key');
    const imported = parseBackupJson(json, { hasLocalWallpaper: false });

    expect(imported.config).toMatchObject({
      theme: 'dark',
      bgType: 'gradient',
      bgColorLight: '#f1f5f9',
      bgColorDark: '#111827',
      bgGradientLight: DEFAULT_GRADIENTS_LIGHT[3],
      bgGradientDark: DEFAULT_GRADIENTS_DARK[3],
      bgMaskOpacity: 35,
      layout: { iconSize: 68, iconRadius: 50, rows: 4, columns: 8 },
      multiEngineShortcut: 'Alt + M',
      multiEngineTargets: ['chatgpt', 'deepseek'],
      searchHistoryEnabled: false,
      weatherEnabled: true,
      weatherProvider: 'open-meteo',
      qweatherApiKey: '',
      qweatherApiHost: 'demo.xy.qweatherapi.com'
    });
    expect(imported.config.shortcuts).toHaveLength(2);
    expect(imported.config.shortcuts[0]).toMatchObject({
      id: 'sc_custom_1',
      name: 'GitHub',
      url: 'https://github.com',
      customIcon: SAMPLE_PNG_DATA_URL,
      bgColor: '#1e293b'
    });
    expect(imported.config.shortcuts[1]).toMatchObject({
      id: 'sc_custom_2',
      customIcon: SAMPLE_SVG_DATA_URL,
      libraryIcon: { collection: 'lucide', name: 'book-open', color: '#3b82f6' },
      bgColor: 'transparent'
    });
    expect(imported.customLocation).toEqual({ city: '深圳南山', lat: 22.5333, lon: 113.9304 });
    expect(imported.summary).toMatchObject({
      appVersion: '3.3.0',
      shortcutCount: 2,
      customIconCount: 2,
      hasQWeatherCredentials: false,
      customLocationCity: '深圳南山'
    });
    expect(imported.summary.warnings.some(w => w.includes('Open-Meteo'))).toBe(true);
  });

  it('remains backward compatible when importing legacy backups containing QWeather API key and resultViewPreferences', () => {
    const legacyRaw = JSON.stringify({
      app: BACKUP_APP,
      schemaVersion: 1,
      appVersion: '3.2.2',
      exportedAt: '2026-12-07T08:00:00.000Z',
      config: {
        ...sampleConfig({
          weatherProvider: 'qweather',
          qweatherApiKey: 'qw-test-secret-key',
          qweatherApiHost: 'demo.xy.qweatherapi.com'
        }),
        multiEngineTargets: ['google', 'grok']
      },
      customLocation: { city: '深圳南山', lat: 22.5333, lon: 113.9304 },
      resultViewPreferences: { width: 1080, height: 640, fontSize: 16 }
    });

    const imported = parseBackupJson(legacyRaw, { hasLocalWallpaper: false });
    expect(imported.config.weatherProvider).toBe('qweather');
    expect(imported.config.qweatherApiKey).toBe('qw-test-secret-key');
    expect(imported.config.qweatherApiHost).toBe('demo.xy.qweatherapi.com');
    expect(imported.config.multiEngineTargets).toEqual(['grok']);
    expect(imported.summary.hasQWeatherCredentials).toBe(true);
    expect(imported.summary.warnings).toEqual([]);
  });

  it('downgrades image background to solid when target browser has no local wallpaper, and preserves local wallpaper when present', () => {
    const json = serializeBackup(createBackupPayload({
      config: sampleConfig({ bgType: 'image', theme: 'light' }),
      customLocation: null,
      appVersion: '3.3.0'
    }));

    const withoutWallpaper = parseBackupJson(json, { hasLocalWallpaper: false });
    expect(withoutWallpaper.config.bgType).toBe('solid');
    expect(withoutWallpaper.summary.warnings.some(w => w.includes('自定义壁纸'))).toBe(true);

    const withWallpaper = parseBackupJson(json, {
      hasLocalWallpaper: true,
      localWallpaperRevision: 'target-rev-999'
    });
    expect(withWallpaper.config.bgType).toBe('image');
    expect(withWallpaper.config.wallpaperRevision).toBe('target-rev-999');
    expect(withWallpaper.summary.warnings).toEqual([]);
  });

  it('validates QWeather host and downgrades provider to open-meteo when credentials are incomplete', () => {
    const badHost = serializeBackup({
      app: BACKUP_APP,
      schemaVersion: 1,
      appVersion: '2.3.0',
      exportedAt: new Date().toISOString(),
      config: sampleConfig({
        weatherProvider: 'qweather',
        qweatherApiKey: 'only-key',
        qweatherApiHost: 'evil.example.com'
      }),
      customLocation: null
    });

    const parsed = parseBackupJson(badHost);
    expect(parsed.config.qweatherApiHost).toBe('');
    expect(parsed.config.weatherProvider).toBe('open-meteo');
    expect(parsed.summary.hasQWeatherCredentials).toBe(false);
    expect(parsed.summary.warnings.some(w => w.includes('API Host'))).toBe(true);
    expect(parsed.summary.warnings.some(w => w.includes('Open-Meteo'))).toBe(true);
  });

  it('accepts all built-in silk gradients and blocks CSS injection payloads', () => {
    for (const gradient of [...DEFAULT_GRADIENTS_LIGHT, ...DEFAULT_GRADIENTS_DARK]) {
      expect(isSafeCssGradient(gradient)).toBe(true);
    }
    expect(isSafeCssGradient('linear-gradient(red, url(https://evil.test/x.png))')).toBe(false);
    expect(isSafeCssGradient('linear-gradient(red, blue); background: url(https://evil.test)')).toBe(false);
    expect(isSafeCssGradient('expression(alert(1))')).toBe(false);

    const injected = serializeBackup({
      app: BACKUP_APP,
      schemaVersion: 1,
      appVersion: '2.3.0',
      exportedAt: new Date().toISOString(),
      config: sampleConfig({
        bgGradientLight: 'linear-gradient(red, blue); background-image: url(https://evil.test)',
        bgColorLight: 'red; position:fixed'
      }),
      customLocation: null
    });
    const parsed = parseBackupJson(injected);
    expect(parsed.config.bgGradientLight).toBe(DEFAULT_GRADIENTS_LIGHT[0]);
    expect(parsed.config.bgColorLight).toBe(DEFAULT_CONFIG.bgColorLight);
  });

  it('round-trips soft-mist background type and sanitizes unknown mist preset ids', () => {
    const mistJson = serializeBackup(createBackupPayload({
      config: sampleConfig({ bgType: 'mist', bgMistPreset: 'coral-dawn' }),
      customLocation: null,
      appVersion: '3.3.0'
    }));
    const restored = parseBackupJson(mistJson);
    expect(restored.config.bgType).toBe('mist');
    expect(restored.config.bgMistPreset).toBe('coral-dawn');
    expect(restored.summary.backgroundLabel).toBe('柔雾 · 珊瑚晓');
    expect(restored.summary.warnings).toEqual([]);

    const badMistJson = serializeBackup({
      app: BACKUP_APP,
      schemaVersion: 1,
      appVersion: '3.3.0',
      exportedAt: new Date().toISOString(),
      config: sampleConfig({ bgType: 'mist', bgMistPreset: 'unknown-mist' }),
      customLocation: null
    });
    const sanitized = parseBackupJson(badMistJson);
    expect(sanitized.config.bgType).toBe('mist');
    expect(sanitized.config.bgMistPreset).toBe('glacier-mist');
    expect(sanitized.summary.warnings.some(w => w.includes('柔雾背景预设无效'))).toBe(true);
  });

  it('sanitizes malicious shortcut URLs, unsafe custom icons, duplicate IDs and invalid location/prefs', () => {
    const raw = JSON.stringify({
      app: BACKUP_APP,
      schemaVersion: 1,
      appVersion: '2.3.0',
      exportedAt: '2026-12-07T08:00:00.000Z',
      config: {
        ...sampleConfig(),
        multiEngineShortcut: '',
        shortcuts: [
          { id: 'dup', name: 'Safe Site', url: 'example.com', customIcon: 'javascript:alert(1)', bgColor: 'url(x)', createdAt: 10 },
          { id: 'dup', name: 'Second Safe', url: 'https://second.example', createdAt: 20 },
          { id: 'xss', name: 'Evil', url: 'javascript:alert(1)', createdAt: 30 }
        ]
      },
      customLocation: { city: 'Bad', lat: 999, lon: 113 },
      resultViewPreferences: { width: 100, height: 9999, fontSize: 50 }
    });

    const parsed = parseBackupJson(raw);
    expect(parsed.config.multiEngineShortcut).toBe('');
    expect(parsed.config.shortcuts).toHaveLength(2);
    expect(parsed.config.shortcuts[0].url).toBe('https://example.com');
    expect(parsed.config.shortcuts[0].customIcon).toBeUndefined();
    expect(parsed.config.shortcuts[0].bgColor).toBeUndefined();
    expect(parsed.config.shortcuts[0].id).not.toBe(parsed.config.shortcuts[1].id);
    expect(parsed.customLocation).toBeNull();
    expect(parsed.summary.warnings.some(w => w.includes('无效或非法网址'))).toBe(true);
    expect(parsed.summary.warnings.some(w => w.includes('自定义图标格式无效'))).toBe(true);
  });

  it('allows intentionally empty shortcut list and rejects malformed or incompatible files', () => {
    const emptyShortcuts = serializeBackup(createBackupPayload({
      config: sampleConfig({ shortcuts: [] }),
      customLocation: null,
      appVersion: '3.3.0'
    }));
    expect(parseBackupJson(emptyShortcuts).config.shortcuts).toEqual([]);

    expect(() => parseBackupJson('')).toThrow('为空');
    expect(() => parseBackupJson('{bad json')).toThrow('JSON');
    expect(() => parseBackupJson(JSON.stringify({ app: 'other', schemaVersion: 1, config: { shortcuts: [] } }))).toThrow('「启」配置文件');
    expect(() => parseBackupJson(JSON.stringify({ app: BACKUP_APP, schemaVersion: 99, config: { shortcuts: [] } }))).toThrow('高于当前「启」');
    expect(() => parseBackupJson(JSON.stringify({ app: BACKUP_APP, schemaVersion: 1, config: { shortcuts: 'bad' } }))).toThrow('快捷方式格式无效');
    expect(() => parseBackupJson('x'.repeat(MAX_BACKUP_FILE_BYTES + 1))).toThrow('10MB');
  });
});
