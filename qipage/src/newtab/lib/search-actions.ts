import type { AIService, SearchEngine } from '../../types';
import { addSearchHistory } from '../../storage/search-history';
import { ALL_RESULT_ORIGINS, hasResultPermission, RESULT_ORIGINS } from '../../utils/result-permissions';
import { normalizeUrl } from '../../utils/url';

// ============================================================================
// 五引擎元数据与视觉契约（供 React 组件渲染、dom-snapshot 采样与 sweepPage 转场使用）
// ============================================================================

export type SweepPalette = readonly [string, string, string, string];

export interface EngineSvgGradientStop {
  offset: string;
  color: string;
}

export interface EngineSvgGradient {
  id: string;
  x1: string;
  y1: string;
  x2: string;
  y2: string;
  stops: readonly EngineSvgGradientStop[];
}

export interface EngineSvgPath {
  d: string;
  /** 十六进制色值、`'currentColor'` 或 `'url(#gradientId)'` */
  fill: string;
}

export interface EngineSvgData {
  viewBox: string;
  paths: readonly EngineSvgPath[];
  gradient?: EngineSvgGradient;
  /** 是否默认使用 currentColor（如 ChatGPT / Grok 选项卡图标，自动跟随明暗文字色） */
  monochrome?: boolean;
}

export interface EngineMeta {
  engine: SearchEngine;
  name: string;
  shortName: string;
  isAI: boolean;
  hasHeroLogo: boolean;
  placeholder: string;
  fallbackUrl: string;
  accentColor: string;
  accentColorDark: string;
  focusBorderColor: string;
  focusGlowColor: string;
  /** Liquid Glass `sweepPage` 四色光谱数组，顺序固定为 [deep, vivid, light, pale] */
  sweepColors: SweepPalette;
  /** 选项卡/历史/结果卡内联 SVG 数据（零外部图片依赖，可被 dom-snapshot 采样） */
  icon: EngineSvgData;
  /** Brand Hero 舞台彩色渐变压纹（Google 为多色文字无独立徽标） */
  heroIcon?: EngineSvgData;
}

/** 固定五引擎展示与并发顺序：Google、ChatGPT、Grok、Gemini、DeepSeek */
export const ENGINE_ORDER: readonly SearchEngine[] = [
  'google',
  'chatgpt',
  'grok',
  'gemini',
  'deepseek'
] as const;

export const AI_SERVICES: readonly AIService[] = [
  'chatgpt',
  'grok',
  'gemini',
  'deepseek'
] as const;

/** 多引擎并发发射时的全屏 `sweepPage` 靛蓝光谱 [deep, vivid, light, pale] */
export const MULTI_ENGINE_SWEEP_COLORS: SweepPalette = [
  '#312e81',
  '#4f46e5',
  '#818cf8',
  '#e0e7ff'
] as const;

export const MULTI_ENGINE_ACCENT_COLOR = '#4f46e5';
export const MULTI_ENGINE_PLACEHOLDER = '同时向 5 个引擎提问并聚合结果...';

/** 同一问题在该时间窗内重复提交只派发一次，避免快速回车重复开页。 */
export const SUBMIT_DEDUPE_MS = 1200;

const CHATGPT_PATH =
  'M22.282 9.821a6 6 0 0 0-.516-4.91a6.05 6.05 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a6 6 0 0 0-3.998 2.9a6.05 6.05 0 0 0 .743 7.097a5.98 5.98 0 0 0 .51 4.911a6.05 6.05 0 0 0 6.515 2.9A6.06 6.06 0 0 0 13.26 24a6.06 6.06 0 0 0 5.772-4.206a6 6 0 0 0 3.997-2.9a6.06 6.06 0 0 0-.747-7.073M13.26 22.43a4.48 4.48 0 0 1-2.876-1.04l.141-.081l4.779-2.758a.8.8 0 0 0 .392-.681v-6.737l2.02 1.168a.07.07 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494M3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085l4.783 2.759a.77.77 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646M2.34 7.896a4.5 4.5 0 0 1 2.366-1.973V11.6a.77.77 0 0 0 .388.677l5.815 3.354l-2.02 1.168a.08.08 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.08.08 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667m2.01-3.023l-.141-.085l-4.774-2.782a.78.78 0 0 0-.785 0L9.409 9.23V6.897a.07.07 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.8.8 0 0 0-.393.681zm1.097-2.365l2.602-1.5l2.607 1.5v2.999l-2.597 1.5l-2.607-1.5Z';

