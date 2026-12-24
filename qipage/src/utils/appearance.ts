import type { UserConfig } from '../types';
export interface MistAppearanceCss {
  light: string;
  dark: string;
}
declare global {
  interface Window {
    QipageAppearance: {
      resolve(config: Partial<UserConfig>, systemDark: boolean): { theme: 'dark' | 'light'; color: string; background: string };
      cache(config: UserConfig, mistCss?: MistAppearanceCss): void;
      cacheWallpaper(dataUrl: string, revision?: string): void;
      hasWallpaperPreview(revision?: string): boolean;
    };
  }
}
export const appearance = window.QipageAppearance;
