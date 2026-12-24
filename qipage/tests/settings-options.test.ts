import { describe, expect, it } from 'vitest';
import { normalizeConfig } from '../src/storage/config';
import { themePatch, backgroundPatch, selectedBackground } from '../src/newtab/settings-options';
import { DEFAULT_SOFT_MIST_ID, SOFT_MIST_PRESETS, formatSoftMistChoice } from '../src/newtab/soft-mist-presets';

describe('settings preserve existing choices until explicitly replaced', () => {
  it('automates default appearance but retains a custom image', () => {
    const solidDefault = normalizeConfig({ theme: 'light', bgType: 'solid' });
    expect(themePatch(solidDefault, 'system')).toEqual({ theme: 'system', bgType: 'browser' });
    const mistDefault = normalizeConfig({ theme: 'light' });
    expect(selectedBackground(mistDefault)).toBe(formatSoftMistChoice(DEFAULT_SOFT_MIST_ID));
    expect(themePatch(mistDefault, 'system')).toEqual({ theme: 'system' });
    expect(themePatch(normalizeConfig({ bgType: 'image' }), 'system')).toEqual({ theme: 'system' });
    expect(themePatch(normalizeConfig({ bgType: 'browser' }), 'dark')).toEqual({ theme: 'dark', bgType: 'solid' });
  });
  it('keeps old gradients custom and selects corresponding light and dark presets', () => {
    const legacy = normalizeConfig({ theme: 'light', bgType: 'gradient', bgGradientLight: 'linear-gradient(red, blue)' });
    expect(selectedBackground(legacy)).toBe('custom');
    const next = normalizeConfig({ ...legacy, ...backgroundPatch(legacy, '2') });
    expect(selectedBackground(next)).toBe('2');
    expect(selectedBackground({ ...next, theme: 'dark' })).toBe('2');
    expect(backgroundPatch(legacy, 'custom')).toEqual({});
  });
  it('supports all 7 gradient presets (0 to 6) and invalid indices are ignored', () => {
    const config = normalizeConfig();
    for (let i = 0; i < 7; i++) {
      const patch = backgroundPatch(config, String(i));
      expect(patch.bgType).toBe('gradient');
      expect(patch.bgGradientLight).toBeDefined();
      expect(patch.bgGradientDark).toBeDefined();
      expect(selectedBackground(normalizeConfig({ ...config, ...patch }))).toBe(String(i));
    }
    expect(backgroundPatch(config, '7')).toEqual({});
    expect(backgroundPatch(config, '-1')).toEqual({});
  });
  it('supports all 10 Air Bloom soft-mist presets and ignores invalid mist ids', () => {
    const config = normalizeConfig();
    for (const preset of SOFT_MIST_PRESETS) {
      const choice = formatSoftMistChoice(preset.id);
      const patch = backgroundPatch(config, choice);
      expect(patch).toEqual({ bgType: 'mist', bgMistPreset: preset.id });
      expect(selectedBackground(normalizeConfig({ ...config, ...patch }))).toBe(choice);
    }
    expect(backgroundPatch(config, 'mist:nonexistent')).toEqual({});
  });
  it('defaults multiEngineShortcut to Tab + Tab and normalizes legacy and allowed values', () => {
    expect(normalizeConfig().multiEngineShortcut).toBe('Tab + Tab');
    expect(normalizeConfig({ multiEngineShortcut: 'alt-enter' }).multiEngineShortcut).toBe('Alt + Enter');
    expect(normalizeConfig({ multiEngineShortcut: 'alt-m' }).multiEngineShortcut).toBe('Alt + M');
    expect(normalizeConfig({ multiEngineShortcut: 'none' }).multiEngineShortcut).toBe('');
    expect(normalizeConfig({ multiEngineShortcut: 'Alt + K' }).multiEngineShortcut).toBe('Alt + K');
    expect(normalizeConfig({ multiEngineShortcut: 'invalid' as any }).multiEngineShortcut).toBe('invalid');
  });
});
