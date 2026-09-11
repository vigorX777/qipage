import { describe, it, expect, vi, beforeEach } from 'vitest';
import { FlipTransitionController, FLIP_DURATION_MS, type FlipStage } from '../src/newtab/flip-transition';

function createMockElement(tagName = 'div'): any {
  return {
    tagName,
    className: '',
    id: '',
    innerHTML: '',
    style: {} as Record<string, any>,
    classList: {
      classes: new Set<string>(),
      add(...cs: string[]) { cs.forEach(c => this.classes.add(c)); },
      remove(...cs: string[]) { cs.forEach(c => this.classes.delete(c)); },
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

function makeStage(parent: any): FlipStage {
  return {
    box: { left: 340, top: 208, width: 760, height: 260 },
    front: createMockElement('div'),
    back: createMockElement('div')
  };
}

describe('FlipTransitionController (single-axis 3D flip)', () => {
  let stageEl: any;
  let controller: FlipTransitionController;
  let frames: Array<() => void>;

  beforeEach(() => {
    frames = [];
    (globalThis as any).document = {
      createElement: (tag: string) => createMockElement(tag),
      body: createMockElement('body')
    };
    (globalThis as any).window = { matchMedia: () => ({ matches: false }) };
    (globalThis as any).requestAnimationFrame = (cb: () => void) => { frames.push(cb); return frames.length; };
    (globalThis as any).cancelAnimationFrame = () => {};

    stageEl = createMockElement('div');
    stageEl.id = 'search-stage';
    (globalThis as any).document.body.appendChild(stageEl);
    controller = new FlipTransitionController(stageEl as unknown as HTMLElement);
  });

  it('initializes idle', () => {
    expect(controller.isAnimating()).toBe(false);
  });

  it('commits immediately when from and to are identical', () => {
    const onCommit = vi.fn();
    const onDone = vi.fn();
    controller.executeTransition('google', 'google', {
      reducedMotion: false,
      prepare: () => null,
      onCommit,
      onDone
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith({ cancelled: false });
    expect(controller.isAnimating()).toBe(false);
  });

  it('does not touch real state (onCommit) until the flip completes', () => {
    vi.useFakeTimers();
    const onCommit = vi.fn();
    const onDone = vi.fn();
    controller.executeTransition('google', 'chatgpt', {
      reducedMotion: false,
      prepare: () => makeStage(stageEl),
      onCommit,
      onDone
    });
    // 动画中：真实状态不得改变，这正是“标题 Google 但 ChatGPT 已选中”缺陷的守卫
    expect(controller.isAnimating()).toBe(true);
    expect(onCommit).not.toHaveBeenCalled();
    expect(stageEl.classList.contains('is-flipping')).toBe(true);

    vi.advanceTimersByTime(FLIP_DURATION_MS - 1);
    expect(onCommit).not.toHaveBeenCalled();

    vi.advanceTimersByTime(2);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith({ cancelled: false });
    expect(controller.isAnimating()).toBe(false);
    // 动画层与临时 class 必须被清理干净
    expect(stageEl.classList.contains('is-flipping')).toBe(false);
    expect(stageEl.children.some((c: any) => c.className === 'flip-overlay')).toBe(false);
    vi.useRealTimers();
  });

  it('mounts an isolated overlay with both faces, then removes it', () => {
    vi.useFakeTimers();
    controller.executeTransition('google', 'gemini', {
      reducedMotion: false,
      prepare: () => makeStage(stageEl),
      onCommit: () => {},
      onDone: () => {}
    });
    const overlay = stageEl.children.find((c: any) => c.className === 'flip-overlay');
    expect(overlay).toBeTruthy();
    // overlay 锚定在 SearchStage 内（不是 viewport）
    expect(overlay.parentElement).toBe(stageEl);
    expect(overlay.children.some((c: any) => c.className === 'flip-card')).toBe(true);
    expect(overlay.children.some((c: any) => c.className === 'flip-edge')).toBe(true);

    vi.advanceTimersByTime(FLIP_DURATION_MS + 1);
    expect(stageEl.children.some((c: any) => c.className === 'flip-overlay')).toBe(false);
    vi.useRealTimers();
  });

  it('falls back to an instant commit when the stage cannot be measured', () => {
    const onCommit = vi.fn();
    controller.executeTransition('google', 'grok', {
      reducedMotion: false,
      prepare: () => null,
      onCommit,
      onDone: () => {}
    });
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(controller.isAnimating()).toBe(false);
  });

  it('cancels a previous flip without committing, and cleans up its overlay', () => {
    vi.useFakeTimers();
    const onCommit1 = vi.fn();
    const onDone1 = vi.fn();
    controller.executeTransition('google', 'chatgpt', {
      reducedMotion: false,
      prepare: () => makeStage(stageEl),
      onCommit: onCommit1,
      onDone: onDone1
    });
    expect(stageEl.children.some((c: any) => c.className === 'flip-overlay')).toBe(true);

    controller.executeTransition('chatgpt', 'grok', {
      reducedMotion: false,
      prepare: () => makeStage(stageEl),
      onCommit: vi.fn(),
      onDone: vi.fn()
    });
    // 被取消的一次绝不提交
    expect(onCommit1).not.toHaveBeenCalled();
    expect(onDone1).toHaveBeenCalledWith({ cancelled: true });
    // 同时只允许存在一个 overlay
    expect(stageEl.children.filter((c: any) => c.className === 'flip-overlay')).toHaveLength(1);
    expect(controller.isAnimating()).toBe(true);
    vi.useRealTimers();
  });

  it('uses a non-3D fade fallback under reduced motion', () => {
    vi.useFakeTimers();
    const onCommit = vi.fn();
    const onDone = vi.fn();
    controller.executeTransition('google', 'chatgpt', {
      reducedMotion: true,
      prepare: () => makeStage(stageEl),
      onCommit,
      onDone
    });
    expect(controller.isAnimating()).toBe(true);
    expect(stageEl.classList.contains('stage-fade-exit')).toBe(true);
    // 降级路径不得创建任何 3D 翻转层
    expect(stageEl.children.some((c: any) => c.className === 'flip-overlay')).toBe(false);

    vi.advanceTimersByTime(120);
    expect(onCommit).toHaveBeenCalled();
    vi.advanceTimersByTime(150);
    expect(onDone).toHaveBeenCalledWith({ cancelled: false });
    expect(stageEl.classList.contains('stage-fade-exit')).toBe(false);
    expect(stageEl.classList.contains('stage-fade-enter')).toBe(false);
    vi.useRealTimers();
  });
});
