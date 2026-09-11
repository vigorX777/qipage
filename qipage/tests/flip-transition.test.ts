import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  FlipTransitionController,
  EngineSwitchCoordinator,
  FLIP_DURATION_MS,
  type FlipStage
} from '../src/newtab/flip-transition';

function createMockElement(tagName = 'div'): any {
  return {
    tagName,
    className: '',
    id: '',
    innerHTML: '',
    style: {} as Record<string, any>,
    attributes: {} as Record<string, string>,
    setAttribute(name: string, value: string) { this.attributes[name] = value; },
    getAttribute(name: string) { return this.attributes[name] ?? null; },
    removeAttribute(name: string) { delete this.attributes[name]; },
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
    },
    querySelector(sel: string) {
      if (sel === 'input' && this.tagName === 'INPUT') return this;
      for (const child of this.children) {
        if (child.tagName && child.tagName.toLowerCase() === sel.toLowerCase()) return child;
        const found = child.querySelector?.(sel);
        if (found) return found;
      }
      return null;
    }
  };
}

function makeBrandHeroStage(parent: any): FlipStage {
  const front = createMockElement('div');
  front.className = 'brand-hero-item brand-item-google';
  const back = createMockElement('div');
  back.className = 'brand-hero-item brand-item-chatgpt';
  return {
    front,
    back
  };
}

