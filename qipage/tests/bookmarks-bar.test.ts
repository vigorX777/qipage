import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  parseBookmarkTree,
  getFaviconUrl,
  BookmarksBarController,
  MOCK_BOOKMARKS
} from '../src/newtab/bookmarks-bar';

function createMockElement(tagName = 'div'): any {
  const listeners = new Map<string, Array<(e: any) => void>>();
  const dataset: Record<string, string> = {};
  const classes = new Set<string>();

  const el: any = {
    tagName: tagName.toUpperCase(),
    id: '',
    title: '',
    href: '',
    textContent: '',
    dataset,
    style: {} as Record<string, any>,
    classList: {
      classes,
      add(...cs: string[]) { cs.forEach(c => classes.add(c)); },
      remove(...cs: string[]) { cs.forEach(c => classes.delete(c)); },
      contains(c: string) { return classes.has(c); },
      toggle(c: string, force?: boolean) {
        if (force === undefined) {
          if (classes.has(c)) classes.delete(c);
          else classes.add(c);
        } else if (force) {
          classes.add(c);
        } else {
          classes.delete(c);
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
    querySelector(selector: string): any {
      const clsMatch = selector.match(/^\.([a-zA-Z0-9_-]+)/);
      const idMatch = selector.match(/^#([a-zA-Z0-9_-]+)/);
      for (const c of this.children) {
        if (clsMatch && c.classList?.contains(clsMatch[1])) return c;
        if (idMatch && c.id === idMatch[1]) return c;
        const sub = c.querySelector?.(selector);
        if (sub) return sub;
      }
      return null;
    },
    querySelectorAll(selector: string): any[] {
      const clsMatch = selector.match(/^\.([a-zA-Z0-9_-]+)/);
      const res: any[] = [];
      for (const c of this.children) {
        if (clsMatch && c.classList?.contains(clsMatch[1])) res.push(c);
        if (c.querySelectorAll) res.push(...c.querySelectorAll(selector));
      }
      return res;
    },
    addEventListener(event: string, handler: (e: any) => void) {
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event)?.push(handler);
    },
    removeEventListener(event: string, handler: (e: any) => void) {
      const list = listeners.get(event);
      if (list) {
        const idx = list.indexOf(handler);
        if (idx !== -1) list.splice(idx, 1);
      }
    },
    click() {
      const list = listeners.get('click');
      if (list) {
        list.forEach(h => h({ stopPropagation: () => {} }));
      }
    },
    contains(target: any) {
      if (target === this) return true;
      return this.children.some((c: any) => c.contains?.(target));
    },
    offsetWidth: 80,
    offsetHeight: 26,
    clientWidth: 800,
    getBoundingClientRect() {
      return { left: 10, top: 10, right: 90, bottom: 36, width: 80, height: 26 };
    }
  };

  Object.defineProperty(el, 'className', {
    get() {
      return Array.from(classes).join(' ');
    },
    set(val: string) {
      classes.clear();
      val.split(/\s+/).filter(Boolean).forEach(c => classes.add(c));
    }
  });

  Object.defineProperty(el, 'innerHTML', {
    get() {
      return '';
    },
    set(val: string) {
      el.children = [];
      if (val.includes('id="bookmarks-track"')) {
        const track = createMockElement('div');
        track.id = 'bookmarks-track';
        track.className = 'bookmarks-track';
        el.appendChild(track);
      }
      if (val.includes('id="bookmarks-overflow-wrap"')) {
        const wrap = createMockElement('div');
        wrap.id = 'bookmarks-overflow-wrap';
        wrap.className = 'bookmarks-overflow-wrap hidden';
        const btn = createMockElement('button');
        btn.id = 'bookmark-overflow-btn';
        wrap.appendChild(btn);
        el.appendChild(wrap);
      }
    }
  });

  return el;
}

describe('Bookmarks Bar', () => {
  describe('parseBookmarkTree', () => {
    it('returns empty array on empty input', () => {
      expect(parseBookmarkTree([])).toEqual([]);
      expect(parseBookmarkTree(null as any)).toEqual([]);
    });

    it('extracts children of bookmarks bar node (id: "1")', () => {
      const mockChromeTree = [
        {
          id: '0',
          title: '',
          children: [
            {
              id: '1',
              title: 'Bookmarks bar',
              children: [
                { id: '101', title: 'GitHub', url: 'https://github.com' },
                {
                  id: '102',
                  title: 'Tools',
                  children: [
                    { id: '103', title: 'ChatGPT', url: 'https://chatgpt.com' }
                  ]
                }
              ]
            },
            {
              id: '2',
              title: 'Other bookmarks',
              children: [
                { id: '201', title: 'Read later', url: 'https://news.ycombinator.com' }
              ]
            }
          ]
        }
      ];

      const result = parseBookmarkTree(mockChromeTree);
      expect(result.length).toBe(2);
      expect(result[0].title).toBe('GitHub');
      expect(result[0].isFolder).toBe(false);
      expect(result[0].url).toBe('https://github.com');

      expect(result[1].title).toBe('Tools');
      expect(result[1].isFolder).toBe(true);
      expect(result[1].children?.length).toBe(1);
      expect(result[1].children?.[0].title).toBe('ChatGPT');
    });
  });

  describe('getFaviconUrl', () => {
    it('returns empty string for empty url', () => {
      expect(getFaviconUrl('')).toBe('');
    });

    it('generates a valid url for valid web address', () => {
      const fav = getFaviconUrl('https://github.com/features');
      expect(fav).toContain('github.com');
    });
  });

  describe('BookmarksBarController in DOM environment', () => {
    let container: any;
    let controller: BookmarksBarController;
    let mockDoc: any;

    beforeEach(() => {
      const body = createMockElement('body');
      mockDoc = {
        createElement: (tag: string) => createMockElement(tag),
        body,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        querySelector: (sel: string) => body.querySelector(sel)
      };
      (globalThis as any).document = mockDoc;
      (globalThis as any).window = {
        innerHeight: 800,
        innerWidth: 1280
      };

      container = createMockElement('nav');
      mockDoc.body.appendChild(container);
      controller = new BookmarksBarController(container as unknown as HTMLElement);
    });

    afterEach(() => {
      controller.destroy();
      vi.restoreAllMocks();
    });

    it('initializes and renders mock bookmarks when chrome API is absent', async () => {
      await controller.init();
      const track = container.querySelector('.bookmarks-track');
      expect(track).toBeTruthy();
      const chips = track.querySelectorAll('.bookmark-chip');
      expect(chips.length).toBeGreaterThan(0);
      expect(chips[0].title).toContain('Google');
    });

    it('toggles visibility cleanly', async () => {
      await controller.init();
      expect(controller.getVisible()).toBe(true);

      controller.setVisible(false);
      expect(controller.getVisible()).toBe(false);
      expect(container.classList.contains('hidden')).toBe(true);

      controller.setVisible(true);
      expect(controller.getVisible()).toBe(true);
      expect(container.classList.contains('hidden')).toBe(false);
    });

    it('opens and closes folder dropdown', async () => {
      await controller.init();
      const track = container.querySelector('.bookmarks-track');
      const folderBtn = track.querySelectorAll('.bookmark-folder')[0];
      expect(folderBtn).toBeTruthy();

      // Click folder
      folderBtn.click();
      let dropdown = mockDoc.body.querySelector('.bookmark-dropdown');
      expect(dropdown).toBeTruthy();
      expect(folderBtn.classList.contains('is-open')).toBe(true);

      // Click again to close
      folderBtn.click();
      dropdown = mockDoc.body.querySelector('.bookmark-dropdown');
      expect(dropdown).toBeFalsy();
      expect(folderBtn.classList.contains('is-open')).toBe(false);
    });
  });
});
