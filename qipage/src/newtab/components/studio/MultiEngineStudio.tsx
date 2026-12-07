import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent
} from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  AlertCircleIcon,
  ArrowDown01Icon,
  ArrowUp01Icon,
  Bug01Icon,
  Cancel01Icon,
  Copy01Icon,
  Delete02Icon,
  LinkSquare02Icon,
  MoreHorizontalIcon,
  RefreshIcon,
  Tick02Icon
} from '@hugeicons/core-free-icons';
import {
  GlassButton,
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
  GlassTabs,
  type GlassTabOption
} from '@/components/liquid-glass';
import {
  GlassDropdownMenu,
  GlassDropdownMenuContent,
  GlassDropdownMenuItem,
  GlassDropdownMenuSeparator,
  GlassDropdownMenuTrigger
} from '@/components/liquid-glass/glass-dropdown-menu';
import type { AggregatedResultItem, ResultStatus, SearchEngine } from '../../../types';
import type { MultiEngineStudioProps } from '../../types-ui';
import {
  formatMultiEngineMarkdown,
  getResultItemCopyText,
  getResultOpenActionLabel,
  isSafeHttpUrl,
  RESULT_STATUS_LABELS,
  summarizeBatchProgress
} from '../../lib/markdown-parser';
import { ENGINE_METADATA, ENGINE_ORDER, type EngineSvgData } from '../../lib/search-actions';
import {
  DEFAULT_RESULT_FONT_SIZE,
  MAX_RESULT_FONT_SIZE,
  MAX_RESULT_HEIGHT,
  MIN_RESULT_FONT_SIZE,
  MIN_RESULT_HEIGHT,
  MIN_RESULT_WIDTH,
  readResultPreferences
} from '../../result-workspace';
import { MarkdownContent } from './MarkdownContent';

type ActiveStudioView = 'compare' | 'focus';

const VIEW_OPTIONS: readonly GlassTabOption<ActiveStudioView>[] = [
  { value: 'compare', label: '对比' },
  { value: 'focus', label: '精读' }
];

const DEFAULT_STUDIO_HEIGHT = 480;