const GROK_PATH_1 =
  'M210.484 312.759L343.465 210.383C349.984 205.364 359.302 207.322 362.408 215.117C378.758 256.231 371.454 305.64 338.925 339.563C306.397 373.487 261.137 380.927 219.768 363.983L174.577 385.803C239.394 432.008 318.104 420.581 367.289 369.251C406.303 328.564 418.386 273.104 407.088 223.091L407.19 223.198C390.807 149.726 411.218 120.359 453.03 60.3072C454.02 58.8833 455.01 57.4595 456 56L400.978 113.382V113.204L210.45 312.794';

const GROK_PATH_2 =
  'M183.042 337.641C136.519 291.294 144.54 219.567 184.236 178.203C213.59 147.59 261.683 135.096 303.666 153.464L348.755 131.75C340.632 125.627 330.221 119.042 318.275 114.414C264.277 91.2407 199.63 102.774 155.735 148.516C113.513 192.549 100.236 260.254 123.036 318.027C140.069 361.206 112.148 391.748 84.0229 422.575C74.0561 433.503 64.0553 444.431 56 456L183.007 337.677';

const GEMINI_PATH =
  'M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68q.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58a12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68q-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96q2.19.93 3.81 2.55t2.55 3.81';

const DEEPSEEK_PATH =
  'M23.748 4.651c-.254-.124-.364.113-.512.233c-.051.04-.094.09-.137.137c-.372.397-.806.657-1.373.626c-.829-.046-1.537.214-2.163.848c-.133-.782-.575-1.248-1.247-1.548c-.352-.155-.708-.311-.955-.65c-.172-.24-.219-.509-.305-.774c-.055-.16-.11-.323-.293-.35c-.2-.031-.278.136-.356.276c-.313.572-.434 1.202-.422 1.84c.027 1.436.633 2.58 1.838 3.393c.137.094.172.187.129.323c-.082.28-.18.553-.266.833c-.055.179-.137.218-.328.14a5.5 5.5 0 0 1-1.737-1.179c-.857-.828-1.631-1.743-2.597-2.46a12 12 0 0 0-.689-.47c-.985-.957.13-1.743.387-1.836c.27-.098.094-.433-.778-.428c-.872.003-1.67.295-2.687.685a3 3 0 0 1-.465.136a9.6 9.6 0 0 0-2.883-.101c-1.885.21-3.39 1.1-4.497 2.622C.082 8.776-.231 10.854.152 13.02c.403 2.284 1.568 4.175 3.36 5.653c1.857 1.533 3.997 2.284 6.438 2.14c1.482-.085 3.132-.284 4.994-1.86c.47.234.962.328 1.78.398c.629.058 1.235-.031 1.705-.129c.735-.155.684-.836.418-.961c-2.155-1.004-1.682-.595-2.112-.926c1.095-1.295 2.768-3.598 3.284-6.733c.05-.346.115-.834.108-1.114c-.004-.171.035-.238.23-.257a4.2 4.2 0 0 0 1.545-.475c1.397-.763 1.96-2.016 2.093-3.517c.02-.23-.004-.467-.247-.588M11.58 18.168c-2.088-1.642-3.101-2.183-3.52-2.16c-.39.024-.32.472-.234.763c.09.288.207.487.371.74c.114.167.192.416-.113.603c-.673.416-1.842-.14-1.897-.168c-1.361-.801-2.5-1.86-3.301-3.306c-.775-1.393-1.225-2.888-1.299-4.482c-.02-.385.094-.522.477-.592a4.7 4.7 0 0 1 1.53-.038c2.131.311 3.946 1.264 5.467 2.774c.868.86 1.525 1.887 2.202 2.89c.72 1.066 1.494 2.082 2.48 2.915c.348.291.626.513.892.677c-.802.09-2.14.109-3.055-.615zm1.001-6.44a.306.306 0 0 1 .415-.287a.3.3 0 0 1 .113.074a.3.3 0 0 1 .086.214c0 .17-.136.307-.308.307a.303.303 0 0 1-.306-.307m3.11 1.596c-.2.081-.4.151-.591.16a1.25 1.25 0 0 1-.798-.254c-.274-.23-.47-.358-.551-.758a1.7 1.7 0 0 1 .015-.588c.07-.327-.007-.537-.238-.727c-.188-.156-.426-.199-.689-.199a.6.6 0 0 1-.254-.078a.253.253 0 0 1-.114-.358a1 1 0 0 1 .192-.21c.356-.202.767-.136 1.146.016c.352.144.618.408 1.001.782c.392.451.462.576.685.915c.176.264.336.536.446.848c.066.194-.02.353-.25.45';

