export type RgbTuple = readonly [number, number, number];

/** Normalized directional drift vector used by the full-viewport fluid mist field */
export type SoftMistFlowDirection =
  | 'bottom-left-to-top-right'
  | 'left-to-right'
  | 'top-left-to-bottom-right';

/** Slightly wider mist spread in dark mode for velvety ambient depth */
export const MIST_DARK_RADIUS_SCALE = 1.12;

export interface SoftMistLobeLayout {
  /** Base normalized center X in [0, 1] */
  x: number;
  /** Base normalized center Y in [0, 1] */
  y: number;
  /** Elliptical radius X as fraction of viewport width */
  rx: number;
  /** Elliptical radius Y as fraction of viewport height */
  ry: number;
  /** Breathing drift amplitude X as fraction of viewport width */
  driftX: number;
  /** Breathing drift amplitude Y as fraction of viewport height */
  driftY: number;
  /** Organic Lissajous frequencies (in rad/s, incommensurate ratios) */
  freqX: number;
  freqY: number;
  /** Phase offset in radians */
  phase: number;
  /** Scale breathing amplitude (e.g. 0.08 = ±8%) */
  breathScale: number;
  /** Parallax pull weight when cursor moves */
  parallax: number;
  /** Peak opacity in light mode */
  alphaLight: number;
  /** Peak opacity in dark mode */
  alphaDark: number;
}

export interface SoftMistPreset {
  readonly id: string;
  readonly index: number;
  readonly name: string;
  readonly englishName: string;
  readonly tagline: string;
  readonly recommended?: boolean;
  /** Organic flow direction across the viewport */
  readonly flow: SoftMistFlowDirection;
  /** Unique phase seed so each preset opens with its own fluid silhouette */
  readonly phaseSeed: number;
  /** Light mode airy canvas base hex */
  readonly baseLight: string;
  /** Dark mode deep velvet base hex */
  readonly baseDark: string;
  /** Three Air Bloom mist stops [outerLight, bridgeBody, anchorCore] in light mode */
  readonly colorsLight: readonly [RgbTuple, RgbTuple, RgbTuple];
  /** Three calibrated night-mist stops in dark mode */
  readonly colorsDark: readonly [RgbTuple, RgbTuple, RgbTuple];
  /** Cursor follow mist highlight tint (light / dark) */
  readonly cursorLight: RgbTuple;
  readonly cursorDark: RgbTuple;
  /** Three primary overlapping cloud lobes + subtle peripheral whisper lobe */
  readonly lobes: readonly [
    SoftMistLobeLayout,
    SoftMistLobeLayout,
    SoftMistLobeLayout,
    SoftMistLobeLayout
  ];
  /** Valid static CSS gradient anchor for first-paint (appearance.js) & static fallback */
  readonly cssLight: string;
  readonly cssDark: string;
  /** Compact thumbnail CSS optimized for small gallery swatch cards */
  readonly previewLight: string;
  readonly previewDark: string;
}

interface RawPresetSpec {
  id: string;
  name: string;
  englishName: string;
  tagline: string;
  recommended?: boolean;
  baseLight: string;
  baseDark: string;
  colorsLight: readonly [string, string, string];
  colorsDark: readonly [string, string, string];
  /** Spatial arrangement matching each Air Bloom artwork's natural flow */
  flow: SoftMistFlowDirection;
  phaseSeed: number;
}

function parseHexRgb(hex: string): RgbTuple {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ] as const;
}

function mixRgb(a: RgbTuple, b: RgbTuple, ratio: number): RgbTuple {
  return [
    Math.round(a[0] + (b[0] - a[0]) * ratio),
    Math.round(a[1] + (b[1] - a[1]) * ratio),
    Math.round(a[2] + (b[2] - a[2]) * ratio)
  ] as const;
}

