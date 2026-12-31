import type { AIService, MultiAITabOpenResult, SearchEngine, WebSearchProvider } from '../../types';
import { addSearchHistory } from '../../storage/search-history';
import {
  AI_SERVICES,
  ENGINE_ORDER,
  buildAILaunchTarget,
  isAIService,
  normalizeMultiEngineTargets,
  normalizeSearchEngine
} from '../../utils/ai-launch';
import { normalizeUrl } from '../../utils/url';

export {
  AI_SERVICES,
  ENGINE_ORDER,
  buildAILaunchTarget,
  isAIService,
  normalizeMultiEngineTargets,
  normalizeSearchEngine
};

// ============================================================================
// 六档引擎元数据与视觉契约（默认搜索 + 5 家 AI 平台）
// ============================================================================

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
  monochrome?: boolean;
}

export interface EngineMeta {
  engine: SearchEngine;
  name: string;
  shortName: string;
  isAI: boolean;
  placeholder: string;
  accentColor: string;
  accentColorDark: string;
  focusBorderColor: string;
  focusGlowColor: string;
  icon: EngineSvgData;
  heroIcon?: EngineSvgData;
}

export const MULTI_ENGINE_ACCENT_COLOR = '#4f46e5';
export const MULTI_ENGINE_PLACEHOLDER = `同时向 ${AI_SERVICES.length} 个 AI 平台并发提问...`;

export const WEB_SEARCH_PROVIDERS = {
  default: { name: '默认搜索', badge: '', prefix: '' },
  google: { name: 'Google', badge: 'G', prefix: 'https://www.google.com/search?q=' },
  bing: { name: '必应', badge: '必', prefix: 'https://www.bing.com/search?q=' },
  baidu: { name: '百度', badge: '百', prefix: 'https://www.baidu.com/s?wd=' },
  duckduckgo: { name: 'DuckDuckGo', badge: 'D', prefix: 'https://duckduckgo.com/?q=' }
} satisfies Record<WebSearchProvider, { name: string; badge: string; prefix: string }>;

/** 同一问题在该时间窗内重复提交只派发一次，避免快速回车重复开页。 */
export const SUBMIT_DEDUPE_MS = 1200;

const DEFAULT_SEARCH_PATH =
  'M10.5 3a7.5 7.5 0 1 0 4.623 13.413l4.232 4.232a1 1 0 0 0 1.414-1.414l-4.232-4.232A7.5 7.5 0 0 0 10.5 3m0 2a5.5 5.5 0 1 1 0 11a5.5 5.5 0 0 1 0-11';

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

const CLAUDE_PATH =
  'm4.714 15.956l4.718-2.648l.079-.23l-.08-.128h-.23l-.79-.048l-2.695-.073l-2.337-.097l-2.265-.122l-.57-.121l-.535-.704l.055-.353l.48-.321l.685.06l1.518.104l2.277.157l1.651.098l2.447.255h.389l.054-.158l-.133-.097l-.103-.098l-2.356-1.596l-2.55-1.688l-1.336-.972l-.722-.491L2 6.223l-.158-1.008l.656-.722l.88.06l.224.061l.893.686l1.906 1.476l2.49 1.833l.364.304l.146-.104l.018-.072l-.164-.274l-1.354-2.446l-1.445-2.49l-.644-1.032l-.17-.619a3 3 0 0 1-.103-.729L6.287.133L6.7 0l.995.134l.42.364l.619 1.415L9.735 4.14l1.555 3.03l.455.898l.243.832l.09.255h.159V9.01l.127-1.706l.237-2.095l.23-2.695l.08-.76l.376-.91l.747-.492l.583.28l.48.685l-.067.444l-.286 1.851l-.558 2.903l-.365 1.942h.213l.243-.242l.983-1.306l1.652-2.064l.728-.82l.85-.904l.547-.431h1.032l.759 1.129l-.34 1.166l-1.063 1.347l-.88 1.142l-1.263 1.7l-.79 1.36l.074.11l.188-.02l2.853-.606l1.542-.28l1.84-.315l.832.388l.09.395l-.327.807l-1.967.486l-2.307.462l-3.436.813l-.043.03l.049.061l1.548.146l.662.036h1.62l3.018.225l.79.522l.473.638l-.08.485l-1.213.62l-1.64-.389l-3.825-.91l-1.31-.329h-.183v.11l1.093 1.068l2.003 1.81l2.508 2.33l.127.578l-.321.455l-.34-.049l-2.204-1.657l-.85-.747l-1.925-1.62h-.127v.17l.443.649l2.343 3.521l.122 1.08l-.17.353l-.607.213l-.668-.122l-1.372-1.924l-1.415-2.168l-1.141-1.943l-.14.08l-.674 7.254l-.316.37l-.728.28l-.607-.461l-.322-.747l.322-1.476l.388-1.924l.316-1.53l.285-1.9l.17-.632l-.012-.042l-.14.018l-1.432 1.967l-2.18 2.945l-1.724 1.845l-.413.164l-.716-.37l.066-.662l.401-.589l2.386-3.036l1.439-1.882l.929-1.086l-.006-.158h-.055L4.138 18.56l-1.13.146l-.485-.456l.06-.746l.231-.243l1.907-1.312Z';

