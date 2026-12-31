import { useEffect, useId, useMemo, useState, type CSSProperties } from 'react';
import {
  DEFAULT_CONFIG,
  DEFAULT_GRADIENTS_DARK,
  DEFAULT_GRADIENTS_LIGHT
} from '../../../storage/config';
import {
  ENGINE_METADATA,
  MULTI_ENGINE_ACCENT_COLOR,
  type EngineSvgData
} from '../../lib/search-actions';
import {
  DEFAULT_SOFT_MIST_PRESET,
  findSoftMistPresetById
} from '../../soft-mist-presets';
import { SoftMistCanvas } from './SoftMistCanvas';
import { WebProviderMark } from './WebProviderMark';
import type { SearchEngine, WebSearchProvider } from '../../../types';
import type { BrandState, EffectiveTheme, OpticalBackdropStageProps } from '../../types-ui';

interface SilkOrbSpec {
  style: CSSProperties;
  colorLight: readonly [number, number, number];
  colorDark: readonly [number, number, number];
  alphaLight: number;
  alphaDark: number;
}

/** 7 套丝绸渐变对应的 3 枚低饱和柔和径向光球色板（位于安全视区四周，供透明玻璃边缘 mirror 折射） */
const SILK_ORB_PALETTES: readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number]
][] = [
  // 0. 霜白
  [
    [147, 197, 253],
    [191, 219, 254],
    [165, 180, 252]
  ],
  // 1. 暖砂
  [
    [253, 186, 116],
    [251, 207, 160],
    [244, 179, 158]
  ],
  // 2. 薄荷
  [
    [110, 231, 183],
    [153, 246, 228],
    [134, 239, 172]
  ],
  // 3. 晴空
  [
    [125, 211, 252],
    [147, 197, 253],
    [165, 243, 252]
  ],
  // 4. 暮霞
  [
    [249, 168, 212],
    [253, 186, 178],
    [216, 180, 254]
  ],
  // 5. 极光
  [
    [94, 234, 212],
    [125, 211, 252],
    [134, 239, 172]
  ],
  // 6. 星夜
  [
    [196, 181, 253],
    [165, 180, 252],
    [147, 197, 253]
  ]
];

const SILK_ORB_LAYOUT: readonly {
  style: CSSProperties;
  alphaLight: number;
  alphaDark: number;
}[] = [
  {
    // 左上角（开放式气象时钟后方）
    style: {
      top: '-14vh',
      left: '-10vw',
      width: '54vw',
      height: '54vw',
      minWidth: 380,
      minHeight: 380,
      maxWidth: 760,
      maxHeight: 760
    },
    alphaLight: 0.22,
    alphaDark: 0.2
  },
  {
    // 右上角（右上角单胶囊操控岛后方）
    style: {
      top: '-12vh',
      right: '-10vw',
      width: '50vw',
      height: '50vw',
      minWidth: 360,
      minHeight: 360,
      maxWidth: 720,
      maxHeight: 720
    },
    alphaLight: 0.2,
    alphaDark: 0.18
  },
  {
    // 底部柔和托光（悬浮快捷图标阵列后方）
    style: {
      bottom: '-22vh',
      left: '22vw',
      width: '56vw',
      height: '46vw',
      minWidth: 420,
      minHeight: 320,
      maxWidth: 820,
      maxHeight: 620
    },
    alphaLight: 0.18,
    alphaDark: 0.16
  }
];

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return [r, g, b];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return [r, g, b];
  }
  return null;
}

function resolveSilkPresetIndex(
  gradient: string,
  effectiveTheme: EffectiveTheme
): number {
  const list =
    effectiveTheme === 'dark' ? DEFAULT_GRADIENTS_DARK : DEFAULT_GRADIENTS_LIGHT;
  const idx = list.indexOf(gradient);
  return idx >= 0 ? idx : 0;
}

