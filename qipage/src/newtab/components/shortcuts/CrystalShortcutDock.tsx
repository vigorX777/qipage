import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { HugeiconsIcon } from '@hugeicons/react';
import {
  Copy01Icon,
  Delete02Icon,
  LinkSquare01Icon,
  MoreVerticalIcon,
  PaintBoardIcon,
  PencilEdit01Icon,
} from '@hugeicons/core-free-icons';
import { GlassTabs, type GlassTabOption } from '@/components/liquid-glass/glass-tabs';
import {
  GlassMenu,
  GlassMenuContent,
  GlassMenuItem,
  GlassMenuRadioGroup,
  GlassMenuRadioItem,
  GlassMenuSeparator,
  GlassMenuSub,
  GlassMenuSubContent,
  GlassMenuSubTrigger,
  GlassMenuTrigger,
} from '@/components/liquid-glass/glass-menu';
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog';
import type { ShortcutItem } from '@/types';
import { gridMinHeight, insertShortcut, pageMetrics, sameShortcuts } from '@/utils/layout';
import type { CrystalShortcutDockProps } from '../../types-ui';
import { SHORTCUT_QUICK_BG_SWATCHES } from '../../lib/shortcut-helpers';
import { ShortcutIconView } from './ShortcutIconView';

const DRAG_ACTIVATION_PX = 6;
const PAGE_HOVER_MS = 600;

interface DragGestureState {
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  clientX: number;
  clientY: number;
  offsetX: number;
  offsetY: number;
  active: boolean;
}

interface KeyboardSortState {
  id: string;
  original: ShortcutItem[];
  working: ShortcutItem[];
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** 拖拽悬停分页页码 600ms 环形蓄力反馈指示器 */
function PageHoverRing() {
  const circleRef = useRef<SVGCircleElement>(null);
  const radius = 10;
  const circumference = 2 * Math.PI * radius;

  useEffect(() => {
    const node = circleRef.current;
    if (!node || prefersReducedMotion()) return;
    const anim = node.animate(
      [
        { strokeDashoffset: `${circumference}` },
        { strokeDashoffset: '0' },
      ],
      { duration: PAGE_HOVER_MS, easing: 'linear', fill: 'forwards' },
    );
    return () => anim.cancel();
  }, [circumference]);

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="pointer-events-none absolute -inset-1.5 size-[calc(100%+12px)] -rotate-90"
    >
      <circle
        cx="12"
        cy="12"
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.18"
        strokeWidth="2"
      />
      <circle
        ref={circleRef}
        cx="12"
        cy="12"
        r={radius}
        fill="none"
        stroke="#0088ff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={prefersReducedMotion() ? 0 : circumference}
      />
    </svg>
  );
}

