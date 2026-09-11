import type { SearchEngine } from '../types';

export interface FlipBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface FlipStage {
  box?: FlipBox;
  front: HTMLElement;
  back: HTMLElement;
}

export interface FlipOptions {
  reducedMotion?: boolean;
  /** 翻转前构建正反两面品牌视觉；返回 null 时退化为即时切换 */
  prepare: () => FlipStage | null;
  /** 动画结束时提交目标视觉（仅用于展示目标品牌 Hero，不得覆盖搜索目标） */
  onCommit: () => void;
  onDone?: (res: { cancelled: boolean }) => void;
}

/** 完整翻转时长，与 style.css 中 flip-rotate 的时长保持一致 */
export const FLIP_DURATION_MS = 620;

/**
 * 仅品牌单轴 3D 翻转 (Brand-only 3D Flip)。
 *
 * 遵循 SPEC-1.0 UI-07：
 *  - 仅翻转 BrandHero 舞台内的图标与文字；
 *  - 搜索框、切换器、背景、快捷入口、顶部完全不参与翻转；
 *  - 绝对不克隆搜索框或输入框 DOM 节点；
 *  - 翻转临时层全部标记 aria-hidden="true"、inert 并禁用 pointer-events；
 *  - 提供 cancel() 接口，在快速连点、resize、页面隐藏时立即清理副本；
 *  - prefers-reduced-motion 直接切换，不执行 3D 变换。
 */
export class FlipTransitionController {
  private stage: HTMLElement;
  private animating = false;
  private currentCancelFn: (() => void) | null = null;

  constructor(stageElement: HTMLElement) {
    this.stage = stageElement;
  }

  isAnimating(): boolean {
    return this.animating;
  }

  cancel(): void {
    if (this.currentCancelFn) {
      const cancelFn = this.currentCancelFn;
      this.currentCancelFn = null;
      cancelFn();
    }
  }

  executeTransition(fromEngine: SearchEngine, toEngine: SearchEngine, options: FlipOptions): void {
    // 同一 Provider：无需动画，直接提交
    if (fromEngine === toEngine) {
      options.onCommit();
      options.onDone?.({ cancelled: false });
      return;
    }

    // 高频连续点击的兜底：立即取消上一次未完成的动画并清理旧副本
    if (this.currentCancelFn) {
      const cancelFn = this.currentCancelFn;
      this.currentCancelFn = null;
      cancelFn();
    }

    const isReduced = options.reducedMotion ?? (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );

    if (isReduced) {
      this.runReducedMotion(options);
      return;
    }

    const prepared = options.prepare();
    if (!prepared) {
      // 无法测量舞台时退化为即时切换，保证状态永远可达
      options.onCommit();
      options.onDone?.({ cancelled: false });
      return;
    }

    this.runFlip(prepared, options);
  }

  /** prefers-reduced-motion 降级：SPEC-1.0 规定直接切换，不做 3D */
  private runReducedMotion(options: FlipOptions): void {
    options.onCommit();
    options.onDone?.({ cancelled: false });
  }

  private runFlip(prepared: FlipStage, options: FlipOptions): void {
    this.animating = true;
    let cancelled = false;

    const overlay = document.createElement('div');
    overlay.className = 'flip-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.setAttribute('inert', '');
    overlay.style.pointerEvents = 'none';

    const card = document.createElement('div');
    card.className = 'flip-card';

    const front = prepared.front;
    front.classList.add('flip-face');
    front.setAttribute('aria-hidden', 'true');
    front.setAttribute('inert', '');
    front.style.pointerEvents = 'none';

    const back = prepared.back;
    back.classList.add('flip-face', 'flip-face-back');
    back.setAttribute('aria-hidden', 'true');
    back.setAttribute('inert', '');
    back.style.pointerEvents = 'none';

    card.appendChild(front);
    card.appendChild(back);
    overlay.appendChild(card);

    // 隐藏真实元素但保留其布局占位（绝不能 display:none）
    this.stage.classList.add('is-flipping');
    this.stage.appendChild(overlay);

    let endTimer: ReturnType<typeof setTimeout> | null = null;
    let rafId: number | null = null;

    const cleanup = () => {
      if (endTimer) clearTimeout(endTimer);
      if (rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      overlay.remove();
      this.stage.classList.remove('is-flipping');
      this.animating = false;
      this.currentCancelFn = null;
    };

    this.currentCancelFn = () => {
      cancelled = true;
      cleanup();
      options.onDone?.({ cancelled: true });
    };

    const start = () => {
      if (cancelled) return;
      overlay.classList.add('is-active');
    };
    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(start);
    } else {
      start();
    }

    endTimer = setTimeout(() => {
      if (cancelled) return;
      options.onCommit();
      cleanup();
      options.onDone?.({ cancelled: false });
    }, FLIP_DURATION_MS);
  }
}
