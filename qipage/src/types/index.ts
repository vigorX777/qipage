import type { ShortcutLayout } from '../utils/layout';
export type SearchEngine = 'default' | 'chatgpt' | 'grok' | 'gemini' | 'deepseek' | 'claude';
export type AIService = Exclude<SearchEngine, 'default'>;
export type WebSearchProvider = 'default' | 'google' | 'bing' | 'baidu' | 'duckduckgo';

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
export type BackgroundType = 'solid' | 'gradient' | 'mist' | 'image' | 'browser';

export type WeatherProviderType = 'open-meteo' | 'qweather';
export type MultiEngineShortcut = string;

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
  bgMistPreset?: string;
  bgMaskOpacity?: number; // 0 ~ 100，自定义壁纸遮罩不透明度，0 为全透明
  multiEngineShortcut?: MultiEngineShortcut;
  multiEngineTargets?: AIService[];
  searchTabsEnabled?: boolean;
  enabledAiServices?: AIService[];
  searchHistoryEnabled?: boolean;
  weatherEnabled?: boolean;
  weatherProvider?: WeatherProviderType;
  qweatherApiKey?: string;
  qweatherApiHost?: string; // 和风天气专属 API Host (如 xxxxx.xy.qweatherapi.com)
  shortcuts: ShortcutItem[];
}

export interface MultiAITabOpenResult {
  opened: boolean;
  tabId?: number;
  url: string;
  supportsQueryParam: boolean;
  error?: string;
}

export type RuntimeMessage =
  | { type: 'OPEN_MULTI_AI_TABS'; query: string; targets: AIService[] };