function buildSilkOrbs(presetIndex: number): SilkOrbSpec[] {
  const palette = SILK_ORB_PALETTES[presetIndex] ?? SILK_ORB_PALETTES[0];
  return SILK_ORB_LAYOUT.map((slot, index) => {
    const rgb = palette[index];
    const darkRgb: [number, number, number] = [
      Math.round(rgb[0] * 0.56),
      Math.round(rgb[1] * 0.58),
      Math.round(rgb[2] * 0.66)
    ];
    return {
      style: slot.style,
      colorLight: rgb,
      colorDark: darkRgb,
      alphaLight: slot.alphaLight,
      alphaDark: slot.alphaDark
    };
  });
}

function buildRadialOrbBackground(
  rgb: readonly [number, number, number],
  alpha: number
): string {
  const [r, g, b] = rgb;
  const mid = +(alpha * 0.48).toFixed(3);
  const tail = +(alpha * 0.14).toFixed(3);
  return `radial-gradient(circle at center, rgba(${r}, ${g}, ${b}, ${alpha}) 0%, rgba(${r}, ${g}, ${b}, ${mid}) 38%, rgba(${r}, ${g}, ${b}, ${tail}) 62%, rgba(${r}, ${g}, ${b}, 0) 76%)`;
}

/** 参照朦胧品牌参考图构建的各引擎专属柔和背景环境光晕（以中心为基准，配合容器 translateY 丝滑跟移） */
const PROVIDER_LIGHTS = {
  google: ['#4285F4', '#EA4335', '#FBBC05', '#34A853'],
  bing: ['#008373', '#00809D'],
  baidu: ['#2932E1', '#279aff'],
  duckduckgo: ['#DE5833', '#ffa34f']
};

function buildBrandHaloBackground(
  engine: SearchEngine,
  webSearchProvider: WebSearchProvider,
  multiEngineEnabled: boolean,
  isDark: boolean
): string {
  if (multiEngineEnabled) {
    const [r, g, b] = hexToRgb(MULTI_ENGINE_ACCENT_COLOR) ?? [79, 70, 229];
    const a1 = isDark ? 0.24 : 0.14;
    const a2 = +(a1 * 0.44).toFixed(3);
    return `radial-gradient(ellipse 46% 36% at 50% 50%, rgba(${r}, ${g}, ${b}, ${a1}) 0%, rgba(99, 102, 241, ${a2}) 45%, rgba(${r}, ${g}, ${b}, 0) 78%)`;
  }

  if (engine === 'default') {
    if (webSearchProvider !== 'default') {
      const lights = PROVIDER_LIGHTS[webSearchProvider];
      return lights.map((color, index) => {
        const position = 39 + 22 * index / (lights.length - 1);
        const strength = (isDark ? 0.31 : 0.19) * (lights.length === 4 ? 0.73 : 1);
        return `radial-gradient(ellipse 26% 32% at ${position}% ${index % 2 ? 54 : 46}%, rgba(${hexToRgb(color)}, ${strength}), transparent 75%)`;
      }).join(', ');
    }
    // 默认态：克制的液态折光青蓝/晴蓝/微靛柔光漫反射
    const azureA = isDark ? 0.2 : 0.13;
    const cyanA = isDark ? 0.15 : 0.1;
    const indigoA = isDark ? 0.16 : 0.11;
    return [
      `radial-gradient(ellipse 32% 30% at 42% 50%, rgba(59, 130, 246, ${azureA}) 0%, rgba(59, 130, 246, 0) 72%)`,
      `radial-gradient(ellipse 28% 28% at 51% 46%, rgba(56, 189, 248, ${cyanA}) 0%, rgba(56, 189, 248, 0) 70%)`,
      `radial-gradient(ellipse 30% 30% at 59% 52%, rgba(99, 102, 241, ${indigoA}) 0%, rgba(99, 102, 241, 0) 72%)`
    ].join(', ');
  }

  const meta = ENGINE_METADATA[engine];
  const hex = isDark ? meta.accentColorDark : meta.accentColor;
  const [r, g, b] = hexToRgb(hex) ?? [100, 116, 139];
  const peak = engine === 'grok' ? (isDark ? 0.18 : 0.11) : isDark ? 0.24 : 0.15;
  const mid = +(peak * 0.44).toFixed(3);
  return `radial-gradient(ellipse 48% 36% at 50% 50%, rgba(${r}, ${g}, ${b}, ${peak}) 0%, rgba(${r}, ${g}, ${b}, ${mid}) 46%, rgba(${r}, ${g}, ${b}, 0) 78%)`;
}