export const ENGINE_METADATA: Record<SearchEngine, EngineMeta> = {
  default: {
    engine: 'default',
    name: '默认搜索',
    shortName: '默认搜索',
    isAI: false,
    placeholder: '搜索网页或输入网址...',
    accentColor: '#3b82f6',
    accentColorDark: '#60a5fa',
    focusBorderColor: 'rgba(59, 130, 246, 0.45)',
    focusGlowColor: 'rgba(59, 130, 246, 0.08)',
    icon: {
      viewBox: '0 0 24 24',
      monochrome: true,
      paths: [{ fill: 'currentColor', d: DEFAULT_SEARCH_PATH }]
    }
  },
  chatgpt: {
    engine: 'chatgpt',
    name: 'ChatGPT',
    shortName: 'ChatGPT',
    isAI: true,
    placeholder: '向 ChatGPT 提问...',
    accentColor: '#10a37f',
    accentColorDark: '#34d399',
    focusBorderColor: 'rgba(16, 163, 127, 0.45)',
    focusGlowColor: 'rgba(16, 163, 127, 0.08)',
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
    placeholder: '向 Grok 提问...',
    accentColor: '#475569',
    accentColorDark: '#cbd5e1',
    focusBorderColor: 'rgba(100, 116, 139, 0.45)',
    focusGlowColor: 'rgba(100, 116, 139, 0.08)',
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
    placeholder: '向 Gemini 提问（打开并复制问题）...',
    accentColor: '#8b5cf6',
    accentColorDark: '#a78bfa',
    focusBorderColor: 'rgba(139, 92, 246, 0.45)',
    focusGlowColor: 'rgba(139, 92, 246, 0.08)',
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
    placeholder: '向 DeepSeek 提问（打开并复制问题）...',
    accentColor: '#4d6bfe',
    accentColorDark: '#60a5fa',
    focusBorderColor: 'rgba(77, 107, 254, 0.45)',
    focusGlowColor: 'rgba(77, 107, 254, 0.08)',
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
  },
  claude: {
    engine: 'claude',
    name: 'Claude',
    shortName: 'Claude',
    isAI: true,
    placeholder: '向 Claude 提问（打开并复制问题）...',
    accentColor: '#d97757',
    accentColorDark: '#e89275',
    focusBorderColor: 'rgba(217, 119, 87, 0.45)',
    focusGlowColor: 'rgba(217, 119, 87, 0.08)',
    icon: {
      viewBox: '0 0 24 24',
      monochrome: false,
      gradient: {
        id: 'tab-claude-grad',
        x1: '0%',
        y1: '0%',
        x2: '100%',
        y2: '100%',
        stops: [
          { offset: '0%', color: '#e08363' },
          { offset: '100%', color: '#c96442' }
        ]
      },
      paths: [{ fill: 'url(#tab-claude-grad)', d: CLAUDE_PATH }]
    },
    heroIcon: {
      viewBox: '0 0 24 24',
      gradient: {
        id: 'claude-hero-grad',
        x1: '0%',
        y1: '0%',
        x2: '100%',
        y2: '100%',
        stops: [
          { offset: '0%', color: '#ea9b7e' },
          { offset: '50%', color: '#d97757' },
          { offset: '100%', color: '#c96442' }
        ]
      },
      paths: [{ fill: 'url(#claude-hero-grad)', d: CLAUDE_PATH }]
    }
  }
};

export function getEngineMeta(engine: SearchEngine): EngineMeta {
  return ENGINE_METADATA[normalizeSearchEngine(engine)];
}

export function normalizeTargetEngines(engines?: readonly (SearchEngine | string)[]): AIService[] {
  return normalizeMultiEngineTargets(engines);
}

