import type { ThemeMode, UserConfig } from '../types';
import { DEFAULT_CONFIG, DEFAULT_GRADIENTS_LIGHT, DEFAULT_GRADIENTS_DARK } from '../storage/config';
import {
  DEFAULT_SOFT_MIST_ID,
  findSoftMistPresetById,
  formatSoftMistChoice,
  isSoftMistChoice,
  parseSoftMistChoice
} from './soft-mist-presets';

export const DENSITIES = {
  relaxed: { rows: 2, columns: 4 },
  balanced: { rows: 3, columns: 6 },
  compact: { rows: 4, columns: 8 }
} as const;

export function selectedBackground(config: UserConfig): string {
  if (config.bgType === 'mist') {
    const preset = findSoftMistPresetById(config.bgMistPreset ?? '')?.id ?? DEFAULT_SOFT_MIST_ID;
    return formatSoftMistChoice(preset);
  }
  if (config.bgType === 'browser') return 'default';
  const dark = config.theme === 'dark' || (config.theme === 'system' && typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches);
  if (config.bgType === 'solid' && (dark ? config.bgColorDark === DEFAULT_CONFIG.bgColorDark : config.bgColorLight === DEFAULT_CONFIG.bgColorLight)) return 'default';
  if (config.bgType === 'gradient') {
    const index = (dark ? DEFAULT_GRADIENTS_DARK : DEFAULT_GRADIENTS_LIGHT).indexOf(dark ? config.bgGradientDark : config.bgGradientLight);
    if (index >= 0) return String(index);
  }
  return 'custom';
}

export function themePatch(config: UserConfig, theme: ThemeMode): Partial<UserConfig> {
  return { theme, ...(theme === 'system' && selectedBackground(config) === 'default'
    ? { bgType: 'browser' as const }
    : theme !== 'system' && config.bgType === 'browser' ? { bgType: 'solid' as const } : {}) };
}

export function backgroundPatch(config: UserConfig, choice: string): Partial<UserConfig> {
  if (isSoftMistChoice(choice)) {
    const preset = parseSoftMistChoice(choice);
    if (!preset) return {};
    return { bgType: 'mist', bgMistPreset: preset.id };
  }
  if (choice === 'default') return {
    bgType: config.theme === 'system' ? 'browser' : 'solid',
    bgColorLight: DEFAULT_CONFIG.bgColorLight, bgColorDark: DEFAULT_CONFIG.bgColorDark
  };
  const index = Number(choice);
  if (!Number.isInteger(index) || index < 0 || index >= DEFAULT_GRADIENTS_LIGHT.length) return {};
  return { bgType: 'gradient', bgGradientLight: DEFAULT_GRADIENTS_LIGHT[index], bgGradientDark: DEFAULT_GRADIENTS_DARK[index] };
}