export const ENGINE_METADATA: Record<SearchEngine, EngineMeta> = {
  google: {
    engine: 'google',
    name: 'Google',
    shortName: 'Google',
    isAI: false,
    hasHeroLogo: false,
    placeholder: '搜索 Google 或输入网址...',
    fallbackUrl: 'https://www.google.com/',
    accentColor: '#4285f4',
    accentColorDark: '#60a5fa',
    focusBorderColor: 'rgba(66, 133, 244, 0.45)',
    focusGlowColor: 'rgba(66, 133, 244, 0.08)',
    sweepColors: ['#1d4ed8', '#4285f4', '#60a5fa', '#dbeafe'],
    icon: {
      viewBox: '0 0 24 24',
      monochrome: false,
      paths: [
        {
          fill: '#4285F4',
          d: 'M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z'
        },
        {
          fill: '#34A853',
          d: 'M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z'
        },
        {
          fill: '#FBBC05',
          d: 'M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z'
        },
        {
          fill: '#EA4335',
          d: 'M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z'
        }
      ]
    }
  },
  chatgpt: {
    engine: 'chatgpt',
    name: 'ChatGPT',
    shortName: 'ChatGPT',
    isAI: true,
    hasHeroLogo: true,
    placeholder: '向 ChatGPT 提问并自动发送...',
    fallbackUrl: 'https://chatgpt.com/',
    accentColor: '#10a37f',
    accentColorDark: '#34d399',
    focusBorderColor: 'rgba(16, 163, 127, 0.45)',
    focusGlowColor: 'rgba(16, 163, 127, 0.08)',
    sweepColors: ['#047857', '#10a37f', '#34d399', '#d1fae5'],
    icon: {
      viewBox: '0 0 24 24',
      monochrome: true,
      paths: [{ fill: 'currentColor', d: CHATGPT_PATH }]
    },
    heroIcon: {
      viewBox: '0 0 24 24',
      gradient: {
        id: 'chatgpt-hero-grad',
        x1: '0%',
        y1: '0%',
        x2: '100%',
        y2: '100%',
        stops: [
          { offset: '0%', color: '#14b8a6' },
          { offset: '50%', color: '#10b981' },
          { offset: '100%', color: '#34d399' }
        ]
      },
      paths: [{ fill: 'url(#chatgpt-hero-grad)', d: CHATGPT_PATH }]
    }
  },
  grok: {
    engine: 'grok',
    name: 'Grok',
    shortName: 'Grok',
    isAI: true,
    hasHeroLogo: true,
    placeholder: '向 Grok 提问并自动发送...',
    fallbackUrl: 'https://grok.com/',
    accentColor: '#475569',
    accentColorDark: '#cbd5e1',
    focusBorderColor: 'rgba(100, 116, 139, 0.45)',
    focusGlowColor: 'rgba(100, 116, 139, 0.08)',
    sweepColors: ['#0f172a', '#475569', '#94a3b8', '#e2e8f0'],
    icon: {
      viewBox: '0 0 512 512',
      monochrome: true,
      paths: [
        { fill: 'currentColor', d: GROK_PATH_1 },
        { fill: 'currentColor', d: GROK_PATH_2 }
      ]
    },
    heroIcon: {
      viewBox: '0 0 512 512',
      gradient: {
        id: 'grok-hero-grad',
        x1: '0%',
        y1: '0%',
        x2: '100%',
        y2: '100%',
        stops: [
          { offset: '0%', color: '#1e293b' },
          { offset: '50%', color: '#475569' },
          { offset: '100%', color: '#64748b' }
        ]
      },
      paths: [
        { fill: 'url(#grok-hero-grad)', d: GROK_PATH_1 },
        { fill: 'url(#grok-hero-grad)', d: GROK_PATH_2 }
      ]
    }
  },
  gemini: {
    engine: 'gemini',
    name: 'Gemini',
    shortName: 'Gemini',
    isAI: true,
    hasHeroLogo: true,
    placeholder: '向 Gemini 提问并自动发送...',
    fallbackUrl: 'https://gemini.google.com/app',
    accentColor: '#8b5cf6',
    accentColorDark: '#a78bfa',
    focusBorderColor: 'rgba(139, 92, 246, 0.45)',
    focusGlowColor: 'rgba(139, 92, 246, 0.08)',
    sweepColors: ['#5b21b6', '#8b5cf6', '#a78bfa', '#ede9fe'],
    icon: {
      viewBox: '0 0 24 24',
      monochrome: false,
      gradient: {
        id: 'tab-gemini-grad',
        x1: '0%',
        y1: '0%',
        x2: '100%',
        y2: '100%',
        stops: [
          { offset: '0%', color: '#8b5cf6' },
          { offset: '100%', color: '#60a5fa' }
        ]
      },
      paths: [{ fill: 'url(#tab-gemini-grad)', d: GEMINI_PATH }]
    },
    heroIcon: {
      viewBox: '0 0 24 24',
      gradient: {
        id: 'gemini-hero-grad',
        x1: '0%',
        y1: '0%',
        x2: '100%',
        y2: '100%',
        stops: [
          { offset: '0%', color: '#8b5cf6' },
          { offset: '40%', color: '#a78bfa' },
          { offset: '70%', color: '#c084fc' },
          { offset: '100%', color: '#60a5fa' }
        ]
      },
      paths: [{ fill: 'url(#gemini-hero-grad)', d: GEMINI_PATH }]
    }
  },
  deepseek: {
    engine: 'deepseek',
    name: 'DeepSeek',
    shortName: 'DeepSeek',
    isAI: true,
    hasHeroLogo: true,
    placeholder: '向 DeepSeek 提问并自动发送...',
    fallbackUrl: 'https://chat.deepseek.com/',
    accentColor: '#4d6bfe',
    accentColorDark: '#60a5fa',
    focusBorderColor: 'rgba(77, 107, 254, 0.45)',
    focusGlowColor: 'rgba(77, 107, 254, 0.08)',
    sweepColors: ['#1e3a8a', '#4d6bfe', '#818cf8', '#e0e7ff'],
    icon: {
      viewBox: '0 0 24 24',
      monochrome: false,
      gradient: {
        id: 'tab-deepseek-grad',
        x1: '0%',
        y1: '0%',
        x2: '100%',
        y2: '100%',
        stops: [
          { offset: '0%', color: '#4d6bfe' },
          { offset: '100%', color: '#2563eb' }
        ]
      },
      paths: [{ fill: 'url(#tab-deepseek-grad)', d: DEEPSEEK_PATH }]
    },
    heroIcon: {
      viewBox: '0 0 24 24',
      gradient: {
        id: 'deepseek-hero-grad',
        x1: '0%',
        y1: '0%',
        x2: '100%',
        y2: '100%',
        stops: [
          { offset: '0%', color: '#4d6bfe' },
          { offset: '100%', color: '#2563eb' }
        ]
      },
      paths: [{ fill: 'url(#deepseek-hero-grad)', d: DEEPSEEK_PATH }]
    }
  }
};