async function copyText(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

function getStatusVisual(status: ResultStatus): {
  dotClass: string;
  textClass: string;
  pulse: boolean;
} {
  switch (status) {
    case 'complete':
      return {
        dotClass: 'bg-emerald-500 dark:bg-emerald-400',
        textClass: 'text-emerald-600 dark:text-emerald-400',
        pulse: false
      };
    case 'streaming':
    case 'waiting':
    case 'opening':
      return {
        dotClass: 'bg-blue-500 dark:bg-blue-400',
        textClass: 'text-blue-600 dark:text-blue-400',
        pulse: true
      };
    case 'submitted_unconfirmed':
      return {
        dotClass: 'bg-violet-500 dark:bg-violet-400',
        textClass: 'text-violet-600 dark:text-violet-300',
        pulse: true
      };
    case 'need_login':
    case 'need_permission':
      return {
        dotClass: 'bg-amber-500 dark:bg-amber-400',
        textClass: 'text-amber-600 dark:text-amber-300',
        pulse: false
      };
    case 'failed':
    case 'closed':
      return {
        dotClass: 'bg-rose-500 dark:bg-rose-400',
        textClass: 'text-rose-600 dark:text-rose-300',
        pulse: false
      };
  }
}

function EngineBrandIcon({ icon, className = 'size-4' }: { icon: EngineSvgData; className?: string }) {
  const uid = useId();
  const gradId = icon.gradient ? `${uid}-${icon.gradient.id}` : null;

  return (
    <svg viewBox={icon.viewBox} className={`shrink-0 ${className}`} aria-hidden="true">
      {icon.gradient && gradId && (
        <defs>
          <linearGradient
            id={gradId}
            x1={icon.gradient.x1}
            y1={icon.gradient.y1}
            x2={icon.gradient.x2}
            y2={icon.gradient.y2}
          >
            {icon.gradient.stops.map((stop, idx) => (
              <stop key={idx} offset={stop.offset} stopColor={stop.color} />
            ))}
          </linearGradient>
        </defs>
      )}
      {icon.paths.map((path, idx) => {
        const fill =
          icon.gradient && gradId && path.fill === `url(#${icon.gradient.id})`
            ? `url(#${gradId})`
            : path.fill;
        return <path key={idx} d={path.d} fill={fill} />;
      })}
    </svg>
  );
}

interface ResultBodyProps {
  batchId: string;
  item: AggregatedResultItem;
  onOpenOriginalTab: (batchId: string, engine: SearchEngine) => void;
  onReCollectEngine: (batchId: string, engine: SearchEngine) => Promise<boolean>;
  onCopyCode: (code: string) => void;
}

function EngineResultBody({
  batchId,
  item,
  onOpenOriginalTab,
  onReCollectEngine,
  onCopyCode
}: ResultBodyProps) {
  const safeLinks = useMemo(
    () => item.links.filter(link => isSafeHttpUrl(link.url)),
    [item.links]
  );

  // Google 列表模式
  if (item.engine === 'google' && safeLinks.length > 0) {
    return (
      <ol
        className="list-none space-y-3 pl-0"
        style={{ fontSize: 'var(--result-font-size, 14px)' }}
      >
        {safeLinks.map((link, idx) => (
          <li
            key={`${link.url}-${idx}`}
            className="rounded-xl border border-[var(--qipage-panel-border)] bg-[var(--qipage-surface-subtle)] px-3.5 py-2.5 transition-colors hover:border-blue-500/35"
          >
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="block font-medium leading-snug text-[var(--qipage-accent)] underline-offset-2 hover:underline"
            >
              {link.title || link.url}
            </a>
            {link.snippet && (
              <p className="mt-1 text-[0.9em] leading-relaxed text-[var(--qipage-text-secondary)]">
                {link.snippet}
              </p>
            )}
          </li>
        ))}
      </ol>
    );
  }

  // 有正文内容（AI Markdown + 参考来源）
  if (item.content?.trim()) {
    return (
      <div className="space-y-4">
        <MarkdownContent source={item.content} onCopyCode={onCopyCode} />
        {safeLinks.length > 0 && (
          <div className="border-t border-[var(--qipage-panel-border)] pt-3">
            <div className="mb-2 text-[11px] font-semibold tracking-wide text-[var(--qipage-text-muted)] uppercase">
              参考来源
            </div>
            <div className="flex flex-wrap gap-1.5">
              {safeLinks.slice(0, 8).map((link, idx) => (
                <a
                  key={`${link.url}-${idx}`}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={link.url}
                  className="inline-flex max-w-[220px] items-center gap-1 truncate rounded-full border border-[var(--qipage-panel-border)] bg-[var(--qipage-surface-subtle)] px-2.5 py-1 text-xs text-[var(--qipage-text-secondary)] transition-colors hover:border-blue-500/40 hover:text-[var(--qipage-accent)]"
                >
                  <HugeiconsIcon icon={LinkSquare02Icon} className="size-3 shrink-0 opacity-70" />
                  <span className="truncate">{link.title || link.url}</span>
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Gemini submitted_unconfirmed 专属引导态（严格不重发，只激活原标签页，全卡唯一主 CTA）
  if (item.engine === 'gemini' && item.status === 'submitted_unconfirmed') {
    return (
      <div className="flex min-h-[160px] flex-col items-start justify-center gap-3 rounded-2xl border border-violet-500/25 bg-violet-500/[0.07] p-4 dark:border-violet-400/25 dark:bg-violet-500/[0.12]">
        <div className="flex items-center gap-2 text-sm font-semibold text-violet-700 dark:text-violet-300">
          <HugeiconsIcon icon={AlertCircleIcon} className="size-4 shrink-0" />
          <span>Gemini 提交未确认</span>
        </div>
        <p className="text-xs leading-relaxed text-[var(--qipage-text-secondary)]">
          {item.error?.trim() ||
            '已尝试发送问题，但未能观察到 Gemini 开始回复。为避免重复提问已停止自动重试，请直接打开原标签页确认。'}
        </p>
        <GlassButton
          size="sm"
          material="tinted"
          disabled={item.tabId === undefined}
          onClick={() => onOpenOriginalTab(batchId, 'gemini')}
          className="bg-violet-600 text-white"
        >
          打开 Gemini 继续
        </GlassButton>
      </div>
    );
  }

  // 其他错误/需登录/需授权状态
  if (item.error?.trim()) {
    return (
      <div className="flex min-h-[150px] flex-col items-start justify-center gap-2.5 rounded-2xl border border-[var(--qipage-panel-border)] bg-[var(--qipage-surface-subtle)] p-4">
        <div className="flex items-center gap-2 text-sm font-medium text-[var(--qipage-text)]">
          <HugeiconsIcon icon={AlertCircleIcon} className="size-4 shrink-0 text-amber-500" />
          <span>{item.error}</span>
        </div>
        {item.status === 'failed' && (
          <>
            <p className="text-xs leading-relaxed text-[var(--qipage-text-muted)]">
              可点击下方重试或顶部「刷新全部」，在不切换标签页的情况下重新采集当前页面结果。
            </p>
            <GlassButton
              size="sm"
              material="tinted"
              className="bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white"
              onClick={() => onReCollectEngine(batchId, item.engine)}
            >
              重新采集
            </GlassButton>
          </>
        )}
      </div>
    );
  }

  // 等待/生成中骨架态
  return (
    <div className="space-y-2.5 py-2" aria-label="正在加载回答内容">
      <div className="h-3.5 w-3/4 animate-pulse rounded-full bg-black/[0.08] dark:bg-white/[0.1]" />
      <div className="h-3.5 w-full animate-pulse rounded-full bg-black/[0.06] dark:bg-white/[0.08]" />
      <div className="h-3.5 w-5/6 animate-pulse rounded-full bg-black/[0.06] dark:bg-white/[0.08]" />
      <div className="h-3.5 w-2/3 animate-pulse rounded-full bg-black/[0.05] dark:bg-white/[0.06]" />
    </div>
  );
}

interface CardActionsProps {
  batchId: string;
  item: AggregatedResultItem;
  copied: boolean;
  size?: 'sm' | 'md';
  onCopy: (item: AggregatedResultItem) => void;
  onOpenOriginalTab: (batchId: string, engine: SearchEngine) => void;
  onReCollectEngine?: (batchId: string, engine: SearchEngine) => Promise<boolean>;
  showReCollect?: boolean;
}

function EngineCardActions({
  batchId,
  item,
  copied,
  size = 'sm',
  onCopy,
  onOpenOriginalTab,
  onReCollectEngine,
  showReCollect = false
}: CardActionsProps) {
  const hasCopyable = Boolean(getResultItemCopyText(item));
  const isGeminiUnconfirmed = item.engine === 'gemini' && item.status === 'submitted_unconfirmed';
  const hasInlineGeminiCta = isGeminiUnconfirmed && !item.content?.trim();
  const openLabel = getResultOpenActionLabel(item);

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {showReCollect && onReCollectEngine && (
        <GlassButton
          size={size}
          material="tinted"
          className="bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white"
          icon={<HugeiconsIcon icon={RefreshIcon} />}
          iconPosition="start"
          onClick={() => onReCollectEngine(batchId, item.engine)}
        >
          重采
        </GlassButton>
      )}
      <GlassButton
        size={size}
        material="tinted"
        disabled={!hasCopyable}
        className="bg-neutral-200 text-neutral-900 dark:bg-neutral-700 dark:text-white"
        icon={<HugeiconsIcon icon={copied ? Tick02Icon : Copy01Icon} />}
        iconPosition="start"
        onClick={() => onCopy(item)}
      >
        {copied ? '已复制' : '复制正文'}
      </GlassButton>
      {!hasInlineGeminiCta && (
        <GlassButton
          size={size}
          material="tinted"
          disabled={item.tabId === undefined}
          className={isGeminiUnconfirmed ? 'bg-violet-600 text-white' : 'bg-blue-600 text-white'}
          icon={<HugeiconsIcon icon={LinkSquare02Icon} />}
          iconPosition="end"
          onClick={() => onOpenOriginalTab(batchId, item.engine)}
        >
          {openLabel}
        </GlassButton>
      )}
    </div>
  );
}

export function MultiEngineStudio({
  resultState,
  effectiveTheme: _effectiveTheme,
  appVersion: _appVersion,
  onSetCollapsed,
  onSetViewMode,
  onSetFocusedEngine,
  onUpdatePreferences,
  onOpenOriginalTab,
  onRefreshAll,
  onReCollectEngine,
  onClearBatch,
  onGetDiagnosticsReport,
  onNotify
}: MultiEngineStudioProps) {
  const { batch, collapsed, refreshing, viewMode, focusedEngine, preferences } = resultState;

  // 精简为两视图（compare / focus）；若历史或初始状态为 tiles，平滑回退至 compare
  const activeViewMode: ActiveStudioView = viewMode === 'focus' ? 'focus' : 'compare';

  const containerRef = useRef<HTMLElement>(null);
  const contentAreaRef = useRef<HTMLDivElement>(null);

  const storedFallback = useMemo(() => (typeof window !== 'undefined' ? readResultPreferences() : {}), []);
  const fontSize = Math.min(
    MAX_RESULT_FONT_SIZE,
    Math.max(MIN_RESULT_FONT_SIZE, preferences.fontSize ?? storedFallback.fontSize ?? DEFAULT_RESULT_FONT_SIZE)
  );

  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const [isResizing, setIsResizing] = useState(false);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440
  );

  // Compare 视图悬停/聚焦扩宽状态（拖拽调宽期间暂停）
  const [expandedEngine, setExpandedEngine] = useState<SearchEngine | null>(null);
  const hoverTimerRef = useRef<number | null>(null);

  // 局部操作态（防重 & 复制反馈）
  const [refreshPending, setRefreshPending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [copiedEngine, setCopiedEngine] = useState<SearchEngine | null>(null);
  const copiedTimerRef = useRef<number | null>(null);
  const reportedRenderedRef = useRef<Set<string>>(new Set());

  const maxAllowedWidth = Math.max(MIN_RESULT_WIDTH, viewportWidth - 32);
  const preferredWidth = preferences.width ?? storedFallback.width;
  const effectiveWidth =
    dragWidth ??
    (preferredWidth ? Math.min(maxAllowedWidth, Math.max(MIN_RESULT_WIDTH, preferredWidth)) : null);
  const effectiveHeight =
    dragHeight ??
    (preferences.height
      ? Math.min(MAX_RESULT_HEIGHT, Math.max(MIN_RESULT_HEIGHT, preferences.height))
      : storedFallback.height
        ? Math.min(MAX_RESULT_HEIGHT, Math.max(MIN_RESULT_HEIGHT, storedFallback.height))
        : DEFAULT_STUDIO_HEIGHT);

  const isNarrow = viewportWidth < 768;
  const isDesktopCompare = viewportWidth >= 1024;

  // 监听视口宽度变化
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // 清理定时器
  useEffect(() => {
    return () => {
      if (hoverTimerRef.current !== null) window.clearTimeout(hoverTimerRef.current);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  // 上报每个引擎首次进入工作区渲染的诊断事件
  useEffect(() => {
    if (!batch || collapsed) return;
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return;
    for (const engine of ENGINE_ORDER) {
      const item = batch.items[engine];
      if (!item) continue;
      const key = `${batch.batchId}:${engine}`;
      if (reportedRenderedRef.current.has(key)) continue;
      if (item.diagnostics?.some(entry => entry.stage === 'workspace_rendered')) {
        reportedRenderedRef.current.add(key);
        continue;
      }
      reportedRenderedRef.current.add(key);
      chrome.runtime
        .sendMessage({
          type: 'RESULT_WORKSPACE_RENDERED',
          batchId: batch.batchId,
          engine,
          resultLength: item.plainText?.length ?? item.content.length
        })
        .catch(() => {});
    }
  }, [batch, collapsed]);

  // 批次切换时重置对比展开态
  useEffect(() => {
    setExpandedEngine(null);
  }, [batch?.batchId]);

  // 精读视图挂载后触发双 RAF + 120ms/360ms resize，确保 5 引擎 GlassTabs 的 GlassLens 按最终真实宽度精准测量
  useEffect(() => {
    if (activeViewMode !== 'focus' || collapsed || !batch || typeof window === 'undefined') return;
    let raf1 = 0;
    let raf2 = 0;
    const sync = () => window.dispatchEvent(new Event('resize'));
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(sync);
    });
    const t1 = window.setTimeout(sync, 120);
    const t2 = window.setTimeout(sync, 360);
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [activeViewMode, collapsed, batch?.batchId]);

  const progress = useMemo(() => summarizeBatchProgress(batch, ENGINE_ORDER), [batch]);

  const handleViewModeChange = useCallback(
    (nextMode: ActiveStudioView) => {
      setExpandedEngine(null);
      onSetViewMode(nextMode);
    },
    [onSetViewMode]
  );

  const handleFontSizeChange = useCallback(
    (nextSize: number) => {
      const clamped = Math.min(MAX_RESULT_FONT_SIZE, Math.max(MIN_RESULT_FONT_SIZE, Math.round(nextSize)));
      if (clamped === fontSize) return;
      onUpdatePreferences({ fontSize: clamped });
    },
    [fontSize, onUpdatePreferences]
  );

  const handleRefreshAll = useCallback(async () => {
    if (!batch || refreshPending || refreshing) return;
    setRefreshPending(true);
    try {
      const outcome = await onRefreshAll(batch.batchId);
      if (outcome.success) {
        onNotify(
          outcome.refreshed > 0 ? `已刷新 ${outcome.refreshed} 个引擎结果` : '已触发刷新采集',
          { variant: 'success', gather: false }
        );
      } else {
        onNotify('暂无法刷新，请稍后重试或查看原页', { variant: 'warning', gather: false });
      }
    } finally {
      setRefreshPending(false);
    }
  }, [batch, refreshPending, refreshing, onRefreshAll, onNotify]);

  const handleCopyItem = useCallback(
    async (item: AggregatedResultItem) => {
      const text = getResultItemCopyText(item);
      if (!text) return;
      const ok = await copyText(text);
      if (!ok) {
        onNotify('复制失败，请检查剪贴板权限', { variant: 'error', gather: false });
        return;
      }
      setCopiedEngine(item.engine);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => {
        setCopiedEngine(null);
        copiedTimerRef.current = null;
      }, 1600);
      onNotify(`已复制 ${ENGINE_METADATA[item.engine].name} 回答`, { variant: 'success', gather: false });
    },
    [onNotify]
  );

  const handleCopyCode = useCallback(() => {
    onNotify('代码块已复制', { variant: 'success', gather: false });
  }, [onNotify]);

  const handleCopyAllMarkdown = useCallback(async () => {
    if (!batch) return;
    const markdown = formatMultiEngineMarkdown(batch);
    const ok = await copyText(markdown);
    onNotify(ok ? '已复制 5 引擎汇总 Markdown' : '复制汇总失败', {
      variant: ok ? 'success' : 'error',
      gather: false
    });
  }, [batch, onNotify]);

  const handleCopyDiagnostics = useCallback(async () => {
    if (!batch) return;
    const report = onGetDiagnosticsReport(batch);
    if (!report) {
      onNotify('当前批次暂无诊断信息', { variant: 'warning', gather: false });
      return;
    }
    const ok = await copyText(report);
    onNotify(ok ? '已复制脱敏诊断 JSON' : '复制诊断信息失败', {
      variant: ok ? 'success' : 'error',
      gather: false
    });
  }, [batch, onGetDiagnosticsReport, onNotify]);

  const handleClearBatch = useCallback(async () => {
    if (!batch || clearing) return;
    setClearing(true);
    try {
      const ok = await onClearBatch(batch.batchId);
      if (ok) {
        setExpandedEngine(null);
        onNotify('已清空并关闭结果工作区', { gather: false });
      }
    } finally {
      setClearing(false);
    }
  }, [batch, clearing, onClearBatch, onNotify]);

  // 左右对称宽度拖拽 & 底部高度拖拽
  const startResizeDrag = useCallback(
    (mode: 'left' | 'right' | 'bottom', event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      const container = containerRef.current;
      const area = contentAreaRef.current;
      if (!container) return;

      const startX = event.clientX;
      const startY = event.clientY;
      const startWidth = container.getBoundingClientRect().width;
      const startHeight = area?.getBoundingClientRect().height || effectiveHeight;
      let latestWidth = Math.round(startWidth);
      let latestHeight = Math.round(startHeight);

      setIsResizing(true);
      setExpandedEngine(null);
      document.body.style.userSelect = 'none';

      try {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      } catch {
        // Synthetic pointer events may not support capture.
      }
      event.preventDefault();

      const onMove = (moveEvent: PointerEvent) => {
        if (mode === 'bottom') {
          const nextH = Math.min(
            MAX_RESULT_HEIGHT,
            Math.max(MIN_RESULT_HEIGHT, Math.round(startHeight + (moveEvent.clientY - startY)))
          );
          latestHeight = nextH;
          setDragHeight(nextH);
          return;
        }
        const delta = mode === 'right' ? moveEvent.clientX - startX : startX - moveEvent.clientX;
        const maxW = Math.max(MIN_RESULT_WIDTH, window.innerWidth - 32);
        const nextW = Math.min(maxW, Math.max(MIN_RESULT_WIDTH, Math.round(startWidth + delta * 2)));
        latestWidth = nextW;
        setDragWidth(nextW);
      };

      const onUp = () => {
        setIsResizing(false);
        document.body.style.userSelect = '';
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setDragWidth(null);
        setDragHeight(null);
        if (mode === 'bottom') {
          onUpdatePreferences({ height: latestHeight });
        } else {
          onUpdatePreferences({ width: latestWidth });
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [effectiveHeight, onUpdatePreferences]
  );

  const handleResizeKeyDown = useCallback(
    (mode: 'left' | 'right' | 'bottom') => (event: ReactKeyboardEvent<HTMLDivElement>) => {
      const step = event.shiftKey ? 40 : 16;
      if (mode === 'bottom') {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        const delta = event.key === 'ArrowDown' ? step : -step;
        const nextH = Math.min(MAX_RESULT_HEIGHT, Math.max(MIN_RESULT_HEIGHT, Math.round(effectiveHeight + delta)));
        onUpdatePreferences({ height: nextH });
        return;
      }
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const baseW = containerRef.current?.getBoundingClientRect().width || effectiveWidth || 1100;
      const sign = mode === 'right' ? 1 : -1;
      const delta = (event.key === 'ArrowRight' ? step : -step) * sign * 2;
      const maxW = Math.max(MIN_RESULT_WIDTH, window.innerWidth - 32);
      const nextW = Math.min(maxW, Math.max(MIN_RESULT_WIDTH, Math.round(baseW + delta)));
      onUpdatePreferences({ width: nextW });
    },
    [effectiveHeight, effectiveWidth, onUpdatePreferences]
  );

  // Compare 卡片悬停/聚焦调度
  const scheduleExpand = useCallback(
    (engine: SearchEngine | null, delayMs: number) => {
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = null;
      }
      if (isResizing) return;
      if (delayMs <= 0) {
        setExpandedEngine(engine);
        return;
      }
      hoverTimerRef.current = window.setTimeout(() => {
        setExpandedEngine(engine);
        hoverTimerRef.current = null;
      }, delayMs);
    },
    [isResizing]
  );

  // Focus 视图的 5 引擎 GlassTabs 选项（含实时状态微点）
  const engineTabOptions = useMemo<GlassTabOption<SearchEngine>[]>(() => {
    return ENGINE_ORDER.map(engine => {
      const meta = ENGINE_METADATA[engine];
      const item = batch?.items[engine];
      const visual = getStatusVisual(item?.status ?? 'waiting');
      return {
        value: engine,
        icon: <EngineBrandIcon icon={meta.icon} className="size-4" />,
        label: (
          <span className="inline-flex items-center gap-1.5 pr-0.5">
            <span>{meta.shortName}</span>
            <span
              className={`inline-block size-1.5 shrink-0 rounded-full ${visual.dotClass} ${visual.pulse ? 'qipage-pulse-dot' : ''}`}
              aria-hidden="true"
            />
          </span>
        ),
        'aria-label': `${meta.name}（${RESULT_STATUS_LABELS[item?.status ?? 'waiting']}）`
      };
    });
  }, [batch]);

  if (!batch) return null;

  // ============================================================================
  // 收起态：底部中央固定悬浮的液态状态岛（GlassButtonGroup size="md"）
  // ============================================================================
  if (collapsed) {
    return (
      <div
        className="fixed bottom-5 left-1/2 z-40 -translate-x-1/2"
        role="region"
        aria-label="已收起的多引擎结果"
      >
        <GlassButtonGroup size="md" material="clear" aria-label="结果工作区快捷栏">
          <GlassButtonGroupItem
            aria-label={`展开多引擎结果（${progress.progressText}）`}
            onClick={() => onSetCollapsed(false)}
          >
            <span className="inline-flex items-center gap-1" aria-hidden="true">
              {ENGINE_ORDER.map(engine => {
                const status = batch.items[engine]?.status ?? 'waiting';
                const visual = getStatusVisual(status);
                return (
                  <span
                    key={engine}
                    title={`${ENGINE_METADATA[engine].name}：${RESULT_STATUS_LABELS[status]}`}
                    className={`inline-block size-2 rounded-full ${visual.dotClass} ${visual.pulse ? 'qipage-pulse-dot' : ''}`}
                  />
                );
              })}
            </span>
            <span className="text-sm font-medium">展开结果</span>
            <span className="text-xs font-semibold tabular-nums opacity-75">
              {progress.compactRatio}
            </span>
            <HugeiconsIcon icon={ArrowUp01Icon} className="size-4 opacity-75" />
          </GlassButtonGroupItem>
          <GlassButtonGroupSeparator />
          <GlassButtonGroupItem
            aria-label="清空并关闭结果"
            disabled={clearing}
            onClick={() => void handleClearBatch()}
          >
            <HugeiconsIcon icon={Cancel01Icon} />
          </GlassButtonGroupItem>
        </GlassButtonGroup>
      </div>
    );
  }

  const focusedItem = batch.items[focusedEngine] ?? batch.items[ENGINE_ORDER[0]];
  const studioStyle: CSSProperties = {
    '--result-font-size': `${fontSize}px`,
    ...(effectiveWidth ? { width: `${effectiveWidth}px`, maxWidth: 'calc(100vw - 32px)' } : {})
  } as CSSProperties;

  return (
    <section
      ref={containerRef}
      style={studioStyle}
      aria-label="多引擎并发结果工作区"
      data-resizing={isResizing ? 'true' : undefined}
      className={`relative mx-auto flex flex-col rounded-[26px] border border-[var(--qipage-panel-border)] bg-[var(--qipage-panel-bg)] text-[var(--qipage-text)] shadow-[0_14px_40px_rgba(15,23,42,0.08)] backdrop-blur-xl transition-shadow dark:shadow-[0_20px_52px_rgba(0,0,0,0.38)] ${
        effectiveWidth ? '' : 'w-full max-w-[min(1380px,calc(100vw-32px))]'
      }`}
    >
      {/* 左侧宽度对称拖拽柄 */}
      {!isNarrow && (
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label="拖动调整结果区宽度（左侧对称伸缩）"
          data-result-resize="left"
          onPointerDown={e => startResizeDrag('left', e)}
          onKeyDown={handleResizeKeyDown('left')}
          className="group absolute inset-y-8 -left-2 z-20 flex w-4 cursor-ew-resize items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF]"
        >
          <span className="h-12 w-1 rounded-full bg-black/15 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 dark:bg-white/25" />
        </div>
      )}

      {/* 右侧宽度对称拖拽柄 */}
      {!isNarrow && (
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label="拖动调整结果区宽度（右侧对称伸缩）"
          data-result-resize="right"
          onPointerDown={e => startResizeDrag('right', e)}
          onKeyDown={handleResizeKeyDown('right')}
          className="group absolute inset-y-8 -right-2 z-20 flex w-4 cursor-ew-resize items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF]"
        >
          <span className="h-12 w-1 rounded-full bg-black/15 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 dark:bg-white/25" />
        </div>
      )}

      {/* ====================================================================
       * 顶部 40px（size="md"）清爽操控行：
       * 左侧问题 + 安静状态点与计数；右侧两视图 + 单一紧致工具组 [A- 14px A+ | ↻ | ⋯ | 收起]
       * ==================================================================== */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--qipage-panel-border)] px-4 py-3">
        {/* 左侧：问题标题 + 安静微光状态点 + 简洁计数 */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <h2
            title={batch.query}
            className="min-w-0 truncate text-[15px] font-semibold tracking-tight text-[var(--qipage-text)]"
          >
            {batch.query}
          </h2>
          <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium tabular-nums text-[var(--qipage-text-muted)]">
            <span
              aria-hidden="true"
              className={`inline-block size-2 rounded-full ${
                progress.isLive
                  ? 'bg-blue-500 dark:bg-blue-400 qipage-pulse-dot'
                  : 'bg-emerald-500 dark:bg-emerald-400'
              }`}
            />
            <span>{progress.progressText}</span>
          </span>
        </div>

        {/* 右侧：两视图切换 [ 对比 | 精读 ] + 单一清爽工具组（间距 8px） */}
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <GlassTabs<ActiveStudioView>
            aria-label="多引擎结果视图模式"
            size="md"
            value={activeViewMode}
            onValueChange={handleViewModeChange}
            options={VIEW_OPTIONS}
          />

          <GlassDropdownMenu>
            <GlassButtonGroup size="md" material="clear" aria-label="结果工作区工具栏">
              <GlassButtonGroupItem
                aria-label="减小阅读字号"
                disabled={fontSize <= MIN_RESULT_FONT_SIZE}
                onClick={() => handleFontSizeChange(fontSize - 1)}
                className="!px-2.5 text-xs font-semibold"
              >
                A−
              </GlassButtonGroupItem>
              <GlassButtonGroupItem
                aria-label={`当前字号 ${fontSize}px，点击恢复默认 ${DEFAULT_RESULT_FONT_SIZE}px`}
                title={`点击恢复默认 ${DEFAULT_RESULT_FONT_SIZE}px`}
                onClick={() => handleFontSizeChange(DEFAULT_RESULT_FONT_SIZE)}
                className="!px-2 text-xs font-medium tabular-nums"
              >
                {fontSize}px
              </GlassButtonGroupItem>
              <GlassButtonGroupItem
                aria-label="增大阅读字号"
                disabled={fontSize >= MAX_RESULT_FONT_SIZE}
                onClick={() => handleFontSizeChange(fontSize + 1)}
                className="!px-2.5 text-xs font-semibold"
              >
                A+
              </GlassButtonGroupItem>
              <GlassButtonGroupSeparator />
              <GlassButtonGroupItem
                aria-label="刷新全部引擎结果"
                disabled={refreshing || refreshPending}
                onClick={() => void handleRefreshAll()}
                className="!px-2.5"
              >
                <HugeiconsIcon
                  icon={RefreshIcon}
                  className={refreshing || refreshPending ? 'animate-spin' : ''}
                />
              </GlassButtonGroupItem>
              <GlassButtonGroupSeparator />
              <GlassDropdownMenuTrigger asChild>
                <GlassButtonGroupItem aria-label="更多操作" className="!px-2.5">
                  <HugeiconsIcon icon={MoreHorizontalIcon} />
                </GlassButtonGroupItem>
              </GlassDropdownMenuTrigger>
              <GlassButtonGroupSeparator />
              <GlassButtonGroupItem
                aria-label="收起结果工作区"
                onClick={() => onSetCollapsed(true)}
                className="!px-2.5"
              >
                <HugeiconsIcon icon={ArrowDown01Icon} />
              </GlassButtonGroupItem>
            </GlassButtonGroup>

            <GlassDropdownMenuContent align="end" className="min-w-56">
              <GlassDropdownMenuItem onSelect={() => void handleCopyAllMarkdown()}>
                <HugeiconsIcon icon={Copy01Icon} />
                <span>复制 5 引擎汇总 Markdown</span>
              </GlassDropdownMenuItem>
              <GlassDropdownMenuItem onSelect={() => void handleCopyDiagnostics()}>
                <HugeiconsIcon icon={Bug01Icon} />
                <span>复制脱敏诊断 JSON</span>
              </GlassDropdownMenuItem>
              <GlassDropdownMenuSeparator />
              <GlassDropdownMenuItem
                destructive
                disabled={clearing}
                onSelect={() => void handleClearBatch()}
              >
                <HugeiconsIcon icon={Delete02Icon} />
                <span>清空并关闭批次</span>
              </GlassDropdownMenuItem>
            </GlassDropdownMenuContent>
          </GlassDropdownMenu>
        </div>
      </header>

      {/* ====================================================================
       * 主阅读区：两视图（对比 Compare / 精读 Focus）
       * ==================================================================== */}
      <div
        ref={contentAreaRef}
        style={{ height: `${effectiveHeight}px` }}
        className="flex min-h-0 flex-1 flex-col overflow-hidden p-3.5"
      >
        {/* 视图 1：Compare 对比视图（桌面 5 列并排悬停扩宽，窄屏自然纵向堆叠） */}
        {activeViewMode === 'compare' && (
          <div
            className="qipage-scrollbar flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto lg:flex-row lg:overflow-hidden"
            onPointerLeave={event => {
              if (event.pointerType === 'touch') return;
              scheduleExpand(null, 100);
            }}
            onBlur={event => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                scheduleExpand(null, 0);
              }
            }}
          >
            {ENGINE_ORDER.map(engine => {
              const item = batch.items[engine];
              if (!item) return null;
              const meta = ENGINE_METADATA[engine];
              const visual = getStatusVisual(item.status);
              const isExpanded = !isResizing && isDesktopCompare && expandedEngine === engine;
              const hasAnyExpanded = !isResizing && isDesktopCompare && expandedEngine !== null;
              const flexGrow = isDesktopCompare
                ? hasAnyExpanded
                  ? isExpanded
                    ? 4.8
                    : 1
                  : 1
                : undefined;

              return (
                <article
                  key={engine}
                  tabIndex={0}
                  data-engine={engine}
                  data-status={item.status}
                  data-expanded={isExpanded ? 'true' : 'false'}
                  aria-label={`${meta.name} 搜索结果`}
                  style={isDesktopCompare ? { flexGrow, flexShrink: 1, flexBasis: 0 } : undefined}
                  onPointerEnter={event => {
                    if (event.pointerType === 'touch' || isResizing || !isDesktopCompare) return;
                    scheduleExpand(engine, 120);
                  }}
                  onFocus={() => {
                    if (!isResizing && isDesktopCompare) scheduleExpand(engine, 0);
                  }}
                  className={`flex min-h-[220px] min-w-0 shrink-0 flex-col overflow-hidden rounded-2xl border bg-[var(--qipage-panel-bg-strong)] transition-[flex-grow,border-color,background-color] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] motion-reduce:transition-none lg:min-h-0 lg:shrink ${
                    isExpanded
                      ? 'border-blue-500/35 dark:border-blue-400/35'
                      : 'border-[var(--qipage-panel-border)]'
                  }`}
                >
                  {/* 卡片顶栏 */}
                  <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--qipage-panel-border)] px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <EngineBrandIcon icon={meta.icon} className="size-4" />
                      <span className="truncate text-sm font-semibold text-[var(--qipage-text)]">
                        {meta.name}
                      </span>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-medium ${visual.textClass}`}
                    >
                      <span
                        className={`inline-block size-1.5 rounded-full ${visual.dotClass} ${visual.pulse ? 'qipage-pulse-dot' : ''}`}
                      />
                      <span>{RESULT_STATUS_LABELS[item.status]}</span>
                    </span>
                  </header>

                  {/* 卡片长文滚动区（纯结构高对比容器） */}
                  <div className="qipage-scrollbar min-h-0 flex-1 overflow-y-auto px-4 py-3.5">
                    <EngineResultBody
                      batchId={batch.batchId}
                      item={item}
                      onOpenOriginalTab={onOpenOriginalTab}
                      onReCollectEngine={onReCollectEngine}
                      onCopyCode={handleCopyCode}
                    />
                  </div>

                  {/* 卡片底栏操作 */}
                  <footer className="shrink-0 border-t border-[var(--qipage-panel-border)] px-3 py-2">
                    <EngineCardActions
                      batchId={batch.batchId}
                      item={item}
                      copied={copiedEngine === engine}
                      onCopy={handleCopyItem}
                      onOpenOriginalTab={onOpenOriginalTab}
                    />
                  </footer>
                </article>
              );
            })}
          </div>
        )}

        {/* 视图 2：Focus 精读视图（单行整合子顶栏，零叠床架屋） */}
        {activeViewMode === 'focus' && focusedItem && (
          <article
            aria-label={`${ENGINE_METADATA[focusedItem.engine].name} 精读内容`}
            className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-[var(--qipage-panel-border)] bg-[var(--qipage-panel-bg-strong)]"
          >
            <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--qipage-panel-border)] px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-3 overflow-x-auto py-1.5 -my-1.5 sm:overflow-visible">
                <GlassTabs<SearchEngine>
                  aria-label="切换精读引擎"
                  size="md"
                  value={focusedEngine}
                  onValueChange={onSetFocusedEngine}
                  options={engineTabOptions}
                  className="[&_[role=radio]]:px-4"
                />
                <span
                  className={`hidden shrink-0 items-center gap-1.5 text-xs font-medium xl:inline-flex ${
                    getStatusVisual(focusedItem.status).textClass
                  }`}
                >
                  <span>{RESULT_STATUS_LABELS[focusedItem.status]}</span>
                </span>
              </div>
              <EngineCardActions
                batchId={batch.batchId}
                item={focusedItem}
                size="md"
                copied={copiedEngine === focusedItem.engine}
                onCopy={handleCopyItem}
                onOpenOriginalTab={onOpenOriginalTab}
                onReCollectEngine={onReCollectEngine}
                showReCollect={focusedItem.status === 'failed'}
              />
            </header>

            <div className="qipage-scrollbar min-h-0 flex-1 overflow-y-auto px-6 py-5">
              <div className="mx-auto max-w-4xl">
                <EngineResultBody
                  batchId={batch.batchId}
                  item={focusedItem}
                  onOpenOriginalTab={onOpenOriginalTab}
                  onReCollectEngine={onReCollectEngine}
                  onCopyCode={handleCopyCode}
                />
              </div>
            </div>
          </article>
        )}
      </div>

      {/* 底部高度拖拽柄（320px ~ 1200px） */}
      <div
        role="separator"
        tabIndex={0}
        aria-orientation="horizontal"
        aria-label="拖动调整结果区高度"
        data-result-resize="bottom"
        onPointerDown={e => startResizeDrag('bottom', e)}
        onKeyDown={handleResizeKeyDown('bottom')}
        className="group flex h-4 w-full shrink-0 cursor-ns-resize items-center justify-center rounded-b-[26px] outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF]"
      >
        <span className="h-1 w-12 rounded-full bg-black/15 transition-all group-hover:w-16 group-hover:bg-black/30 dark:bg-white/20 dark:group-hover:bg-white/40" />
      </div>
    </section>
  );
}

export default MultiEngineStudio;
