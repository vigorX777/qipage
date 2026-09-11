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
    // 高频连续点击/快速回点的兜底：必须优先取消在途动画并清理旧副本 (SPEC-1.0 UI-07, R01-01)
    if (this.currentCancelFn) {
      const cancelFn = this.currentCancelFn;
      this.currentCancelFn = null;
      cancelFn();
    }

    // 同一 Provider：在途动画已在上步被取消清理，无需新 3D 动画，直接提交目标状态
    if (fromEngine === toEngine) {
      options.onCommit();
      options.onDone?.({ cancelled: false });
      return;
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

export interface EngineSwitchCoordinatorOptions {
  initialEngine?: SearchEngine;
  flipController?: FlipTransitionController | null;
  onApplyEngine: (engine: SearchEngine) => void;
  onActivateTab: (engine: SearchEngine) => void;
  onUpdateSearchPlaceholder: () => void;
  onUpdateBrandBackdrop: (engine: SearchEngine, immediate: boolean) => void;
  onFlipStateChange?: (flipping: boolean) => void;
  prepareFlipStage?: (from: SearchEngine, to: SearchEngine) => FlipStage | null;
  isReducedMotion?: () => boolean;
}

/**
 * 协调搜索引擎切换、Tab状态、搜索目标与品牌翻转动画的生产控制器。
 * 严格遵循 SPEC-1.0 UI-07 及 R01-01 规范：
 * 1. 选择时立即更新实际搜索目标与Tab高亮；
 * 2. 动画只控制视觉，完成回调绝不回写/覆盖搜索目标；
 * 3. 快速切换/回点原品牌立即取消在途动画并清理旧副本，最后选择永远生效；
 * 4. 同品牌捷径（A->B 动画中回点 A）优先取消在途旧动画，绝不让过期动画回写 Hero。
 */
export class EngineSwitchCoordinator {
  private currentEngine: SearchEngine;
  private visibleHeroEngine: SearchEngine;
  private flipping = false;
  private options: EngineSwitchCoordinatorOptions;

  constructor(options: EngineSwitchCoordinatorOptions) {
    this.options = options;
    this.currentEngine = options.initialEngine ?? 'google';
    this.visibleHeroEngine = this.currentEngine;
  }

  getCurrentEngine(): SearchEngine {
    return this.currentEngine;
  }

  getVisibleHeroEngine(): SearchEngine {
    return this.visibleHeroEngine;
  }

  isFlipping(): boolean {
    return this.flipping;
  }

  cancel(): void {
    if (this.flipping && this.options.flipController) {
      this.options.flipController.cancel();
      this.options.onUpdateBrandBackdrop(this.currentEngine, true);
      this.visibleHeroEngine = this.currentEngine;
      this.flipping = false;
      this.options.onFlipStateChange?.(false);
    }
  }

  switchEngine(target: SearchEngine): void {
    if (!target || (target === this.currentEngine && !this.flipping)) return;

    const fromEngine = this.visibleHeroEngine;

    // 1. 立即更新实际搜索目标、选中项、占位符、搜索品牌色 (SPEC-1.0 UI-07 #1)
    this.currentEngine = target;
    this.options.onApplyEngine(target);
    this.options.onActivateTab(target);
    this.options.onUpdateSearchPlaceholder();

    const isReduced = this.options.isReducedMotion
      ? this.options.isReducedMotion()
      : (
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      );

    if (isReduced || !this.options.flipController) {
      if (this.options.flipController) this.options.flipController.cancel();
      this.options.onUpdateBrandBackdrop(target, true);
      this.visibleHeroEngine = target;
      this.flipping = false;
      this.options.onFlipStateChange?.(false);
      return;
    }

    // 2. 动画只控制视觉；快速切换最后选择生效，取消旧任务并清理副本 (UI-07 #2, #4, R01-01)
    this.flipping = true;
    this.options.onFlipStateChange?.(true);

    this.options.flipController.executeTransition(fromEngine, target, {
      prepare: () => (this.options.prepareFlipStage ? this.options.prepareFlipStage(fromEngine, target) : null),
      onCommit: () => {
        // 完成回调只更新视觉，绝不回写/覆盖搜索目标 (UI-07 #2)
        this.options.onUpdateBrandBackdrop(target, true);
        this.visibleHeroEngine = target;
      },
      onDone: (res) => {
        if (!res.cancelled) {
          this.flipping = false;
          this.options.onFlipStateChange?.(false);
        }
      }
    });
  }
}