export function getEngineMeta(engine: SearchEngine): EngineMeta {
  return ENGINE_METADATA[engine];
}

export function getSearchPlaceholder(
  engine: SearchEngine,
  multiEngine: boolean,
  targetEngines?: readonly SearchEngine[]
): string {
  if (multiEngine) {
    const count = normalizeTargetEngines(targetEngines).length;
    return count === ENGINE_ORDER.length
      ? MULTI_ENGINE_PLACEHOLDER
      : `同时向 ${count} 个已选引擎提问并聚合结果...`;
  }
  return ENGINE_METADATA[engine]?.placeholder || '请输入搜索内容...';
}

// ============================================================================
// URL 识别、标签页打开、去重防抖与权限申请
// ============================================================================

/**
 * 判断输入是否像一个可直接访问的网址（例如 `https://...` 或 `github.com/foo` 且不含空格）。
 */
export function isLikelyDirectUrl(query: string): boolean {
  const trimmed = query.trim();
  return /^(https?:\/\/|[a-zA-Z0-9-]+\.[a-zA-Z]{2,})/i.test(trimmed) && !trimmed.includes(' ');
}

/**
 * 为 Google 单引擎搜索计算目标地址：网址直达或 Google 搜索结果页。
 */
export function buildGoogleTargetUrl(query: string): { url: string; isDirectUrl: boolean } {
  const trimmed = query.trim();
  if (isLikelyDirectUrl(trimmed)) {
    return { url: normalizeUrl(trimmed), isDirectUrl: true };
  }
  return {
    url: `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`,
    isDirectUrl: false
  };
}