function QuickSwatchDot({ value }: { value: string }) {
  if (!value) {
    return (
      <span
        aria-hidden="true"
        className="size-3.5 shrink-0 rounded-full border border-black/15 bg-gradient-to-br from-white via-slate-100 to-slate-300 dark:border-white/25 dark:from-slate-500 dark:to-slate-800"
      />
    );
  }
  if (value === 'transparent') {
    return (
      <span
        aria-hidden="true"
        className="size-3.5 shrink-0 rounded-full border border-dashed border-neutral-400 bg-transparent dark:border-neutral-500"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      style={{ backgroundColor: value }}
      className="size-3.5 shrink-0 rounded-full border border-black/15 dark:border-white/20"
    />
  );
}

export function CrystalShortcutDock({
  shortcuts,
  layout,
  effectiveTheme,
  readingLayoutActive,
  onReorderShortcuts,
  onEditShortcut,
  onUpdateShortcutBg,
  onDeleteShortcut,
  onNotify,
}: CrystalShortcutDockProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const pagerRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const cardNodeMapRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const linkNodeMapRef = useRef<Map<string, HTMLAnchorElement>>(new Map());
  const prevRectsRef = useRef<Map<string, DOMRect>>(new Map());
  const flipAnimsRef = useRef<Map<string, Animation>>(new Map());

  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.max(320, Math.min(window.innerWidth - 48, 1080)) : 960,
  );
  const [page, setPage] = useState(0);
  const [saving, setSaving] = useState(false);
  const [optimisticItems, setOptimisticItems] = useState<ShortcutItem[] | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ShortcutItem | null>(null);

  // 指针拖拽状态（悬浮幽灵位移通过 ghostRef 命令式更新，避免每像素触发整树 React 重绘与 FLIP 叠帧）
  const gestureRef = useRef<DragGestureState | null>(null);
  const dragStartPageRef = useRef<number>(0);
  const ghostInitialTransformRef = useRef<string>('translate3d(0px, 0px, 0) scale(1.06)');
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const draggingIdRef = useRef<string | null>(null);
  draggingIdRef.current = draggingId;
  const [dragPreviewItems, setDragPreviewItems] = useState<ShortcutItem[] | null>(null);
  const dragPreviewRef = useRef<ShortcutItem[] | null>(null);

  // 跨页悬停 600ms 蓄力状态
  const [hoverPage, setHoverPage] = useState<number | null>(null);
  const hoverPageRef = useRef<number | null>(null);
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 键盘排序状态
  const [keyboardSort, setKeyboardSort] = useState<KeyboardSortState | null>(null);
  const keyboardSortRef = useRef<KeyboardSortState | null>(null);
  keyboardSortRef.current = keyboardSort;
  const pendingFocusIdRef = useRef<string | null>(null);

  // 拖拽后抑制链接跳转
  const suppressClickRef = useRef(false);

  const baseItems = optimisticItems ?? shortcuts;
  const baseItemsRef = useRef<ShortcutItem[]>(baseItems);
  baseItemsRef.current = baseItems;
  const activeItems = dragPreviewItems ?? keyboardSort?.working ?? baseItems;

  const metric = useMemo(
    () => pageMetrics(layout, containerWidth, activeItems.length),
    [layout, containerWidth, activeItems.length],
  );
  const metricRef = useRef(metric);
  metricRef.current = metric;

  const safePage = Math.max(0, Math.min(page, metric.pages - 1));
  const safePageRef = useRef(safePage);
  safePageRef.current = safePage;

  useEffect(() => {
    if (page !== safePage) {
      setPage(safePage);
    }
  }, [page, safePage]);

  // 外部 shortcuts 变更时清理过期的本地临时状态（非保存中）
  useEffect(() => {
    if (!saving) {
      setOptimisticItems(null);
    }
  }, [shortcuts, saving]);

  // 监听满宽外层容器可用内容宽度变化（扣除左右内边距，确保扁平网格列数与换行精确对齐）
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const style = window.getComputedStyle(el);
      const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
      const next = Math.max(0, Math.floor(el.clientWidth - padX));
      if (next > 0) setContainerWidth(next);
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const clearHoverTimer = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    hoverPageRef.current = null;
    setHoverPage(null);
  }, []);

  /** 在触发顺序变更前，记录当前每张卡片的视觉坐标供 FLIP 补间使用 */
  const captureCardRects = useCallback(() => {
    const rects = new Map<string, DOMRect>();
    for (const [id, node] of cardNodeMapRef.current.entries()) {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        rects.set(id, rect);
      }
    }
    prevRectsRef.current = rects;
  }, []);

  const cancelAllFlipAnims = useCallback(() => {
    for (const anim of flipAnimsRef.current.values()) {
      anim.cancel();
    }
    flipAnimsRef.current.clear();
  }, []);

  const clearDrag = useCallback((restoreStartPage = false) => {
    const active = gestureRef.current?.active ?? false;
    const pointerId = gestureRef.current?.pointerId;
    if (active) {
      suppressClickRef.current = true;
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 60);
    }
    if (pointerId !== undefined && gridRef.current?.hasPointerCapture(pointerId)) {
      try {
        gridRef.current.releasePointerCapture(pointerId);
      } catch {
        // 忽略已经释放的指针捕获
      }
    }
    clearHoverTimer();
    cancelAllFlipAnims();
    gestureRef.current = null;
    dragPreviewRef.current = null;
    draggingIdRef.current = null;
    setDraggingId(null);
    setDragPreviewItems(null);
    if (restoreStartPage && active) {
      setPage(dragStartPageRef.current);
    }
  }, [clearHoverTimer, cancelAllFlipAnims]);

  const commitReorder = useCallback(
    async (nextOrder: ShortcutItem[], previousOrder: ShortcutItem[], focusId?: string) => {
      if (saving) return;
      if (sameShortcuts(nextOrder, previousOrder)) {
        if (focusId) pendingFocusIdRef.current = focusId;
        return;
      }
      setSaving(true);
      setOptimisticItems(nextOrder);
      if (focusId) pendingFocusIdRef.current = focusId;
      try {
        await onReorderShortcuts(nextOrder);
        setStatusMessage('快捷方式顺序已保存');
      } catch (err) {
        setOptimisticItems(previousOrder);
        const reason = err instanceof Error ? err.message : String(err);
        onNotify(`排序保存失败：${reason}`, { variant: 'error', gather: false });
        setStatusMessage('快捷方式顺序保存失败，已恢复原顺序');
      } finally {
        setSaving(false);
        setOptimisticItems(null);
      }
    },
    [saving, onReorderShortcuts, onNotify],
  );

  const cancelKeyboardSort = useCallback(() => {
    setKeyboardSort((current) => {
      if (!current) return null;
      const idx = Math.max(0, current.original.findIndex((item) => item.id === current.id));
      const targetPage = Math.floor(idx / metricRef.current.capacity);
      setPage(targetPage);
      pendingFocusIdRef.current = current.id;
      setStatusMessage('排序已取消');
      return null;
    });
  }, []);

  // 全局 Esc / 窗口失焦 / 指针意外在网格外释放保护
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (gestureRef.current) {
        clearDrag(true);
        setStatusMessage('拖拽排序已取消');
      }
      if (keyboardSort) {
        cancelKeyboardSort();
      }
    };
    const handleBlur = () => {
      if (gestureRef.current) clearDrag(true);
    };
    const handleWindowPointerUp = (event: PointerEvent) => {
      const gesture = gestureRef.current;
      if (!gesture || event.pointerId !== gesture.pointerId) return;
      // 若网格自身未捕获到 pointerup（如在窗口边缘/外部松手），按取消安全收尾防止卡死
      if (gridRef.current?.hasPointerCapture(event.pointerId)) return;
      clearDrag(true);
    };
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('pointerup', handleWindowPointerUp);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('pointerup', handleWindowPointerUp);
    };
  }, [clearDrag, keyboardSort, cancelKeyboardSort]);

  // 卸载清理定时器与动画
  useEffect(() => () => {
    clearHoverTimer();
    cancelAllFlipAnims();
  }, [clearHoverTimer, cancelAllFlipAnims]);

  // 键盘排序或跨页后恢复焦点到目标卡片链接
  useLayoutEffect(() => {
    const focusId = pendingFocusIdRef.current;
    if (!focusId) return;
    const link = linkNodeMapRef.current.get(focusId);
    if (link) {
      pendingFocusIdRef.current = null;
      link.focus();
    }
  });

  // 轻量 FLIP 弹簧补间：仅在顺序签名真正变化时运行一次，避免随指针移动叠帧闪烁
  const orderSignature = useMemo(
    () => `${safePage}:${activeItems.map((item) => item.id).join(',')}`,
    [safePage, activeItems],
  );

  useLayoutEffect(() => {
    const prevRects = prevRectsRef.current;
    const isSorting = Boolean(draggingIdRef.current || keyboardSortRef.current);

    if (!prefersReducedMotion() && isSorting && prevRects.size > 0) {
      for (const [id, node] of cardNodeMapRef.current.entries()) {
        // 先取消旧 FLIP 动画以读取真实静止槽位，避免 mid-flight transform 叠加
        const running = flipAnimsRef.current.get(id);
        if (running) {
          running.cancel();
          flipAnimsRef.current.delete(id);
        }
        if (draggingIdRef.current && id === draggingIdRef.current) continue;
        const prevRect = prevRects.get(id);
        if (!prevRect || prevRect.width === 0 || prevRect.height === 0) continue;
        const nextRect = node.getBoundingClientRect();
        if (nextRect.width === 0 || nextRect.height === 0) continue;
        const dx = prevRect.left - nextRect.left;
        const dy = prevRect.top - nextRect.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
        const anim = node.animate(
          [
            { transform: `translate3d(${dx}px, ${dy}px, 0)` },
            { transform: 'translate3d(0, 0, 0)' },
          ],
          {
            duration: 220,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          },
        );
        flipAnimsRef.current.set(id, anim);
        const cleanup = () => {
          if (flipAnimsRef.current.get(id) === anim) {
            flipAnimsRef.current.delete(id);
          }
        };
        anim.onfinish = cleanup;
        anim.oncancel = cleanup;
      }
    } else {
      cancelAllFlipAnims();
    }

    // 更新基线槽位记录
    const restingRects = new Map<string, DOMRect>();
    for (const [id, node] of cardNodeMapRef.current.entries()) {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        restingRects.set(id, rect);
      }
    }
    prevRectsRef.current = restingRects;
  }, [orderSignature, cancelAllFlipAnims]);

  const applyDragPreviewOrder = useCallback(
    (next: ShortcutItem[]) => {
      captureCardRects();
      dragPreviewRef.current = next;
      setDragPreviewItems(next);
    },
    [captureCardRects],
  );

  // 指针拖拽核心处理
  const handleGridPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    suppressClickRef.current = false;
    if (event.button !== 0 || saving || keyboardSort || openMenuId) return;
    const target = event.target as HTMLElement | null;
    if (!target || target.closest('button, [data-shortcut-menu], [role="menu"]')) return;
    const card = target.closest<HTMLElement>('[data-shortcut-id]');
    const id = card?.dataset.shortcutId;
    if (!card || !id) return;
    const rect = card.getBoundingClientRect();
    gestureRef.current = {
      id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      clientX: event.clientX,
      clientY: event.clientY,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      active: false,
    };
  };

  const handleGridPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || event.pointerId !== gesture.pointerId) return;

    gesture.clientX = event.clientX;
    gesture.clientY = event.clientY;
    const ghostTransform = `translate3d(${event.clientX - gesture.offsetX}px, ${event.clientY - gesture.offsetY}px, 0) scale(1.06)`;

    if (!gesture.active) {
      if (Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) < DRAG_ACTIVATION_PX) {
        return;
      }
      gesture.active = true;
      dragStartPageRef.current = safePageRef.current;
      ghostInitialTransformRef.current = ghostTransform;
      try {
        gridRef.current?.setPointerCapture(event.pointerId);
      } catch {
        // 某些合成指针事件可能不支持捕获
      }
      const initialList = [...baseItemsRef.current];
      dragPreviewRef.current = initialList;
      draggingIdRef.current = gesture.id;
      captureCardRects();
      setDragPreviewItems(initialList);
      setDraggingId(gesture.id);
    } else if (ghostRef.current) {
      ghostRef.current.style.transform = ghostTransform;
    }

    event.preventDefault();

    // 1. 检测是否悬停在分页器按钮上（600ms 跨页自动切换）
    let hitPage: number | null = null;
    if (pagerRef.current && metricRef.current.pages > 1) {
      const radios = pagerRef.current.querySelectorAll<HTMLElement>('[role="radio"]');
      radios.forEach((btn, idx) => {
        const rect = btn.getBoundingClientRect();
        if (
          event.clientX >= rect.left - 4 &&
          event.clientX <= rect.right + 4 &&
          event.clientY >= rect.top - 4 &&
          event.clientY <= rect.bottom + 4
        ) {
          hitPage = idx;
        }
      });
    }

    if (hitPage !== null && hitPage !== safePageRef.current) {
      if (hoverPageRef.current !== hitPage) {
        clearHoverTimer();
        hoverPageRef.current = hitPage;
        setHoverPage(hitPage);
        const targetPage = hitPage;
        hoverTimerRef.current = setTimeout(() => {
          setPage(targetPage);
          setStatusMessage(`已切换到第 ${targetPage + 1} 页`);
          clearHoverTimer();
          const prev = dragPreviewRef.current;
          if (!prev || !gestureRef.current) return;
          const endInsertion = Math.min(prev.length, (targetPage + 1) * metricRef.current.capacity);
          const next = insertShortcut(prev, gestureRef.current.id, endInsertion);
          if (!sameShortcuts(next, prev)) {
            applyDragPreviewOrder(next);
          }
        }, PAGE_HOVER_MS);
      }
      return;
    } else if (hoverPageRef.current !== null) {
      clearHoverTimer();
    }

    // 2. 基于卡片静止布局槽位（offsetLeft/offsetTop，不受 FLIP transform 影响）计算目标位置
    //    彻底避免经过卡片间距/行首行尾留白时被误判为“移到末尾”导致的剧烈跳闪
    const gridEl = gridRef.current;
    if (!gridEl) return;
    const currentList = dragPreviewRef.current ?? baseItemsRef.current;
    const fromIdx = currentList.findIndex((item) => item.id === gesture.id);
    if (fromIdx < 0) return;

    const pageStart = safePageRef.current * metricRef.current.capacity;
    const pageEnd = Math.min(currentList.length, pageStart + metricRef.current.capacity);
    if (pageEnd <= pageStart) return;

    const gridRect = gridEl.getBoundingClientRect();
    const px = event.clientX - gridRect.left;
    const py = event.clientY - gridRect.top;

    // 指针远离网格区域时不重排
    if (px < -48 || px > gridRect.width + 48 || py < -48 || py > gridRect.height + 48) {
      return;
    }

    const fromNode = cardNodeMapRef.current.get(gesture.id);
    const fromCy = fromNode ? fromNode.offsetTop + fromNode.offsetHeight / 2 : py;

    let hitIdx = -1;
    let firstSlot: { left: number; top: number; bottom: number } | null = null;
    let lastSlot: { right: number; top: number; bottom: number } | null = null;

    for (let idx = pageStart; idx < pageEnd; idx++) {
      const item = currentList[idx];
      const node = cardNodeMapRef.current.get(item.id);
      if (!node) continue;
      const left = node.offsetLeft;
      const top = node.offsetTop;
      const width = node.offsetWidth;
      const height = node.offsetHeight;
      const right = left + width;
      const bottom = top + height;

      if (idx === pageStart) firstSlot = { left, top, bottom };
      if (idx === pageEnd - 1) lastSlot = { right, top, bottom };

      if (item.id === gesture.id) continue;

      if (px >= left && px <= right && py >= top - 4 && py <= bottom + 4) {
        const targetCy = top + height / 2;
        const sameRow = Math.abs(targetCy - fromCy) < height * 0.5;
        const movingEarlier = idx < fromIdx;
        // 同行双向迟滞防边缘抖动；跨行进入目标卡片范围即平稳让位
        const shouldSwap = sameRow
          ? movingEarlier
            ? px < left + width * 0.6
            : px > left + width * 0.4
          : true;
        if (shouldSwap) {
          hitIdx = idx;
        }
        break;
      }
    }

    if (hitIdx >= 0) {
      const insertion = hitIdx < fromIdx ? hitIdx : hitIdx + 1;
      const next = insertShortcut(currentList, gesture.id, insertion);
      if (!sameShortcuts(next, currentList)) {
        applyDragPreviewOrder(next);
      }
      return;
    }

    // 仅当指针明确拖至当前页首卡左侧或末卡右侧时，才移至页首或页尾
    if (firstSlot && fromIdx !== pageStart && px < firstSlot.left - 8 && py >= firstSlot.top - 8 && py <= firstSlot.bottom + 8) {
      const next = insertShortcut(currentList, gesture.id, pageStart);
      if (!sameShortcuts(next, currentList)) {
        applyDragPreviewOrder(next);
      }
      return;
    }

    if (lastSlot && fromIdx !== pageEnd - 1 && px > lastSlot.right + 8 && py >= lastSlot.top - 8 && py <= lastSlot.bottom + 24) {
      const next = insertShortcut(currentList, gesture.id, pageEnd);
      if (!sameShortcuts(next, currentList)) {
        applyDragPreviewOrder(next);
      }
    }
  };

  const handleGridPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    const wasActive = gesture.active;
    const preview = dragPreviewRef.current;

    // 宽容判定落点区域（网格或分页器外扩 96px 内松手即生效，避免边缘松手意外丢失排序）
    const isNearRect = (el: HTMLElement | null, pad: number) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return (
        event.clientX >= r.left - pad &&
        event.clientX <= r.right + pad &&
        event.clientY >= r.top - pad &&
        event.clientY <= r.bottom + pad
      );
    };
    const validDrop = isNearRect(gridRef.current, 96) || isNearRect(pagerRef.current, 64);

    clearDrag(!validDrop);

    if (wasActive && preview && validDrop) {
      void commitReorder(preview, baseItemsRef.current);
    }
  };

  const handleGridPointerCancel = () => {
    if (gestureRef.current) clearDrag(true);
  };

  const handleGridClickCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current || gestureRef.current?.active || keyboardSort) {
      event.preventDefault();
      event.stopPropagation();
      suppressClickRef.current = false;
    }
  };

  // 键盘排序（Space 选中/确认，方向键移动，Esc 取消）
  const handleLinkKeyDown = (event: ReactKeyboardEvent<HTMLAnchorElement>, item: ShortcutItem) => {
    if (saving) return;

    if (event.key === ' ') {
      event.preventDefault();
      if (!keyboardSort) {
        setOpenMenuId(null);
        setKeyboardSort({
          id: item.id,
          original: [...baseItems],
          working: [...baseItems],
        });
        pendingFocusIdRef.current = item.id;
        setStatusMessage(`已选中 ${item.name}，使用方向键移动，空格确认，Esc 取消`);
      } else {
        const nextOrder = keyboardSort.working;
        const originalOrder = keyboardSort.original;
        const focusId = keyboardSort.id;
        setKeyboardSort(null);
        void commitReorder(nextOrder, originalOrder, focusId);
      }
      return;
    }

    if (keyboardSort?.id === item.id && event.key === 'Escape') {
      event.preventDefault();
      cancelKeyboardSort();
      return;
    }

    if (
      keyboardSort?.id === item.id &&
      (event.key === 'ArrowLeft' ||
        event.key === 'ArrowRight' ||
        event.key === 'ArrowUp' ||
        event.key === 'ArrowDown')
    ) {
      event.preventDefault();
      const from = keyboardSort.working.findIndex((entry) => entry.id === item.id);
      if (from < 0) return;
      const deltaMap: Record<string, number> = {
        ArrowLeft: -1,
        ArrowRight: 1,
        ArrowUp: -metric.columns,
        ArrowDown: metric.columns,
      };
      const delta = deltaMap[event.key] ?? 0;
      const to = Math.max(0, Math.min(keyboardSort.working.length - 1, from + delta));
      const nextWorking = insertShortcut(
        keyboardSort.working,
        item.id,
        to + (to > from ? 1 : 0),
      );
      captureCardRects();
      setKeyboardSort({ ...keyboardSort, working: nextWorking });
      setPage(Math.floor(to / metric.capacity));
      pendingFocusIdRef.current = item.id;
      setStatusMessage(`${item.name} 已移动到第 ${to + 1} 位`);
    }
  };

  // 上下文菜单操作
  const handleCopyUrl = async (item: ShortcutItem) => {
    try {
      await navigator.clipboard.writeText(item.url);
      onNotify('已复制网址', { description: item.url, gather: false });
    } catch {
      onNotify('复制网址失败，请检查剪贴板权限', { variant: 'error', gather: false });
    }
  };

  const handleQuickBgChange = async (item: ShortcutItem, value: string) => {
    const nextBg = value || undefined;
    try {
      await onUpdateShortcutBg(item.id, nextBg);
      const swatch = SHORTCUT_QUICK_BG_SWATCHES.find((s) => s.value === value);
      onNotify(`已切换「${item.name}」底色`, {
        description: swatch?.label,
        gather: false,
      });
    } catch (err) {
      onNotify(`底色更新失败：${err instanceof Error ? err.message : String(err)}`, {
        variant: 'error',
        gather: false,
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    try {
      await onDeleteShortcut(target);
      setPendingDelete(null);
      onNotify(`已删除「${target.name}」`, { gather: false });
    } catch (err) {
      onNotify(`删除失败：${err instanceof Error ? err.message : String(err)}`, {
        variant: 'error',
        gather: false,
      });
      throw err;
    }
  };

  // 当前页切片与扁平居中网格尺寸（避免按行套壳导致跨行排序时 React 卸载重挂载卡片引发闪烁/消失）
  const onPageItems = useMemo(
    () => activeItems.slice(safePage * metric.capacity, (safePage + 1) * metric.capacity),
    [activeItems, safePage, metric.capacity],
  );

  const usedRows = Math.max(1, Math.ceil(onPageItems.length / metric.columns));
  const minGridHeight = gridMinHeight(layout, usedRows);
  const gridTrackWidth = metric.columns * metric.cell + Math.max(0, metric.columns - 1) * 16;

  const draggedItem = useMemo(
    () => (draggingId ? activeItems.find((item) => item.id === draggingId) ?? null : null),
    [draggingId, activeItems],
  );

  // GlassTabs 分页选项
  const pageOptions = useMemo<GlassTabOption<string>[]>(() => {
    return Array.from({ length: metric.pages }, (_, idx) => ({
      value: String(idx),
      'aria-label': `第 ${idx + 1} 页`,
      label: (
        <span className="relative inline-flex min-w-4 items-center justify-center">
          <span>{idx + 1}</span>
          {hoverPage === idx && <PageHoverRing />}
        </span>
      ),
    }));
  }, [metric.pages, hoverPage]);

  if (activeItems.length === 0) {
    return (
      <section
        ref={containerRef}
        aria-label="快捷方式"
        data-reading-layout={readingLayoutActive ? 'true' : undefined}
        className="mx-auto w-full max-w-[960px] px-4"
      >
        <div role="status" aria-live="polite" className="sr-only">
          {statusMessage}
        </div>
      </section>
    );
  }

  return (
    <section
      ref={containerRef}
      aria-label="快捷方式"
      data-reading-layout={readingLayoutActive ? 'true' : undefined}
      className="mx-auto flex w-full max-w-[960px] flex-col items-center px-4 transition-opacity duration-300"
    >
      <div role="status" aria-live="polite" className="sr-only">
        {statusMessage}
      </div>

      {/* 扁平居中快捷网格（同层容器保证跨行拖拽零卸载，卡片与图标永不闪烁消失） */}
      <div
        ref={gridRef}
        aria-busy={saving || undefined}
        style={{
          minHeight: `${minGridHeight}px`,
          width: `${gridTrackWidth}px`,
          maxWidth: '100%',
        }}
        onDragStart={(e) => e.preventDefault()}
        onClickCapture={handleGridClickCapture}
        onPointerDown={handleGridPointerDown}
        onPointerMove={handleGridPointerMove}
        onPointerUp={handleGridPointerUp}
        onPointerCancel={handleGridPointerCancel}
        className="relative mx-auto flex flex-wrap content-start justify-center gap-4 touch-pan-y select-none"
      >
        {onPageItems.map((item) => {
          const isDragging = draggingId === item.id;
          const anyDragging = draggingId !== null;
          const isKeyboardMoving = keyboardSort?.id === item.id;
          const isMenuOpen = openMenuId === item.id;

          return (
            <div
              key={item.id}
              ref={(node) => {
                if (node) cardNodeMapRef.current.set(item.id, node);
                else cardNodeMapRef.current.delete(item.id);
              }}
              data-shortcut-id={item.id}
              style={{ width: `${metric.cell}px` }}
              className={`group/card relative flex shrink-0 flex-col items-center rounded-2xl py-1 transition-[opacity,box-shadow] duration-150 ${
                isDragging
                  ? 'qipage-shortcut-dragging rounded-2xl ring-2 ring-dashed ring-[#0088ff]/55'
                  : ''
              } ${
                isKeyboardMoving
                  ? '-translate-y-1 bg-white/45 ring-2 ring-[#0088ff] shadow-[0_10px_28px_rgba(0,136,255,0.22)] backdrop-blur-sm dark:bg-white/10'
                  : ''
              }`}
            >
              <a
                ref={(node) => {
                  if (node) linkNodeMapRef.current.set(item.id, node);
                  else linkNodeMapRef.current.delete(item.id);
                }}
                href={item.url}
                draggable={false}
                aria-label={item.name}
                aria-description="按空格键进入键盘排序模式"
                onKeyDown={(e) => handleLinkKeyDown(e, item)}
                className="group/tile flex w-full flex-col items-center rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] focus-visible:ring-offset-2 focus-visible:ring-offset-transparent"
              >
                <ShortcutIconView
                  url={item.url}
                  name={item.name}
                  customIcon={item.customIcon}
                  libraryIcon={item.libraryIcon}
                  bgColor={item.bgColor}
                  effectiveTheme={effectiveTheme}
                  size={layout.iconSize}
                  radiusPercent={layout.iconRadius}
                  interactive={!anyDragging}
                />
                <span
                  style={{ maxWidth: `${Math.max(60, metric.cell - 8)}px` }}
                  className="mt-2 w-full truncate text-center text-[12px] leading-[1.35] font-medium text-neutral-700 dark:text-neutral-200 dark:drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]"
                >
                  {item.name}
                </span>
              </a>

              {/* 卡片右上角 GlassMenu（Verb: Grow） */}
              <div
                data-shortcut-menu=""
                onPointerDown={(e) => e.stopPropagation()}
                className={`absolute -top-1 right-0 z-10 transition-opacity duration-150 ${
                  isMenuOpen
                    ? 'pointer-events-auto opacity-100'
                    : anyDragging || isKeyboardMoving
                      ? 'pointer-events-none opacity-0'
                      : 'pointer-events-none opacity-0 group-focus-within/card:pointer-events-auto group-focus-within/card:opacity-100 group-hover/card:pointer-events-auto group-hover/card:opacity-100'
                }`}
              >
                <GlassMenu
                  open={isMenuOpen}
                  onOpenChange={(nextOpen) => {
                    setOpenMenuId(nextOpen ? item.id : null);
                  }}
                >
                  <GlassMenuTrigger
                    aria-label={`编辑或管理 ${item.name}`}
                    className="!h-7 !w-7 !px-0 !text-neutral-700 dark:!text-neutral-200 [&_svg]:!size-3.5"
                  >
                    <HugeiconsIcon icon={MoreVerticalIcon} />
                  </GlassMenuTrigger>
                  <GlassMenuContent side="bottom" align="end" sideOffset={6}>
                    <GlassMenuItem onSelect={() => onEditShortcut(item)}>
                      <HugeiconsIcon icon={PencilEdit01Icon} />
                      <span>编辑快捷方式…</span>
                    </GlassMenuItem>
                    <GlassMenuItem
                      onSelect={() => {
                        window.open(item.url, '_blank', 'noopener,noreferrer');
                      }}
                    >
                      <HugeiconsIcon icon={LinkSquare01Icon} />
                      <span>新标签页打开</span>
                    </GlassMenuItem>
                    <GlassMenuItem
                      onSelect={() => {
                        void handleCopyUrl(item);
                      }}
                    >
                      <HugeiconsIcon icon={Copy01Icon} />
                      <span>复制网址</span>
                    </GlassMenuItem>
                    <GlassMenuSub>
                      <GlassMenuSubTrigger>
                        <HugeiconsIcon icon={PaintBoardIcon} />
                        <span>快捷底色</span>
                      </GlassMenuSubTrigger>
                      <GlassMenuSubContent>
                        <GlassMenuRadioGroup
                          value={item.bgColor ?? ''}
                          onValueChange={(nextValue) => {
                            void handleQuickBgChange(item, nextValue);
                          }}
                        >
                          {SHORTCUT_QUICK_BG_SWATCHES.map((swatch) => (
                            <GlassMenuRadioItem key={swatch.value || 'auto'} value={swatch.value}>
                              <QuickSwatchDot value={swatch.value} />
                              <span>{swatch.label.split('（')[0]}</span>
                            </GlassMenuRadioItem>
                          ))}
                        </GlassMenuRadioGroup>
                      </GlassMenuSubContent>
                    </GlassMenuSub>
                    <GlassMenuSeparator />
                    <GlassMenuItem
                      destructive
                      onSelect={() => {
                        setPendingDelete(item);
                      }}
                    >
                      <HugeiconsIcon icon={Delete02Icon} />
                      <span>删除</span>
                    </GlassMenuItem>
                  </GlassMenuContent>
                </GlassMenu>
              </div>
            </div>
          );
        })}
      </div>

      {/* 光学透镜分页器（GlassTabs size="sm" · 36px） */}
      {metric.pages > 1 && (
        <div
          ref={pagerRef}
          className="mt-4 flex items-center justify-center"
        >
          <GlassTabs
            aria-label="快捷方式分页"
            size="sm"
            value={String(safePage)}
            onValueChange={(next) => {
              const parsed = Number(next);
              if (Number.isFinite(parsed) && parsed >= 0 && parsed < metric.pages) {
                setPage(parsed);
              }
            }}
            options={pageOptions}
          />
        </div>
      )}

      {/* 拖拽悬浮幽灵体（Portal + 命令式 transform + data-glass-skip 防 Canvas 采样干扰） */}
      {draggingId &&
        draggedItem &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={ghostRef}
            aria-hidden="true"
            data-glass-skip=""
            style={{
              width: `${metric.cell}px`,
              transform: ghostInitialTransformRef.current,
            }}
            className="pointer-events-none fixed top-0 left-0 z-[9999] flex flex-col items-center rounded-2xl py-1 opacity-95 will-change-transform drop-shadow-[0_12px_24px_rgba(15,23,42,0.18)]"
          >
            <ShortcutIconView
              url={draggedItem.url}
              name={draggedItem.name}
              customIcon={draggedItem.customIcon}
              libraryIcon={draggedItem.libraryIcon}
              bgColor={draggedItem.bgColor}
              effectiveTheme={effectiveTheme}
              size={layout.iconSize}
              radiusPercent={layout.iconRadius}
            />
            <span
              style={{ maxWidth: `${Math.max(60, metric.cell - 8)}px` }}
              className="mt-2 w-full truncate text-center text-[12.5px] leading-[1.35] font-semibold text-neutral-900 dark:text-white"
            >
              {draggedItem.name}
            </span>
          </div>,
          document.body,
        )}

      {/* Apple HIG 删除确认 AlertDialog */}
      <GlassDialog
        alert
        open={Boolean(pendingDelete)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPendingDelete(null);
        }}
      >
        <GlassDialogContent>
          <GlassDialogTitle>
            {pendingDelete ? `删除「${pendingDelete.name}」？` : '删除快捷方式？'}
          </GlassDialogTitle>
          <GlassDialogDescription>
            删除后将从主页快捷方式中移除，该操作无法撤销。
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose>取消</GlassDialogClose>
            <GlassDialogClose variant="destructive" action={handleConfirmDelete}>
              删除
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </section>
  );
}

export default CrystalShortcutDock;