function buildLobesForFlow(
  flow: RawPresetSpec['flow'],
  seed: number
): readonly [SoftMistLobeLayout, SoftMistLobeLayout, SoftMistLobeLayout, SoftMistLobeLayout] {
  const s = seed * 1.17;
  if (flow === 'bottom-left-to-top-right') {
    return [
      {
        x: 0.32,
        y: 0.64,
        rx: 0.36,
        ry: 0.38,
        driftX: 0.045,
        driftY: 0.04,
        freqX: 0.14,
        freqY: 0.11,
        phase: 0.2 + s,
        breathScale: 0.07,
        parallax: 0.04,
        alphaLight: 0.56,
        alphaDark: 0.42
      },
      {
        x: 0.5,
        y: 0.49,
        rx: 0.37,
        ry: 0.39,
        driftX: 0.042,
        driftY: 0.04,
        freqX: 0.12,
        freqY: 0.16,
        phase: 2.1 + s,
        breathScale: 0.075,
        parallax: 0.055,
        alphaLight: 0.5,
        alphaDark: 0.38
      },
      {
        x: 0.68,
        y: 0.36,
        rx: 0.34,
        ry: 0.37,
        driftX: 0.044,
        driftY: 0.038,
        freqX: 0.1,
        freqY: 0.14,
        phase: 4.0 + s,
        breathScale: 0.065,
        parallax: 0.07,
        alphaLight: 0.52,
        alphaDark: 0.38
      },
      {
        x: 0.41,
        y: 0.37,
        rx: 0.29,
        ry: 0.31,
        driftX: 0.035,
        driftY: 0.032,
        freqX: 0.09,
        freqY: 0.12,
        phase: 5.1 + s,
        breathScale: 0.06,
        parallax: 0.03,
        alphaLight: 0.24,
        alphaDark: 0.18
      }
    ];
  }

  if (flow === 'top-left-to-bottom-right') {
    return [
      {
        x: 0.32,
        y: 0.36,
        rx: 0.36,
        ry: 0.38,
        driftX: 0.045,
        driftY: 0.04,
        freqX: 0.14,
        freqY: 0.1,
        phase: 0.5 + s,
        breathScale: 0.07,
        parallax: 0.04,
        alphaLight: 0.56,
        alphaDark: 0.42
      },
      {
        x: 0.5,
        y: 0.5,
        rx: 0.37,
        ry: 0.39,
        driftX: 0.042,
        driftY: 0.038,
        freqX: 0.11,
        freqY: 0.15,
        phase: 2.4 + s,
        breathScale: 0.075,
        parallax: 0.055,
        alphaLight: 0.5,
        alphaDark: 0.38
      },
      {
        x: 0.68,
        y: 0.64,
        rx: 0.34,
        ry: 0.37,
        driftX: 0.044,
        driftY: 0.038,
        freqX: 0.095,
        freqY: 0.13,
        phase: 4.3 + s,
        breathScale: 0.065,
        parallax: 0.07,
        alphaLight: 0.52,
        alphaDark: 0.38
      },
      {
        x: 0.59,
        y: 0.36,
        rx: 0.29,
        ry: 0.31,
        driftX: 0.035,
        driftY: 0.032,
        freqX: 0.085,
        freqY: 0.115,
        phase: 1.4 + s,
        breathScale: 0.06,
        parallax: 0.03,
        alphaLight: 0.24,
        alphaDark: 0.18
      }
    ];
  }

  return [
    {
      x: 0.3,
      y: 0.56,
      rx: 0.36,
      ry: 0.4,
      driftX: 0.045,
      driftY: 0.04,
      freqX: 0.135,
      freqY: 0.105,
      phase: 0.3 + s,
      breathScale: 0.07,
      parallax: 0.04,
      alphaLight: 0.56,
      alphaDark: 0.42
    },
    {
      x: 0.5,
      y: 0.44,
      rx: 0.37,
      ry: 0.39,
      driftX: 0.042,
      driftY: 0.04,
      freqX: 0.115,
      freqY: 0.155,
      phase: 2.2 + s,
      breathScale: 0.075,
      parallax: 0.055,
      alphaLight: 0.5,
      alphaDark: 0.38
    },
    {
      x: 0.7,
      y: 0.54,
      rx: 0.34,
      ry: 0.38,
      driftX: 0.044,
      driftY: 0.038,
      freqX: 0.1,
      freqY: 0.135,
      phase: 4.1 + s,
      breathScale: 0.065,
      parallax: 0.07,
      alphaLight: 0.52,
      alphaDark: 0.38
    },
    {
      x: 0.56,
      y: 0.66,
      rx: 0.29,
      ry: 0.3,
      driftX: 0.035,
      driftY: 0.032,
      freqX: 0.09,
      freqY: 0.115,
      phase: 5.3 + s,
      breathScale: 0.06,
      parallax: 0.03,
      alphaLight: 0.24,
      alphaDark: 0.18
    }
  ];
}