/**
 * 规范化并发目标引擎子集：去重、按固定五引擎顺序排列；为空时回退至全部 5 引擎。
 */
export function normalizeTargetEngines(engines?: readonly SearchEngine[]): SearchEngine[] {
  if (!engines || engines.length === 0) return [...ENGINE_ORDER];
  const selected = new Set<SearchEngine>(engines);
  const ordered = ENGINE_ORDER.filter(engine => selected.has(engine));
  return ordered.length > 0 ? ordered : [...ENGINE_ORDER];
}

/**
 * 在新标签页打开目标 URL；优先使用 Chrome 扩展 API，非扩展环境降级到 `globalThis.open`。
 */
export async function openExternalTab(url: string, active = true): Promise<chrome.tabs.Tab | undefined> {
  if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
    return chrome.tabs.create({ url, active });
  }
  if (typeof globalThis.open === 'function') {
    globalThis.open(url, '_blank', 'noopener,noreferrer');
  }
  return undefined;
}

/**
 * 创建短时间窗重复提交防抖器（默认 1200ms），避免快速连按回车重复开页。
 */
export function createSubmitDeduper(windowMs = SUBMIT_DEDUPE_MS) {
  let lastQuery = '';
  let lastAt = 0;

  return {
    shouldSkip(query: string, now = Date.now()): boolean {
      const trimmed = query.trim();
      if (!trimmed) return true;
      if (trimmed === lastQuery && now - lastAt < windowMs) return true;
      lastQuery = trimmed;
      lastAt = now;
      return false;
    },
    getLastQuery(): string {
      return lastQuery;
    },
    reset(): void {
      lastQuery = '';
      lastAt = 0;
    }
  };
}

export interface EnsureResultPermissionsOutcome {
  targetEngines: SearchEngine[];
  authorizedEngines: SearchEngine[];
  unauthorizedEngines: SearchEngine[];
  allGranted: boolean;
}

/**
 * 在用户提交手势内直接向 Chrome 申请多引擎结果采集所需的可选站点权限，
 * 随后逐一复核每个目标引擎的实际授权状态（未授权的引擎仍可作为手动原页打开）。
 */
