/**
 * 多引擎快捷键的解析与匹配。
 *
 * 支持的绑定形态：
 *  - 单次组合键：`Alt + Enter`、`Ctrl + Shift + K`
 *  - 单次功能键：`F6`
 *  - 两步按键序列：`Tab + Tab`、`G + K`（两步间隔上限 450ms）
 *  - 含修饰键的序列用逗号分隔步骤：`Alt + K, Tab`
 *
 * 解析结果只描述按键，不依赖 DOM，便于单元测试。
 */

/** 两步按键之间允许的最大间隔；超时后第一步作废。 */
export const TWO_STEP_MAX_MS = 450;

export interface ShortcutStep {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  meta: boolean;
  /** 规范化后的按键名（小写；空格为 space，回车为 enter）。 */
  key: string;
}

export interface KeyEventLike {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
  repeat?: boolean;
}

export type MatchState = 'none' | 'pending' | 'trigger';

export interface MatchResult {
  state: MatchState;
  /** 是否需要调用方 preventDefault（第一步为裸键时保留焦点导航，不拦截）。 */
  consume: boolean;
}

const MODIFIER_ALIASES = new Set([
  'ctrl', 'control', 'alt', 'option', 'shift', 'meta', 'cmd', 'command', 'win', 'super'
]);

const MODIFIER_KEYS = new Set(['control', 'alt', 'shift', 'meta', 'os']);

const KEY_ALIASES: Record<string, string> = {
  ' ': 'space',
  spacebar: 'space',
  esc: 'escape',
  return: 'enter',
  del: 'delete'
};

/** 规范化按键名，保证存储值与运行时匹配一致。 */
export function normalizeKey(raw: string): string {
  const lower = (raw || '').toLowerCase();
  return KEY_ALIASES[lower] || lower;
}

function isModifierToken(token: string): boolean {
  return MODIFIER_ALIASES.has(token.trim().toLowerCase());
}

function modifiersOf(tokens: string[]): Pick<ShortcutStep, 'ctrl' | 'alt' | 'shift' | 'meta'> | null {
  const mods = { ctrl: false, alt: false, shift: false, meta: false };
  for (const token of tokens) {
    const value = token.trim().toLowerCase();
    if (value === 'ctrl' || value === 'control') mods.ctrl = true;
    else if (value === 'alt' || value === 'option') mods.alt = true;
    else if (value === 'shift') mods.shift = true;
    else if (value === 'meta' || value === 'cmd' || value === 'command' || value === 'win' || value === 'super') mods.meta = true;
    else return null;
  }
  return mods;
}

function bareStep(token: string): ShortcutStep | null {
  const key = normalizeKey(token);
  if (!key) return null;
  return { ctrl: false, alt: false, shift: false, meta: false, key };
}

function chordStep(token: string): ShortcutStep | null {
  const parts = token.split('+').map(part => part.trim()).filter(Boolean);
  if (!parts.length) return null;
  const key = normalizeKey(parts[parts.length - 1]);
  if (!key) return null;
  const mods = modifiersOf(parts.slice(0, -1));
  if (!mods) return null;
  return { ...mods, key };
}

function hasModifier(step: ShortcutStep): boolean {
  return step.ctrl || step.alt || step.shift || step.meta;
}

function isFunctionKey(key: string): boolean {
  return /^f\d{1,2}$/.test(key);
}

/** 单步绑定必须是组合键或功能键，避免裸字母抢占正常输入。 */
export function isValidBinding(steps: ShortcutStep[] | null): boolean {
  if (!steps || !steps.length || steps.length > 2) return false;
  if (steps.length === 2) return true;
  return hasModifier(steps[0]) || isFunctionKey(steps[0].key);
}

/**
 * 解析已保存的快捷键字符串；空字符串或无法识别时返回 null（视为禁用）。
 */