function gaussianMistCssLayer(
  xPct: number,
  yPct: number,
  rxPct: number,
  ryPct: number,
  rgb: RgbTuple,
  alpha: number
): string {
  const [r, g, b] = rgb;
  const a0 = +alpha.toFixed(3);
  const a1 = +(alpha * 0.64).toFixed(3);
  const a2 = +(alpha * 0.28).toFixed(3);
  const a3 = +(alpha * 0.07).toFixed(3);
  return `radial-gradient(ellipse ${Math.round(rxPct)}% ${Math.round(ryPct)}% at ${Math.round(xPct)}% ${Math.round(yPct)}%, rgb(${r} ${g} ${b} / ${a0}) 0%, rgb(${r} ${g} ${b} / ${a1}) 28%, rgb(${r} ${g} ${b} / ${a2}) 56%, rgb(${r} ${g} ${b} / ${a3}) 80%, transparent 100%)`;
}

function buildStaticMistCss(
  baseHex: string,
  colors: readonly [RgbTuple, RgbTuple, RgbTuple],
  lobes: SoftMistPreset['lobes'],
  isDark: boolean,
  previewScale = 1
): string {
  const whisperColor = mixRgb(colors[0], colors[1], 0.45);
  const lobeColors: readonly RgbTuple[] = [colors[0], colors[1], colors[2], whisperColor];

  const order = previewScale > 1 ? [2, 1, 0] : [2, 1, 0, 3];
  const alphaBoost = previewScale > 1 ? (isDark ? 1.22 : 1.34) : 1;
  const themeRadiusScale = isDark && previewScale === 1 ? MIST_DARK_RADIUS_SCALE : 1;
  const layers = order.map(idx => {
    const lobe = lobes[idx];
    const alpha = (isDark ? lobe.alphaDark : lobe.alphaLight) * alphaBoost;
    const rx = lobe.rx * 100 * previewScale * themeRadiusScale;
    const ry = lobe.ry * 100 * previewScale * themeRadiusScale;
    return gaussianMistCssLayer(
      lobe.x * 100,
      lobe.y * 100,
      rx,
      ry,
      lobeColors[idx],
      Math.min(0.92, alpha)
    );
  });

  layers.push(`linear-gradient(145deg, ${baseHex} 0%, ${baseHex} 100%)`);
  return layers.join(', ');
}

