import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FoldTransitionController } from '../src/newtab/fold-transition';

function createMockElement(tagName = 'div'): any {
  return {
    tagName,
    className: '',
    id: '',
    innerHTML: '',
    style: {} as Record<string, string>,
    classList: {
      classes: new Set<string>(),
      add(c: string) { this.classes.add(c); },
      remove(c: string) { this.classes.delete(c); },
      contains(c: string) { return this.classes.has(c); },
      toggle(c: string, force?: boolean) {
        if (force === undefined) {
          if (this.classes.has(c)) this.classes.delete(c);
          else this.classes.add(c);
        } else if (force) {
          this.classes.add(c);
        } else {
          this.classes.delete(c);
        }
      }
    },
    parentElement: null as any,
    children: [] as any[],
    appendChild(child: any) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    },
    remove() {
      if (this.parentElement) {
        const idx = this.parentElement.children.indexOf(this);
        if (idx !== -1) this.parentElement.children.splice(idx, 1);
      }
    }
  };
}

describe('FoldTransitionController', () => {
  let stageEl: any;
  let parentEl: any;
  let controller: FoldTransitionController;

  beforeEach(() => {
    (globalThis as any).document = {
      createElement: (tag: string) => createMockElement(tag),
      body: createMockElement('body')
    };
    (globalThis as any).window = {
      matchMedia: () => ({ matches: false })
    };
    (globalThis as any).requestAnimationFrame = (cb: () => void) => { cb(); return 1; };

    parentEl = createMockElement('section');
    stageEl = createMockElement('div');
    stageEl.id = 'search-stage';
    parentEl.appendChild(stageEl);

    controller = new FoldTransitionController(stageEl as unknown as HTMLElement);
  });

  it('should initialize correctly with search-stage element', () => {
    expect(controller).toBeDefined();
    expect(controller.isAnimating()).toBe(false);
  });

  it('should support instant swap when fromEngine equals toEngine', () => {
    const onSwap = vi.fn();
    const onDone = vi.fn();
    controller.executeTransition('google', 'google', {
      reducedMotion: false,
      onSwap,
      onDone
    });
    expect(onSwap).toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledWith({ cancelled: false });
    expect(controller.isAnimating()).toBe(false);
  });

  it('should fallback to clean fade when reducedMotion is true', () => {
    vi.useFakeTimers();
    const onSwap = vi.fn();
    const onDone = vi.fn();
    controller.executeTransition('google', 'chatgpt', {
      reducedMotion: true,
      onSwap,
      onDone
    });
    expect(controller.isAnimating()).toBe(true);
    vi.advanceTimersByTime(120);
    expect(onSwap).toHaveBeenCalled();
    vi.advanceTimersByTime(150);
    expect(onDone).toHaveBeenCalledWith({ cancelled: false });
    expect(controller.isAnimating()).toBe(false);
    vi.useRealTimers();
  });

  it('should cancel previous animation when rapid-clicked', () => {
    vi.useFakeTimers();
    const onSwap1 = vi.fn();
    const onDone1 = vi.fn();
    const onSwap2 = vi.fn();
    const onDone2 = vi.fn();

    controller.executeTransition('google', 'chatgpt', {
      reducedMotion: false,
      onSwap: onSwap1,
      onDone: onDone1
    });
    expect(controller.isAnimating()).toBe(true);

    // Rapid switch to Grok
    controller.executeTransition('chatgpt', 'grok', {
      reducedMotion: false,
      onSwap: onSwap2,
      onDone: onDone2
    });
    expect(onDone1).toHaveBeenCalledWith({ cancelled: true });
    expect(controller.isAnimating()).toBe(true);
    vi.useRealTimers();
  });

  it('completes 3D fold sequence and unmounts overlay', () => {
    vi.useFakeTimers();
    const onSwap = vi.fn();
    const onDone = vi.fn();

    controller.executeTransition('google', 'chatgpt', {
      reducedMotion: false,
      onSwap,
      onDone
    });
    expect(controller.isAnimating()).toBe(true);
    expect(stageEl.style.visibility).toBe('hidden');

    // 280ms: midpoint swap
    vi.advanceTimersByTime(290);
    expect(onSwap).toHaveBeenCalled();

    // 620ms: end of animation
    vi.advanceTimersByTime(350);
    expect(stageEl.style.visibility).toBe('');
    expect(controller.isAnimating()).toBe(false);
    expect(onDone).toHaveBeenCalledWith({ cancelled: false });
    vi.useRealTimers();
  });
});
