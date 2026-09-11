import { DEFAULT_LAYOUT, normalizeLayout } from '../utils/layout';
import type { UserConfig, ShortcutItem } from '../types';

export const DEFAULT_SHORTCUTS: ShortcutItem[] = [
  { id: 'sc_google', name: 'Google', url: 'https://www.google.com', createdAt: 1 },
  { id: 'sc_github', name: 'GitHub', url: 'https://github.com', createdAt: 2 },
  { id: 'sc_bilibili', name: '哔哩哔哩', url: 'https://www.bilibili.com', createdAt: 3 },
  { id: 'sc_v2ex', name: 'V2EX', url: 'https://www.v2ex.com', createdAt: 4 },
  { id: 'sc_chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com', createdAt: 5 }
];

export const DEFAULT_GRADIENTS_LIGHT = [
  'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
  'linear-gradient(135deg, #2af598 0%, #009efd 100%)',
  'linear-gradient(135deg, #ff9a9e 0%, #fecfef 99%, #fecfef 100%)',
  'linear-gradient(135deg, #a1c4fd 0%, #c2e9fb 100%)',
  'linear-gradient(135deg, #e0c3fc 0%, #8ec5fc 100%)',
  'linear-gradient(135deg, #fbc2eb 0%, #a6c1ee 100%)'
];

export const DEFAULT_GRADIENTS_DARK = [
  'linear-gradient(135deg, #0f2027 0%, #203a43 50%, #2c5364 100%)',
  'linear-gradient(135deg, #1f4037 0%, #99f2c8 100%)',
  'linear-gradient(135deg, #141e30 0%, #243b55 100%)',
  'linear-gradient(135deg, #232526 0%, #414345 100%)',
  'linear-gradient(135deg, #16222a 0%, #3a6073 100%)',
  'linear-gradient(135deg, #1e130c 0%, #9a8478 100%)'
];

export const DEFAULT_CONFIG: UserConfig = {
  layout: DEFAULT_LAYOUT,
  theme: 'system',
  bgType: 'solid',
  bgColorLight: '#f8fafc',
  bgColorDark: '#0f172a',
  bgGradientLight: DEFAULT_GRADIENTS_LIGHT[0],
  bgGradientDark: DEFAULT_GRADIENTS_DARK[0],
  bgMaskOpacity: 0,
  weatherProvider: 'qweather',
  qweatherApiKey: 'f94cdd0bff9d42f59472199049e2fa50',
  qweatherApiHost: 'nf3wt4t4hr.re.qweatherapi.com',
  amapApiKey: '',
  shortcuts: DEFAULT_SHORTCUTS,
  showBookmarksBar: true
};

const STORAGE_KEY = 'qipage_user_config';

/**
 * 获取当前用户配置，保证深浅背景具备完整默认值
 */