export async function ensureResultPermissions(
  engines?: readonly SearchEngine[]
): Promise<EnsureResultPermissionsOutcome> {
  const targetEngines = normalizeTargetEngines(engines);
  const origins =
    targetEngines.length === ENGINE_ORDER.length
      ? ALL_RESULT_ORIGINS
      : [...new Set(targetEngines.flatMap(engine => RESULT_ORIGINS[engine]))];

  if (origins.length > 0 && typeof chrome !== 'undefined' && chrome.permissions?.request) {
    try {
      await chrome.permissions.request({ origins });
    } catch {
      // 用户拒绝或弹窗不可用时继续在下方逐个复核实际权限。
    }
  }

  const authorizedEngines: SearchEngine[] = [];
  const unauthorizedEngines: SearchEngine[] = [];
  for (const engine of targetEngines) {
    let granted = false;
    try {
      granted = await hasResultPermission(engine);
    } catch {
      granted = false;
    }
    if (granted) authorizedEngines.push(engine);
    else unauthorizedEngines.push(engine);
  }

  return {
    targetEngines,
    authorizedEngines,
    unauthorizedEngines,
    allGranted: unauthorizedEngines.length === 0
  };
}

/**
 * 非阻塞地申请单个引擎的可选站点权限；授权弹窗超时或异常不影响目标页打开。
 */
export function requestEnginePermissionNonBlocking(engine: SearchEngine): void {
  const origins = RESULT_ORIGINS[engine];
  if (!origins?.length || typeof chrome === 'undefined' || !chrome.permissions?.request) return;
  try {
    const pending = chrome.permissions.request({ origins });
    if (pending && typeof pending.catch === 'function') {
      pending.catch(() => {});
    }
  } catch {
    // 权限未获准不影响已打开的目标页
  }
}

// ============================================================================
// 单引擎搜索提交逻辑
// ============================================================================

export interface SingleSearchOptions {
  engine: SearchEngine;
  query: string;
  /** 是否写入本机搜索历史（对应 `config.searchHistoryEnabled !== false`，默认 true） */
  recordHistory?: boolean;
  now?: number;
}

export type SingleSearchOutcome =
  | {
      ok: true;
      kind: 'direct_url' | 'google_search';
      engine: 'google';
      query: string;
      url: string;
    }
  | {
      ok: true;
      kind: 'ai_dispatched';
      engine: AIService;
      query: string;
      taskId?: string;
    }
  | {
      ok: false;
      kind: 'empty_query';
      engine: SearchEngine;
      query: string;
    }
  | {
      ok: false;
      kind: 'need_permission' | 'dispatch_failed';
      engine: AIService;
      query: string;
      fallbackUrl: string;
      message: string;
      copyableQuery: string;
    };

function buildCopyFallbackMessage(engine: AIService): string {
  const serviceName = ENGINE_METADATA[engine]?.name || engine.toUpperCase();
  return `${serviceName}：未能自动发送，已打开首页。可手动复制问题后粘贴重试`;
}

/**
 * 执行单引擎搜索提交：
 * - Google：自动识别网址直达或构造 Google 搜索页并在新标签页打开；
 * - 4 大 AI：先校验目标站点权限；已授权通过 `START_AI_QUERY` 走后台“建页→绑任务→导航”防竞态链路，
 *   未授权或异常时非阻塞申请权限并兜底打开首页，返回可复制问题的提示信息。
 */
export async function submitSingleEngineSearch(
  options: SingleSearchOptions
): Promise<SingleSearchOutcome> {
  const trimmed = options.query.trim();
  const { engine } = options;
  if (!trimmed) {
    return { ok: false, kind: 'empty_query', engine, query: '' };
  }

  const now = options.now ?? Date.now();
  if (options.recordHistory !== false) {
    void addSearchHistory(trimmed, engine, false, now).catch(() => {});
  }

  if (engine === 'google') {
    const { url, isDirectUrl } = buildGoogleTargetUrl(trimmed);
    await openExternalTab(url, true);
    return {
      ok: true,
      kind: isDirectUrl ? 'direct_url' : 'google_search',
      engine: 'google',
      query: trimmed,
      url
    };
  }

  const fallbackUrl = ENGINE_METADATA[engine]?.fallbackUrl || ENGINE_METADATA.deepseek.fallbackUrl;
  const hasPerm = await hasResultPermission(engine);

  if (!hasPerm) {
    requestEnginePermissionNonBlocking(engine);
    await openExternalTab(fallbackUrl, true);
    return {
      ok: false,
      kind: 'need_permission',
      engine,
      query: trimmed,
      fallbackUrl,
      message: buildCopyFallbackMessage(engine),
      copyableQuery: trimmed
    };
  }

  try {
    const resp = (await chrome.runtime.sendMessage({
      type: 'START_AI_QUERY',
      service: engine,
      query: trimmed
    })) as { success?: boolean; taskId?: string; error?: string } | undefined;

    if (!resp?.success) {
      await openExternalTab(fallbackUrl, true);
      return {
        ok: false,
        kind: 'dispatch_failed',
        engine,
        query: trimmed,
        fallbackUrl,
        message: buildCopyFallbackMessage(engine),
        copyableQuery: trimmed
      };
    }

    return {
      ok: true,
      kind: 'ai_dispatched',
      engine,
      query: trimmed,
      taskId: resp.taskId
    };
  } catch {
    await openExternalTab(fallbackUrl, true);
    return {
      ok: false,
      kind: 'dispatch_failed',
      engine,
      query: trimmed,
      fallbackUrl,
      message: buildCopyFallbackMessage(engine),
      copyableQuery: trimmed
    };
  }
}

