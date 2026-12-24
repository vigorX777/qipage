import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SOFT_MIST_ID,
  DEFAULT_SOFT_MIST_PRESET,
  SOFT_MIST_PRESETS,
  findSoftMistPresetByGradient,
  findSoftMistPresetById,
  formatSoftMistChoice,
  parseSoftMistChoice
} from '../src/newtab/soft-mist-presets';
import {
  ACTIVE_POINTER_INTERVAL_MS,
  BLURRED_INTERVAL_MS,
  BREATH_INTERVAL_MS,
  MIST_MAX_BUFFER_EDGE,
  MIST_MIN_BUFFER_EDGE,
  READING_INTERVAL_MS,
  READING_POINTER_INTERVAL_MS,
  computeMistBufferSize,
  computeMistFrameIntervalMs
} from '../src/newtab/components/stage/SoftMistCanvas';
import { isSafeCssGradient } from '../src/storage/backup';
import { DEFAULT_CONFIG, normalizeConfig } from '../src/storage/config';
import { DEFAULT_OPTICAL_PREFS } from '../src/newtab/types-ui';

describe('Air Bloom soft-mist presets and memory bounds', () => {
  it('provides all 10 unique presets with Glacier Mist recommended as default', () => {
    expect(SOFT_MIST_PRESETS).toHaveLength(10);
    const ids = new Set(SOFT_MIST_PRESETS.map(preset => preset.id));
    expect(ids.size).toBe(10);
    expect(DEFAULT_SOFT_MIST_ID).toBe('glacier-mist');
    expect(DEFAULT_SOFT_MIST_PRESET.recommended).toBe(true);
    expect(SOFT_MIST_PRESETS[0].id).toBe('optimus-peach');
    expect(SOFT_MIST_PRESETS[9].id).toBe('rose-quartz');
    expect(DEFAULT_CONFIG.bgType).toBe('mist');
    expect(DEFAULT_CONFIG.bgMistPreset).toBe('glacier-mist');
  });

  it('produces backup-safe static CSS gradients for every preset in both themes', () => {
    for (const preset of SOFT_MIST_PRESETS) {
      expect(isSafeCssGradient(preset.cssLight)).toBe(true);
      expect(isSafeCssGradient(preset.cssDark)).toBe(true);
      expect(isSafeCssGradient(preset.previewLight)).toBe(true);
      expect(isSafeCssGradient(preset.previewDark)).toBe(true);
      expect(findSoftMistPresetById(preset.id)).toBe(preset);
      expect(parseSoftMistChoice(formatSoftMistChoice(preset.id))).toBe(preset);
      expect(findSoftMistPresetByGradient(preset.cssLight, 'light')).toBe(preset);
      expect(findSoftMistPresetByGradient(preset.cssDark, 'dark')).toBe(preset);
    }
  });

  it('enables both breathing and cursor-follow switches by default and preserves legacy solid configs', () => {
    expect(DEFAULT_OPTICAL_PREFS.mistBreathing).toBe(true);
    expect(DEFAULT_OPTICAL_PREFS.mistCursorFollow).toBe(true);

    const legacySolid = normalizeConfig({ bgColor: '#010101' });
    expect(legacySolid.bgType).toBe('solid');
    expect(legacySolid.bgColorDark).toBe('#010101');

    const legacySilk = normalizeConfig({ bgType: 'gradient' });
    expect(legacySilk.bgType).toBe('gradient');
  });

  it('caps fluid mist backing buffer and dither LUT memory under 150 KB across all viewports', () => {
    const viewports: Array<[number, number]> = [
      [1280, 800],
      [1440, 900],
      [1920, 1080],
      [2560, 1440],
      [5120, 2880],
      [390, 844],
      [0, 0]
    ];
    for (const [vw, vh] of viewports) {
      const [bw, bh] = computeMistBufferSize(vw, vh);
      expect(Math.max(bw, bh)).toBeLessThanOrEqual(MIST_MAX_BUFFER_EDGE);
      expect(Math.min(bw, bh)).toBeGreaterThanOrEqual(MIST_MIN_BUFFER_EDGE);
      // RGBA ImageData (4 B/px) + Float32 dither LUT (4 B/px)
      const totalBufferBytes = bw * bh * 8;
      expect(totalBufferBytes).toBeLessThan(150_000);
    }
  });

  it('stops frame scheduling when hidden or settled without breathing and throttles adaptively', () => {
    const base = {
      hidden: false,
      breathing: true,
      pointerFollow: true,
      pointerSettling: false,
      pointerBoostActive: false,
      windowFocused: true,
      readingLayoutActive: false
    };

    expect(computeMistFrameIntervalMs({ ...base, hidden: true })).toBeNull();
    expect(computeMistFrameIntervalMs({ ...base, hidden: true, pointerSettling: true })).toBeNull();
    expect(computeMistFrameIntervalMs({ ...base, breathing: false, pointerSettling: false })).toBeNull();
    expect(computeMistFrameIntervalMs(base)).toBe(BREATH_INTERVAL_MS);
    expect(computeMistFrameIntervalMs({ ...base, pointerSettling: true })).toBe(ACTIVE_POINTER_INTERVAL_MS);
    expect(computeMistFrameIntervalMs({ ...base, pointerBoostActive: true })).toBe(ACTIVE_POINTER_INTERVAL_MS);
    expect(
      computeMistFrameIntervalMs({ ...base, pointerSettling: true, readingLayoutActive: true })
    ).toBe(READING_POINTER_INTERVAL_MS);
    expect(computeMistFrameIntervalMs({ ...base, readingLayoutActive: true })).toBe(READING_INTERVAL_MS);
    expect(computeMistFrameIntervalMs({ ...base, windowFocused: false })).toBe(BLURRED_INTERVAL_MS);
    expect(
      computeMistFrameIntervalMs({ ...base, breathing: false, pointerSettling: true })
    ).toBe(ACTIVE_POINTER_INTERVAL_MS);
  });
});