function BrandHeroSvgMark({
  icon,
  engineKey,
  effectiveTheme
}: {
  icon: EngineSvgData;
  engineKey: string;
  effectiveTheme: EffectiveTheme;
}) {
  const isDark = effectiveTheme === 'dark';
  const gradId = `qipage-stage-mark-${engineKey}-${effectiveTheme}`;

  // 参照浅色/深色参考图：上部清晰饱满、下部柔和消融
  const stops =
    engineKey === 'grok'
      ? isDark
        ? [
            { offset: '0%', color: '#f1f5f9', opacity: 0.74 },
            { offset: '58%', color: '#cbd5e1', opacity: 0.44 },
            { offset: '100%', color: '#94a3b8', opacity: 0.06 }
          ]
        : [
            { offset: '0%', color: '#334155', opacity: 0.68 },
            { offset: '58%', color: '#64748b', opacity: 0.4 },
            { offset: '100%', color: '#94a3b8', opacity: 0.06 }
          ]
      : (icon.gradient?.stops ?? [{ offset: '0%', color: '#64748b' }]).map(
          (stop, index, list) => {
            const ratio = list.length > 1 ? index / (list.length - 1) : 0;
            const topOpacity = isDark ? 0.78 : 0.72;
            const bottomOpacity = isDark ? 0.08 : 0.08;
            const opacity = +(
              topOpacity +
              (bottomOpacity - topOpacity) * ratio
            ).toFixed(3);
            return {
              offset: stop.offset,
              color: stop.color,
              opacity
            };
          }
        );

  return (
    <svg
      viewBox={icon.viewBox}
      width={68}
      height={68}
      fill="none"
      aria-hidden="true"
      className="size-[46px] shrink-0 sm:size-[68px]"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
          {stops.map((stop, idx) => (
            <stop
              key={idx}
              offset={stop.offset}
              stopColor={stop.color}
              stopOpacity={stop.opacity}
            />
          ))}
        </linearGradient>
      </defs>
      {icon.paths.map((p, idx) => (
        <path key={idx} d={p.d} fill={`url(#${gradId})`} />
      ))}
    </svg>
  );
}

const AI_WORDMARK_WIDTH: Record<Exclude<SearchEngine, 'default'>, number> = {
  chatgpt: 312,
  grok: 176,
  gemini: 246,
  deepseek: 354,
  claude: 252
};

const QI_DAWN_SEED_CX = 70.98;
const QI_DAWN_SEED_CY = 30.02;
const QI_DAWN_Q_RING_PATH =
  'M 108.4 53.5 A 27.6 27.6 0 1 0 163.6 53.5 A 27.6 27.6 0 1 0 108.4 53.5 Z ' +
  'M 118.4 53.5 A 17.6 17.6 0 1 1 153.6 53.5 A 17.6 17.6 0 1 1 118.4 53.5 Z';
const QI_DAWN_Q_TAIL_PATH =
  'M 149.8 66.2 Q 151.1 64.9 152.7 66.5 L 168.4 83.2 Q 169.8 84.8 168.0 86.4 ' +
  'L 160.2 86.4 Q 158.6 86.4 157.4 85.0 L 145.6 72.2 Q 144.4 70.9 145.6 69.6 Z';

