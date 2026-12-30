import type { ShortcutItem } from '../types';

export interface ShortcutLayout { iconSize: number; iconRadius: number; rows: number; columns: number }
export interface StageVerticalLayoutInput {
  viewportHeight: number;
  mainTop: number;
  heroHeight: number;
  cabinCenterOffset: number;
  brandCenterOffset: number;
  shortcutsHeight: number;
  gap: number;
  zenCentered: boolean;
  bottomReserve?: number;
  minPaddingTop?: number;
  opticalBias?: number;
}
export interface StageVerticalLayout {
  paddingTop: number;
  brandHaloOffsetY: number;
}
export const DEFAULT_LAYOUT: ShortcutLayout = { iconSize: 52, iconRadius: 33, rows: 3, columns: 6 };
export function computeStageVerticalLayout(input: StageVerticalLayoutInput): StageVerticalLayout {
  const bottomReserve = input.bottomReserve ?? 40;
  const minPaddingTop = input.minPaddingTop ?? 24;
  const opticalBias = input.opticalBias ?? 0.42;
  const useCabinCenter = input.zenCentered || input.shortcutsHeight <= 0;

  let paddingTop: number;
  if (useCabinCenter) {
    const targetHeroTop = input.viewportHeight / 2 - input.cabinCenterOffset;
    paddingTop = Math.max(minPaddingTop, Math.round(targetHeroTop - input.mainTop));
  } else {
    const blockHeight = input.heroHeight + input.gap + input.shortcutsHeight;
    const freeSpace = Math.max(0, input.viewportHeight - input.mainTop - blockHeight - bottomReserve);
    paddingTop = Math.max(minPaddingTop, Math.round(freeSpace * opticalBias));
  }

  const brandCenterY = input.mainTop + paddingTop + input.brandCenterOffset;
  const brandHaloOffsetY = Math.round(brandCenterY - input.viewportHeight / 2);
  return { paddingTop, brandHaloOffsetY };
}
export function normalizeLayout(value: Partial<ShortcutLayout> | null = {}): ShortcutLayout {
  value ??= {};
  const clamp = (n: unknown, fallback: number, min: number, max: number) =>
    typeof n === 'number' && Number.isFinite(n) ? Math.round(Math.min(max, Math.max(min, n))) : fallback;
  return {
    iconSize: clamp(value.iconSize, 52, 32, 96), iconRadius: clamp(value.iconRadius, 33, 0, 50),
    rows: clamp(value.rows, 3, 1, 6), columns: clamp(value.columns, 6, 2, 12)
  };
}
export function pageMetrics(layout: ShortcutLayout, width: number, count: number) {
  // cell 需容纳图标 + 两侧留白，同时保证卡片宽度足够让标题不被截断（title 区 = cell - 16）
  const cell = Math.max(76, layout.iconSize + 16);
  const columns = Math.max(1, Math.min(layout.columns, Math.floor((width + 16) / (cell + 16))));
  const capacity = columns * layout.rows;
  return { columns, capacity, pages: Math.max(1, Math.ceil(count / capacity)), cell };
}
/**
 * 网格最小高度：按当前页实际占用的行数计算，避免用 layout.rows 撑出一个永远填不满的空白盒。
 * usedRows 为当前页真实渲染的行数（至少 1 行）；+44 覆盖卡片标题与内边距。
 */
export function gridMinHeight(layout: ShortcutLayout, usedRows: number): number {
  const rows = Math.max(1, Math.min(layout.rows, Math.round(usedRows) || 1));
  return rows * (layout.iconSize + 44) + (rows - 1) * 16;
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
    return item.id === other.id && item.name === other.name && item.url === other.url &&
      item.customIcon === other.customIcon && item.bgColor === other.bgColor;
  });
}
