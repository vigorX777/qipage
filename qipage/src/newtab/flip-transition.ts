import type { SearchEngine } from '../types';

export interface FlipBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface FlipStage {
  box: FlipBox;
  front: HTMLElement;
  back: HTMLElement;
}

export interface FlipOptions {
  reducedMotion?: boolean;
  /** 全量翻转前测量舞台并构建正反两面；返回 null 时退化为即时切换（reduced-motion 路径不会调用） */
  prepare: () => FlipStage | null;
  /** 动画结束时原子提交目标 Provider（唯一修改真实 DOM 状态的时机） */
  onCommit: () => void;
  onDone?: (res: { cancelled: boolean }) => void;
}

/** 完整翻转时长，与 style.css 中 flip-rotate / flip-edge-glow 的时长保持一致 */
export const FLIP_DURATION_MS = 620;
const REDUCED_FADE_OUT_MS = 100;
const REDUCED_FADE_IN_MS = 110;

/**
 * 单轴 3D 连续翻转 (Single-axis 3D Flip)。
 *
 * 废弃了旧的“左右两块向中轴对折”的双面板 V-Fold 模型：
 *  - 整块 SearchStage（Brand Hero + Search Input）被视为一张薄玻璃屏，
 *    由 FrontFace(currentProvider) 与 BackFace(targetProvider) 两个面构成；
 *  - 只旋转父容器 .flip-card，rotateY 从 0° 连续到 180°，两面均 backface-visibility: hidden；
 *  - 不在 90° 停留，运动曲线快速跨越侧向，避免中轴竖线与抗锯齿残影；
 *  - Engine Switcher 不参与翻转（其 z-index 高于 overlay），Weather / Shortcuts 完全静止。
 *
 * 副作用隔离：overlay 以绝对定位锚定在 SearchStage 内，contain: layout paint 防止任何
 * 临时节点溢出到 viewport 左上角；动画结束后 overlay 被移除，真实 DOM 中不残留任何副本。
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

  executeTransition(fromEngine: SearchEngine, toEngine: SearchEngine, options: FlipOptions): void {
    // 同一 Provider：无需动画，直接提交
    if (fromEngine === toEngine) {
      options.onCommit();
      options.onDone?.({ cancelled: false });
      return;
    }

    // 高频连续点击的兜底：取消上一次未完成的动画
    if (this.currentCancelFn) {
      this.currentCancelFn();
      this.currentCancelFn = null;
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

  /** prefers-reduced-motion 降级：200ms 透明度 + 微位移，不执行任何 3D 变换 */
  private runReducedMotion(options: FlipOptions): void {
    this.animating = true;
    this.stage.classList.add('stage-fade-exit');

    let timer1: ReturnType<typeof setTimeout> | null = null;
    let timer2: ReturnType<typeof setTimeout> | null = null;

    timer1 = setTimeout(() => {
      options.onCommit();
      this.stage.classList.remove('stage-fade-exit');
      this.stage.classList.add('stage-fade-enter');
      timer2 = setTimeout(() => {
        this.stage.classList.remove('stage-fade-enter');
        this.animating = false;
        this.currentCancelFn = null;
        options.onDone?.({ cancelled: false });
      }, REDUCED_FADE_IN_MS);
    }, REDUCED_FADE_OUT_MS);

    this.currentCancelFn = () => {
      if (timer1) clearTimeout(timer1);
      if (timer2) clearTimeout(timer2);
      this.stage.classList.remove('stage-fade-exit', 'stage-fade-enter');
      this.animating = false;
      options.onDone?.({ cancelled: true });
    };
  }

  private runFlip(prepared: FlipStage, options: FlipOptions): void {
    this.animating = true;
    let cancelled = false;

    const overlay = document.createElement('div');
    overlay.className = 'flip-overlay';
    // 定位完全交给 CSS inset:0 —— overlay 的 offset parent 就是 SearchStage，
    // 若写入 viewport 坐标会把整个翻转面推离舞台（右下角）。
    // box 仅用于计算两面内部各 slot 相对舞台的偏移。

    const card = document.createElement('div');
    card.className = 'flip-card';

    const front = prepared.front;
    front.classList.add('flip-face');
    const back = prepared.back;
    back.classList.add('flip-face', 'flip-face-back');
    card.appendChild(front);
    card.appendChild(back);

    // Screen Edge 高光：只在接近侧向时短暂出现，替代旧的贯穿式中轴折痕
    const edge = document.createElement('div');
    edge.className = 'flip-edge';

    overlay.appendChild(card);
    overlay.appendChild(edge);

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
      // 顺序：先原子提交目标状态 → 再移除临时层 → 最后恢复真实元素
      options.onCommit();
      cleanup();
      options.onDone?.({ cancelled: false });
    }, FLIP_DURATION_MS);
  }
}
