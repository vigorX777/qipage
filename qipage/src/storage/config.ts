import { DEFAULT_LAYOUT, normalizeLayout } from '../utils/layout';
import {
  DEFAULT_SOFT_MIST_ID,
  DEFAULT_SOFT_MIST_PRESET,
  findSoftMistPresetById
} from '../newtab/soft-mist-presets';
import { AI_SERVICES, normalizeEnabledAiServices, normalizeMultiEngineTargets } from '../utils/ai-launch';
import type { UserConfig, ShortcutItem } from '../types';

export const DEFAULT_SHORTCUTS_ZH: ShortcutItem[] = [
  { id: 'sc_github', name: 'GitHub', url: 'https://github.com', createdAt: 1 },
  { id: 'sc_bilibili', name: '哔哩哔哩', url: 'https://www.bilibili.com', createdAt: 2 },
  { id: 'sc_zhihu', name: '知乎', url: 'https://www.zhihu.com', createdAt: 3 },
  { id: 'sc_chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com', createdAt: 4 },
  { id: 'sc_wikipedia', name: '维基百科', url: 'https://zh.wikipedia.org', createdAt: 5 }
];

export const DEFAULT_SHORTCUTS_EN: ShortcutItem[] = [
  { id: 'sc_github', name: 'GitHub', url: 'https://github.com', createdAt: 1 },
  { id: 'sc_youtube', name: 'YouTube', url: 'https://www.youtube.com', createdAt: 2 },
  { id: 'sc_wikipedia', name: 'Wikipedia', url: 'https://en.wikipedia.org', createdAt: 3 },
  { id: 'sc_chatgpt', name: 'ChatGPT', url: 'https://chatgpt.com', createdAt: 4 },
  { id: 'sc_reddit', name: 'Reddit', url: 'https://www.reddit.com', createdAt: 5 }
];

export function getDefaultShortcuts(language?: string): ShortcutItem[] {
  const lang =
    typeof language === 'string'
      ? language
      : typeof navigator !== 'undefined' && typeof navigator.language === 'string'
        ? navigator.language
        : '';
  return structuredClone(/^zh\b/i.test(lang) ? DEFAULT_SHORTCUTS_ZH : DEFAULT_SHORTCUTS_EN);
}

export const DEFAULT_SHORTCUTS: ShortcutItem[] = getDefaultShortcuts();

function smoothAmbientVeil(
  size: string,
  position: string,
  r: number,
  g: number,
  b: number,
  peakAlpha: number,
  radiusPct: number
): string {
  const a1 = +(peakAlpha * 0.68).toFixed(3);
  const a2 = +(peakAlpha * 0.34).toFixed(3);
  const a3 = +(peakAlpha * 0.11).toFixed(3);
  const s1 = Math.round(radiusPct * 0.28);
  const s2 = Math.round(radiusPct * 0.56);
  const s3 = Math.round(radiusPct * 0.80);
  return `radial-gradient(ellipse ${size} at ${position}, rgb(${r} ${g} ${b} / ${peakAlpha}) 0%, rgb(${r} ${g} ${b} / ${a1}) ${s1}%, rgb(${r} ${g} ${b} / ${a2}) ${s2}%, rgb(${r} ${g} ${b} / ${a3}) ${s3}%, transparent ${radiusPct}%)`;
}

/**
 * 柔和丝绸级明暗渐变预设：
 * 以整幅极低落差斜向线性渐变作为均匀基底，再叠加宽幅低反差漫反射光晕，
 * 避免局部小光斑与惨白/纯黑边角造成的“深浅不一”割裂感，同时保持 7 套配色各自清透辨识。
 */
