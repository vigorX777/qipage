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
  'linear-gradient(135deg, #f8fafc 0%, #e8edf3 50%, #d5dde6 100%)',
  'linear-gradient(135deg, #fdf8f2 0%, #f7ece0 50%, #eddcc8 100%)',
  'linear-gradient(135deg, #f2faf6 0%, #def2e8 50%, #c4e5d6 100%)',
  'linear-gradient(135deg, #f3f8fd 0%, #e2effa 50%, #cbdff2 100%)',
  'linear-gradient(135deg, #fdf4f5 0%, #f9e2e6 50%, #edd3df 100%)',
  'linear-gradient(135deg, #f2faf8 0%, #dcf3ee 50%, #c1e7e0 100%)',
  'linear-gradient(135deg, #f6f5fc 0%, #ece9f8 50%, #dad6f0 100%)'
];

export const DEFAULT_GRADIENTS_DARK = [
  'linear-gradient(135deg, #22272d 0%, #1c2025 50%, #15191e 100%)',
  'linear-gradient(135deg, #30261d 0%, #261d15 50%, #1c150e 100%)',
  'linear-gradient(135deg, #172d23 0%, #12221b 50%, #0e1914 100%)',
  'linear-gradient(135deg, #18273b 0%, #131e2d 50%, #0e1622 100%)',
  'linear-gradient(135deg, #321d26 0%, #26151c 50%, #1b0e14 100%)',
  'linear-gradient(135deg, #142f2f 0%, #0f2323 50%, #0b1a1a 100%)',
  'linear-gradient(135deg, #231b37 0%, #1a1429 50%, #130e1e 100%)'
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
  multiEngineShortcut: 'Tab + Tab',
  searchHistoryEnabled: true,
  weatherEnabled: true,
  weatherProvider: 'open-meteo',
  qweatherApiKey: '',
  qweatherApiHost: '',
  shortcuts: DEFAULT_SHORTCUTS
};

const STORAGE_KEY = 'qipage_user_config';

function normalizeShortcut(val: unknown): string {
  if (val === undefined || val === null) return 'Tab + Tab';
  if (val === 'double-tab') return 'Tab + Tab';
  if (val === 'alt-enter') return 'Alt + Enter';
  if (val === 'alt-m') return 'Alt + M';
  if (val === 'none') return '';
  if (typeof val === 'string') return val.trim();
  return 'Tab + Tab';
}

/**
 * 获取当前用户配置，保证深浅背景具备完整默认值
 */
export function normalizeConfig(stored: Partial<UserConfig> | null = {}): UserConfig {
  stored ??= {};
  const { amapApiKey: _retiredKey, ...supported } = stored as Partial<UserConfig> & { amapApiKey?: string };
  stored = supported;
  return {
    ...DEFAULT_CONFIG, ...stored,
    theme: stored.bgType === 'browser' ? 'system' : stored.theme || DEFAULT_CONFIG.theme,
    layout: normalizeLayout(stored.layout),
    bgColorLight: stored.bgColorLight || (stored.bgColor && !isDarkColor(stored.bgColor) ? stored.bgColor : DEFAULT_CONFIG.bgColorLight),
    bgColorDark: stored.bgColorDark || (stored.bgColor && isDarkColor(stored.bgColor) ? stored.bgColor : DEFAULT_CONFIG.bgColorDark),
    bgGradientLight: stored.bgGradientLight || stored.bgGradient || DEFAULT_CONFIG.bgGradientLight,
    bgGradientDark: stored.bgGradientDark || DEFAULT_CONFIG.bgGradientDark,
    bgMaskOpacity: typeof stored.bgMaskOpacity === 'number' ? Math.max(0, Math.min(100, stored.bgMaskOpacity)) : DEFAULT_CONFIG.bgMaskOpacity,
    multiEngineShortcut: normalizeShortcut(stored.multiEngineShortcut),
    searchHistoryEnabled: stored.searchHistoryEnabled !== false,
    weatherProvider: (stored.weatherProvider === 'qweather' || stored.weatherProvider === 'open-meteo')
      ? stored.weatherProvider
      : DEFAULT_CONFIG.weatherProvider,
    qweatherApiKey: typeof stored.qweatherApiKey === 'string' && stored.qweatherApiKey.trim() !== ''
      ? stored.qweatherApiKey.trim()
      : DEFAULT_CONFIG.qweatherApiKey,
    qweatherApiHost: typeof stored.qweatherApiHost === 'string' && stored.qweatherApiHost.trim() !== ''
      ? stored.qweatherApiHost.trim()
      : DEFAULT_CONFIG.qweatherApiHost,
    weatherEnabled: stored.weatherEnabled !== false,
    shortcuts: stored.shortcuts || structuredClone(DEFAULT_SHORTCUTS)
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
