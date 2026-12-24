import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, it, expect } from 'vitest';
import { DEFAULT_SOFT_MIST_PRESET } from '../src/newtab/soft-mist-presets';
const script = readFileSync(new URL('../public/appearance.js', import.meta.url), 'utf8');
function boot(cache: string | null, dark = false) {
  const root = { dataset: {} as Record<string, string>, style: { setProperty() {}, background: '', colorScheme: '' } };
  const window: any = {};
  runInNewContext(script, { window, document: { documentElement: root }, localStorage: { getItem: () => cache, setItem() {} }, matchMedia: () => ({ matches: dark }) });
  return { root, api: window.QipageAppearance };
}
describe('synchronous first paint', () => {
  it('honors explicit theme before the main module loads', () => {
    const { root } = boot(JSON.stringify({ theme: 'light', bgColorLight: '#aabbcc' }), true);
    expect(root.dataset.theme).toBe('light'); expect(root.style.background).toBe('#aabbcc');
  });
  it('resolves system at each startup and restores selected gradient', () => {
    expect(boot(JSON.stringify({ theme: 'system' }), true).root.dataset.theme).toBe('dark');
    expect(boot(JSON.stringify({ theme: 'system' }), false).root.dataset.theme).toBe('light');
    expect(boot(JSON.stringify({ theme: 'dark', bgType: 'gradient', bgGradientDark: 'linear-gradient(red, blue)' })).root.style.background).toBe('linear-gradient(red, blue)');
  });
  it('uses browser Canvas without a custom color override', () => {
    for (const dark of [false, true]) {
      const { root } = boot(JSON.stringify({ bgType: 'browser', theme: 'dark', bgColorDark: '#ff0000' }), dark);
      expect(root.dataset.theme).toBe(dark ? 'dark' : 'light');
      expect(root.style.background).toBe('Canvas');
    }
  });
  it('restores cached soft-mist CSS synchronously for both light and dark themes', () => {
    const cache = JSON.stringify({
      theme: 'system',
      bgType: 'mist',
      bgMistPreset: 'coral-dawn',
      bgMistCssLight: 'linear-gradient(145deg, #fdfdfe 0%, #ffb0ba 100%)',
      bgMistCssDark: 'linear-gradient(145deg, #13111a 0%, #cc6b7d 100%)'
    });
    const lightBoot = boot(cache, false);
    expect(lightBoot.root.dataset.bgType).toBe('mist');
    expect(lightBoot.root.style.background).toBe('linear-gradient(145deg, #fdfdfe 0%, #ffb0ba 100%)');
    const darkBoot = boot(cache, true);
    expect(darkBoot.root.dataset.bgType).toBe('mist');
    expect(darkBoot.root.style.background).toBe('linear-gradient(145deg, #13111a 0%, #cc6b7d 100%)');
  });
  it('survives malformed and missing cache', () => {
    expect(boot('{', true).root.dataset.theme).toBe('dark');
    expect(boot(null).root.dataset.bgType).toBe('mist');
    expect(boot(null).root.style.background).toBe(DEFAULT_SOFT_MIST_PRESET.cssLight);
    expect(boot(null, true).root.style.background).toBe(DEFAULT_SOFT_MIST_PRESET.cssDark);
  });
});
