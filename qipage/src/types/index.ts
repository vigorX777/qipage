import type { ShortcutLayout } from '../utils/layout';
export type SearchEngine = 'google' | 'chatgpt' | 'grok' | 'gemini';

export interface LibrarySelection { collection: string; name: string; color: string | null }

export interface ShortcutItem {
  id: string;
  name: string;
  url: string;
  customIcon?: string; // 自定义上传的图标 Data URL 或选定图标
  libraryIcon?: LibrarySelection;
  bgColor?: string; // 单独设置的快捷方式背景色（HEX、RGBA 或空）
  createdAt: number;
}

export type ThemeMode = 'light' | 'dark' | 'system';
export type BackgroundType = 'solid' | 'gradient' | 'image' | 'browser';

export type WeatherProviderType = 'open-meteo' | 'qweather' | 'amap';

export interface UserConfig {
  layout: ShortcutLayout;
  wallpaperRevision?: string;
  theme: ThemeMode;
  bgType: BackgroundType;
  bgColorLight: string;
  bgColorDark: string;
  bgColor?: string;
  bgGradientLight: string;
  bgGradientDark: string;
  bgGradient?: string;
  bgMaskOpacity?: number; // 0 ~ 100，自定义壁纸遮罩不透明度，0 为全透明
  weatherProvider?: WeatherProviderType;
  qweatherApiKey?: string;
  qweatherApiHost?: string; // 和风天气专属 API Host (如 xxxxx.xy.qweatherapi.com)
  amapApiKey?: string;
  shortcuts: ShortcutItem[];
  showBookmarksBar?: boolean;
}

export interface AISearchTask {
  taskId: string;
  service: 'chatgpt' | 'grok' | 'gemini';
  query: string;
  targetTabId: number;
  createdAt: number;
  status: 'pending' | 'submitting' | 'done' | 'failed';
  error?: string;
}

export type RuntimeMessage =
  | { type: 'START_AI_QUERY'; service: 'chatgpt' | 'grok' | 'gemini'; query: string; tabId?: number }
  | { type: 'AI_QUERY_COMPLETED'; taskId: string; success: boolean; error?: string }
  | { type: 'GET_ACTIVE_TASK'; tabId: number };