export function getSearchPlaceholder(
  engine: SearchEngine,
  multiEngine: boolean,
  targetEngines?: readonly (SearchEngine | string)[],
  webSearchProvider: WebSearchProvider = 'default'
): string {
  if (multiEngine) {
    const count = normalizeTargetEngines(targetEngines).length;
    return count === AI_SERVICES.length
      ? MULTI_ENGINE_PLACEHOLDER
      : `同时向 ${count} 个已选 AI 平台并发提问...`;
  }
  if (engine === 'default' && webSearchProvider !== 'default') {
    return `使用 ${WEB_SEARCH_PROVIDERS[webSearchProvider].name} 搜索或输入网址...`;
  }
  return getEngineMeta(engine).placeholder;
}

// ============================================================================
// URL 识别、标签页打开、剪贴板辅助与重复提交防抖
// ============================================================================

export function isLikelyDirectUrl(query: string): boolean {
  const trimmed = query.trim();
  return /^(https?:\/\/|[a-zA-Z0-9-]+\.[a-zA-Z]{2,})/i.test(trimmed) && !trimmed.includes(' ');
}

export async function openExternalTab(
  url: string,
  active = true
): Promise<chrome.tabs.Tab | undefined> {
  if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
    return chrome.tabs.create({ url, active });
  }
  if (typeof globalThis.open === 'function') {
    globalThis.open(url, '_blank', 'noopener,noreferrer');
  }
  return undefined;
}

