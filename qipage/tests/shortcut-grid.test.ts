import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createShortcutGrid } from '../src/newtab/shortcut-grid';
import type { ShortcutItem } from '../src/types';
import type { ShortcutLayout } from '../src/utils/layout';

function createMockElement(tagName = 'div'): any {
  return {
    tagName: tagName.toUpperCase(),
    className: '',
    id: '',
    innerHTML: '',
    textContent: '',
    dataset: {} as Record<string, string>,
    style: {
      properties: {} as Record<string, string>,
      setProperty(name: string, val: string) { this.properties[name] = val; },
      getPropertyValue(name: string) { return this.properties[name] ?? ''; }
    },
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
    append(...items: any[]) {
      for (const item of items) {
        if (typeof item === 'string') continue;
        item.parentElement = this;
        this.children.push(item);
      }
    },
    appendChild(child: any) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    },
    replaceChildren(...items: any[]) {
      for (const c of this.children) {
        if (c.parentElement === this) c.parentElement = null;
      }
      this.children = [];
      this.append(...items);
    },
    remove() {
      if (this.parentElement) {
        const idx = this.parentElement.children.indexOf(this);
        if (idx !== -1) this.parentElement.children.splice(idx, 1);
      }
    },
    addEventListener() {},
    hasPointerCapture() { return false; },
    releasePointerCapture() {},
    querySelectorAll(sel: string) {
      const results: any[] = [];
      const match = (el: any) => {
        if (sel === '.insert-before' && el.classList.contains('insert-before')) results.push(el);
        if (sel === '.insert-after' && el.classList.contains('insert-after')) results.push(el);
        if (sel === '.dragging' && el.classList.contains('dragging')) results.push(el);
        if (sel === '[data-id]' && el.dataset.id) results.push(el);
        for (const child of el.children) match(child);
      };
      match(this);
      return results;
    },
    querySelector(sel: string) {
      if (sel.startsWith('[data-id="')) {
        const id = sel.slice(10, -2);
        const find = (el: any): any => {
          if (el.dataset.id === id) return el;
          for (const c of el.children) {
            const f = find(c);
            if (f) return f;
          }
          return null;
        };
        return find(this);
      }
      for (const child of this.children) {
        if (child.tagName && child.tagName.toLowerCase() === sel.toLowerCase()) return child;
        const found = child.querySelector?.(sel);
        if (found) return found;
      }
      return null;
    }
  };
}

describe('createShortcutGrid - Card Reuse & Flash Prevention', () => {
  let gridEl: any;
  let pagesEl: any;
  let statusEl: any;
  let widthSource: any;

  const mockLayout: ShortcutLayout = {
    iconSize: 48,
    iconRadius: 28,
    rows: 3,
    columns: 6
  };

  const initialItems: ShortcutItem[] = [
    { id: '1', name: 'Google', url: 'https://google.com', createdAt: 1000 },
    { id: '2', name: 'GitHub', url: 'https://github.com', createdAt: 2000 }
  ];

  beforeEach(() => {
    (globalThis as any).document = {
      createElement: (tag: string) => createMockElement(tag),
      body: createMockElement('body'),
      addEventListener() {},
      removeEventListener() {}
    };
    (globalThis as any).window = {
      addEventListener() {},
      removeEventListener() {}
    };
    (globalThis as any).ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };

    gridEl = createMockElement('div');
    pagesEl = createMockElement('div');
    statusEl = createMockElement('div');
    widthSource = createMockElement('div');
    widthSource.clientWidth = 1200;
  });

  it('reuses existing card DOM nodes when layout settings change (no DOM recreation or flash)', () => {
    let renderIconCalls = 0;
    const renderIcon = vi.fn(() => { renderIconCalls++; });

    const controller = createShortcutGrid({
      grid: gridEl,
      pages: pagesEl,
      status: statusEl,
      widthSource,
      renderIcon,
      edit: () => {},
      save: async () => {},
      error: () => {}
    });

    // 初次渲染
    controller.update(initialItems, mockLayout);
    expect(renderIconCalls).toBe(2);

    const firstCardBefore = gridEl.querySelector('[data-id="1"]');
    const secondCardBefore = gridEl.querySelector('[data-id="2"]');
    expect(firstCardBefore).toBeTruthy();
    expect(secondCardBefore).toBeTruthy();

    // 调整图标大小与圆角风格（模拟设置变更）
    const changedLayout: ShortcutLayout = {
      iconSize: 64,
      iconRadius: 50,
      rows: 2,
      columns: 4
    };
    controller.update(initialItems, changedLayout);

    const firstCardAfter = gridEl.querySelector('[data-id="1"]');
    const secondCardAfter = gridEl.querySelector('[data-id="2"]');

    // 核心断言：卡片 DOM 节点必须严格复用同一实例，绝不销毁重建
    expect(firstCardAfter).toBe(firstCardBefore);
    expect(secondCardAfter).toBe(secondCardBefore);

    // renderIcon 不应该被重复调用（图片与图标不重新加载）
    expect(renderIconCalls).toBe(2);

    // 样式与尺寸正确同步
    expect(gridEl.style.getPropertyValue('--icon-size')).toBe('64px');
    expect(gridEl.style.getPropertyValue('--icon-radius')).toBe('50%');
  });

  it('triggers renderIcon only when item content actually changes', () => {
    let renderIconCalls = 0;
    const renderIcon = vi.fn(() => { renderIconCalls++; });

    const controller = createShortcutGrid({
      grid: gridEl,
      pages: pagesEl,
      status: statusEl,
      widthSource,
      renderIcon,
      edit: () => {},
      save: async () => {},
      error: () => {}
    });

    controller.update(initialItems, mockLayout);
    expect(renderIconCalls).toBe(2);

    // 仅修改第二个项目的名称
    const updatedItems: ShortcutItem[] = [
      { id: '1', name: 'Google', url: 'https://google.com', createdAt: 1000 },
      { id: '2', name: 'GitHub Enterprise', url: 'https://github.com', createdAt: 2000 }
    ];
    controller.update(updatedItems, mockLayout);

    // 仅项目 2 重新触发 renderIcon
    expect(renderIconCalls).toBe(3);
  });
});
