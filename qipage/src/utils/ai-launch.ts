import type { AIService, SearchEngine, UserConfig } from '../types';

export const AI_SERVICES: readonly AIService[] = [
  'chatgpt',
  'grok',
  'gemini',
  'deepseek',
  'claude'
] as const;

export const ENGINE_ORDER: readonly SearchEngine[] = ['default', ...AI_SERVICES];

const AI_LAUNCH_CONFIGS: Record<AIService, { baseUrl: string; supportsQueryParam: boolean }> = {
  chatgpt: { baseUrl: 'https://chatgpt.com/', supportsQueryParam: true },
  grok: { baseUrl: 'https://grok.com/', supportsQueryParam: true },
  gemini: { baseUrl: 'https://gemini.google.com/app', supportsQueryParam: false },
  deepseek: { baseUrl: 'https://chat.deepseek.com/', supportsQueryParam: false },
  claude: { baseUrl: 'https://claude.ai/new', supportsQueryParam: false }
};

const VALID_AI_SET: ReadonlySet<string> = new Set<AIService>(AI_SERVICES);

export function isAIService(value: unknown): value is AIService {
  return typeof value === 'string' && VALID_AI_SET.has(value);
}

/**
 * 兼容旧版配置与搜索历史中的 `'google'`，平滑映射为浏览器默认搜索 `'default'`。
 */
export function normalizeSearchEngine(value: unknown): SearchEngine {
  if (value === 'google' || value === 'default') return 'default';
  if (isAIService(value)) return value;
  return 'default';
}

export function normalizeEnabledAiServices(services: unknown): AIService[] {
  if (services === undefined) return [...AI_SERVICES];
  return AI_SERVICES.filter(service => Array.isArray(services) && services.includes(service));
}

export function getSearchAvailability(config: Pick<UserConfig, 'searchTabsEnabled' | 'enabledAiServices' | 'multiEngineTargets'>) {
  const visibleAiServices = config.searchTabsEnabled === false ? [] : normalizeEnabledAiServices(config.enabledAiServices);
  const selected = visibleAiServices.filter(service => config.multiEngineTargets?.includes(service));
  return {
    visibleAiServices,
    canMulti: visibleAiServices.length >= 2,
    multiEngineTargets: selected.length ? selected : visibleAiServices
  };
}

/**
 * 规范化并发 AI 目标列表：
 * - 仅保留合法的 AI 平台（过滤 `'default'` / 旧版 `'google'` / 非法值）；
 * - 去重并按固定顺序排列；
 * - 若为空则默认返回全部 AI 平台。
 */
export function normalizeMultiEngineTargets(targets?: unknown): AIService[] {
  const ordered = normalizeEnabledAiServices(targets);
  return ordered.length > 0 ? ordered : [...AI_SERVICES];
}

export function toggleAITarget(targets: readonly AIService[], service: AIService): AIService[] {
  return AI_SERVICES.filter(item => targets.includes(item) !== (item === service));
}

export function toggleVisibleMultiTarget(
  config: Pick<UserConfig, 'searchTabsEnabled' | 'enabledAiServices' | 'multiEngineTargets'>,
  service: AIService
): AIService[] | null {
  const { canMulti, visibleAiServices, multiEngineTargets } = getSearchAvailability(config);
  if (!canMulti || !visibleAiServices.includes(service)) return null;
  const next = toggleAITarget(multiEngineTargets, service);
  if (!next.length) return null;
  return AI_SERVICES.filter(item => visibleAiServices.includes(item)
    ? next.includes(item)
    : config.multiEngineTargets?.includes(item));
}

/**
 * 为 AI 平台构造方案 A 目标 URL：
 * - ChatGPT / Grok 支持公开 `?q=` 参数直带问题；
 * - Gemini / DeepSeek / Claude 打开官方入口页（不伪造未证实深链），由调用方配合剪贴板复制。
 */
export function buildAILaunchTarget(
  service: AIService,
  query: string
): { url: string; supportsQueryParam: boolean } {
  const cfg = AI_LAUNCH_CONFIGS[service];
  const trimmed = query.trim();
  if (cfg.supportsQueryParam && trimmed) {
    return {
      url: `${cfg.baseUrl}?q=${encodeURIComponent(trimmed)}`,
      supportsQueryParam: true
    };
  }
  return {
    url: cfg.baseUrl,
    supportsQueryParam: false
  };
}