const RAW_PRESETS: readonly RawPresetSpec[] = [
  {
    id: 'optimus-peach',
    name: '桃杏雾',
    englishName: 'Optimus Peach',
    tagline: 'OPTIMUS CLOUD · DAYLIGHT',
    baseLight: '#fffdfc',
    baseDark: '#161113',
    colorsLight: ['#FFABAB', '#FE9E8E', '#FB9D6A'],
    colorsDark: ['#d46874', '#d67360', '#c97a49'],
    flow: 'bottom-left-to-top-right',
    phaseSeed: 0
  },
  {
    id: 'glacier-mist',
    name: '冰川雾',
    englishName: 'Glacier Mist',
    tagline: 'ARCTIC VAPOR · CLEAR',
    recommended: true,
    baseLight: '#fcfeff',
    baseDark: '#0c131e',
    colorsLight: ['#A2EFE8', '#70C4FA', '#4E8BFF'],
    colorsDark: ['#39a19c', '#3b84cc', '#3b66dc'],
    flow: 'left-to-right',
    phaseSeed: 1
  },
  {
    id: 'sakura-silk',
    name: '樱丝雾',
    englishName: 'Sakura Silk',
    tagline: 'SPRING PETAL · SOFT',
    baseLight: '#fffcfd',
    baseDark: '#171016',
    colorsLight: ['#FFD8E2', '#FAA6C4', '#E97EA6'],
    colorsDark: ['#bd728d', '#cc608b', '#b54c78'],
    flow: 'top-left-to-bottom-right',
    phaseSeed: 2
  },
  {
    id: 'citrus-sun',
    name: '柑橘光',
    englishName: 'Citrus Sun',
    tagline: 'SOLAR NECTAR · WARM',
    baseLight: '#fffdf9',
    baseDark: '#17130e',
    colorsLight: ['#FFE89B', '#FFBA70', '#FA845E'],
    colorsDark: ['#c7a34a', '#cf7d40', '#c95a3e'],
    flow: 'left-to-right',
    phaseSeed: 3
  },
  {
    id: 'wisteria-air',
    name: '紫藤雾',
    englishName: 'Wisteria Air',
    tagline: 'MORNING BLOOM · AIRY',
    baseLight: '#fdfcff',
    baseDark: '#12101d',
    colorsLight: ['#F7C2E4', '#C6A8FC', '#87A8FF'],
    colorsDark: ['#b86ca0', '#8767cf', '#5072d6'],
    flow: 'bottom-left-to-top-right',
    phaseSeed: 4
  },
  {
    id: 'matcha-dew',
    name: '抹茶露',
    englishName: 'Matcha Dew',
    tagline: 'KYOTO MORNING · FRESH',
    baseLight: '#fcfefb',
    baseDark: '#0c1612',
    colorsLight: ['#E3F4A0', '#96E0AA', '#4FC098'],
    colorsDark: ['#92a84b', '#4ca36d', '#318f72'],
    flow: 'left-to-right',
    phaseSeed: 5
  },
  {
    id: 'coral-dawn',
    name: '珊瑚晓',
    englishName: 'Coral Dawn',
    tagline: 'HORIZON DRIFT · DUAL',
    baseLight: '#fdfdfe',
    baseDark: '#13111a',
    colorsLight: ['#B2DAFF', '#FFB0BA', '#FC9272'],
    colorsDark: ['#4f85c2', '#cc6b7d', '#cf644d'],
    flow: 'top-left-to-bottom-right',
    phaseSeed: 6
  },
  {
    id: 'honey-champagne',
    name: '香槟暖',
    englishName: 'Honey Champagne',
    tagline: 'QUIET WARMTH · SILK',
    baseLight: '#fefdfb',
    baseDark: '#17130f',
    colorsLight: ['#F8E6C6', '#EBC194', '#D69470'],
    colorsDark: ['#b5956b', '#ba8355', '#a66546'],
    flow: 'bottom-left-to-top-right',
    phaseSeed: 7
  },
  {
    id: 'lagoon-breeze',
    name: '泻湖风',
    englishName: 'Lagoon Breeze',
    tagline: 'COASTAL CLEAR · BREEZE',
    baseLight: '#fbfffe',
    baseDark: '#0b151a',
    colorsLight: ['#C0F4DC', '#68D4DA', '#3B92E8'],
    colorsDark: ['#48a684', '#2f97a1', '#2f6cbd'],
    flow: 'bottom-left-to-top-right',
    phaseSeed: 8
  },
  {
    id: 'rose-quartz',
    name: '蔷薇晶',
    englishName: 'Rose Quartz',
    tagline: 'QUARTZ GLOW · STILL',
    baseLight: '#fdfbfe',
    baseDark: '#171016',
    colorsLight: ['#E6CCFA', '#F8AEBA', '#EE7F76'],
    colorsDark: ['#9c75bd', '#ca6d7f', '#c45753'],
    flow: 'top-left-to-bottom-right',
    phaseSeed: 9
  }
];