function buildQiDawnArcPath(): string {
  const centerX = 48;
  const centerY = 53;
  const radius = 32;
  const gapAngleDeg = -45;
  const gapSpanDeg = 64;
  const maxWidth = 10.6;
  const minWidth = 2.3;
  const steps = 96;
  const startDeg = gapAngleDeg + gapSpanDeg / 2;
  const arcSpanDeg = 360 - gapSpanDeg;
  const outerPoints: Array<[number, number]> = [];
  const innerPoints: Array<[number, number]> = [];
  const roundCoord = (value: number) => Number(value.toFixed(2));

  for (let step = 0; step <= steps; step += 1) {
    const progress = step / steps;
    const angleRad = ((startDeg + arcSpanDeg * progress) * Math.PI) / 180;
    const swell = Math.pow(Math.sin(Math.PI * progress), 0.82);
    const halfWidth = (minWidth + (maxWidth - minWidth) * swell) / 2;
    outerPoints.push([
      centerX + Math.cos(angleRad) * (radius + halfWidth),
      centerY + Math.sin(angleRad) * (radius + halfWidth)
    ]);
    innerPoints.push([
      centerX + Math.cos(angleRad) * (radius - halfWidth),
      centerY + Math.sin(angleRad) * (radius - halfWidth)
    ]);
  }

  const capRadius = roundCoord(minWidth / 2);
  const commands = [`M ${roundCoord(outerPoints[0][0])} ${roundCoord(outerPoints[0][1])}`];
  for (let index = 1; index < outerPoints.length; index += 1) {
    commands.push(`L ${roundCoord(outerPoints[index][0])} ${roundCoord(outerPoints[index][1])}`);
  }
  const lastInner = innerPoints[innerPoints.length - 1];
  commands.push(`A ${capRadius} ${capRadius} 0 0 1 ${roundCoord(lastInner[0])} ${roundCoord(lastInner[1])}`);
  for (let index = innerPoints.length - 2; index >= 0; index -= 1) {
    commands.push(`L ${roundCoord(innerPoints[index][0])} ${roundCoord(innerPoints[index][1])}`);
  }
  commands.push(`A ${capRadius} ${capRadius} 0 0 1 ${roundCoord(outerPoints[0][0])} ${roundCoord(outerPoints[0][1])} Z`);
  return commands.join(' ');
}

const QI_DAWN_ARC_PATH = buildQiDawnArcPath();

