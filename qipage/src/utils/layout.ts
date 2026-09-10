import type { ShortcutItem } from '../types';

export interface ShortcutLayout { iconSize: number; iconRadius: number; rows: number; columns: number }
export const DEFAULT_LAYOUT: ShortcutLayout = { iconSize: 52, iconRadius: 23, rows: 3, columns: 6 };
export function normalizeLayout(value: Partial<ShortcutLayout> | null = {}): ShortcutLayout {
  value ??= {};
  const clamp = (n: unknown, fallback: number, min: number, max: number) =>
    typeof n === 'number' && Number.isFinite(n) ? Math.round(Math.min(max, Math.max(min, n))) : fallback;
  return {
    iconSize: clamp(value.iconSize, 52, 32, 96), iconRadius: clamp(value.iconRadius, 23, 0, 50),
    rows: clamp(value.rows, 3, 1, 6), columns: clamp(value.columns, 6, 2, 12)
  };
}
export function pageMetrics(layout: ShortcutLayout, width: number, count: number) {
  const cell = Math.max(90, layout.iconSize + 16);
  const columns = Math.max(1, Math.min(layout.columns, Math.floor((width + 16) / (cell + 16))));
  const capacity = columns * layout.rows;
  return { columns, capacity, pages: Math.max(1, Math.ceil(count / capacity)), cell };
}
/** insertion is a boundary in the original array (0..length), not a target index. */
export function insertShortcut(list: ShortcutItem[], id: string, insertion: number): ShortcutItem[] {
  const from = list.findIndex(item => item.id === id);
  if (from < 0) return list;
  const result = [...list];
  const [item] = result.splice(from, 1);
  result.splice(Math.max(0, Math.min(result.length, insertion - (from < insertion ? 1 : 0))), 0, item);
  return result;
}

export function sameShortcuts(a: ShortcutItem[], b: ShortcutItem[]): boolean {
  return a.length === b.length && a.every((item, index) => {
    const other = b[index];
    return item.id === other.id && item.name === other.name && item.url === other.url && item.customIcon === other.customIcon;
  });
}