export async function tryCopyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  if (typeof navigator === 'undefined' || typeof navigator.clipboard?.writeText !== 'function') {
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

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

// ============================================================================
// 单引擎搜索提交（遵循浏览器默认搜索 + 方案 A AI 分发）
// ============================================================================

export interface SingleSearchOptions {
  engine: SearchEngine;
  webSearchProvider?: WebSearchProvider;
  query: string;
  recordHistory?: boolean;
  now?: number;
}

export type SingleSearchOutcome =
  | {
      ok: true;
      kind: 'direct_url' | 'provider_search';
      engine: 'default';
      query: string;
      url: string;
    }
  | {
      ok: true;
      kind: 'browser_search';
      engine: 'default';
      query: string;
    }
  | {
      ok: true;
      kind: 'ai_url_opened';
      engine: AIService;
      query: string;
      url: string;
    }
  | {
      ok: true;
      kind: 'ai_clipboard_opened';
      engine: AIService;
      query: string;
      url: string;
      copied: boolean;
      message: string;
      copyableQuery: string;
    }
  | {
      ok: false;
      kind: 'empty_query' | 'search_unavailable';
      engine: SearchEngine;
      query: string;
      message?: string;
    };

export async function submitSingleEngineSearch(
  options: SingleSearchOptions
): Promise<SingleSearchOutcome> {
  const engine = normalizeSearchEngine(options.engine);
  const trimmed = options.query.trim();
  if (!trimmed) {
    return { ok: false, kind: 'empty_query', engine, query: '' };
  }

  const now = options.now ?? Date.now();
  if (options.recordHistory !== false) {
    void addSearchHistory(trimmed, engine, false, now).catch(() => {});
  }

  if (engine === 'default') {
    if (isLikelyDirectUrl(trimmed)) {
      const url = normalizeUrl(trimmed);
      await openExternalTab(url, true);
      return {
        ok: true,
        kind: 'direct_url',
        engine: 'default',
        query: trimmed,
        url
      };
    }

    const provider = options.webSearchProvider ?? 'default';
    if (provider !== 'default') {
      const url = WEB_SEARCH_PROVIDERS[provider].prefix + encodeURIComponent(trimmed);
      await openExternalTab(url);
      return { ok: true, kind: 'provider_search', engine, query: trimmed, url };
    }

    if (typeof chrome !== 'undefined' && typeof chrome.search?.query === 'function') {
      try {
        await chrome.search.query({ text: trimmed, disposition: 'NEW_TAB' });
      } catch {
        return {
          ok: false,
          kind: 'search_unavailable',
          engine,
          query: trimmed,
          message: '无法启动浏览器默认搜索，请检查浏览器搜索设置'
        };
      }
      return {
        ok: true,
        kind: 'browser_search',
        engine: 'default',
        query: trimmed
      };
    }

    return {
      ok: false,
      kind: 'search_unavailable',
      engine: 'default',
      query: trimmed,
      message: '当前环境不支持浏览器默认搜索，请在 Chrome 扩展中打开新标签页'
    };
  }

  const { url, supportsQueryParam } = buildAILaunchTarget(engine, trimmed);
  if (supportsQueryParam) {
    await openExternalTab(url, true);
    return {
      ok: true,
      kind: 'ai_url_opened',
      engine,
      query: trimmed,
      url
    };
  }

  // 在新开活动标签页抢占焦点前先写入剪贴板，提升自动复制成功率
  const copied = await tryCopyToClipboard(trimmed);
  await openExternalTab(url, copied);
  const serviceName = ENGINE_METADATA[engine].name;
  const message = copied
    ? `已打开 ${serviceName} 并复制问题，粘贴即可发送`
    : `已打开 ${serviceName}，请复制问题后粘贴发送`;

  return {
    ok: true,
    kind: 'ai_clipboard_opened',
    engine,
    query: trimmed,
    url,
    copied,
    message,
    copyableQuery: trimmed
  };
}

// ============================================================================
// 多 AI 平台并发分发（方案 A：纯 AI 平台、零主机权限、后台开页 + 剪贴板复制）
// ============================================================================

export interface MultiSearchOptions {
  query: string;
  selectedEngine?: SearchEngine;
  targetEngines?: readonly (SearchEngine | string)[];
  recordHistory?: boolean;
  now?: number;
}

export type MultiSearchOutcome =
  | {
      ok: false;
      kind: 'empty_query' | 'dispatch_failed';
      query: string;
      message: string;
      targetEngines: AIService[];
    }
  | {
      ok: true;
      kind: 'dispatched';
      query: string;
      targetEngines: AIService[];
      results: Partial<Record<AIService, MultiAITabOpenResult>>;
      openedCount: number;
      failedEngines: AIService[];
      copied: boolean;
      summaryMessage: string;
      shouldOfferCopy: boolean;
    };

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
  const effectiveSelected: AIService =
    options.selectedEngine && isAIService(options.selectedEngine) && targetEngines.includes(options.selectedEngine)
      ? options.selectedEngine
      : targetEngines[0];

  if (options.recordHistory !== false) {
    void addSearchHistory(trimmed, effectiveSelected, true, now).catch(() => {});
  }

  const copied = await tryCopyToClipboard(trimmed);

  try {
    let results: Partial<Record<AIService, MultiAITabOpenResult>> = {};

    if (typeof chrome !== 'undefined' && typeof chrome.runtime?.sendMessage === 'function') {
      const resp = (await chrome.runtime.sendMessage({
        type: 'OPEN_MULTI_AI_TABS',
        query: trimmed,
        targets: targetEngines
      })) as
        | {
            success?: boolean;
            error?: string;
            results?: Partial<Record<AIService, MultiAITabOpenResult>>;
          }
        | undefined;

      if (!resp?.success) {
        return {
          ok: false,
          kind: 'dispatch_failed',
          query: trimmed,
          message: `多 AI 分发失败：${resp?.error || '未知错误'}`,
          targetEngines
        };
      }
      results = resp.results ?? {};
    } else {
      for (const service of targetEngines) {
        const { url, supportsQueryParam } = buildAILaunchTarget(service, trimmed);
        try {
          const tab = await openExternalTab(url, false);
          results[service] = {
            opened: true,
            tabId: tab?.id,
            url,
            supportsQueryParam
          };
        } catch (err) {
          results[service] = {
            opened: false,
            url,
            supportsQueryParam,
            error: err instanceof Error ? err.message : String(err)
          };
        }
      }
    }

    const openedEngines = targetEngines.filter(service => results[service]?.opened);
    const failedEngines = targetEngines.filter(service => !results[service]?.opened);
    const openedCount = openedEngines.length;

    let summaryMessage: string;
    let shouldOfferCopy = !copied;

    if (failedEngines.length > 0) {
      const failedNames = failedEngines.map(service => ENGINE_METADATA[service].name).join('、');
      summaryMessage = `已打开 ${openedCount}/${targetEngines.length} 个 AI 页面，${failedNames} 打开失败`;
      shouldOfferCopy = true;
    } else if (copied) {
      summaryMessage = `已向 ${openedCount} 个 AI 平台打开页面，并复制问题便于粘贴`;
    } else {
      summaryMessage = `已向 ${openedCount} 个 AI 平台打开页面，可点击复制问题便于粘贴`;
    }

    return {
      ok: true,
      kind: 'dispatched',
      query: trimmed,
      targetEngines,
      results,
      openedCount,
      failedEngines,
      copied,
      summaryMessage,
      shouldOfferCopy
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