export const DEFAULT_GRADIENTS_LIGHT = [
  // 0. 霜白：清冷冰川银蓝雾
  `${smoothAmbientVeil('115% 105%', '12% 10%', 196, 217, 245, 0.34, 88)}, ${smoothAmbientVeil('110% 100%', '88% 92%', 210, 224, 246, 0.30, 86)}, linear-gradient(142deg, #eaf1fa 0%, #f1f5fb 46%, #f5f8fc 72%, #ecf2fa 100%)`,
  // 1. 暖砂：温润米杏羊皮纸光感
  `${smoothAmbientVeil('115% 105%', '12% 10%', 234, 214, 194, 0.34, 88)}, ${smoothAmbientVeil('110% 100%', '88% 92%', 240, 224, 206, 0.30, 86)}, linear-gradient(142deg, #f5ede4 0%, #f8f3ec 48%, #faf7f2 74%, #f3eae0 100%)`,
  // 2. 薄荷：清晨青苔微凉绿雾
  `${smoothAmbientVeil('115% 105%', '12% 10%', 194, 226, 212, 0.34, 88)}, ${smoothAmbientVeil('110% 100%', '88% 92%', 210, 234, 223, 0.30, 86)}, linear-gradient(142deg, #e8f4ee 0%, #eff8f3 48%, #f4faf7 74%, #e9f4ef 100%)`,
  // 3. 晴空：柔和天青水色空气感
  `${smoothAmbientVeil('115% 105%', '12% 10%', 188, 218, 244, 0.34, 88)}, ${smoothAmbientVeil('110% 100%', '88% 92%', 206, 228, 246, 0.30, 86)}, linear-gradient(142deg, #e7f1fb 0%, #eff6fc 48%, #f4f9fd 74%, #e8f2fb 100%)`,
  // 4. 暮霞：淡雅玫瑰樱雾霞光
  `${smoothAmbientVeil('115% 105%', '12% 10%', 236, 204, 216, 0.34, 88)}, ${smoothAmbientVeil('110% 100%', '88% 92%', 240, 216, 226, 0.30, 86)}, linear-gradient(142deg, #f6ecf0 0%, #f9f2f5 48%, #fbf7f9 74%, #f4eaf0 100%)`,
  // 5. 极光：浅海青碧微光水雾
  `${smoothAmbientVeil('115% 105%', '12% 10%', 184, 224, 224, 0.34, 88)}, ${smoothAmbientVeil('110% 100%', '88% 92%', 202, 230, 234, 0.30, 86)}, linear-gradient(142deg, #e6f4f3 0%, #eef8f7 48%, #f3fafa 74%, #e7f3f5 100%)`,
  // 6. 星夜：优雅薰衣草淡紫晨雾
  `${smoothAmbientVeil('115% 105%', '12% 10%', 208, 202, 236, 0.34, 88)}, ${smoothAmbientVeil('110% 100%', '88% 92%', 220, 214, 242, 0.30, 86)}, linear-gradient(142deg, #eeecf8 0%, #f4f2fa 48%, #f7f6fc 74%, #eceaf7 100%)`
];

export const DEFAULT_GRADIENTS_DARK = [
  // 0. 霜白（深）：冷石板深蓝丝绒
  `${smoothAmbientVeil('115% 105%', '12% 10%', 52, 74, 104, 0.34, 88)}, ${smoothAmbientVeil('110% 100%', '88% 92%', 46, 62, 86, 0.28, 86)}, linear-gradient(142deg, #17202d 0%, #141b25 48%, #121821 74%, #18212f 100%)`,
  // 1. 暖砂（深）：温润胡桃炭棕丝绒
  `${smoothAmbientVeil('115% 105%', '12% 10%', 82, 66, 52, 0.32, 88)}, ${smoothAmbientVeil('110% 100%', '88% 92%', 68, 56, 47, 0.26, 86)}, linear-gradient(142deg, #221c18 0%, #1c1815 48%, #191614 74%, #211c18 100%)`,
  // 2. 薄荷（深）：深松林青黛丝绒
  `${smoothAmbientVeil('115% 105%', '12% 10%', 44, 78, 66, 0.32, 88)}, ${smoothAmbientVeil('110% 100%', '88% 92%', 40, 66, 58, 0.26, 86)}, linear-gradient(142deg, #15221d 0%, #121c18 48%, #101815 74%, #16231e 100%)`,
  // 3. 晴空（深）：深海夜空靛蓝丝绒
  `${smoothAmbientVeil('115% 105%', '12% 10%', 42, 72, 108, 0.34, 88)}, ${smoothAmbientVeil('110% 100%', '88% 92%', 38, 62, 90, 0.28, 86)}, linear-gradient(142deg, #142030 0%, #111b27 48%, #101721 74%, #152232 100%)`,
  // 4. 暮霞（深）：暗梅子暮紫丝绒
  `${smoothAmbientVeil('115% 105%', '12% 10%', 84, 54, 72, 0.32, 88)}, ${smoothAmbientVeil('110% 100%', '88% 92%', 70, 50, 66, 0.26, 86)}, linear-gradient(142deg, #231920 0%, #1d151b 48%, #191318 74%, #221820 100%)`,
  // 5. 极光（深）：极地深青碧丝绒
  `${smoothAmbientVeil('115% 105%', '12% 10%', 38, 76, 82, 0.34, 88)}, ${smoothAmbientVeil('110% 100%', '88% 92%', 38, 66, 74, 0.28, 86)}, linear-gradient(142deg, #132124 0%, #111b1e 48%, #0f171a 74%, #142327 100%)`,
  // 6. 星夜（深）：深邃午夜星紫丝绒
  `${smoothAmbientVeil('115% 105%', '12% 10%', 66, 56, 94, 0.34, 88)}, ${smoothAmbientVeil('110% 100%', '88% 92%', 56, 50, 82, 0.28, 86)}, linear-gradient(142deg, #1d192a 0%, #181523 48%, #15121e 74%, #1e1a2c 100%)`
];

