/* Classic, parser-blocking script: runs before the stylesheet and first body paint. */
(() => {
  const key = 'qipage_appearance_v1';
  const wallpaperKey = 'qipage_wallpaper_preview_v1';
  function preview(revision) {
    try {
      const value = JSON.parse(localStorage.getItem(wallpaperKey) || 'null');
      return value && value.revision === revision && /^data:image\/(webp|png);base64,[a-zA-Z0-9+/=]+$/.test(value.dataUrl) ? value.dataUrl : null;
    } catch (_) { return null; }
  }
  function cacheWallpaper(dataUrl, revision) {
    try { localStorage.setItem(wallpaperKey, JSON.stringify({ dataUrl, revision })); } catch (_) {}
  }
  function resolve(config, systemDark) {
    const dark = config.bgType === 'browser' ? systemDark : config.theme === 'dark' || (config.theme !== 'light' && systemDark);
    if (config.bgType === 'browser') return { theme: dark ? 'dark' : 'light', color: 'Canvas', background: 'Canvas' };
    const color = (dark ? config.bgColorDark : config.bgColorLight) || (dark ? '#0f172a' : '#f8fafc');
    const gradient = (dark ? config.bgGradientDark : config.bgGradientLight) ||
      (dark ? 'linear-gradient(135deg, #23282e 0%, #292e34 50%, #30353b 100%)' : 'linear-gradient(135deg, #e2e7eb 0%, #eceff1 50%, #f5f6f7 100%)');
    const thumbnail = config.bgType === 'image' ? preview(config.wallpaperRevision) : null;
    return { theme: dark ? 'dark' : 'light', color, background: thumbnail ? `url("${thumbnail}") center/cover no-repeat fixed` : config.bgType === 'gradient' ? gradient : color };
  }
  function cache(config) {
    const { theme, bgType, bgColorLight, bgColorDark, bgGradientLight, bgGradientDark, wallpaperRevision } = config;
    try { localStorage.setItem(key, JSON.stringify({ theme, bgType, bgColorLight, bgColorDark, bgGradientLight, bgGradientDark, wallpaperRevision })); } catch (_) {}
  }
  window.QipageAppearance = { resolve, cache, cacheWallpaper, hasWallpaperPreview: revision => Boolean(preview(revision)) };
  let config = {};
  try { config = JSON.parse(localStorage.getItem(key) || 'null') || { theme: localStorage.getItem('qipage_theme_cache') || 'system' }; } catch (_) {}
  const appearance = resolve(config, matchMedia('(prefers-color-scheme: dark)').matches);
  const root = document.documentElement;
  root.dataset.theme = appearance.theme;
  root.dataset.bgType = config.bgType || 'solid';
  root.style.colorScheme = appearance.theme;
  root.style.background = appearance.background;
  root.style.setProperty('--initial-background', appearance.background);
})();
