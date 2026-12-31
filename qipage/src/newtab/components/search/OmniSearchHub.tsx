import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CompositionEvent,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent
} from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  ArrowDown01Icon,
  ArrowRight02Icon,
  BubbleChatIcon,
  Cancel01Icon,
  Clock01Icon,
  Copy01Icon,
  Layers01Icon,
  Search01Icon,
  Tick02Icon
} from '@hugeicons/core-free-icons';
import { GlassTabs, type GlassTabOption } from '@/components/liquid-glass';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@ui-sdk/react/menu';
import type { AIService, SearchEngine, WebSearchProvider } from '../../../types';
import { toggleAITarget } from '../../../utils/ai-launch';
import { clearSearchHistory, type SearchHistoryEntry } from '../../../storage/search-history';
import {
  ENGINE_METADATA,
  MULTI_ENGINE_ACCENT_COLOR,
  SUBMIT_DEDUPE_MS,
  WEB_SEARCH_PROVIDERS,
  createSubmitDeduper,
  getSearchPlaceholder,
  isAIService,
  submitMultiEngineSearch,
  submitSingleEngineSearch
} from '../../lib/search-actions';
import {
  createShortcutMatcher,
  formatBinding,
  parseShortcut
} from '../../shortcut-binding';
import type { OmniSearchHubProps } from '../../types-ui';
import { EngineSvgIcon } from './EngineSvgIcon';

const TEXTAREA_MIN_HEIGHT = 24;
const WEB_PROVIDER_ORDER = Object.keys(WEB_SEARCH_PROVIDERS) as WebSearchProvider[];
const TEXTAREA_MAX_HEIGHT = 166; // 166 + 34px 垂直留白 = 200px 舱体上限

const HUB_SHAKE_CSS = `
@keyframes qipage-hub-shake {
  0%, 100% { transform: translateX(0); }
  20% { transform: translateX(-4px); }
  45% { transform: translateX(4px); }
  70% { transform: translateX(-2.5px); }
  88% { transform: translateX(2px); }
}
[data-qipage-shake="true"] {
  animation: qipage-hub-shake 220ms ease-out;
}
@media (prefers-reduced-motion: reduce) {
  [data-qipage-shake="true"] {
    animation: none;
  }
}
`;

const historyTimeFormatter = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

function formatHistoryTime(timestamp: number): string {
  try {
    return historyTimeFormatter.format(timestamp);
  } catch {
    return '';
  }
}

function isImeComposingEvent(e: ReactKeyboardEvent | KeyboardEvent): boolean {
  const native = 'nativeEvent' in e ? e.nativeEvent : e;
  return Boolean(native.isComposing || (native as KeyboardEvent).keyCode === 229);
}

/** 弹窗、抽屉、快捷键录入或页面其他输入控件处于活跃态时暂停全局快捷键 */
function shouldIgnoreGlobalShortcut(event: KeyboardEvent, hubEl: HTMLElement | null): boolean {
  if (isImeComposingEvent(event)) return true;
  if (
    typeof document !== 'undefined' &&
    document.querySelector(
      'dialog[open], [role="dialog"], [role="alertdialog"], [data-shortcut-recording="true"], [data-settings-open="true"]'
    )
  ) {
    return true;
  }
  const target = event.target as HTMLElement | null;
  if (target) {
    const isEditable =
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable;
    if (isEditable && (!hubEl || !hubEl.contains(target))) {
      return true;
    }
  }
  return false;
}

function ProviderBadge({ provider }: { provider: WebSearchProvider }) {
  if (provider === 'default') return <HugeiconsIcon icon={Search01Icon} className="size-4.5" aria-hidden="true" />;
  return (
    <span aria-hidden="true" className="grid size-5 place-items-center rounded-full bg-blue-500/12 text-xs font-semibold text-blue-700 dark:bg-blue-400/20 dark:text-blue-200">
      {WEB_SEARCH_PROVIDERS[provider].badge}
    </span>
  );
}