export const DEFAULT_CONFIG: UserConfig = {
  layout: DEFAULT_LAYOUT,
  theme: 'system',
  bgType: 'mist',
  bgColorLight: '#f8fafc',
  bgColorDark: '#0f172a',
  bgGradientLight: DEFAULT_GRADIENTS_LIGHT[0],
  bgGradientDark: DEFAULT_GRADIENTS_DARK[0],
  bgMistPreset: DEFAULT_SOFT_MIST_ID,
  bgMaskOpacity: 0,
  multiEngineShortcut: 'Tab + Tab',
  multiEngineTargets: [...AI_SERVICES],
  searchTabsEnabled: true,
  enabledAiServices: [...AI_SERVICES],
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
  const {
    amapApiKey: _retiredKey,
    resultViewPreferences: _retiredView,
    ...supported
  } = stored as Partial<UserConfig> & { amapApiKey?: string; resultViewPreferences?: unknown; engine?: string };
  if (supported.engine === 'google') supported.engine = 'default';
  stored = supported;
  const validBgTypes = new Set(['solid', 'gradient', 'mist', 'image', 'browser']);
  const normalizedBgType = typeof stored.bgType === 'string' && validBgTypes.has(stored.bgType)
    ? stored.bgType
    : (stored.bgColor || stored.bgColorLight || stored.bgColorDark)
      ? 'solid'
      : DEFAULT_CONFIG.bgType;
  const normalizedMistPreset = typeof stored.bgMistPreset === 'string' && findSoftMistPresetById(stored.bgMistPreset)
    ? stored.bgMistPreset
    : DEFAULT_SOFT_MIST_ID;
  return {
    ...DEFAULT_CONFIG, ...stored,
    bgType: normalizedBgType,
    bgMistPreset: normalizedMistPreset,
    theme: stored.bgType === 'browser' ? 'system' : stored.theme || DEFAULT_CONFIG.theme,
    layout: normalizeLayout(stored.layout),
    bgColorLight: stored.bgColorLight || (stored.bgColor && !isDarkColor(stored.bgColor) ? stored.bgColor : DEFAULT_CONFIG.bgColorLight),
    bgColorDark: stored.bgColorDark || (stored.bgColor && isDarkColor(stored.bgColor) ? stored.bgColor : DEFAULT_CONFIG.bgColorDark),
    bgGradientLight: stored.bgGradientLight || stored.bgGradient || DEFAULT_CONFIG.bgGradientLight,
    bgGradientDark: stored.bgGradientDark || DEFAULT_CONFIG.bgGradientDark,
    bgMaskOpacity: typeof stored.bgMaskOpacity === 'number' ? Math.max(0, Math.min(100, stored.bgMaskOpacity)) : DEFAULT_CONFIG.bgMaskOpacity,
    multiEngineShortcut: normalizeShortcut(stored.multiEngineShortcut),
    multiEngineTargets: normalizeMultiEngineTargets(stored.multiEngineTargets),
    searchTabsEnabled: stored.searchTabsEnabled !== false,
    enabledAiServices: normalizeEnabledAiServices(stored.enabledAiServices),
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
    shortcuts: Array.isArray(stored.shortcuts) ? stored.shortcuts : getDefaultShortcuts()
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

async function persistConfig(updated: UserConfig): Promise<UserConfig> {
  // 1. 同步镜像写入 localStorage，提供毫秒级就绪与离线跨生命周期保障
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      if (typeof window !== 'undefined' && typeof window.QipageAppearance?.cache === 'function') {
        const mistPreset = findSoftMistPresetById(updated.bgMistPreset ?? '') ?? DEFAULT_SOFT_MIST_PRESET;
        window.QipageAppearance.cache(updated, {
          light: mistPreset.cssLight,
          dark: mistPreset.cssDark
        });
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
}

/**
 * 保存用户配置（双重持久化：chrome.storage.local + localStorage）
 */
let saveQueue: Promise<unknown> = Promise.resolve();
export function saveConfig(config: Partial<UserConfig>): Promise<UserConfig> {
  const patch = structuredClone(config);
  const write = async (): Promise<UserConfig> => {
    const updated = normalizeConfig({ ...await getConfig(), ...patch });
    return persistConfig(updated);
  };

  const task = saveQueue.then(write);
  saveQueue = task.catch(() => {});
  return task;
}

/**
 * 整套替换用户配置（用于配置导入，与 saveConfig 共享串行写队列避免并发覆盖）
 */
export function replaceConfig(config: Partial<UserConfig>): Promise<UserConfig> {
  const snapshot = structuredClone(config);
  const write = async (): Promise<UserConfig> => {
    const updated = normalizeConfig(snapshot);
    return persistConfig(updated);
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
