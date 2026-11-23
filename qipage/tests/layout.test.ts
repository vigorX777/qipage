import { describe, it, expect } from 'vitest';
import { normalizeLayout, pageMetrics, gridMinHeight, insertShortcut, sameShortcuts } from '../src/utils/layout';
const list = Array.from({ length: 20 }, (_, i) => ({ id: String(i), name: String(i), url: 'https://example.com', createdAt: i }));
describe('shortcut layout and insertion', () => {
  it('migrates missing layout and clamps invalid values', () => {
    expect(normalizeLayout()).toEqual({ iconSize: 52, iconRadius: 33, rows: 3, columns: 6 });
    expect(normalizeLayout({ iconSize: 200, iconRadius: -2, rows: NaN, columns: 1 })).toEqual({ iconSize: 96, iconRadius: 0, rows: 3, columns: 2 });
  });
  it('sizes the grid by rows actually used, not the configured maximum', () => {
    const layout = normalizeLayout();
    // 1 used row: 52 + 44 = 96px (was 356px when sized by rows=3)
    expect(gridMinHeight(layout, 1)).toBe(96);
    expect(gridMinHeight(layout, 2)).toBe(96 + 16 + 96);
    expect(gridMinHeight(layout, 3)).toBe(3 * 96 + 2 * 16);
    // never exceeds the configured row count, never drops below one row
    expect(gridMinHeight(layout, 9)).toBe(gridMinHeight(layout, 3));
    expect(gridMinHeight(layout, 0)).toBe(96);
  });
  it('uses row × effective column capacity without counting add button', () => {
    expect(pageMetrics(normalizeLayout(), 720, 19)).toMatchObject({ columns: 6, capacity: 18, pages: 2 });
    expect(pageMetrics(normalizeLayout(), 200, 19)).toMatchObject({ columns: 2, capacity: 6, pages: 4 });
    expect(pageMetrics(normalizeLayout(), 50, 0)).toMatchObject({ columns: 1, pages: 1 });
  });
  it('inserts forwards/backwards across pages and into the last empty position', () => {
    expect(insertShortcut(list, '0', 19).map(x => x.id).slice(-3)).toEqual(['18', '0', '19']);
    expect(insertShortcut(list, '19', 0)[0].id).toBe('19');
    expect(insertShortcut(list, '0', 20).at(-1)?.id).toBe('0');
    expect(insertShortcut(list, 'missing', 1)).toBe(list);
    expect(insertShortcut(list, '2', 3)).toEqual(list);
    expect(list[0].id).toBe('0');
  });
  it('compares shortcut values rather than storage object key order', () => {
    const reorderedKeys = list.map(({ id, name, url, createdAt }) => ({ createdAt, url, name, id }));
    expect(sameShortcuts(list, reorderedKeys)).toBe(true);
    expect(sameShortcuts(list, [...list].reverse())).toBe(false);
    const bgChanged = list.map((item, idx) => (idx === 0 ? { ...item, bgColor: '#ffffff' } : item));
    expect(sameShortcuts(list, bgChanged)).toBe(false);
    expect(normalizeLayout(null)).toEqual(normalizeLayout());
  });
});
