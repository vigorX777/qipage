/* Classic, parser-blocking script: runs before the stylesheet and first body paint. */
(() => {
  const key = 'qipage_appearance_v1';
  const wallpaperKey = 'qipage_wallpaper_preview_v1';
  const defaultMistLight = 'radial-gradient(ellipse 52% 58% at 84% 64%, rgb(78 139 255 / 0.46) 0%, rgb(78 139 255 / 0.294) 28%, rgb(78 139 255 / 0.129) 56%, rgb(78 139 255 / 0.032) 80%, transparent 100%), radial-gradient(ellipse 54% 56% at 52% 34%, rgb(112 196 250 / 0.44) 0%, rgb(112 196 250 / 0.282) 28%, rgb(112 196 250 / 0.123) 56%, rgb(112 196 250 / 0.031) 80%, transparent 100%), radial-gradient(ellipse 56% 60% at 18% 56%, rgb(162 239 232 / 0.52) 0%, rgb(162 239 232 / 0.333) 28%, rgb(162 239 232 / 0.146) 56%, rgb(162 239 232 / 0.036) 80%, transparent 100%), radial-gradient(ellipse 44% 46% at 78% 14%, rgb(140 220 240 / 0.28) 0%, rgb(140 220 240 / 0.179) 28%, rgb(140 220 240 / 0.078) 56%, rgb(140 220 240 / 0.02) 80%, transparent 100%), linear-gradient(145deg, #fcfeff 0%, #fcfeff 100%)';
  const defaultMistDark = 'radial-gradient(ellipse 59% 66% at 84% 64%, rgb(59 102 220 / 0.34) 0%, rgb(59 102 220 / 0.218) 28%, rgb(59 102 220 / 0.095) 56%, rgb(59 102 220 / 0.024) 80%, transparent 100%), radial-gradient(ellipse 62% 64% at 52% 34%, rgb(59 132 204 / 0.34) 0%, rgb(59 132 204 / 0.218) 28%, rgb(59 132 204 / 0.095) 56%, rgb(59 132 204 / 0.024) 80%, transparent 100%), radial-gradient(ellipse 64% 68% at 18% 56%, rgb(57 161 156 / 0.38) 0%, rgb(57 161 156 / 0.243) 28%, rgb(57 161 156 / 0.106) 56%, rgb(57 161 156 / 0.027) 80%, transparent 100%), radial-gradient(ellipse 50% 52% at 78% 14%, rgb(58 148 178 / 0.2) 0%, rgb(58 148 178 / 0.128) 28%, rgb(58 148 178 / 0.056) 56%, rgb(58 148 178 / 0.014) 80%, transparent 100%), linear-gradient(145deg, #0c131e 0%, #0c131e 100%)';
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
    const mist = (dark ? config.bgMistCssDark : config.bgMistCssLight) || (dark ? defaultMistDark : defaultMistLight);
    const effectiveBgType = config.bgType || (config.bgColorLight || config.bgColorDark ? 'solid' : 'mist');
    const thumbnail = config.bgType === 'image' ? preview(config.wallpaperRevision) : null;
    const background = thumbnail
      ? `url("${thumbnail}") center/cover no-repeat fixed`
      : effectiveBgType === 'mist'
        ? mist
        : effectiveBgType === 'gradient'
          ? gradient
          : color;
    return { theme: dark ? 'dark' : 'light', color, background };
  }
  function cache(config, mistCss) {
    const { theme, bgType, bgColorLight, bgColorDark, bgGradientLight, bgGradientDark, bgMistPreset, wallpaperRevision } = config;
    const payload = {
      theme,
      bgType,
      bgColorLight,
      bgColorDark,
      bgGradientLight,
      bgGradientDark,
      bgMistPreset,
      wallpaperRevision,
      ...(mistCss && mistCss.light && mistCss.dark
        ? { bgMistCssLight: mistCss.light, bgMistCssDark: mistCss.dark }
        : {})
    };
    try { localStorage.setItem(key, JSON.stringify(payload)); } catch (_) {}
  }
  window.QipageAppearance = { resolve, cache, cacheWallpaper, hasWallpaperPreview: revision => Boolean(preview(revision)) };
  let config = {};
  try { config = JSON.parse(localStorage.getItem(key) || 'null') || { theme: localStorage.getItem('qipage_theme_cache') || 'system' }; } catch (_) {}
  const appearance = resolve(config, matchMedia('(prefers-color-scheme: dark)').matches);
  const root = document.documentElement;
  root.dataset.theme = appearance.theme;
  root.dataset.bgType = config.bgType || (config.bgColorLight || config.bgColorDark ? 'solid' : 'mist');
  root.style.colorScheme = appearance.theme;
  root.style.background = appearance.background;
  root.style.setProperty('--initial-background', appearance.background);
})();