export function OmniSearchHub({
  config,
  currentEngine,
  webSearchProvider,
  onSelectWebSearchProvider,
  visibleAiServices,
  multiEngineEnabled,
  multiEngineTargets: activeTargets,
  searchHistory,
  onSelectEngine,
  onSetMultiEngineEnabled,
  onSetMultiEngineTargets,
  onRecordHistory,
  onClearHistoryRequest,
  onNotify
}: OmniSearchHubProps) {
  const [query, setQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [panel, setPanel] = useState<'history' | 'provider' | null>(null);
  const historyOpen = panel === 'history';
  const providerOpen = panel === 'provider';
  const isWeb = currentEngine === 'default' && !multiEngineEnabled;
  const canMulti = visibleAiServices.length >= 2;
  const providerName = WEB_SEARCH_PROVIDERS[webSearchProvider].name;
  const [highlightedHistoryIndex, setHighlightedHistoryIndex] = useState(-1);

  const hubRef = useRef<HTMLElement>(null);
  const cabinWrapRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const historyListRef = useRef<HTMLDivElement>(null);

  const queryRef = useRef(query);
  queryRef.current = query;

  const isComposingRef = useRef(false);
  const submittingRef = useRef(false);
  const shakeTimerRef = useRef<number | null>(null);
  const submitDeduperRef = useRef(createSubmitDeduper(SUBMIT_DEDUPE_MS));

  const currentMeta = ENGINE_METADATA[currentEngine];
  const hasQuery = query.trim().length > 0;
  const searchHistoryEnabled = config.searchHistoryEnabled !== false;
  const visibleHistory = useMemo(
    () => (searchHistoryEnabled ? searchHistory.slice(0, 100) : []),
    [searchHistory, searchHistoryEnabled]
  );

  const placeholder = getSearchPlaceholder(currentEngine, multiEngineEnabled, activeTargets, webSearchProvider);

  // 同步当前引擎到 <html> 供背景舞台与环境光响应
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.engine = currentEngine;
  }, [currentEngine]);

  // 关闭搜索历史配置时同步收起历史浮层
  useEffect(() => {
    if ((!searchHistoryEnabled && historyOpen) || (!isWeb && providerOpen)) {
      setPanel(null);
      setHighlightedHistoryIndex(-1);
    }
  }, [historyOpen, searchHistoryEnabled, isWeb, providerOpen]);

  // 清理震颤计时器
  useEffect(() => {
    return () => {
      if (shakeTimerRef.current !== null) {
        window.clearTimeout(shakeTimerRef.current);
      }
    };
  }, []);

  // 点击搜索舱与历史浮层外部时自动关闭历史浮层
  useEffect(() => {
    if (!historyOpen) return;
    const closeOutside = (event: Event) => {
      const target = event.target as Node | null;
      if (target && cabinWrapRef.current?.contains(target)) return;
      setPanel(null);
      setHighlightedHistoryIndex(-1);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [historyOpen]);

  // 高亮历史项滚入可视区
  useEffect(() => {
    if (!historyOpen || highlightedHistoryIndex < 0) return;
    const item = historyListRef.current?.querySelector<HTMLElement>(
      `[data-history-index="${highlightedHistoryIndex}"]`
    );
    item?.scrollIntoView({ block: 'nearest' });
  }, [historyOpen, highlightedHistoryIndex]);

  // 自适应调整单/多行合一 textarea 高度（单行 24px -> 舱体 58px；最高 166px -> 舱体 200px）
  const resizeTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (el.value.length === 0) {
      el.style.height = `${TEXTAREA_MIN_HEIGHT}px`;
      el.style.overflowY = 'hidden';
      return;
    }
    el.style.height = `${TEXTAREA_MIN_HEIGHT}px`;
    const scrollHeight = el.scrollHeight;
    const nextHeight = Math.min(Math.max(scrollHeight, TEXTAREA_MIN_HEIGHT), TEXTAREA_MAX_HEIGHT);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = scrollHeight > TEXTAREA_MAX_HEIGHT ? 'auto' : 'hidden';
  }, []);

  useLayoutEffect(() => {
    resizeTextarea();
  }, [query, resizeTextarea, canMulti, isWeb, searchHistoryEnabled]);

  // 窗口缩放时重新校准换行高度
  useEffect(() => {
    const onResize = () => resizeTextarea();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [resizeTextarea]);

  const focusTextarea = useCallback((cursorAtEnd = false) => {
    const el = textareaRef.current;
    if (!el) return;
    el.focus();
    if (cursorAtEnd) {
      const end = el.value.length;
      try {
        el.setSelectionRange(end, end);
      } catch {
        // Ignore selection errors.
      }
    }
  }, []);

  const triggerEmptyShake = useCallback(() => {
    if (shakeTimerRef.current !== null) {
      window.clearTimeout(shakeTimerRef.current);
    }
    setShaking(false);
    requestAnimationFrame(() => {
      setShaking(true);
      shakeTimerRef.current = window.setTimeout(() => {
        setShaking(false);
        shakeTimerRef.current = null;
      }, 240);
    });
  }, []);

  // 复制文本辅助（静默轻提示）
  const copyQueryText = useCallback(
    (text: string) => {
      if (!text) return;
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(
          () => onNotify('问题已复制到剪贴板', { variant: 'success', gather: false }),
          () => onNotify('复制失败，请手动选择文本复制', { variant: 'warning', gather: false })
        );
      } else {
        onNotify('当前环境不支持自动复制，请手动复制', { variant: 'warning', gather: false });
      }
    },
    [onNotify]
  );

  // 切换多引擎并发模式（静默轻提示）
  const handleMultiEngineToggle = useCallback(
    (enabled: boolean, silent = false) => {
      setPanel(null);
      onSetMultiEngineEnabled(enabled);
      if (!silent) {
        onNotify(
          enabled
            ? `已开启多 AI 并发模式（将打开 ${activeTargets.length} 个 AI 平台）`
            : '已关闭多 AI 并发模式',
          { gather: false }
        );
      }
    },
    [activeTargets.length, onNotify, onSetMultiEngineEnabled]
  );

  const handleToggleAITarget = useCallback(
    (service: AIService) => {
      const next = toggleAITarget(activeTargets, service);
      if (!next.length) {
        onNotify('至少保留 1 个并发 AI 平台', { variant: 'warning', gather: false });
        return;
      }
      onSetMultiEngineTargets(next);
    },
    [activeTargets, onNotify, onSetMultiEngineTargets]
  );

  // 全局快捷键绑定（默认 Tab + Tab 450ms 两步序列，以及任意自定义组合键）
  const parsedShortcut = useMemo(
    () => parseShortcut(config.multiEngineShortcut),
    [config.multiEngineShortcut]
  );

  const formattedShortcutHint = useMemo(
    () => (parsedShortcut ? formatBinding(parsedShortcut) : ''),
    [parsedShortcut]
  );

  useEffect(() => {
    if (!canMulti || panel || !parsedShortcut?.length) return;
    const matcher = createShortcutMatcher(parsedShortcut);

    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnoreGlobalShortcut(event, hubRef.current)) {
        matcher.reset();
        return;
      }
      const match = matcher.handle(event, Date.now());
      if (match.consume) {
        event.preventDefault();
      }
      if (match.state !== 'trigger') return;

      handleMultiEngineToggle(!multiEngineEnabled);
      focusTextarea(false);
    };

    window.addEventListener('keydown', onWindowKeyDown);
    return () => {
      window.removeEventListener('keydown', onWindowKeyDown);
      matcher.reset();
    };
  }, [canMulti, panel, parsedShortcut, multiEngineEnabled, handleMultiEngineToggle, focusTextarea]);

  // 选中历史记录：仅回填查询词并切换引擎/模式，绝不自动提交
  const handleSelectHistoryEntry = useCallback(
    (entry: SearchHistoryEntry) => {
      setQuery(entry.query);
      queryRef.current = entry.query;
      const available = entry.engine === 'default' || visibleAiServices.includes(entry.engine);
      const restore = available && (!entry.multiEngine || canMulti);
      onSelectEngine(restore ? entry.engine : 'default');
      onSetMultiEngineEnabled(restore && entry.multiEngine);
      onSelectWebSearchProvider('default');
      setPanel(null);
      setHighlightedHistoryIndex(-1);
      requestAnimationFrame(() => {
        resizeTextarea();
        focusTextarea(true);
      });
    },
    [canMulti, visibleAiServices, focusTextarea, onSelectEngine, onSelectWebSearchProvider, onSetMultiEngineEnabled, resizeTextarea]
  );

  // 历史浮层右上角一键清空记录
  const handleClearHistory = useCallback(async () => {
    setPanel(null);
    setHighlightedHistoryIndex(-1);
    if (onClearHistoryRequest) {
      onClearHistoryRequest();
      return;
    }
    try {
      await clearSearchHistory();
      onNotify('搜索历史已清空', { variant: 'success', gather: false });
    } catch {
      onNotify('清空失败，请稍后再试', { variant: 'error', gather: false });
    }
  }, [onClearHistoryRequest, onNotify]);

  // 毫秒级直接提交（彻底移除 sweepPage 全屏波浪延迟）
  const executeSubmit = useCallback(async () => {
    const trimmed = queryRef.current.trim();
    if (!trimmed) {
      triggerEmptyShake();
      focusTextarea(false);
      return;
    }

    const destination = multiEngineEnabled ? activeTargets.join(',') : isWeb ? webSearchProvider : currentEngine;
    if (submittingRef.current || submitDeduperRef.current.shouldSkip(`${destination}:${trimmed}`)) {
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setPanel(null);
    setHighlightedHistoryIndex(-1);

    try {
      if (multiEngineEnabled) {
        const effectiveSelected: AIService =
          isAIService(currentEngine) && activeTargets.includes(currentEngine)
            ? currentEngine
            : activeTargets[0];

        if (searchHistoryEnabled) {
          void onRecordHistory(trimmed, effectiveSelected, true).catch(() => {});
        }

        const outcome = await submitMultiEngineSearch({
          query: trimmed,
          selectedEngine: effectiveSelected,
          targetEngines: activeTargets,
          recordHistory: false
        });

        if (!outcome.ok) {
          onNotify(outcome.message, {
            variant: 'error',
            duration: 5000,
            gather: false,
            action: { label: '复制问题', onClick: () => copyQueryText(trimmed) }
          });
          return;
        }

        onNotify(outcome.summaryMessage, {
          variant:
            outcome.shouldOfferCopy
              ? 'warning'
              : 'success',
          duration: outcome.shouldOfferCopy ? 6000 : 4000,
          gather: false,
          action: outcome.shouldOfferCopy
            ? { label: '复制问题', onClick: () => copyQueryText(trimmed) }
            : undefined
        });

        if (outcome.shouldOfferCopy) return;
        setQuery('');
        queryRef.current = '';
        return;
      }

      // 单引擎直发路径
      if (searchHistoryEnabled) {
        void onRecordHistory(trimmed, currentEngine, false).catch(() => {});
      }

      const outcome = await submitSingleEngineSearch({
        engine: currentEngine,
        webSearchProvider,
        query: trimmed,
        recordHistory: false
      });

      if (!outcome.ok) {
        if (outcome.kind !== 'empty_query') {
          onNotify(outcome.message || '当前环境不支持浏览器默认搜索', {
            variant: 'warning',
            duration: 5000,
            gather: false
          });
        }
        return;
      }

      if (outcome.kind === 'ai_clipboard_opened') {
        onNotify(outcome.message, {
          variant: outcome.copied ? 'success' : 'warning',
          duration: outcome.copied ? 4500 : 6000,
          gather: false,
          action: outcome.copied
            ? undefined
            : { label: '复制问题', onClick: () => copyQueryText(outcome.copyableQuery) }
        });
        if (!outcome.copied) return;
      }

      setQuery('');
      queryRef.current = '';
    } catch {
      onNotify('无法打开新标签页，请稍后重试', { variant: 'error' });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [
    activeTargets,
    copyQueryText,
    currentEngine,
    isWeb,
    webSearchProvider,
    focusTextarea,
    multiEngineEnabled,
    onNotify,
    onRecordHistory,
    searchHistoryEnabled,
    triggerEmptyShake
  ]);

  // 输入框键盘交互：IME 保护、Enter 毫秒提交、Shift+Enter 自然换行、空框 ArrowDown 呼出历史
  const handleTextareaKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
      if (isComposingRef.current || isImeComposingEvent(e)) return;

      if (historyOpen) {
        if (e.key === 'Escape') return;
        if (e.key === 'ArrowDown' && visibleHistory.length > 0) {
          e.preventDefault();
          setHighlightedHistoryIndex(prev => (prev + 1) % visibleHistory.length);
          return;
        }
        if (e.key === 'ArrowUp' && visibleHistory.length > 0) {
          e.preventDefault();
          setHighlightedHistoryIndex(prev =>
            prev <= 0 ? visibleHistory.length - 1 : prev - 1
          );
          return;
        }
        if (
          e.key === 'Enter' &&
          !e.shiftKey &&
          highlightedHistoryIndex >= 0 &&
          visibleHistory[highlightedHistoryIndex]
        ) {
          e.preventDefault();
          handleSelectHistoryEntry(visibleHistory[highlightedHistoryIndex]);
          return;
        }
      } else if (
        e.key === 'ArrowDown' &&
        !queryRef.current.trim() &&
        searchHistoryEnabled
      ) {
        e.preventDefault();
        setPanel('history');
        setHighlightedHistoryIndex(visibleHistory.length > 0 ? 0 : -1);
        return;
      }

      if (e.key === 'Enter' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        void executeSubmit();
        return;
      }

      if (e.key === 'Escape' && queryRef.current.length > 0) {
        e.preventDefault();
        setQuery('');
        queryRef.current = '';
      }
    },
    [
      executeSubmit,
      handleSelectHistoryEntry,
      highlightedHistoryIndex,
      historyOpen,
      searchHistoryEnabled,
      visibleHistory
    ]
  );

  const handleCompositionStart = useCallback((_e: CompositionEvent) => {
    isComposingRef.current = true;
  }, []);

  const handleCompositionEnd = useCallback((_e: CompositionEvent) => {
    isComposingRef.current = false;
  }, []);

  const engineTabOptions = useMemo<GlassTabOption<SearchEngine>[]>(
    () =>
      (['default', ...visibleAiServices] as const).map(engine => {
        const meta = ENGINE_METADATA[engine];
        return {
          value: engine,
          label: <span className="hidden md:inline">{engine === 'default' ? providerName : meta.shortName}</span>,
          icon: <EngineSvgIcon engine={engine} />,
          'aria-label': engine === 'default' ? providerName : meta.name
        };
      }),
    [visibleAiServices, providerName]
  );

  const activeAccentColor = multiEngineEnabled
    ? MULTI_ENGINE_ACCENT_COLOR
    : currentMeta.accentColor;

  const cabinStyle = useMemo<CSSProperties>(
    () =>
      ({
        '--qipage-cabin-focus-border': multiEngineEnabled
          ? 'rgba(79, 70, 229, 0.48)'
          : currentMeta.focusBorderColor,
        '--qipage-cabin-focus-glow': multiEngineEnabled
          ? 'rgba(79, 70, 229, 0.14)'
          : currentMeta.focusGlowColor
      }) as CSSProperties,
    [currentMeta.focusBorderColor, currentMeta.focusGlowColor, multiEngineEnabled]
  );

  const multiEngineTitle = formattedShortcutHint
    ? `多 AI 并发提问 (${formattedShortcutHint})`
    : '多 AI 并发提问';

  return (
    <section
      ref={hubRef}
      aria-label="液态多维指令中枢"
      data-engine={currentEngine}
      data-web-provider={webSearchProvider}
      data-multi-engine={multiEngineEnabled ? 'true' : 'false'}
      className="relative z-20 mx-auto flex w-full max-w-[720px] flex-col items-center gap-2"
    >
      <style href="qipage-omni-search-shake" precedence="default">
        {HUB_SHAKE_CSS}
      </style>

      {visibleAiServices.length > 0 && (
        <GlassTabs<SearchEngine>
          aria-label="选择搜索引擎或 AI 助手"
          size="lg"
          value={currentEngine}
          onValueChange={engine => {
            onSetMultiEngineEnabled(false);
            onSelectEngine(engine);
          }}
          options={engineTabOptions}
          className={`max-w-full transition-[box-shadow,border-color] duration-200 [&_[role=radio]]:gap-0 [&_[role=radio]]:px-3 md:[&_[role=radio]]:gap-2 md:[&_[role=radio]]:px-3.5 ${
            multiEngineEnabled
              ? 'ring-1 ring-indigo-500/35 shadow-[0_0_22px_rgba(79,70,229,0.16)] dark:ring-indigo-400/40 dark:shadow-[0_0_26px_rgba(99,102,241,0.22)]'
              : 'ring-1 ring-black/[0.04] dark:ring-white/[0.08]'
          }`}
        />
      )}

      {/* 下层 · 绝对居中的 720px 自适应弹性液态搜索舱（初始 58px 高，圆角 28px） */}
      <div
        ref={cabinWrapRef}
        data-qipage-search-cabin=""
        className="relative w-full"
        onKeyDown={event => {
          if (!historyOpen || event.key !== 'Escape' || isImeComposingEvent(event)) return;
          event.preventDefault();
          setPanel(null);
          setHighlightedHistoryIndex(-1);
          focusTextarea();
        }}
      >
        <div
          style={cabinStyle}
          data-qipage-shake={shaking ? 'true' : undefined}
          onClick={event => {
            const target = event.target as HTMLElement | null;
            if (target?.closest('button, textarea')) return;
            focusTextarea(false);
          }}
          className={`group relative flex min-h-[58px] w-full cursor-text items-start rounded-[28px] border backdrop-blur-xl transition-[border-color,box-shadow,background-color] duration-200 ${
            multiEngineEnabled
              ? 'border-indigo-500/35 bg-white/86 shadow-[0_8px_28px_rgba(79,70,229,0.09),inset_0_1px_0_rgba(255,255,255,0.92)] dark:border-indigo-400/35 dark:bg-slate-900/66 dark:shadow-[0_10px_30px_rgba(2,6,23,0.32),0_0_24px_rgba(99,102,241,0.12),inset_0_1px_0_rgba(255,255,255,0.1)]'
              : 'border-white/85 bg-white/82 shadow-[0_8px_26px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.92)] hover:border-black/12 dark:border-white/14 dark:bg-slate-900/62 dark:shadow-[0_10px_28px_rgba(2,6,23,0.28),inset_0_1px_0_rgba(255,255,255,0.1)] dark:hover:border-white/22'
          } focus-within:border-[color:var(--qipage-cabin-focus-border)] focus-within:shadow-[0_10px_30px_rgba(15,23,42,0.08),0_0_0_4px_var(--qipage-cabin-focus-glow),inset_0_1px_0_rgba(255,255,255,0.92)] dark:focus-within:shadow-[0_12px_32px_rgba(2,6,23,0.34),0_0_0_4px_var(--qipage-cabin-focus-glow),inset_0_1px_0_rgba(255,255,255,0.12)]`}
        >
          {isWeb ? (
            <Menu
              modal={false}
              open={providerOpen}
              onOpenChange={open => setPanel(previous => open ? 'provider' : previous === 'provider' ? null : previous)}
            >
              <MenuTrigger
                aria-label={`切换网页搜索引擎，当前：${providerName}`}
                title={webSearchProvider === 'default' ? '默认搜索 · 跟随浏览器设置' : `${providerName} · 仅当前标签页`}
                className={`mt-[11px] mr-1.5 ml-3 inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-0.5 rounded-full px-2 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3291FF] max-[420px]:mx-1 max-[420px]:px-1.5 ${
                  providerOpen
                    ? 'bg-black/[0.08] text-neutral-900 dark:bg-white/[0.14] dark:text-white'
                    : 'bg-transparent text-neutral-600 hover:bg-black/[0.06] hover:text-neutral-900 dark:text-slate-200 dark:hover:bg-white/[0.1] dark:hover:text-white'
                }`}
              >
                <ProviderBadge provider={webSearchProvider} />
                <HugeiconsIcon
                  icon={ArrowDown01Icon}
                  aria-hidden="true"
                  className={`size-3 opacity-75 transition-transform duration-150 ${providerOpen ? 'rotate-180' : ''}`}
                />
              </MenuTrigger>
              <MenuContent
                align="start"
                sideOffset={16}
                collisionPadding={12}
                finalFocus={() => textareaRef.current}
                aria-label="网页搜索引擎"
                className="z-40 w-52 max-w-[calc(100vw-24px)] origin-[var(--transform-origin)] rounded-[22px] border border-black/[0.08] bg-white/92 p-1.5 text-sm text-neutral-900 shadow-[0_16px_40px_rgba(15,23,42,0.12)] backdrop-blur-xl transition-[opacity,transform] duration-150 ease-out outline-none data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 motion-reduce:transition-none dark:border-white/[0.12] dark:bg-slate-900/88 dark:text-slate-100 dark:shadow-[0_18px_44px_rgba(2,6,23,0.48)]"
              >
                <div className="flex flex-col">
                  {WEB_PROVIDER_ORDER.map(provider => {
                    const { name } = WEB_SEARCH_PROVIDERS[provider];
                    const selected = webSearchProvider === provider;
                    return (
                      <MenuItem
                        key={provider}
                        label={name}
                        aria-current={selected}
                        onSelect={() => onSelectWebSearchProvider(provider)}
                        className={`flex cursor-pointer items-center gap-2.5 rounded-2xl px-3 font-medium whitespace-nowrap transition-colors duration-100 outline-none select-none data-[highlighted]:bg-black/[0.06] data-[highlighted]:text-neutral-950 dark:data-[highlighted]:bg-white/[0.1] dark:data-[highlighted]:text-white ${
                          provider === 'default' ? 'h-13' : 'h-10'
                        } ${selected ? 'text-blue-700 dark:text-blue-300' : ''}`}
                      >
                        <ProviderBadge provider={provider} />
                        <span className="flex flex-1 flex-col">
                          {name}
                          {provider === 'default' && (
                            <span className="text-xs font-normal text-neutral-500 dark:text-slate-400">
                              跟随浏览器设置
                            </span>
                          )}
                        </span>
                        {selected && (
                          <HugeiconsIcon
                            icon={Tick02Icon}
                            aria-hidden="true"
                            className="size-4 shrink-0 text-blue-600 dark:text-blue-400"
                          />
                        )}
                      </MenuItem>
                    );
                  })}
                </div>
              </MenuContent>
            </Menu>
          ) : (
            <span aria-hidden="true" className={`mt-[19px] mr-3 ml-5 flex size-5 shrink-0 ${multiEngineEnabled ? 'text-indigo-500 dark:text-indigo-400' : 'text-neutral-500 dark:text-slate-300'}`}>
              <HugeiconsIcon icon={multiEngineEnabled ? Layers01Icon : BubbleChatIcon} className="size-5" />
            </span>
          )}

          {/* 中间单/多行合一自适应 textarea（默认 1 行 58px，最高 200px） */}
          <textarea
            ref={textareaRef}
            rows={1}
            value={query}
            onChange={e => {
              const next = e.target.value;
              setQuery(next);
              queryRef.current = next;
              if (historyOpen) {
                setPanel(null);
                setHighlightedHistoryIndex(-1);
              }
            }}
            onKeyDown={handleTextareaKeyDown}
            onCompositionStart={handleCompositionStart}
            onCompositionEnd={handleCompositionEnd}
            aria-label={
              multiEngineEnabled
                ? '多引擎并发搜索输入框'
                : `${isWeb ? providerName : currentMeta.name} 搜索输入框`
            }
            placeholder={placeholder}
            spellCheck={false}
            enterKeyHint="search"
            className="qipage-scrollbar my-4 min-h-[24px] max-h-[166px] min-w-0 flex-1 resize-none bg-transparent text-[15px] leading-[24px] font-normal text-neutral-900 outline-none placeholder:truncate placeholder:text-neutral-600/85 max-[420px]:text-[13px] dark:text-slate-50 dark:placeholder:text-slate-300/80"
          />

          {/* 右侧内嵌极简 36×36 图标组（gap-1） */}
          <div className="mb-[10px] ml-2 flex shrink-0 items-center gap-1 self-end pr-3 max-[420px]:ml-0 max-[420px]:gap-0 max-[420px]:pr-1.5 max-[420px]:[&_button]:w-8">
            {/* 1. × 清空按钮：仅非空时柔和浮现 */}
            {query.length > 0 && (
              <button
                type="button"
                aria-label="清空输入"
                title="清空输入"
                onClick={() => {
                  setQuery('');
                  queryRef.current = '';
                  focusTextarea(false);
                }}
                className="inline-flex size-9 cursor-pointer items-center justify-center rounded-full text-neutral-500/80 transition-colors duration-150 hover:bg-black/[0.06] hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3291FF] dark:text-slate-400 dark:hover:bg-white/[0.1] dark:hover:text-white"
              >
                <HugeiconsIcon icon={Cancel01Icon} className="size-[17px]" />
              </button>
            )}

            {/* 2. 🕒 搜索历史按钮：仅 searchHistoryEnabled !== false 时显示 */}
            {searchHistoryEnabled && (
              <button
                type="button"
                aria-label="搜索历史"
                aria-expanded={historyOpen}
                aria-haspopup="listbox"
                title="搜索历史"
                onClick={() => {
                  setPanel(historyOpen ? null : 'history');
                  setHighlightedHistoryIndex(!historyOpen && visibleHistory.length > 0 ? 0 : -1);
                  focusTextarea();
                }}
                className={`inline-flex size-9 cursor-pointer items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3291FF] ${
                  historyOpen
                    ? 'bg-black/[0.08] text-neutral-900 dark:bg-white/[0.14] dark:text-white'
                    : 'text-neutral-500/80 hover:bg-black/[0.06] hover:text-neutral-900 dark:text-slate-400 dark:hover:bg-white/[0.1] dark:hover:text-white'
                }`}
              >
                <HugeiconsIcon icon={Clock01Icon} className="size-[18px]" />
              </button>
            )}

            {/* 3. ⧉ 多引擎并发切换按钮 */}
            {canMulti && <button
              type="button"
              role="switch"
              aria-checked={multiEngineEnabled}
              aria-label="多引擎并发搜索"
              title={multiEngineTitle}
              data-multi-engine-toggle=""
              onClick={() => {
                handleMultiEngineToggle(!multiEngineEnabled);
                focusTextarea(false);
              }}
              className={`inline-flex size-9 cursor-pointer items-center justify-center rounded-full transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3291FF] ${
                multiEngineEnabled
                  ? 'bg-indigo-500/15 text-indigo-600 ring-1 ring-indigo-500/25 hover:bg-indigo-500/22 dark:bg-indigo-400/22 dark:text-indigo-300 dark:ring-indigo-400/30 dark:hover:bg-indigo-400/30'
                  : 'text-neutral-500/80 hover:bg-black/[0.06] hover:text-neutral-900 dark:text-slate-400 dark:hover:bg-white/[0.1] dark:hover:text-white'
              }`}
            >
              <HugeiconsIcon icon={Copy01Icon} className="size-[18px]" />
            </button>}

            {/* 4. → 唯一提交按钮（36×36 圆钮） */}
            <button
              type="button"
              disabled={submitting}
              aria-label={
                multiEngineEnabled
                  ? '并发提问'
                  : currentEngine === 'default'
                    ? '搜索'
                    : '提问'
              }
              title={
                multiEngineEnabled
                  ? '并发提问 (Enter)'
                  : currentEngine === 'default'
                    ? '搜索 (Enter)'
                    : '提问 (Enter)'
              }
              onClick={() => void executeSubmit()}
              style={
                hasQuery
                  ? { backgroundColor: activeAccentColor }
                  : undefined
              }
              className={`inline-flex size-9 cursor-pointer items-center justify-center rounded-full transition-[background-color,color,transform,opacity] duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3291FF] disabled:cursor-wait disabled:opacity-65 ${
                hasQuery
                  ? 'text-white shadow-[0_3px_10px_rgba(15,23,42,0.16)] hover:brightness-110'
                  : 'text-neutral-400/85 hover:bg-black/[0.06] hover:text-neutral-700 dark:text-slate-400/75 dark:hover:bg-white/[0.1] dark:hover:text-slate-200'
              }`}
            >
              <HugeiconsIcon icon={ArrowRight02Icon} className="size-[18px]" />
            </button>
          </div>
        </div>

        {/* 多 AI 并发目标选择条：仅在并发模式激活时柔和浮现 */}
        {multiEngineEnabled && (
          <div
            data-multi-ai-targets=""
            aria-label="多 AI 并发目标平台"
            className="mt-2 flex flex-wrap items-center justify-center gap-1.5"
          >
            {visibleAiServices.map(service => {
              const selected = activeTargets.includes(service);
              const meta = ENGINE_METADATA[service];
              return (
                <button
                  key={service}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleToggleAITarget(service)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium backdrop-blur-md transition-colors ${
                    selected
                      ? 'border-indigo-500/35 bg-indigo-500/14 text-indigo-700 dark:border-indigo-400/40 dark:bg-indigo-400/20 dark:text-indigo-200'
                      : 'border-black/8 bg-white/55 text-neutral-500 hover:bg-white/80 dark:border-white/10 dark:bg-slate-900/45 dark:text-slate-400 dark:hover:bg-slate-900/65'
                  }`}
                >
                  <EngineSvgIcon engine={service} className="size-3.5 shrink-0" />
                  <span>{meta.shortName}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* 搜索历史下拉浮层：与 720px 搜索框严格等宽对齐 */}
        {historyOpen && searchHistoryEnabled && (
          <div
            role="region"
            aria-label="最近搜索历史"
            className="absolute inset-x-0 top-[calc(100%+8px)] z-30 overflow-hidden rounded-[22px] border border-black/[0.08] bg-white/92 shadow-[0_16px_40px_rgba(15,23,42,0.12)] backdrop-blur-xl dark:border-white/[0.12] dark:bg-slate-900/88 dark:shadow-[0_18px_44px_rgba(2,6,23,0.48)]"
          >
            <div className="flex items-center justify-between border-b border-black/[0.06] px-4 py-2.5 dark:border-white/[0.08]">
              <div className="flex items-center gap-2 text-xs font-medium text-neutral-500 dark:text-slate-400">
                <span>搜索历史</span>
                {visibleHistory.length > 0 && (
                  <span className="rounded-full bg-black/[0.05] px-1.5 py-0.5 text-[11px] tabular-nums dark:bg-white/[0.08]">
                    {visibleHistory.length}
                  </span>
                )}
              </div>
              {visibleHistory.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleClearHistory()}
                  className="cursor-pointer rounded-full px-2.5 py-1 text-xs font-medium text-neutral-500 transition-colors hover:bg-black/[0.06] hover:text-neutral-900 dark:text-slate-400 dark:hover:bg-white/[0.1] dark:hover:text-white"
                >
                  清空记录
                </button>
              )}
            </div>

            {visibleHistory.length === 0 ? (
              <div className="px-4 py-7 text-center text-sm text-neutral-500 dark:text-slate-400">
                暂无搜索历史
              </div>
            ) : (
              <div
                ref={historyListRef}
                role="listbox"
                aria-label="搜索历史列表"
                className="qipage-scrollbar max-h-[296px] overflow-y-auto p-1.5"
              >
                {visibleHistory.map((entry, index) => {
                  const highlighted = index === highlightedHistoryIndex;
                  const engineName = ENGINE_METADATA[entry.engine]?.name ?? entry.engine;
                  const timeLabel = formatHistoryTime(entry.searchedAt);
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      role="option"
                      aria-selected={highlighted}
                      data-history-index={index}
                      onMouseEnter={() => setHighlightedHistoryIndex(index)}
                      onClick={() => handleSelectHistoryEntry(entry)}
                      className={`flex w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 text-left transition-colors duration-100 ${
                        highlighted
                          ? 'bg-black/[0.06] text-neutral-950 dark:bg-white/[0.1] dark:text-white'
                          : 'text-neutral-800 hover:bg-black/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.07]'
                      }`}
                    >
                      <EngineSvgIcon engine={entry.engine} className="size-4 shrink-0" />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">
                        {entry.query}
                      </span>
                      <span className="shrink-0 text-xs text-neutral-500/85 dark:text-slate-400/80">
                        {entry.multiEngine ? '多引擎' : engineName}
                        {timeLabel ? ` · ${timeLabel}` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export default OmniSearchHub;