function QiWatermark({ effectiveTheme }: { effectiveTheme: EffectiveTheme }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const isDark = effectiveTheme === 'dark';
  const arcStops = isDark ? ['#e0f2fe', '#7dd3fc', '#818cf8'] : ['#38bdf8', '#6366f1', '#7c8db5'];
  const arcOpacity = isDark ? 0.92 : 0.9;
  const arcEndOpacity = isDark ? 0.78 : 0.77;
  const seedStops = isDark ? ['#fef3c7', '#fcd34d', '#fb923c'] : ['#fde68a', '#fb923c', '#f59e0b'];
  const haloColor = isDark ? '#fbbf24' : '#fb923c';
  const haloOpacity = isDark ? 0.42 : 0.34;
  const wordStops = isDark ? ['#e0f2fe', '#93c5fd', '#a5b4fc'] : ['#3b82f6', '#6366f1', '#64748b'];
  const wordTopOpacity = isDark ? 0.9 : 0.84;
  const wordMidOpacity = isDark ? 0.76 : 0.71;
  const wordBotOpacity = isDark ? 0.5 : 0.47;
  const arcGradId = `qi-dawn-arc-${uid}`;
  const seedGradId = `qi-dawn-seed-${uid}`;
  const haloGradId = `qi-dawn-halo-${uid}`;
  const wordGradId = `qi-wordmark-${uid}`;
  const fadeId = `qi-dawn-fade-${uid}`;
  const maskId = `qi-dawn-mask-${uid}`;

  return (
    <div
      data-glass-in=""
      data-qipage-brand-wordmark="qi"
      className="inline-flex h-full max-w-[calc(100vw-64px)] items-center justify-center"
    >
      <span className="sr-only">Qi</span>
      <svg
        viewBox="0 0 204 104"
        width={204}
        height={104}
        fill="none"
        aria-hidden="true"
        className="h-[66px] w-auto min-w-0 sm:h-[94px]"
      >
        <defs>
          <linearGradient id={arcGradId} x1="16" y1="86" x2="82" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={arcStops[0]} stopOpacity={arcOpacity} />
            <stop offset="54%" stopColor={arcStops[1]} stopOpacity={arcOpacity} />
            <stop offset="100%" stopColor={arcStops[2]} stopOpacity={arcEndOpacity} />
          </linearGradient>
          <radialGradient
            id={seedGradId}
            cx={QI_DAWN_SEED_CX - 2.03}
            cy={QI_DAWN_SEED_CY - 2.03}
            r="9.32"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor={seedStops[0]} />
            <stop offset="48%" stopColor={seedStops[1]} />
            <stop offset="100%" stopColor={seedStops[2]} />
          </radialGradient>
          <radialGradient
            id={haloGradId}
            cx={QI_DAWN_SEED_CX}
            cy={QI_DAWN_SEED_CY}
            r="20.25"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor={haloColor} stopOpacity={haloOpacity} />
            <stop offset="52%" stopColor={haloColor} stopOpacity={Number((haloOpacity * 0.32).toFixed(2))} />
            <stop offset="100%" stopColor={haloColor} stopOpacity={0} />
          </radialGradient>
          <linearGradient id={wordGradId} x1="104" y1="22" x2="188" y2="86" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={wordStops[0]} />
            <stop offset="55%" stopColor={wordStops[1]} />
            <stop offset="100%" stopColor={wordStops[2]} />
          </linearGradient>
          <linearGradient id={fadeId} x1="0" y1="20" x2="0" y2="88" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#ffffff" stopOpacity={wordTopOpacity} />
            <stop offset="68%" stopColor="#ffffff" stopOpacity={wordMidOpacity} />
            <stop offset="100%" stopColor="#ffffff" stopOpacity={wordBotOpacity} />
          </linearGradient>
          <mask id={maskId}>
            <rect x="96" y="0" width="112" height="104" fill={`url(#${fadeId})`} />
          </mask>
        </defs>
        <circle cx={QI_DAWN_SEED_CX} cy={QI_DAWN_SEED_CY} r="20.25" fill={`url(#${haloGradId})`} />
        <path d={QI_DAWN_ARC_PATH} fill={`url(#${arcGradId})`} />
        <circle cx={QI_DAWN_SEED_CX} cy={QI_DAWN_SEED_CY} r="8.1" fill={`url(#${seedGradId})`} />
        <g mask={`url(#${maskId})`}>
          <path d={QI_DAWN_Q_RING_PATH} fill={`url(#${wordGradId})`} />
          <path d={QI_DAWN_Q_TAIL_PATH} fill={`url(#${wordGradId})`} />
          <rect x="176.2" y="43.4" width="10.2" height="37.2" rx="3.2" fill={`url(#${wordGradId})`} />
        </g>
        <circle cx="181.3" cy="31.3" r="5.4" fill={`url(#${seedGradId})`} />
      </svg>
    </div>
  );
}

