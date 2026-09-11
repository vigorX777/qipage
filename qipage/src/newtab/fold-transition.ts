import type { SearchEngine } from '../types';

export interface TransitionOptions {
  reducedMotion?: boolean;
  onSwap: () => void;
  onDone?: (res: { cancelled: boolean }) => void;
}

/**
 * 类 iPhone Duo 3D 中轴双面板折叠动画控制器 (Signature Fold Transition)
 * 作用范围严格限定在 SearchStage 内部 (~850px × 280px)
 */
export class FoldTransitionController {
  private stage: HTMLElement;
  private animating = false;
  private currentCancelFn: (() => void) | null = null;

  constructor(stageElement: HTMLElement) {
    this.stage = stageElement;
  }

  isAnimating(): boolean {
    return this.animating;
  }

  executeTransition(fromEngine: SearchEngine, toEngine: SearchEngine, options: TransitionOptions): void {
    if (fromEngine === toEngine) {
      options.onSwap();
      options.onDone?.({ cancelled: false });
      return;
    }

    // 高频连续点击防抖：取消上一次尚未完成的动画
    if (this.currentCancelFn) {
      this.currentCancelFn();
      this.currentCancelFn = null;
    }

    const isReduced = options.reducedMotion ?? (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );

    // 降级支持：prefers-reduced-motion 下采用 200ms 平滑透明度与微位移
    if (isReduced) {
      this.animating = true;
      this.stage.classList.add('stage-fade-exit');

      let timer1: ReturnType<typeof setTimeout> | null = null;
      let timer2: ReturnType<typeof setTimeout> | null = null;

      timer1 = setTimeout(() => {
        options.onSwap();
        this.stage.classList.remove('stage-fade-exit');
        this.stage.classList.add('stage-fade-enter');

        timer2 = setTimeout(() => {
          this.stage.classList.remove('stage-fade-enter');
          this.animating = false;
          this.currentCancelFn = null;
          options.onDone?.({ cancelled: false });
        }, 120);
      }, 100);

      this.currentCancelFn = () => {
        if (timer1) clearTimeout(timer1);
        if (timer2) clearTimeout(timer2);
        this.stage.classList.remove('stage-fade-exit', 'stage-fade-enter');
        this.animating = false;
        options.onDone?.({ cancelled: true });
      };
      return;
    }

    // 完整 3D 双面板折叠
    this.animating = true;
    let cancelled = false;

    const overlay = document.createElement('div');
    overlay.className = 'fold-scene-overlay';

    const leftPanel = document.createElement('div');
    leftPanel.className = 'fold-panel fold-panel-left';
    const leftContent = document.createElement('div');
    leftContent.className = 'fold-panel-content';
    leftContent.innerHTML = this.stage.innerHTML;
    leftPanel.appendChild(leftContent);

    const rightPanel = document.createElement('div');
    rightPanel.className = 'fold-panel fold-panel-right';
    const rightContent = document.createElement('div');
    rightContent.className = 'fold-panel-content';
    rightContent.innerHTML = this.stage.innerHTML;
    rightPanel.appendChild(rightContent);

    const hingeShadow = document.createElement('div');
    hingeShadow.className = 'fold-hinge-shadow';

    const specularLine = document.createElement('div');
    specularLine.className = 'fold-specular-line';

    overlay.appendChild(leftPanel);
    overlay.appendChild(rightPanel);
    overlay.appendChild(hingeShadow);
    overlay.appendChild(specularLine);

    this.stage.style.visibility = 'hidden';
    if (this.stage.parentElement) {
      this.stage.parentElement.appendChild(overlay);
    } else {
      document.body.appendChild(overlay);
    }

    let swapTimer: ReturnType<typeof setTimeout> | null = null;
    let endTimer: ReturnType<typeof setTimeout> | null = null;

    this.currentCancelFn = () => {
      cancelled = true;
      if (swapTimer) clearTimeout(swapTimer);
      if (endTimer) clearTimeout(endTimer);
      overlay.remove();
      this.stage.style.visibility = '';
      this.animating = false;
      options.onDone?.({ cancelled: true });
    };

    // Phase 1: 0~280ms 向内折叠至 86deg
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        if (!cancelled) overlay.classList.add('folding');
      });
    } else {
      overlay.classList.add('folding');
    }

    // Midpoint Swap: 280ms 视角死角 (86~88°) 内容置换
    swapTimer = setTimeout(() => {
      if (cancelled) return;
      options.onSwap();

      // 将左右面板内容同步更新为新引擎视图
      leftContent.innerHTML = this.stage.innerHTML;
      rightContent.innerHTML = this.stage.innerHTML;

      overlay.classList.remove('folding');
      overlay.classList.add('unfolding');

      // Phase 2: 330~620ms 展开至 0deg 结束
      endTimer = setTimeout(() => {
        if (cancelled) return;
        overlay.remove();
        this.stage.style.visibility = '';
        this.animating = false;
        this.currentCancelFn = null;
        options.onDone?.({ cancelled: false });
      }, 330);
    }, 280);
  }
}
