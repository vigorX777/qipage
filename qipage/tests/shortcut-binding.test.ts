import { describe, it, expect } from 'vitest';
import {
  createShortcutMatcher,
  formatBinding,
  parseShortcut,
  stepFromEvent,
  TWO_STEP_MAX_MS,
  type ShortcutStep
} from '../src/newtab/shortcut-binding';

const key = (k: string, mods: Partial<ShortcutStep> = {}) => ({
  key: k,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...mods
});

describe('parseShortcut', () => {
  it('默认值 Tab + Tab 解析为两次裸 Tab', () => {
    expect(parseShortcut('Tab + Tab')).toEqual([
      { ctrl: false, alt: false, shift: false, meta: false, key: 'tab' },
      { ctrl: false, alt: false, shift: false, meta: false, key: 'tab' }
    ]);
  });

  it('解析单步组合键与功能键', () => {
    expect(parseShortcut('Alt + Enter')).toEqual([
      { ctrl: false, alt: true, shift: false, meta: false, key: 'enter' }
    ]);
    expect(parseShortcut('Ctrl + Shift + K')).toEqual([
      { ctrl: true, alt: false, shift: true, meta: false, key: 'k' }
    ]);
    expect(parseShortcut('F6')).toEqual([
      { ctrl: false, alt: false, shift: false, meta: false, key: 'f6' }
    ]);
  });

  it('解析含修饰键的两步序列与裸键序列', () => {
    expect(parseShortcut('G + K')).toEqual([
      { ctrl: false, alt: false, shift: false, meta: false, key: 'g' },
      { ctrl: false, alt: false, shift: false, meta: false, key: 'k' }
    ]);
    expect(parseShortcut('Alt + K, Tab')).toEqual([
      { ctrl: false, alt: true, shift: false, meta: false, key: 'k' },
      { ctrl: false, alt: false, shift: false, meta: false, key: 'tab' }
    ]);
  });

  it('空值与裸字母单键视为禁用', () => {
    expect(parseShortcut('')).toBeNull();
    expect(parseShortcut('   ')).toBeNull();
    expect(parseShortcut('K')).toBeNull();
    expect(parseShortcut(null)).toBeNull();
  });
});

describe('formatBinding', () => {
  it('序列化为可再次解析的文本', () => {
    expect(formatBinding(parseShortcut('Tab + Tab')!)).toBe('Tab + Tab');
    expect(formatBinding(parseShortcut('Alt + Enter')!)).toBe('Alt + Enter');
    expect(formatBinding(parseShortcut('Ctrl + Shift + K')!)).toBe('Ctrl + Shift + K');
    expect(formatBinding(parseShortcut('Alt + K, Tab')!)).toBe('Alt + K, Tab');
  });

  it('往返解析保持稳定', () => {
    for (const value of ['Tab + Tab', 'Alt + M', 'Alt + Enter', 'F6', 'G + K', 'Alt + K, Tab']) {
      expect(formatBinding(parseShortcut(value)!)).toBe(value);
    }
  });
});

describe('createShortcutMatcher', () => {
  it('两步裸键在 450ms 内触发，且第一步不拦截 Tab 导航', () => {
    const matcher = createShortcutMatcher(parseShortcut('Tab + Tab'));
    const first = matcher.handle(key('Tab'), 1000);
    expect(first).toEqual({ state: 'pending', consume: false });
    const second = matcher.handle(key('Tab'), 1000 + TWO_STEP_MAX_MS);
    expect(second).toEqual({ state: 'trigger', consume: true });
  });

  it('超过 450ms 的第二次按键不触发，而是重新开始序列', () => {
    const matcher = createShortcutMatcher(parseShortcut('Tab + Tab'));
    matcher.handle(key('Tab'), 1000);
    const late = matcher.handle(key('Tab'), 1001 + TWO_STEP_MAX_MS);
    expect(late.state).toBe('pending');
  });

  it('忽略长按重复事件，重复不推进也不打断序列', () => {
    const matcher = createShortcutMatcher(parseShortcut('Tab + Tab'));
    matcher.handle(key('Tab'), 1000);
    expect(matcher.handle(key('Tab', { repeat: true }), 1010).state).toBe('none');
    expect(matcher.handle(key('Tab'), 1020)).toEqual({ state: 'trigger', consume: true });
  });

  it('单步组合键立即触发并拦截默认行为', () => {
    const matcher = createShortcutMatcher(parseShortcut('Alt + M'));
    expect(matcher.handle(key('m', { altKey: true }), 1000)).toEqual({ state: 'trigger', consume: true });
    expect(matcher.handle(key('m'), 1000).state).toBe('none');
  });

  it('禁用的绑定永不触发', () => {
    const matcher = createShortcutMatcher(parseShortcut(''));
    expect(matcher.handle(key('Tab'), 1000).state).toBe('none');
  });
});

describe('stepFromEvent', () => {
  it('规范化空格并忽略纯修饰键', () => {
    expect(stepFromEvent(key(' '))).toEqual({ ctrl: false, alt: false, shift: false, meta: false, key: 'space' });
    expect(stepFromEvent(key('Alt', { altKey: true }))).toBeNull();
  });
});
