import { describe, it, expect } from 'vitest';
import {
  normalizeLayout,
  pageMetrics,
  gridMinHeight,
  insertShortcut,
  sameShortcuts,
  computeStageVerticalLayout
} from '../src/utils/layout';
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

describe('adaptive stage vertical layout', () => {
  const base = {
    mainTop: 104,
    heroHeight: 196,
    cabinCenterOffset: 167,
    brandCenterOffset: 49,
    gap: 44
  };

  it('scales paddingTop with viewport height on high-resolution screens', () => {
    const laptop = computeStageVerticalLayout({ ...base, viewportHeight: 900, shortcutsHeight: 120, zenCentered: false });
    const qhd = computeStageVerticalLayout({ ...base, viewportHeight: 1440, shortcutsHeight: 120, zenCentered: false });
    const uhd = computeStageVerticalLayout({ ...base, viewportHeight: 2160, shortcutsHeight: 120, zenCentered: false });
    expect(laptop.paddingTop).toBe(166);
    expect(qhd.paddingTop).toBe(393);
    expect(uhd.paddingTop).toBe(696);
    expect(qhd.brandHaloOffsetY).toBe(Math.round(104 + 393 + 49 - 720));
  });

  it('adjusts spacing by actual shortcut rows and respects minPaddingTop on tight viewports', () => {
    const oneRow = computeStageVerticalLayout({ ...base, viewportHeight: 900, shortcutsHeight: 120, zenCentered: false });
    const threeRows = computeStageVerticalLayout({ ...base, viewportHeight: 900, shortcutsHeight: 344, zenCentered: false });
    const cramped = computeStageVerticalLayout({ ...base, viewportHeight: 620, shortcutsHeight: 344, zenCentered: false, minPaddingTop: 24 });
    expect(oneRow.paddingTop).toBeGreaterThan(threeRows.paddingTop);
    expect(cramped.paddingTop).toBe(24);
  });

  it('centers the search cabin when shortcuts are hidden or empty', () => {
    const zen = computeStageVerticalLayout({ ...base, viewportHeight: 1440, shortcutsHeight: 120, zenCentered: true });
    const empty = computeStageVerticalLayout({ ...base, viewportHeight: 1440, shortcutsHeight: 0, zenCentered: false });
    expect(zen).toEqual(empty);
    expect(104 + zen.paddingTop + 167).toBe(720);
    expect(zen.brandHaloOffsetY).toBe(Math.round(104 + zen.paddingTop + 49 - 720));
  });
});