// ============================================================================
// 多引擎并发搜索提交逻辑
// ============================================================================

export interface MultiEngineDispatchItemResult {
  opened: boolean;
  taskCreated: boolean;
  error?: string;
}

export interface MultiSearchOptions {
  query: string;
  selectedEngine: SearchEngine;
  /** 可选自定义勾选的目标引擎子集，默认全部 5 引擎 */
  targetEngines?: readonly SearchEngine[];
  /** 是否写入本机搜索历史（对应 `config.searchHistoryEnabled !== false`，默认 true） */
  recordHistory?: boolean;
  now?: number;
}

export type MultiSearchOutcome =
  | {
      ok: false;
      kind: 'empty_query' | 'dispatch_failed';
      query: string;
      message: string;
      targetEngines: SearchEngine[];
    }
  | {
      ok: true;
      kind: 'dispatched';
      query: string;
      batchId: string;
      targetEngines: SearchEngine[];
      authorizedEngines: SearchEngine[];
      unauthorizedEngines: SearchEngine[];
      results: Record<string, MultiEngineDispatchItemResult>;
      openedCount: number;
      failedEngines: SearchEngine[];
      aiSubmittedCount: number;
      aiTotalCount: number;
      manualEngines: SearchEngine[];
      /** 主反馈文案（可直接展示在 GlassToaster 中） */
      summaryMessage: string;
      /** 是否建议附带「复制问题」操作按钮 */
      shouldOfferCopy: boolean;
      /** 存在未授权引擎时的补充提醒 */
      permissionWarning: string | null;
    };

/**
 * 执行多引擎并发提交：
 * 1. 记录本机搜索历史（受 `recordHistory` 控制）；
 * 2. 直接在手势链路内调用 `ensureResultPermissions` 申请可选站点权限；
 * 3. 通过 `START_MULTI_AI_QUERY` 向后台并发分发并建立结果采集批次；
 * 4. 分别统计“页面打开”与“AI 自动发送”两条独立结果，生成可直接展示的中文提示。
 */