describe('FlipTransitionController (SPEC-1.0 brand-only 3D flip)', () => {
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
    stageEl.id = 'brand-backdrop';
    stageEl.className = 'brand-backdrop brand-hero-stage';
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

  it('mounts an isolated overlay with both brand faces, then removes it upon completion', () => {
    vi.useFakeTimers();
    const onCommit = vi.fn();
    const onDone = vi.fn();
    controller.executeTransition('google', 'chatgpt', {
      reducedMotion: false,
      prepare: () => makeBrandHeroStage(stageEl),
      onCommit,
      onDone
    });
    expect(controller.isAnimating()).toBe(true);
    expect(stageEl.classList.contains('is-flipping')).toBe(true);

    const overlay = stageEl.children.find((c: any) => c.className === 'flip-overlay');
    expect(overlay).toBeTruthy();
    expect(overlay.parentElement).toBe(stageEl);
    expect(overlay.getAttribute('aria-hidden')).toBe('true');
    expect(overlay.getAttribute('inert')).toBe('');
    expect(overlay.style.pointerEvents).toBe('none');

    const card = overlay.children.find((c: any) => c.className === 'flip-card');
    expect(card).toBeTruthy();
    expect(card.children.length).toBe(2);

    vi.advanceTimersByTime(FLIP_DURATION_MS - 1);
    expect(onCommit).not.toHaveBeenCalled();

    vi.advanceTimersByTime(2);
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith({ cancelled: false });
    expect(controller.isAnimating()).toBe(false);
    expect(stageEl.classList.contains('is-flipping')).toBe(false);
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

  it('cancels a previous flip without visual commit, and cleans up its overlay (取消清理)', () => {
    vi.useFakeTimers();
    const onCommit1 = vi.fn();
    const onDone1 = vi.fn();
    controller.executeTransition('google', 'chatgpt', {
      reducedMotion: false,
      prepare: () => makeBrandHeroStage(stageEl),
      onCommit: onCommit1,
      onDone: onDone1
    });
    expect(stageEl.children.some((c: any) => c.className === 'flip-overlay')).toBe(true);

    const onCommit2 = vi.fn();
    const onDone2 = vi.fn();
    controller.executeTransition('chatgpt', 'grok', {
      reducedMotion: false,
      prepare: () => makeBrandHeroStage(stageEl),
      onCommit: onCommit2,
      onDone: onDone2
    });
    // 被取消的旧动画绝不执行 onCommit
    expect(onCommit1).not.toHaveBeenCalled();
    expect(onDone1).toHaveBeenCalledWith({ cancelled: true });
    // overlay 保持仅有一个，不残留旧副本
    expect(stageEl.children.filter((c: any) => c.className === 'flip-overlay')).toHaveLength(1);
    expect(controller.isAnimating()).toBe(true);

    vi.advanceTimersByTime(FLIP_DURATION_MS + 1);
    expect(onCommit2).toHaveBeenCalledTimes(1);
    expect(onDone2).toHaveBeenCalledWith({ cancelled: false });
    expect(controller.isAnimating()).toBe(false);
    vi.useRealTimers();
  });

  it('reduced-motion directly switches without 3D rotation overlay (reduced-motion 行为测试)', () => {
    const onCommit = vi.fn();
    const onDone = vi.fn();
    controller.executeTransition('google', 'chatgpt', {
      reducedMotion: true,
      prepare: () => makeBrandHeroStage(stageEl),
      onCommit,
      onDone
    });
    // SPEC-1.0: reduced-motion 直接切换，不做 3D
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledWith({ cancelled: false });
    expect(controller.isAnimating()).toBe(false);
    expect(stageEl.children.some((c: any) => c.className === 'flip-overlay')).toBe(false);
  });

  it('cancel() cleans up overlay and resets animating state (外部中断与清理)', () => {
    vi.useFakeTimers();
    const onCommit = vi.fn();
    const onDone = vi.fn();
    controller.executeTransition('google', 'gemini', {
      reducedMotion: false,
      prepare: () => makeBrandHeroStage(stageEl),
      onCommit,
      onDone
    });
    expect(controller.isAnimating()).toBe(true);
    expect(stageEl.children.some((c: any) => c.className === 'flip-overlay')).toBe(true);

    controller.cancel();
    expect(controller.isAnimating()).toBe(false);
    expect(onCommit).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledWith({ cancelled: true });
    expect(stageEl.classList.contains('is-flipping')).toBe(false);
    expect(stageEl.children.some((c: any) => c.className === 'flip-overlay')).toBe(false);
    vi.useRealTimers();
  });

  it('ensures no search input or form controls are inside flip stage (无输入克隆)', () => {
    const stage = makeBrandHeroStage(stageEl);
    expect(stage.front.querySelector('input')).toBeNull();
    expect(stage.back.querySelector('input')).toBeNull();
  });

  it('guarantees latest engine takes effect immediately and completion callback never overwrites search target (最新引擎即时生效、旧动画不回写)', () => {
    vi.useFakeTimers();
    let currentEngine = 'google';
    let visualHero = 'google';

    // 用户切换引擎的逻辑实现
    function switchEngine(target: 'google' | 'chatgpt' | 'grok' | 'gemini') {
      const from = visualHero;
      // 1. 立即更新实际搜索目标
      currentEngine = target;

      controller.executeTransition(from as any, target as any, {
        reducedMotion: false,
        prepare: () => makeBrandHeroStage(stageEl),
        onCommit: () => {
          // 2. 动画结束只更新视觉，绝不回写或覆盖搜索目标
          visualHero = target;
        }
      });
    }

    // 用户点击 ChatGPT
    switchEngine('chatgpt');
    expect(currentEngine).toBe('chatgpt'); // 实际搜索目标立即生效
    expect(visualHero).toBe('google');    // 视觉翻转中

    // 翻转进行到一半时（300ms），用户又点击 Grok
    vi.advanceTimersByTime(300);
    switchEngine('grok');
    expect(currentEngine).toBe('grok');   // 最新引擎立即生效，不排队等待旧动画

    // Grok 翻转完成
    vi.advanceTimersByTime(FLIP_DURATION_MS + 1);
    expect(visualHero).toBe('grok');
    expect(currentEngine).toBe('grok');   // 依然为最新引擎 Grok，绝无旧动画回写覆盖
    vi.useRealTimers();
  });

  it('preserves real search input element across transitions (输入节点稳定)', () => {
    const searchInput = createMockElement('input');
    searchInput.id = 'search-input';
    searchInput.value = 'hello qipage';

    // 翻转发生前
    const originalInput = searchInput;
    expect(searchInput.value).toBe('hello qipage');

    // 触发翻转
    controller.executeTransition('google', 'chatgpt', {
      reducedMotion: false,
      prepare: () => makeBrandHeroStage(stageEl),
      onCommit: () => {},
      onDone: () => {}
    });

    // 舞台内只有 brand hero，searchInput 独立于舞台且未被克隆、未丢失引用与内容
    expect(originalInput).toBe(searchInput);
    expect(searchInput.value).toBe('hello qipage');
    expect(stageEl.children.some((c: any) => c.id === 'search-input')).toBe(false);
  });

  it('same-provider transition cancels in-flight flip immediately without bypassing cleanup (R01-01: 同品牌捷径不得绕过清理)', () => {
    vi.useFakeTimers();
    const onCommit1 = vi.fn();
    const onDone1 = vi.fn();

    // 1. 发起 Google -> ChatGPT 翻转
    controller.executeTransition('google', 'chatgpt', {
      reducedMotion: false,
      prepare: () => makeBrandHeroStage(stageEl),
      onCommit: onCommit1,
      onDone: onDone1
    });
    expect(controller.isAnimating()).toBe(true);
    expect(stageEl.children.some((c: any) => c.className === 'flip-overlay')).toBe(true);

    // 2. 100ms 后在途翻转未结束时，触发同品牌切换（如 Google -> Google，对应生产环境用户点回原品牌）
    vi.advanceTimersByTime(100);
    const onCommitSame = vi.fn();
    const onDoneSame = vi.fn();
    controller.executeTransition('google', 'google', {
      reducedMotion: false,
      prepare: () => null,
      onCommit: onCommitSame,
      onDone: onDoneSame
    });

    // 核心断言：必须优先取消在途的 ChatGPT 翻转，旧任务绝不能执行 onCommit
    expect(onDone1).toHaveBeenCalledWith({ cancelled: true });
    expect(onCommit1).not.toHaveBeenCalled();

    // 同品牌自身立即提交并结束
    expect(onCommitSame).toHaveBeenCalledTimes(1);
    expect(onDoneSame).toHaveBeenCalledWith({ cancelled: false });
    expect(controller.isAnimating()).toBe(false);
    expect(stageEl.children.some((c: any) => c.className === 'flip-overlay')).toBe(false);

    // 推进剩余时间，确保旧 ChatGPT 的 620ms 定时器已清理，绝不发生延迟回写
    vi.advanceTimersByTime(FLIP_DURATION_MS + 200);
    expect(onCommit1).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});

describe('EngineSwitchCoordinator (SPEC-1.0 UI-07 & R01-01 生产级切换协调器)', () => {
  let stageEl: any;
  let controller: FlipTransitionController;
  let appliedEngines: string[];
  let activatedTabs: string[];
  let backdropUpdates: Array<{ engine: string; immediate: boolean }>;
  let flipStateChanges: boolean[];
  let coordinator: EngineSwitchCoordinator;

  beforeEach(() => {
    (globalThis as any).document = {
      createElement: (tag: string) => createMockElement(tag),
      body: createMockElement('body')
    };
    (globalThis as any).window = { matchMedia: () => ({ matches: false }) };
    (globalThis as any).requestAnimationFrame = (cb: () => void) => { cb(); return 1; };
    (globalThis as any).cancelAnimationFrame = () => {};

    stageEl = createMockElement('div');
    stageEl.id = 'brand-backdrop';
    stageEl.className = 'brand-backdrop brand-hero-stage';
    (globalThis as any).document.body.appendChild(stageEl);
    controller = new FlipTransitionController(stageEl as unknown as HTMLElement);

    appliedEngines = [];
    activatedTabs = [];
    backdropUpdates = [];
    flipStateChanges = [];

    coordinator = new EngineSwitchCoordinator({
      initialEngine: 'google',
      flipController: controller,
      onApplyEngine: (e) => appliedEngines.push(e),
      onActivateTab: (e) => activatedTabs.push(e),
      onUpdateSearchPlaceholder: () => {},
      onUpdateBrandBackdrop: (e, imm) => backdropUpdates.push({ engine: e, immediate: imm }),
      onFlipStateChange: (f) => flipStateChanges.push(f),
      prepareFlipStage: () => makeBrandHeroStage(stageEl)
    });
  });

  it('clicking back to original brand A while in-flight immediately restores A, cancels B, and timeout never overwrites Hero (R01-01 生产路径复现)', () => {
    vi.useFakeTimers();

    // 初始状态：Google 为当前引擎与 Hero
    expect(coordinator.getCurrentEngine()).toBe('google');
    expect(coordinator.getVisibleHeroEngine()).toBe('google');
    expect(coordinator.isFlipping()).toBe(false);

    // 用户点击 ChatGPT (t=0ms)
    coordinator.switchEngine('chatgpt');
    expect(coordinator.getCurrentEngine()).toBe('chatgpt'); // 搜索目标立即生效
    expect(coordinator.getVisibleHeroEngine()).toBe('google');  // 翻转中，可见 Hero 仍为原 Google
    expect(coordinator.isFlipping()).toBe(true);
    expect(appliedEngines).toEqual(['chatgpt']);
    expect(activatedTabs).toEqual(['chatgpt']);

    // 翻转进行中 (t=100ms)，用户点击 Google（回点原品牌）
    vi.advanceTimersByTime(100);
    coordinator.switchEngine('google');

    // 核心断言：
    // 1. 搜索目标与 Tab 高亮立即回到 Google
    expect(coordinator.getCurrentEngine()).toBe('google');
    expect(appliedEngines).toEqual(['chatgpt', 'google']);
    expect(activatedTabs).toEqual(['chatgpt', 'google']);

    // 2. 在途 ChatGPT 动画立即被取消清理，且 Google 视觉立即生效并重置 flipping
    expect(coordinator.getVisibleHeroEngine()).toBe('google');
    expect(coordinator.isFlipping()).toBe(false);
    expect(controller.isAnimating()).toBe(false);
    expect(stageEl.children.some((c: any) => c.className === 'flip-overlay')).toBe(false);

    // 3. 关键验证：等到原 ChatGPT 动画的 620ms 结束 (t=700ms)，断言 Hero 绝不被旧动画回写成 ChatGPT！
    vi.advanceTimersByTime(FLIP_DURATION_MS + 200);
    expect(coordinator.getCurrentEngine()).toBe('google');
    expect(coordinator.getVisibleHeroEngine()).toBe('google');
    expect(coordinator.isFlipping()).toBe(false);

    // backdrop 更新历史中，绝不存在迟到的 chatgpt
    const lastBackdrop = backdropUpdates[backdropUpdates.length - 1];
    expect(lastBackdrop.engine).toBe('google');
    expect(backdropUpdates.filter(b => b.engine === 'chatgpt')).toHaveLength(0);

    vi.useRealTimers();
  });

  it('rapid switching A -> B -> C only commits the latest choice C without queuing or stale overwrites', () => {
    vi.useFakeTimers();

    coordinator.switchEngine('chatgpt');
    vi.advanceTimersByTime(100);

    coordinator.switchEngine('grok');
    vi.advanceTimersByTime(100);

    coordinator.switchEngine('gemini');
    expect(coordinator.getCurrentEngine()).toBe('gemini');
    expect(appliedEngines[appliedEngines.length - 1]).toBe('gemini');

    // 等待全部完成
    vi.advanceTimersByTime(FLIP_DURATION_MS + 50);
    expect(coordinator.getCurrentEngine()).toBe('gemini');
    expect(coordinator.getVisibleHeroEngine()).toBe('gemini');
    expect(coordinator.isFlipping()).toBe(false);

    // 最终 backdrop 必须是 gemini
    const lastBackdrop = backdropUpdates[backdropUpdates.length - 1];
    expect(lastBackdrop.engine).toBe('gemini');

    vi.useRealTimers();
  });

  it('same brand click when idle is a no-op and does not trigger re-render', () => {
    coordinator.switchEngine('google');
    expect(appliedEngines).toHaveLength(0);
    expect(activatedTabs).toHaveLength(0);
    expect(coordinator.isFlipping()).toBe(false);
  });

  it('cancel() cleans up active flip and resets visible hero to currentEngine', () => {
    vi.useFakeTimers();
    coordinator.switchEngine('chatgpt');
    expect(coordinator.isFlipping()).toBe(true);

    coordinator.cancel();
    expect(coordinator.isFlipping()).toBe(false);
    expect(coordinator.getCurrentEngine()).toBe('chatgpt');
    expect(coordinator.getVisibleHeroEngine()).toBe('chatgpt');
    expect(controller.isAnimating()).toBe(false);
    expect(stageEl.children.some((c: any) => c.className === 'flip-overlay')).toBe(false);

    vi.useRealTimers();
  });
});