export const SOFT_MIST_PRESETS: readonly SoftMistPreset[] = RAW_PRESETS.map((raw, index) => {
  const colorsLight: readonly [RgbTuple, RgbTuple, RgbTuple] = [
    parseHexRgb(raw.colorsLight[0]),
    parseHexRgb(raw.colorsLight[1]),
    parseHexRgb(raw.colorsLight[2])
  ];
  const colorsDark: readonly [RgbTuple, RgbTuple, RgbTuple] = [
    parseHexRgb(raw.colorsDark[0]),
    parseHexRgb(raw.colorsDark[1]),
    parseHexRgb(raw.colorsDark[2])
  ];
  const lobes = buildLobesForFlow(raw.flow, raw.phaseSeed);
  return {
    id: raw.id,
    index,
    name: raw.name,
    englishName: raw.englishName,
    tagline: raw.tagline,
    recommended: raw.recommended,
    flow: raw.flow,
    phaseSeed: raw.phaseSeed,
    baseLight: raw.baseLight,
    baseDark: raw.baseDark,
    colorsLight,
    colorsDark,
    cursorLight: mixRgb(colorsLight[0], colorsLight[1], 0.52),
    cursorDark: mixRgb(colorsDark[0], colorsDark[1], 0.55),
    lobes,
    cssLight: buildStaticMistCss(raw.baseLight, colorsLight, lobes, false, 1),
    cssDark: buildStaticMistCss(raw.baseDark, colorsDark, lobes, true, 1),
    previewLight: buildStaticMistCss(raw.baseLight, colorsLight, lobes, false, 1.18),
    previewDark: buildStaticMistCss(raw.baseDark, colorsDark, lobes, true, 1.18)
  };
});

export const DEFAULT_SOFT_MIST_ID = 'glacier-mist';

export const DEFAULT_SOFT_MIST_PRESET: SoftMistPreset =
  SOFT_MIST_PRESETS.find(preset => preset.id === DEFAULT_SOFT_MIST_ID) ?? SOFT_MIST_PRESETS[0];

export const SOFT_MIST_CHOICE_PREFIX = 'mist:';

export function formatSoftMistChoice(id: string): string {
  return `${SOFT_MIST_CHOICE_PREFIX}${id}`;
}

export function isSoftMistChoice(choice: string): boolean {
  return choice.startsWith(SOFT_MIST_CHOICE_PREFIX);
}

export function parseSoftMistChoice(choice: string): SoftMistPreset | null {
  if (!isSoftMistChoice(choice)) return null;
  const id = choice.slice(SOFT_MIST_CHOICE_PREFIX.length);
  return findSoftMistPresetById(id);
}

export function findSoftMistPresetById(id: string): SoftMistPreset | null {
  return SOFT_MIST_PRESETS.find(preset => preset.id === id) ?? null;
}

export function findSoftMistPresetByGradient(
  gradient: string | undefined,
  theme?: 'light' | 'dark'
): SoftMistPreset | null {
  if (!gradient) return null;
  for (const preset of SOFT_MIST_PRESETS) {
    if (theme === 'light' && preset.cssLight === gradient) return preset;
    if (theme === 'dark' && preset.cssDark === gradient) return preset;
    if (!theme && (preset.cssLight === gradient || preset.cssDark === gradient)) return preset;
  }
  return null;
}