export async function submitMultiEngineSearch(
  options: MultiSearchOptions
): Promise<MultiSearchOutcome> {
  const trimmed = options.query.trim();
  const targetEngines = normalizeTargetEngines(options.targetEngines);

  if (!trimmed) {
    return {
      ok: false,
      kind: 'empty_query',
      query: '',
      message: '请输入搜索内容',
      targetEngines
    };
  }

  const now = options.now ?? Date.now();
  const effectiveSelected = targetEngines.includes(options.selectedEngine)
    ? options.selectedEngine
    : targetEngines[0];

  if (options.recordHistory !== false) {
    void addSearchHistory(trimmed, effectiveSelected, true, now).catch(() => {});
  }

  const { authorizedEngines, unauthorizedEngines } = await ensureResultPermissions(targetEngines);

  try {
    const resp = (await chrome.runtime.sendMessage({
      type: 'START_MULTI_AI_QUERY',
      query: trimmed,
      selectedEngine: effectiveSelected,
      authorizedEngines
    })) as
      | {
          success?: boolean;
          batchId?: string;
          error?: string;
          results?: Record<string, MultiEngineDispatchItemResult>;
        }
      | undefined;

    if (!resp?.success || !resp.batchId) {
      return {
        ok: false,
        kind: 'dispatch_failed',
        query: trimmed,
        message: `多引擎分发失败：${resp?.error || '未知错误'}`,
        targetEngines
      };
    }

    const results = resp.results ?? {};
    const scopedOpened = targetEngines.filter(engine => results[engine]?.opened);
    const failedEngines = targetEngines.filter(engine => !results[engine]?.opened);
    const aiTargets = targetEngines.filter((engine): engine is AIService => engine !== 'google');
    const aiOpened = aiTargets.filter(engine => results[engine]?.opened);
    const aiSubmitted = aiOpened.filter(engine => results[engine]?.taskCreated);
    const manualEngines = aiOpened.filter(engine => !results[engine]?.taskCreated);

    const totalCount = targetEngines.length;
    const aiTotalCount = aiTargets.length;
    let summaryMessage: string;
    let shouldOfferCopy = false;

    if (failedEngines.length > 0) {
      const names = failedEngines.map(engine => ENGINE_METADATA[engine]?.name || engine).join('、');
      summaryMessage = `已打开 ${scopedOpened.length}/${totalCount} 个引擎，${names} 打开失败`;
      shouldOfferCopy = true;
    } else if (manualEngines.length > 0) {
      const names = manualEngines.map(engine => ENGINE_METADATA[engine]?.name || engine).join('、');
      summaryMessage = `已打开 ${totalCount} 个页面，${aiSubmitted.length}/${aiTotalCount} 个 AI 已开始自动发送；${names} 需手动提交`;
      shouldOfferCopy = true;
    } else if (aiTotalCount > 0) {
      summaryMessage = `已打开 ${totalCount} 个页面，${aiTotalCount} 个 AI 开始自动发送`;
    } else {
      summaryMessage = `已打开 ${totalCount} 个页面`;
    }

    const permissionWarning =
      unauthorizedEngines.length > 0
        ? `${unauthorizedEngines.map(engine => ENGINE_METADATA[engine]?.name || engine).join('、')} 未授权，已打开原页但无法带回答案`
        : null;

    return {
      ok: true,
      kind: 'dispatched',
      query: trimmed,
      batchId: resp.batchId,
      targetEngines,
      authorizedEngines,
      unauthorizedEngines,
      results,
      openedCount: scopedOpened.length,
      failedEngines,
      aiSubmittedCount: aiSubmitted.length,
      aiTotalCount,
      manualEngines,
      summaryMessage,
      shouldOfferCopy,
      permissionWarning
    };
  } catch (err) {
    return {
      ok: false,
      kind: 'dispatch_failed',
      query: trimmed,
      message: `分发异常：${err instanceof Error ? err.message : String(err)}`,
      targetEngines
    };
  }
}

// ============================================================================
// 后台 AI 任务状态通知格式化
// ============================================================================

export interface AITaskStatusNotice {
  text: string;
  showCopyAction: boolean;
}

/**
 * 将后台 `AI_TASK_STATUS_UPDATE` 运行时消息转换为面向用户的提示文案。
 */
export function formatAITaskStatusNotice(message: {
  service: AIService;
  status: string;
  message?: string;
}): AITaskStatusNotice | null {
  const serviceName = ENGINE_METADATA[message.service]?.name || message.service;
  if (message.status === 'need_login') {
    return { text: `${serviceName}：检测到未登录，请登录后重试`, showCopyAction: true };
  }
  if (message.status === 'send_failed') {
    return {
      text: `${serviceName}：${message.message || '已填入问题但未自动发送，请手动提交'}`,
      showCopyAction: true
    };
  }
  if (message.status === 'error' || message.status === 'input_not_found' || message.status === 'bridge_incompatible') {
    return {
      text: `${serviceName}：${message.message || '自动发送失败'}`,
      showCopyAction: true
    };
  }
  return null;
}