export function parseShortcut(value: string | null | undefined): ShortcutStep[] | null {
  const raw = (value || '').trim();
  if (!raw) return null;

  const parseSteps = (tokens: string[]): ShortcutStep[] | null => {
    const steps = tokens.map(chordStep);
    if (steps.some(step => step === null)) return null;
    const resolved = steps as ShortcutStep[];
    if (!isValidBinding(resolved)) return null;
    return resolved;
  };

  // 逗号明确分隔两步（步骤本身可含修饰键）。
  if (raw.includes(',')) {
    const tokens = raw.split(',').map(token => token.trim()).filter(Boolean);
    const parsed = parseSteps(tokens);
    if (parsed) return parsed;
    return null;
  }

  const plusParts = raw.split('+').map(part => part.trim()).filter(Boolean);
  if (plusParts.length === 1) {
    const step = bareStep(plusParts[0]);
    if (!step) return null;
    // 裸功能键可单独成绑定；其余裸键必须成两步。
    return isFunctionKey(step.key) ? [step] : null;
  }

  // 形如 `Alt + Enter`：最后一个词是按键，其余全是修饰键 → 单步组合键。
  if (plusParts.slice(0, -1).every(isModifierToken)) {
    const step = chordStep(raw);
    return step && isValidBinding([step]) ? [step] : null;
  }

  // 形如 `Tab + Tab`、`G + K`：每个词都是独立步骤。
  const steps = plusParts.map(bareStep);
  if (steps.some(step => step === null)) return null;
  const resolved = steps as ShortcutStep[];
  return isValidBinding(resolved) ? resolved : null;
}

/** 单个步骤的展示文本，如 `Ctrl + Shift + K`。 */
export function formatStep(step: ShortcutStep): string {
  const parts: string[] = [];
  if (step.ctrl) parts.push('Ctrl');
  if (step.alt) parts.push('Alt');
  if (step.shift) parts.push('Shift');
  if (step.meta) parts.push('Meta');
  parts.push(step.key === 'space' ? 'Space' : step.key.length === 1 ? step.key.toUpperCase() : step.key.charAt(0).toUpperCase() + step.key.slice(1));
  return parts.join(' + ');
}

/** 绑定整体的展示文本；两步且都无修饰键时用 `A + B`，否则用逗号分隔。 */
export function formatBinding(steps: ShortcutStep[]): string {
  if (steps.length === 1) return formatStep(steps[0]);
  if (steps.every(step => !hasModifier(step))) return steps.map(step => (step.key === 'space' ? 'Space' : step.key.length === 1 ? step.key.toUpperCase() : step.key.charAt(0).toUpperCase() + step.key.slice(1))).join(' + ');
  return steps.map(formatStep).join(', ');
}

/** 由键盘事件构造一个步骤。 */
export function stepFromEvent(event: KeyEventLike): ShortcutStep | null {
  const key = normalizeKey(event.key);
  if (!key || MODIFIER_KEYS.has(key)) return null;
  return { ctrl: event.ctrlKey, alt: event.altKey, shift: event.shiftKey, meta: event.metaKey, key };
}

function stepMatches(step: ShortcutStep, event: KeyEventLike): boolean {
  return step.ctrl === event.ctrlKey &&
    step.alt === event.altKey &&
    step.shift === event.shiftKey &&
    step.meta === event.metaKey &&
    step.key === normalizeKey(event.key);
}

/**
 * 运行时匹配器：处理单步与两步序列的时序状态，忽略长按重复事件。
 */
export function createShortcutMatcher(steps: ShortcutStep[] | null) {
  let pendingAt = 0;
  let pending = false;

  return {
    reset() {
      pending = false;
      pendingAt = 0;
    },
    handle(event: KeyEventLike, now: number): MatchResult {
      const key = normalizeKey(event.key);
      // 长按重复与纯修饰键不参与匹配，也不打断已开始的序列。
      if (event.repeat || !key || MODIFIER_KEYS.has(key)) return { state: 'none', consume: false };
      if (!steps || !steps.length) return { state: 'none', consume: false };

      if (steps.length === 1) {
        return stepMatches(steps[0], event)
          ? { state: 'trigger', consume: true }
          : { state: 'none', consume: false };
      }

      // 两步序列：优先在时限内匹配第二步。
      if (pending && now - pendingAt <= TWO_STEP_MAX_MS && stepMatches(steps[1], event)) {
        pending = false;
        pendingAt = 0;
        return { state: 'trigger', consume: true };
      }
      pending = false;
      pendingAt = now;

      if (!stepMatches(steps[0], event)) return { state: 'none', consume: false };
      pending = true;
      // 裸键第一步不拦截，保留 Tab 焦点导航等原生行为。
      return { state: 'pending', consume: hasModifier(steps[0]) || isFunctionKey(steps[0].key) };
    }
  };
}

export type ShortcutMatcher = ReturnType<typeof createShortcutMatcher>;