export function normalizeConfig(stored: Partial<UserConfig> | null = {}): UserConfig {
  stored ??= {};
  return {
    ...DEFAULT_CONFIG, ...stored,
    theme: stored.bgType === 'browser' ? 'system' : stored.theme || DEFAULT_CONFIG.theme,
    layout: normalizeLayout(stored.layout),
    bgColorLight: stored.bgColorLight || (stored.bgColor && !isDarkColor(stored.bgColor) ? stored.bgColor : DEFAULT_CONFIG.bgColorLight),
    bgColorDark: stored.bgColorDark || (stored.bgColor && isDarkColor(stored.bgColor) ? stored.bgColor : DEFAULT_CONFIG.bgColorDark),
    bgGradientLight: stored.bgGradientLight || stored.bgGradient || DEFAULT_CONFIG.bgGradientLight,
    bgGradientDark: stored.bgGradientDark || DEFAULT_CONFIG.bgGradientDark,
    bgMaskOpacity: typeof stored.bgMaskOpacity === 'number' ? Math.max(0, Math.min(100, stored.bgMaskOpacity)) : DEFAULT_CONFIG.bgMaskOpacity,
    weatherProvider: (stored.weatherProvider === 'qweather' || stored.weatherProvider === 'amap' || stored.weatherProvider === 'open-meteo')
      ? stored.weatherProvider
      : DEFAULT_CONFIG.weatherProvider,
    qweatherApiKey: typeof stored.qweatherApiKey === 'string' && stored.qweatherApiKey.trim() !== ''
      ? stored.qweatherApiKey.trim()
      : DEFAULT_CONFIG.qweatherApiKey,
    qweatherApiHost: typeof stored.qweatherApiHost === 'string' && stored.qweatherApiHost.trim() !== ''
      ? stored.qweatherApiHost.trim()
      : DEFAULT_CONFIG.qweatherApiHost,
    amapApiKey: typeof stored.amapApiKey === 'string' ? stored.amapApiKey.trim() : '',
    shortcuts: stored.shortcuts || structuredClone(DEFAULT_SHORTCUTS),
    showBookmarksBar: typeof stored.showBookmarksBar === 'boolean' ? stored.showBookmarksBar : (DEFAULT_CONFIG.showBookmarksBar ?? true)
  };
}
export async function getConfig(): Promise<UserConfig> {
  let stored: Partial<UserConfig> | null = null;
  // 1. 优先从 chrome.storage.local 读取
  if (typeof chrome !== 'undefined' && chrome?.storage?.local) {
    try {
      const data = await chrome.storage.local.get(STORAGE_KEY);
      if (data && data[STORAGE_KEY]) {
        stored = data[STORAGE_KEY];
      }
    } catch (e) {
      console.warn('[qipage] chrome.storage.local.get 异常:', e);
    }
  }

  // 2. 降级兜底：从 localStorage 读取，防止扩展重新加载时偶发性存储空白
  if (!stored && typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        stored = JSON.parse(raw);
        // 自动将 localStorage 数据回填至 chrome.storage.local，保持两端数据一致
        if (typeof chrome !== 'undefined' && chrome?.storage?.local) {
          chrome.storage.local.set({ [STORAGE_KEY]: stored }).catch(() => {});
        }
      }
    } catch (_) {}
  }

  return normalizeConfig(stored);
}

/**
 * 粗略判定色值是否偏深
 */
function isDarkColor(hex: string): boolean {
  if (!hex || !hex.startsWith('#')) return false;
  const c = hex.replace('#', '');
  if (c.length !== 6) return false;
  const r = parseInt(c.slice(0, 2), 16);
  const g = parseInt(c.slice(2, 4), 16);
  const b = parseInt(c.slice(4, 6), 16);
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness < 128;
}

/**
 * 保存用户配置（双重持久化：chrome.storage.local + localStorage）
 */
let saveQueue: Promise<unknown> = Promise.resolve();
export function saveConfig(config: Partial<UserConfig>): Promise<UserConfig> {
  const patch = structuredClone(config);
  const write = async (): Promise<UserConfig> => {
    const updated = normalizeConfig({ ...await getConfig(), ...patch });

    // 1. 同步镜像写入 localStorage，提供毫秒级就绪与离线跨生命周期保障
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
        if (typeof (window as any)?.QipageAppearance?.cache === 'function') {
          (window as any).QipageAppearance.cache(updated);
        }
      } catch (e) {
        console.warn('[qipage] 写入 localStorage 异常:', e);
      }
    }

    // 2. 写入 chrome.storage.local（核心持久化）
    if (typeof chrome === 'undefined' || !chrome?.storage?.local) {
      // 在非扩展环境中仍能依靠 localStorage 正常运行，若处于预期扩展环境但缺失则抛出
      if (typeof window !== 'undefined' && (window as any).chrome?.runtime?.id) {
        throw new Error('扩展存储不可用');
      }
    } else {
      await chrome.storage.local.set({ [STORAGE_KEY]: updated });
    }

    return updated;
  };

  const task = saveQueue.then(write);
  saveQueue = task.catch(() => {});
  return task;
}

/**
 * 监听配置变更（多标签页即时同步）
 */
export function onConfigChange(callback: (newConfig: UserConfig) => void): () => void {
  if (typeof chrome === 'undefined' || !chrome?.storage?.onChanged) {
    return () => {};
  }
  const listener = (changes: { [key: string]: chrome.storage.StorageChange }, areaName: string) => {
    if (areaName === 'local' && changes[STORAGE_KEY]?.newValue) {
      callback(normalizeConfig(changes[STORAGE_KEY].newValue));
    }
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