function SingleEngineWatermark({
  engine,
  effectiveTheme
}: {
  engine: Exclude<SearchEngine, 'default'>;
  effectiveTheme: EffectiveTheme;
}) {
  const meta = ENGINE_METADATA[engine];
  const isDark = effectiveTheme === 'dark';
  const topColor =
    engine === 'grok'
      ? isDark
        ? '#f1f5f9'
        : '#334155'
      : isDark
        ? meta.accentColorDark
        : meta.accentColor;
  const bottomColor =
    engine === 'grok'
      ? isDark
        ? '#94a3b8'
        : '#64748b'
      : isDark
        ? meta.accentColorDark
        : meta.accentColor;
  const topA = isDark ? 0.82 : 0.74;
  const midA = isDark ? 0.5 : 0.44;
  const botA = isDark ? 0.05 : 0.05;
  const textGradId = `qipage-wordmark-${engine}-${effectiveTheme}`;

  const viewWidth = AI_WORDMARK_WIDTH[engine];

  return (
    <div
      data-glass-in=""
      data-qipage-brand-wordmark={engine}
      className="inline-flex h-full max-w-[calc(100vw-64px)] items-center gap-3 sm:gap-3.5"
    >
      {meta.heroIcon && (
        <BrandHeroSvgMark
          icon={meta.heroIcon}
          engineKey={engine}
          effectiveTheme={effectiveTheme}
        />
      )}
      <svg
        viewBox={`0 0 ${viewWidth} 102`}
        width={viewWidth}
        height={102}
        aria-hidden="true"
        className="h-[66px] w-auto min-w-0 sm:h-[94px]"
      >
        <defs>
          <linearGradient id={textGradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={topColor} stopOpacity={topA} />
            <stop offset="56%" stopColor={topColor} stopOpacity={midA} />
            <stop offset="100%" stopColor={bottomColor} stopOpacity={botA} />
          </linearGradient>
        </defs>
        <text
          x="50%"
          y="78"
          textAnchor="middle"
          fill={`url(#${textGradId})`}
          fontSize="76"
          fontWeight="700"
          letterSpacing="-0.03em"
          fontFamily='-apple-system, BlinkMacSystemFont, "SF Pro Display", "PingFang SC", system-ui, sans-serif'
        >
          {meta.name}
        </text>
      </svg>
    </div>
  );
}

export interface BrandHeroTitleProps extends BrandState {
  effectiveTheme: EffectiveTheme;
  shortcutsHidden: boolean;
  onToggleShortcuts: () => void;
}

/**
 * 可点击的首页朦胧品牌商标大字（与下方引擎 GlassTabs 自然叠合 ~14px 产生真实折射景深）：
 * 点击即可快速隐藏下方快捷方式并整体居中聚焦搜索，再次点击恢复显示快捷方式。
 */
export function BrandHeroTitle({
  currentEngine,
  webSearchProvider,
  multiEngineEnabled,
  effectiveTheme,
  shortcutsHidden,
  onToggleShortcuts
}: BrandHeroTitleProps) {
  const engine = multiEngineEnabled ? 'default' : currentEngine;
  const provider = multiEngineEnabled ? 'default' : webSearchProvider;
  const label = shortcutsHidden ? '点击恢复显示快捷方式' : '点击隐藏快捷方式并居中搜索栏';

  return (
    <button
      type="button"
      data-qipage-brand-toggle=""
      aria-pressed={shortcutsHidden}
      aria-label={label}
      title={shortcutsHidden ? '点击显示快捷方式' : '点击隐藏快捷方式'}
      onClick={onToggleShortcuts}
      className="relative z-0 -mb-[14px] inline-flex h-[94px] cursor-pointer items-center justify-center rounded-3xl px-4 select-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#3291FF] sm:-mb-[16px] sm:h-[122px]"
    >
      {engine !== 'default' ? (
        <SingleEngineWatermark key={`${engine}-${effectiveTheme}`} engine={engine} effectiveTheme={effectiveTheme} />
      ) : provider !== 'default' ? (
        <span key={`${provider}-${effectiveTheme}`} data-glass-in="" data-qipage-brand-wordmark={provider} className="inline-flex h-full items-center">
          <WebProviderMark provider={provider} effectiveTheme={effectiveTheme} />
        </span>
      ) : (
        <QiWatermark key={`qi-${effectiveTheme}`} effectiveTheme={effectiveTheme} />
      )}
    </button>
  );
}

/**
 * 场景 0：纯净丝绸光学折射舞台（OpticalBackdropStage）
 *
 * - 彻底移除方格纸坐标网格，回归温润丝绸漫反射与品牌微环境光；
 * - 品牌环境微光随常规态/极简居中态平滑联动，与前景 BrandHeroTitle + GlassTabs 保持光学一体；
 * - 全真实 DOM 分层（零 ::before/::after、零 mask-image、零 conic-gradient、零 CSS filter），100% 兼容 dom-snapshot.ts。
 */
export function OpticalBackdropStage({
  config,
  effectiveTheme,
  opticalGrid: _opticalGrid,
  mistBreathing,
  mistCursorFollow,
  wallpaperUrl,
  currentEngine,
  webSearchProvider,
  multiEngineEnabled,
  zenCentered = false,
  brandHaloOffsetY = null
}: OpticalBackdropStageProps) {
  const isDark = effectiveTheme === 'dark';
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    setReducedMotion(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  const activeMistPreset = useMemo(() => {
    if (config.bgType !== 'mist') return null;
    return findSoftMistPresetById(config.bgMistPreset ?? '') ?? DEFAULT_SOFT_MIST_PRESET;
  }, [config.bgType, config.bgMistPreset]);

  const showDynamicMist = Boolean(
    activeMistPreset && !reducedMotion && (mistBreathing || mistCursorFollow)
  );

  const baseColor = useMemo(() => {
    if (config.bgType === 'browser') {
      return 'Canvas';
    }
    return isDark
      ? config.bgColorDark || DEFAULT_CONFIG.bgColorDark
      : config.bgColorLight || DEFAULT_CONFIG.bgColorLight;
  }, [config.bgType, config.bgColorDark, config.bgColorLight, isDark]);

  const activeGradient = useMemo(() => {
    return isDark
      ? config.bgGradientDark || DEFAULT_GRADIENTS_DARK[0]
      : config.bgGradientLight || DEFAULT_GRADIENTS_LIGHT[0];
  }, [config.bgGradientDark, config.bgGradientLight, isDark]);

  const silkOrbs = useMemo(() => {
    if (config.bgType !== 'gradient') return null;
    const presetIdx = resolveSilkPresetIndex(activeGradient, effectiveTheme);
    return buildSilkOrbs(presetIdx);
  }, [config.bgType, activeGradient, effectiveTheme]);

  // 纯色/默认背景下叠加极柔的丝绸空气感漫反射，让透明玻璃边缘依然有细腻色泽层次
  const softAirVeilStyle = useMemo<CSSProperties>(() => {
    if (isDark) {
      return {
        backgroundImage:
          'radial-gradient(ellipse 90% 70% at 12% 8%, rgba(56, 108, 176, 0.16) 0%, rgba(56, 108, 176, 0) 70%), radial-gradient(ellipse 85% 65% at 88% 92%, rgba(79, 70, 229, 0.12) 0%, rgba(79, 70, 229, 0) 68%)'
      };
    }
    return {
      backgroundImage:
        'radial-gradient(ellipse 90% 70% at 14% 8%, rgba(191, 219, 254, 0.34) 0%, rgba(191, 219, 254, 0) 70%), radial-gradient(ellipse 85% 65% at 88% 92%, rgba(224, 231, 255, 0.28) 0%, rgba(224, 231, 255, 0) 68%)'
    };
  }, [isDark]);

  // 引擎联动品牌环境柔光晕（使用 GPU transform 随常规态 / 整体居中态 520ms 丝滑同步滑动）
  const brandHaloStyle = useMemo<CSSProperties>(
    () => ({
      backgroundImage: buildBrandHaloBackground(
        currentEngine,
        webSearchProvider,
        multiEngineEnabled,
        isDark
      ),
      transform:
        brandHaloOffsetY !== null
          ? `translate3d(0, ${brandHaloOffsetY}px, 0)`
          : zenCentered
            ? 'translate3d(0, -10vh, 0)'
            : 'translate3d(0, -28vh, 0)'
    }),
    [currentEngine, webSearchProvider, multiEngineEnabled, isDark, zenCentered, brandHaloOffsetY]
  );

  const maskOpacity =
    Math.max(0, Math.min(100, config.bgMaskOpacity ?? 0)) / 100;
  const hasWallpaper = config.bgType === 'image' && Boolean(wallpaperUrl);
  const isMist = Boolean(activeMistPreset);
  const baseStageStyle = useMemo<CSSProperties>(() => {
    if (activeMistPreset) {
      return { background: isDark ? activeMistPreset.cssDark : activeMistPreset.cssLight };
    }
    if (config.bgType === 'gradient') {
      return { background: activeGradient };
    }
    return { backgroundColor: baseColor };
  }, [activeMistPreset, activeGradient, baseColor, config.bgType, isDark]);

  return (
    <div
      aria-hidden="true"
      data-qipage-stage=""
      style={{ display: 'contents' }}
    >
      {/* 1. 基底色 / 静态柔雾 / 丝绸渐变层（首屏零闪烁锚点 & 静态降级层） */}
      <div
        className="pointer-events-none fixed inset-0 -z-50 select-none"
        style={baseStageStyle}
      />

      {/* 1B. 动态呼吸柔雾画布（仅在柔雾模式且至少开启一项动态开关时挂载；关闭即彻底卸载释放内存） */}
      {showDynamicMist && activeMistPreset && (
        <SoftMistCanvas
          preset={activeMistPreset}
          effectiveTheme={effectiveTheme}
          breathing={mistBreathing}
          pointerFollow={mistCursorFollow}
        />
      )}

      {/* 2. 实体壁纸层（零 CORS 风险，原生 <img> 可被 dom-snapshot 精准采样） */}
      {hasWallpaper && wallpaperUrl && (
        <img
          src={wallpaperUrl}
          alt=""
          decoding="async"
          className="pointer-events-none fixed inset-0 -z-40 size-full object-cover select-none"
        />
      )}

      {/* 3. 壁纸独立实色遮罩层（零整页 CSS backdrop-filter 损耗） */}
      {hasWallpaper && maskOpacity > 0 && (
        <div
          className="pointer-events-none fixed inset-0 -z-30 select-none"
          style={{
            backgroundColor: isDark
              ? `rgba(9, 13, 24, ${maskOpacity})`
              : `rgba(248, 250, 252, ${maskOpacity})`
          }}
        />
      )}

      {/* 4A. 丝绸渐变 3 枚低饱和柔和径向光球 */}
      {silkOrbs && (
        <div className="pointer-events-none fixed inset-0 -z-20 overflow-hidden select-none">
          {silkOrbs.map((orb, idx) => (
            <div
              key={idx}
              className="absolute rounded-full"
              style={{
                ...orb.style,
                backgroundImage: buildRadialOrbBackground(
                  isDark ? orb.colorDark : orb.colorLight,
                  isDark ? orb.alphaDark : orb.alphaLight
                )
              }}
            />
          ))}
        </div>
      )}

      {/* 4B. 纯色/默认背景下的温润丝绸漫反射底光（取代方格纸网格） */}
      {!hasWallpaper && !isMist && config.bgType !== 'gradient' && (
        <div
          className="pointer-events-none fixed inset-0 -z-20 select-none"
          style={softAirVeilStyle}
        />
      )}

      {/* 5. 引擎联动品牌环境微光（GPU translate3d 与前景 Hero 整体居中动画严格同频） */}
      <div
        data-qipage-brand-halo=""
        className="pointer-events-none fixed inset-0 -z-20 select-none transition-[transform,opacity] duration-[560ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        style={{
          ...brandHaloStyle,
          opacity: hasWallpaper ? 0.45 : isMist
            ? currentEngine === 'default' && !multiEngineEnabled && webSearchProvider !== 'default' ? 0.72 : 0.32
            : 1
        }}
      />
    </div>
  );
}

export default OpticalBackdropStage;
