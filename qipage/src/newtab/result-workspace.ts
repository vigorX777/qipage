import type { AggregatedResultItem, MultiSearchBatch, ResultStatus, SearchEngine } from '../types';

const ENGINE_NAMES: Record<SearchEngine, string> = {
  google: 'Google',
  chatgpt: 'ChatGPT',
  grok: 'Grok',
  gemini: 'Gemini',
  deepseek: 'DeepSeek'
};

const STATUS_LABELS: Record<ResultStatus, string> = {
  opening: '正在打开',
  waiting: '等待回答',
  submitted_unconfirmed: '提交未确认',
  streaming: '正在生成',
  complete: '已完成',
  need_permission: '需要授权',
  need_login: '需要登录',
  failed: '读取失败',
  closed: '页面已关闭'
};

export function resultOpenActionLabel(item: Pick<AggregatedResultItem, 'engine' | 'status'>): string {
  return item.engine === 'gemini' && item.status === 'submitted_unconfirmed'
    ? '打开 Gemini 继续'
    : '查看原页';
}

/**
 * 把最近一批结果的诊断整理成可直接粘贴的 JSON，让用户一键取证，无需打开
 * Service Worker 控制台。只包含阶段、耗时、原生可见性、调度延迟、结果长度、
 * 有界计数和白名单错误类别；**绝不包含问题文本、回答正文、URL 或账号信息**。
 * 错误签名在这里再过一道：任何残留 URL 一律隐去，保证报告不会外泄地址。
 */
export function buildDiagnosticsReport(batch: MultiSearchBatch, version: string): string {
  const sanitizeSignature = (entry: string): string =>
    entry
      .replace(/\b[a-z][a-z\d+.-]*:\/\/\S+/gi, '«url»')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 180);
  const summarize = (item: AggregatedResultItem) => ({
    status: item.status,
    ...(item.errorCode ? { errorCode: item.errorCode } : {}),
    builds: item.diagnosticBuilds ?? {
      runner: 'unknown', bridgeProtocol: 'unknown', bridge: 'unknown'
    },
    diagnostics: (item.diagnostics ?? []).map(entry => ({
      stage: entry.stage,
      ms: entry.ms,
      ...(typeof entry.atMs === 'number' ? { atMs: entry.atMs } : {}),
      ...(typeof entry.durationMs === 'number' ? { durationMs: entry.durationMs } : {}),
      ...(entry.nativeVisibility ? { vis: entry.nativeVisibility } : {}),
      ...(typeof entry.schedulingDelayMs === 'number' ? { schedulingDelayMs: entry.schedulingDelayMs } : {}),
      ...(typeof entry.resultLength === 'number' ? { resultLength: entry.resultLength } : {}),
      ...(entry.delivery ? {
        delivery: {
          ...entry.delivery,
          errorSignatures: (entry.delivery.errorSignatures ?? []).slice(0, 2).map(sanitizeSignature)
        }
      } : {})
    }))
  });
  const engines = Object.keys(batch.items) as SearchEngine[];
  return JSON.stringify({
    v: version,
    reportVersion: version,
    batchCreatedVersion: batch.createdVersion ?? 'unknown',
    at: new Date().toISOString(),
    engines: Object.fromEntries(engines.map(engine => [engine, summarize(batch.items[engine])]))
  }, null, 1);
}

/** 面板尺寸与字号的展示偏好：只存本机，不写入查询批次或用户配置。 */
export interface ResultViewPreferences {
  width?: number;
  height?: number;
  fontSize?: number;
}

const PREFERENCE_KEY = 'qipage_result_view_preferences';
export const MIN_RESULT_WIDTH = 720;
export const MIN_RESULT_HEIGHT = 320;
export const MAX_RESULT_HEIGHT = 1200;
export const MIN_RESULT_FONT_SIZE = 12;
export const MAX_RESULT_FONT_SIZE = 22;
export const DEFAULT_RESULT_FONT_SIZE = 14;

export function readResultPreferences(): ResultViewPreferences {
  try {
    const raw = window.localStorage.getItem(PREFERENCE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as ResultViewPreferences;
    return {
      ...(typeof parsed.width === 'number' ? { width: parsed.width } : {}),
      ...(typeof parsed.height === 'number' ? { height: parsed.height } : {}),
      ...(typeof parsed.fontSize === 'number' ? { fontSize: parsed.fontSize } : {})
    };
  } catch {
    return {};
  }
}

function writeResultPreferences(patch: ResultViewPreferences) {
  try {
    window.localStorage.setItem(PREFERENCE_KEY, JSON.stringify({ ...readResultPreferences(), ...patch }));
  } catch {
    // 存储不可用时仅丢失本次偏好，不影响阅读。
  }
}

export function replaceResultPreferences(next: ResultViewPreferences | null) {
  try {
    const sanitized: ResultViewPreferences = {};
    if (next && typeof next.width === 'number' && Number.isFinite(next.width)) {
      sanitized.width = Math.max(MIN_RESULT_WIDTH, Math.round(next.width));
    }
    if (next && typeof next.height === 'number' && Number.isFinite(next.height)) {
      sanitized.height = Math.min(MAX_RESULT_HEIGHT, Math.max(MIN_RESULT_HEIGHT, Math.round(next.height)));
    }
    if (next && typeof next.fontSize === 'number' && Number.isFinite(next.fontSize)) {
      sanitized.fontSize = Math.min(MAX_RESULT_FONT_SIZE, Math.max(MIN_RESULT_FONT_SIZE, Math.round(next.fontSize)));
    }
    if (Object.keys(sanitized).length > 0) {
      window.localStorage.setItem(PREFERENCE_KEY, JSON.stringify(sanitized));
    } else {
      window.localStorage.removeItem(PREFERENCE_KEY);
    }
  } catch {
    // 存储不可用时仅丢失本次偏好，不影响阅读。
  }
}

interface ResultWorkspaceOptions {
  root: HTMLElement;
  iconFor: (engine: SearchEngine) => Node | null;
  onOpen: (batchId: string, engine: SearchEngine) => void;
  onCopy: (text: string) => void;
  onRefreshAll?: (batchId: string) => Promise<void>;
  /** 生成一键反馈用的诊断 JSON；由页面提供扩展版本。 */
  diagnosticsReport?: (batch: MultiSearchBatch) => string;
  restoreButton?: HTMLButtonElement | null;
  clearButton?: HTMLButtonElement | null;
  collapsedRoot?: HTMLElement | null;
  onClear?: (batchId: string) => Promise<boolean>;
  /** 结果区出现或收起时回调，页面据此切换阅读布局。 */
  onLayoutChange?: (active: boolean) => void;
}

export interface ResultWorkspace {
  render(batch: MultiSearchBatch): void;
  hide(): void;
  reloadPreferences(): void;
}

// ==========================================
// Markdown 渲染（白名单，绝不插入原站 HTML）
// ==========================================
type InlineNode =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; children: InlineNode[] }
  | { kind: 'em'; children: InlineNode[] }
  | { kind: 'del'; children: InlineNode[] }
  | { kind: 'code'; text: string }
  | { kind: 'link'; url: string; children: InlineNode[] };

export type MarkdownBlock =
  | { kind: 'paragraph'; children: InlineNode[] }
  | { kind: 'heading'; level: number; children: InlineNode[] }
  | { kind: 'list'; ordered: boolean; start: number; items: MarkdownListItem[] }
  | { kind: 'code'; language: string; text: string }
  | { kind: 'quote'; children: InlineNode[] }
  | { kind: 'table'; header: InlineNode[][]; rows: InlineNode[][][] }
  | { kind: 'rule' };

export interface MarkdownListItem {
  children: InlineNode[];
  nested: MarkdownBlock[];
}

const INLINE_PATTERN = /(\\[\\`*_[\]<>]|`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|\*[^*\n]+\*|_[^_\n]+_|~~[^~]+~~|\[[^\]]+\]\([^)\s]+\))/g;

function unescapeMarkdown(text: string): string {
  return text.replace(/\\([\\`*_[\]<>])/g, '$1');
}

function parseInline(source: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let lastIndex = 0;
  for (const match of source.matchAll(INLINE_PATTERN)) {
    const index = match.index ?? 0;
    if (index > lastIndex) nodes.push({ kind: 'text', text: unescapeMarkdown(source.slice(lastIndex, index)) });
    const token = match[0];
    if (token.startsWith('\\')) {
      nodes.push({ kind: 'text', text: token.slice(1) });
    } else if (token.startsWith('`')) {
      nodes.push({ kind: 'code', text: token.slice(1, -1) });
    } else if (token.startsWith('**') || token.startsWith('__')) {
      nodes.push({ kind: 'strong', children: parseInline(token.slice(2, -2)) });
    } else if (token.startsWith('~~')) {
      nodes.push({ kind: 'del', children: parseInline(token.slice(2, -2)) });
    } else if (token.startsWith('*') || token.startsWith('_')) {
      nodes.push({ kind: 'em', children: parseInline(token.slice(1, -1)) });
    } else {
      const link = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      if (link) nodes.push({ kind: 'link', url: link[2], children: parseInline(link[1]) });
      else nodes.push({ kind: 'text', text: unescapeMarkdown(token) });
    }
    lastIndex = index + token.length;
  }
  if (lastIndex < source.length) nodes.push({ kind: 'text', text: unescapeMarkdown(source.slice(lastIndex)) });
  return nodes;
}

const FENCE_PATTERN = /^\s*(`{3,}|~{3,})\s*(\S*)/;
const TABLE_ROW_PATTERN = /^\s*\|.*\|\s*$/;
const TABLE_DIVIDER_PATTERN = /^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/;
const HEADING_PATTERN = /^(#{1,6})\s+(.*)$/;
const QUOTE_PATTERN = /^\s*>/;
const RULE_PATTERN = /^\s*(-{3,}|\*{3,})\s*$/;
const LIST_ITEM_PATTERN = /^(\s*)(?:[-*•]|(\d+)[.)])\s+(.*)$/;
const INDENT_UNIT = 2;

function splitTableRow(line: string): InlineNode[][] {
  return line.trim().replace(/^\||\|$/g, '').split('|').map(cell => parseInline(cell.trim().replace(/\\\|/g, '|')));
}

function parseBlocks(lines: string[], startIndex: number, baseIndent: number): { blocks: MarkdownBlock[]; next: number } {
  const blocks: MarkdownBlock[] = [];
  let index = startIndex;

  while (index < lines.length) {
    const line = lines[index];
    const indent = (line.match(/^\s*/)?.[0] ?? '').replace(/\t/g, '  ').length;
    if (!line.trim()) {
      index += 1;
      continue;
    }
    // 缩进更深的行属于上一层列表项，交回递归处理。
    if (indent < baseIndent) break;

    const fence = line.match(FENCE_PATTERN);
    if (fence) {
      const marker = fence[1];
      const language = fence[2] ?? '';
      const body: string[] = [];
      index += 1;
      while (index < lines.length && !new RegExp(`^\\s*${marker[0]}{3,}\\s*$`).test(lines[index])) {
        body.push(lines[index]);
        index += 1;
      }
      index += 1;
      blocks.push({ kind: 'code', language, text: body.join('\n') });
      continue;
    }

    if (RULE_PATTERN.test(line)) {
      blocks.push({ kind: 'rule' });
      index += 1;
      continue;
    }

    const heading = line.match(HEADING_PATTERN);
    if (heading) {
      blocks.push({ kind: 'heading', level: heading[1].length, children: parseInline(heading[2].trim()) });
      index += 1;
      continue;
    }

    if (TABLE_ROW_PATTERN.test(line) && index + 1 < lines.length && TABLE_DIVIDER_PATTERN.test(lines[index + 1])) {
      const header = splitTableRow(line);
      const rows: InlineNode[][][] = [];
      index += 2;
      while (index < lines.length && TABLE_ROW_PATTERN.test(lines[index])) {
        rows.push(splitTableRow(lines[index]));
        index += 1;
      }
      blocks.push({ kind: 'table', header, rows });
      continue;
    }

    if (QUOTE_PATTERN.test(line)) {
      const quote: string[] = [];
      while (index < lines.length && QUOTE_PATTERN.test(lines[index])) {
        quote.push(lines[index].replace(/^\s*>\s?/, ''));
        index += 1;
      }
      blocks.push({ kind: 'quote', children: parseInline(quote.join(' ').trim()) });
      continue;
    }

    const bullet = line.match(LIST_ITEM_PATTERN);
    if (bullet && indent >= baseIndent) {
      const ordered = /^\d+$/.test(bullet[2] ?? '');
      const start = ordered ? Number(bullet[2]) : 1;
      const listIndent = indent;
      const items: MarkdownListItem[] = [];
      while (index < lines.length) {
        const itemMatch = lines[index].match(LIST_ITEM_PATTERN);
        if (!itemMatch) break;
        const itemIndent = (itemMatch[1].replace(/\t/g, '  ')).length;
        if (itemIndent < listIndent || itemIndent > listIndent) break;
        const text = itemMatch[3].trim();
        index += 1;
        // 收集该列表项的续行与更深缩进的子列表（遇到空行或同级列表项结束）。
        const deeper: string[] = [];
        while (index < lines.length && lines[index].trim()) {
          const raw = lines[index];
          const nextIndent = (raw.match(/^\s*/)?.[0] ?? '').replace(/\t/g, '  ').length;
          if (nextIndent <= listIndent) break;
          deeper.push(raw.slice(Math.min(raw.length, listIndent + INDENT_UNIT)));
          index += 1;
        }
        const nested = deeper.length ? parseBlocks(deeper, 0, 0).blocks : [];
        items.push({ children: parseInline(text), nested });
      }
      blocks.push({ kind: 'list', ordered, start, items });
      continue;
    }

    const paragraph: string[] = [];
    while (
      index < lines.length &&
      lines[index].trim() &&
      !FENCE_PATTERN.test(lines[index]) &&
      !QUOTE_PATTERN.test(lines[index]) &&
      !HEADING_PATTERN.test(lines[index]) &&
      !RULE_PATTERN.test(lines[index]) &&
      !TABLE_ROW_PATTERN.test(lines[index])
    ) {
      const lineIndent = (lines[index].match(/^\s*/)?.[0] ?? '').replace(/\t/g, '  ').length;
      if (paragraph.length && lineIndent < baseIndent) break;
      // 同一层出现新的列表项时结束当前段落，交回列表分支处理。
      if (paragraph.length && LIST_ITEM_PATTERN.test(lines[index])) break;
      paragraph.push(lines[index].trim());
      index += 1;
    }
    if (paragraph.length) blocks.push({ kind: 'paragraph', children: parseInline(paragraph.join(' ')) });
    else index += 1;
  }
  return { blocks, next: index };
}

/** 解析采集端产出的 Markdown 子集；导出以便单测覆盖嵌套结构。 */
export function parseMarkdown(source: string): MarkdownBlock[] {
  return parseBlocks(source.replace(/\r\n/g, '\n').split('\n'), 0, 0).blocks;
}

function renderInline(nodes: InlineNode[]): DocumentFragment {
  const fragment = document.createDocumentFragment();
  for (const node of nodes) {
    switch (node.kind) {
      case 'text':
        fragment.append(document.createTextNode(node.text));
        break;
      case 'strong': {
        const strong = document.createElement('strong');
        strong.append(renderInline(node.children));
        fragment.append(strong);
        break;
      }
      case 'em': {
        const em = document.createElement('em');
        em.append(renderInline(node.children));
        fragment.append(em);
        break;
      }
      case 'del': {
        const del = document.createElement('del');
        del.append(renderInline(node.children));
        fragment.append(del);
        break;
      }
      case 'code': {
        const code = document.createElement('code');
        code.textContent = node.text;
        fragment.append(code);
        break;
      }
      case 'link': {
        // 只接受 http(s)，其余按普通文本渲染，避免 javascript: 等危险协议。
        if (!/^https?:\/\//i.test(node.url)) {
          fragment.append(renderInline(node.children));
          break;
        }
        const anchor = document.createElement('a');
        anchor.href = node.url;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        anchor.append(renderInline(node.children));
        fragment.append(anchor);
        break;
      }
    }
  }
  return fragment;
}

function renderBlocks(blocks: MarkdownBlock[], onCopyCode?: (text: string) => void): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const block of blocks) {
    switch (block.kind) {
      case 'paragraph': {
        const p = document.createElement('p');
        p.append(renderInline(block.children));
        out.push(p);
        break;
      }
      case 'heading': {
        const level = Math.min(6, Math.max(1, block.level));
        const heading = document.createElement(`h${level}`) as HTMLHeadingElement;
        heading.append(renderInline(block.children));
        out.push(heading);
        break;
      }
      case 'list': {
        const list = document.createElement(block.ordered ? 'ol' : 'ul');
        if (block.ordered && block.start > 1) (list as HTMLOListElement).start = block.start;
        for (const item of block.items) {
          const li = document.createElement('li');
          li.append(renderInline(item.children));
          for (const nested of renderBlocks(item.nested, onCopyCode)) li.append(nested);
          list.append(li);
        }
        out.push(list);
        break;
      }
      case 'code': {
        const wrap = document.createElement('div');
        wrap.className = 'result-code-block';
        const header = document.createElement('div');
        header.className = 'result-code-header';
        const lang = document.createElement('span');
        lang.className = 'result-code-lang';
        lang.textContent = block.language || 'code';
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'result-code-copy';
        copyBtn.textContent = '复制';
        copyBtn.setAttribute('aria-label', '复制代码块内容');
        copyBtn.addEventListener('click', event => {
          event.stopPropagation();
          onCopyCode?.(block.text);
          copyBtn.textContent = '已复制';
          copyBtn.classList.add('copied');
          window.setTimeout(() => {
            copyBtn.textContent = '复制';
            copyBtn.classList.remove('copied');
          }, 1600);
        });
        header.append(lang, copyBtn);

        const pre = document.createElement('pre');
        const code = document.createElement('code');
        if (block.language) code.dataset.language = block.language;
        code.textContent = block.text;
        pre.append(code);
        wrap.append(header, pre);
        out.push(wrap);
        break;
      }
      case 'quote': {
        const quote = document.createElement('blockquote');
        quote.append(renderInline(block.children));
        out.push(quote);
        break;
      }
      case 'table': {
        const wrapper = document.createElement('div');
        wrapper.className = 'result-table-wrapper';
        const table = document.createElement('table');
        const thead = document.createElement('thead');
        const headRow = document.createElement('tr');
        for (const cell of block.header) {
          const th = document.createElement('th');
          th.append(renderInline(cell));
          headRow.append(th);
        }
        thead.append(headRow);
        table.append(thead);
        const tbody = document.createElement('tbody');
        for (const row of block.rows) {
          const tr = document.createElement('tr');
          for (let column = 0; column < block.header.length; column++) {
            const td = document.createElement('td');
            td.append(renderInline(row[column] ?? []));
            tr.append(td);
          }
          tbody.append(tr);
        }
        table.append(tbody);
        wrapper.append(table);
        out.push(wrapper);
        break;
      }
      case 'rule':
        out.push(document.createElement('hr'));
        break;
    }
  }
  return out;
}

function renderMarkdown(container: HTMLElement, source: string, onCopyCode?: (text: string) => void) {
  container.replaceChildren(...renderBlocks(parseMarkdown(source), onCopyCode));
}

// ==========================================
// 工作区
// ==========================================
export function createResultWorkspace(options: ResultWorkspaceOptions): ResultWorkspace {
  const grid = options.root.querySelector<HTMLElement>('[data-result-grid]')!;
  const question = options.root.querySelector<HTMLElement>('[data-result-question]')!;
  const progress = options.root.querySelector<HTMLElement>('[data-result-progress]')!;
  const close = options.root.querySelector<HTMLButtonElement>('[data-result-close]')!;
  const refreshAll = options.root.querySelector<HTMLButtonElement>('[data-result-refresh]');
  const copyDiagnostics = options.root.querySelector<HTMLButtonElement>('[data-result-copy-diagnostics]');
  const restoreProgress = options.restoreButton?.querySelector<HTMLElement>('[data-result-restore-progress]');
  const fontDecrease = options.root.querySelector<HTMLButtonElement>('[data-result-font-decrease]');
  const fontIncrease = options.root.querySelector<HTMLButtonElement>('[data-result-font-increase]');
  const fontReset = options.root.querySelector<HTMLButtonElement>('[data-result-font-reset]');
  const widthHandleLeft = options.root.querySelector<HTMLElement>('[data-result-resize="left"]');
  const widthHandleRight = options.root.querySelector<HTMLElement>('[data-result-resize="right"]');
  const heightHandle = options.root.querySelector<HTMLElement>('[data-result-resize="bottom"]');
  const cards = new Map<SearchEngine, HTMLElement>();
  let currentBatch: MultiSearchBatch | null = null;
  let dismissedBatchId: string | null = null;
  let hoverTimer: number | undefined;
  let refreshing = false;
  let clearing = false;

  // ---- 展示偏好：宽度、高度、字号 ----
  const preferences = readResultPreferences();
  let fontSize = Math.min(MAX_RESULT_FONT_SIZE, Math.max(MIN_RESULT_FONT_SIZE, preferences.fontSize ?? DEFAULT_RESULT_FONT_SIZE));

  const maxWidth = () => Math.max(MIN_RESULT_WIDTH, window.innerWidth - 32);

  const clampHeight = (value: number) => Math.min(MAX_RESULT_HEIGHT, Math.max(MIN_RESULT_HEIGHT, value));

  const applyWidth = (value: number) => {
    const width = Math.min(maxWidth(), Math.max(MIN_RESULT_WIDTH, Math.round(value)));
    options.root.style.width = `${width}px`;
    options.root.style.maxWidth = 'none';
    return width;
  };

  const applyHeight = (value: number) => {
    const height = clampHeight(Math.round(value));
    grid.style.height = `${height}px`;
    return height;
  };

  const applyFontSize = () => {
    options.root.style.setProperty('--result-font-size', `${fontSize}px`);
    if (fontReset) fontReset.textContent = `${fontSize}px`;
    if (fontDecrease) fontDecrease.disabled = fontSize <= MIN_RESULT_FONT_SIZE;
    if (fontIncrease) fontIncrease.disabled = fontSize >= MAX_RESULT_FONT_SIZE;
  };

  const currentHeight = () => {
    const stored = Number.parseFloat(grid.style.height);
    if (Number.isFinite(stored) && stored > 0) return stored;
    const measured = grid.getBoundingClientRect().height;
    return measured > 0 ? measured : 420;
  };

  const restorePreferences = () => {
    const latest = readResultPreferences();
    fontSize = Math.min(MAX_RESULT_FONT_SIZE, Math.max(MIN_RESULT_FONT_SIZE, latest.fontSize ?? DEFAULT_RESULT_FONT_SIZE));
    if (latest.width && latest.width >= MIN_RESULT_WIDTH) applyWidth(latest.width);
    else {
      options.root.style.removeProperty('width');
      options.root.style.removeProperty('max-width');
    }
    if (latest.height && latest.height >= MIN_RESULT_HEIGHT) applyHeight(latest.height);
    else grid.style.removeProperty('height');
    applyFontSize();
  };

  // ---- 拖拽调整宽高：左右对称伸缩，始终水平居中 ----
  type DragMode = 'left' | 'right' | 'bottom';
  let dragMode: DragMode | null = null;

  const startDrag = (mode: DragMode, event: PointerEvent) => {
    if (event.button !== 0) return;
    dragMode = mode;
    const startX = event.clientX;
    const startY = event.clientY;
    const startWidth = options.root.getBoundingClientRect().width;
    const startHeight = currentHeight();
    const centerX = window.innerWidth / 2;
    options.root.classList.add('is-resizing');
    document.body.classList.add('result-resizing');
    const target = event.currentTarget as HTMLElement;
    try {
      target.setPointerCapture?.(event.pointerId);
    } catch {
      // 某些环境（例如合成指针事件）没有可捕获的活动指针，拖拽仍然照常工作。
    }
    event.preventDefault();

    const onMove = (moveEvent: PointerEvent) => {
      if (mode === 'bottom') {
        applyHeight(startHeight + (moveEvent.clientY - startY));
        return;
      }
      // 以页面中心为基准：向哪一侧拖动，宽度就按该侧的位移对称变化。
      const distance = mode === 'right' ? moveEvent.clientX - startX : startX - moveEvent.clientX;
      applyWidth(startWidth + distance * 2);
      void centerX;
    };
    const onUp = () => {
      dragMode = null;
      options.root.classList.remove('is-resizing');
      document.body.classList.remove('result-resizing');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      const width = Math.round(options.root.getBoundingClientRect().width);
      const height = Math.round(currentHeight());
      // 结果区不可见时不写入零尺寸，避免污染本机展示偏好。
      writeResultPreferences({ ...(width > 0 ? { width } : {}), ...(height > 0 ? { height } : {}) });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  widthHandleLeft?.addEventListener('pointerdown', event => startDrag('left', event));
  widthHandleRight?.addEventListener('pointerdown', event => startDrag('right', event));
  heightHandle?.addEventListener('pointerdown', event => startDrag('bottom', event));

  // 键盘等价操作：方向键调整宽度与高度
  const keyboardResize = (mode: DragMode) => (event: KeyboardEvent) => {
    const step = event.shiftKey ? 40 : 16;
    if (mode === 'bottom') {
      if (event.key === 'ArrowUp') applyHeight(currentHeight() - step);
      else if (event.key === 'ArrowDown') applyHeight(currentHeight() + step);
      else return;
    } else {
      const direction = mode === 'right' ? 1 : -1;
      if (event.key === 'ArrowRight') applyWidth(options.root.getBoundingClientRect().width + step * direction * 2);
      else if (event.key === 'ArrowLeft') applyWidth(options.root.getBoundingClientRect().width - step * direction * 2);
      else return;
    }
    event.preventDefault();
    const width = Math.round(options.root.getBoundingClientRect().width);
    const height = Math.round(currentHeight());
    writeResultPreferences({ ...(width > 0 ? { width } : {}), ...(height > 0 ? { height } : {}) });
  };
  widthHandleLeft?.addEventListener('keydown', keyboardResize('left'));
  widthHandleRight?.addEventListener('keydown', keyboardResize('right'));
  heightHandle?.addEventListener('keydown', keyboardResize('bottom'));

  const changeFontSize = (delta: number) => {
    const next = Math.min(MAX_RESULT_FONT_SIZE, Math.max(MIN_RESULT_FONT_SIZE, fontSize + delta));
    if (next === fontSize) return;
    fontSize = next;
    applyFontSize();
    writeResultPreferences({ fontSize });
  };
  fontDecrease?.addEventListener('click', () => changeFontSize(-1));
  fontIncrease?.addEventListener('click', () => changeFontSize(1));
  fontReset?.addEventListener('click', () => {
    fontSize = DEFAULT_RESULT_FONT_SIZE;
    applyFontSize();
    writeResultPreferences({ fontSize });
  });

  // ---- 卡片展开：单一过渡，可在中途从当前宽度继续 ----
  const expand = (engine: SearchEngine | null) => {
    window.clearTimeout(hoverTimer);
    grid.classList.toggle('has-expanded', engine !== null);
    for (const [key, card] of cards) {
      card.classList.toggle('is-expanded', key === engine);
      card.setAttribute('aria-expanded', String(key === engine));
    }
  };

  const createCard = (engine: SearchEngine) => {
    const card = document.createElement('article');
    card.className = `result-card result-card-${engine}`;
    card.tabIndex = 0;
    card.dataset.engine = engine;
    card.setAttribute('aria-label', `${ENGINE_NAMES[engine]} 搜索结果`);
    card.innerHTML = `
      <header class="result-card-header">
        <span class="result-card-brand" data-result-brand></span>
        <span class="result-card-name">${ENGINE_NAMES[engine]}</span>
        <span class="result-card-status" data-result-status></span>
      </header>
      <div class="result-card-body" data-result-body>
        <div class="result-skeleton" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      </div>
      <footer class="result-card-actions">
        <button type="button" data-result-copy>复制内容</button>
        <button type="button" data-result-open>查看原页</button>
      </footer>`;
    const brand = card.querySelector<HTMLElement>('[data-result-brand]')!;
    const icon = options.iconFor(engine);
    if (icon) brand.append(icon);
    card.addEventListener('pointerenter', event => {
      if (event.pointerType === 'touch' || dragMode) return;
      window.clearTimeout(hoverTimer);
      hoverTimer = window.setTimeout(() => expand(engine), 120);
    });
    card.addEventListener('focusin', () => expand(engine));
    card.addEventListener('click', event => {
      if (window.matchMedia('(hover: none)').matches && !(event.target as Element).closest('button, a')) {
        expand(card.classList.contains('is-expanded') ? null : engine);
      }
    });
    card.querySelector<HTMLButtonElement>('[data-result-copy]')!.addEventListener('click', () => {
      const item = currentBatch?.items[engine];
      const text = item?.plainText || item?.content || item?.links.map(link => [link.title, link.snippet, link.url].filter(Boolean).join('\n')).join('\n\n') || '';
      if (text) options.onCopy(text);
    });
    card.querySelector<HTMLButtonElement>('[data-result-open]')!.addEventListener('click', () => {
      if (currentBatch) options.onOpen(currentBatch.batchId, engine);
    });
    grid.append(card);
    cards.set(engine, card);
    return card;
  };

  grid.addEventListener('pointerleave', event => {
    if (event.pointerType === 'touch') return;
    window.clearTimeout(hoverTimer);
    hoverTimer = window.setTimeout(() => {
      if (!grid.contains(document.activeElement)) expand(null);
    }, 100);
  });
  grid.addEventListener('focusout', () => {
    queueMicrotask(() => {
      if (!grid.contains(document.activeElement) && !grid.matches(':hover')) expand(null);
    });
  });
  close.addEventListener('click', () => {
    dismissedBatchId = currentBatch?.batchId ?? null;
    options.root.classList.add('hidden');
    options.collapsedRoot?.classList.remove('hidden');
    options.restoreButton?.setAttribute('aria-expanded', 'false');
    expand(null);
    options.onLayoutChange?.(false);
    options.restoreButton?.focus();
  });

  options.restoreButton?.addEventListener('click', () => {
    if (!currentBatch) return;
    dismissedBatchId = null;
    options.root.classList.remove('hidden');
    options.collapsedRoot?.classList.add('hidden');
    options.restoreButton?.setAttribute('aria-expanded', 'true');
    options.onLayoutChange?.(true);
    close.focus();
  });

  options.clearButton?.addEventListener('click', async () => {
    if (!currentBatch || clearing || !options.onClear) return;
    clearing = true;
    options.clearButton!.disabled = true;
    try {
      const cleared = await options.onClear(currentBatch.batchId);
      if (!cleared) return;
      currentBatch = null;
      dismissedBatchId = null;
      options.root.classList.add('hidden');
      options.collapsedRoot?.classList.add('hidden');
      expand(null);
      options.onLayoutChange?.(false);
    } finally {
      clearing = false;
      options.clearButton!.disabled = false;
    }
  });

  refreshAll?.addEventListener('click', async () => {
    if (!currentBatch || refreshing || !options.onRefreshAll) return;
    refreshing = true;
    refreshAll.disabled = true;
    refreshAll.textContent = '刷新中…';
    try {
      await options.onRefreshAll(currentBatch.batchId);
    } finally {
      refreshing = false;
      refreshAll.disabled = false;
      refreshAll.textContent = '刷新全部';
    }
  });

  // 一键复制诊断：与「刷新全部」一样直接读当前批次状态，不做任何网络或配置写入。
  copyDiagnostics?.addEventListener('click', () => {
    if (!currentBatch || !options.diagnosticsReport) return;
    options.onCopy(options.diagnosticsReport(currentBatch));
  });

  const renderItem = (item: AggregatedResultItem) => {
    const card = cards.get(item.engine) ?? createCard(item.engine);
    const status = card.querySelector<HTMLElement>('[data-result-status]')!;
    const body = card.querySelector<HTMLElement>('[data-result-body]')!;
    status.textContent = STATUS_LABELS[item.status];
    status.dataset.status = item.status;
    card.dataset.status = item.status;
    card.querySelector<HTMLButtonElement>('[data-result-open]')!.textContent = resultOpenActionLabel(item);
    const signature = JSON.stringify([item.content, item.links, item.error, item.status]);
    if (body.dataset.signature === signature) return;
    const scrollTop = body.scrollTop;
    const wasAtBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 24;
    body.replaceChildren();
    if (item.engine === 'google' && item.links.length) {
      const list = document.createElement('ol');
      list.className = 'result-link-list';
      for (const link of item.links) {
        const li = document.createElement('li');
        const anchor = document.createElement('a');
        anchor.href = link.url;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        anchor.textContent = link.title;
        li.append(anchor);
        if (link.snippet) {
          const snippet = document.createElement('p');
          snippet.className = 'result-snippet';
          snippet.textContent = link.snippet;
          li.append(snippet);
        }
        list.append(li);
      }
      body.append(list);
    } else if (item.content) {
      const content = document.createElement('div');
      content.className = 'result-content';
      renderMarkdown(content, item.content, options.onCopy);
      body.append(content);
      if (item.links.length) {
        const sources = document.createElement('div');
        sources.className = 'result-sources';
        for (const link of item.links.slice(0, 8)) {
          const anchor = document.createElement('a');
          anchor.href = link.url;
          anchor.target = '_blank';
          anchor.rel = 'noopener noreferrer';
          anchor.textContent = link.title;
          sources.append(anchor);
        }
        body.append(sources);
      }
    } else if (item.error) {
      const error = document.createElement('div');
      error.className = 'result-empty-state';
      const title = document.createElement('strong');
      title.textContent = item.error;
      error.append(title);
      if (item.status === 'failed') {
        const hint = document.createElement('span');
        hint.textContent = '可点击结果区顶部的「刷新全部」在不切换标签页的情况下重试。';
        error.append(hint);
      }
      body.append(error);
    } else {
      const skeleton = document.createElement('div');
      skeleton.className = 'result-skeleton';
      skeleton.setAttribute('aria-hidden', 'true');
      skeleton.innerHTML = '<i></i><i></i><i></i><i></i>';
      body.append(skeleton);
    }
    body.dataset.signature = signature;
    body.scrollTop = wasAtBottom ? body.scrollHeight : scrollTop;
    card.querySelector<HTMLButtonElement>('[data-result-copy]')!.disabled = !item.content && !item.links.length;
    card.querySelector<HTMLButtonElement>('[data-result-open]')!.disabled = item.tabId === undefined;
  };

  window.addEventListener('resize', () => {
    const width = options.root.getBoundingClientRect().width;
    if (width > maxWidth()) applyWidth(maxWidth());
    applyHeight(currentHeight());
  });

  restorePreferences();

  return {
    render(batch) {
      if (currentBatch?.batchId !== batch.batchId) {
        dismissedBatchId = null;
        options.collapsedRoot?.classList.add('hidden');
      }
      currentBatch = batch;
      question.textContent = batch.query;
      const items = Object.values(batch.items);
      const completed = items.filter(item => item.status === 'complete').length;
      const active = items.filter(item => item.status === 'streaming' || item.status === 'waiting' ||
        item.status === 'submitted_unconfirmed' || item.status === 'opening').length;
      const progressText = active ? `${completed}/5 已完成 · ${active} 个处理中` : `${completed}/5 已完成`;
      progress.textContent = progressText;
      if (restoreProgress) restoreProgress.textContent = progressText;
      for (const engine of ['google', 'chatgpt', 'grok', 'gemini', 'deepseek'] as SearchEngine[]) {
        renderItem(batch.items[engine]);
        const item = batch.items[engine];
        if (!item.diagnostics?.some(entry => entry.stage === 'workspace_rendered')) {
          const atMs = Math.max(0, Date.now() - batch.createdAt);
          const rendered = {
            stage: 'workspace_rendered' as const,
            ms: atMs,
            atMs,
            durationMs: 0,
            resultLength: item.plainText?.length ?? item.content.length
          };
          (item.diagnostics ??= []).push(rendered);
          chrome.runtime.sendMessage({
            type: 'RESULT_WORKSPACE_RENDERED',
            batchId: batch.batchId,
            engine,
            resultLength: rendered.resultLength
          }).catch(() => {});
        }
      }
      if (dismissedBatchId !== batch.batchId) {
        const wasHidden = options.root.classList.contains('hidden');
        options.root.classList.remove('hidden');
        options.collapsedRoot?.classList.add('hidden');
        if (wasHidden) options.onLayoutChange?.(true);
      }
    },
    hide() {
      dismissedBatchId = currentBatch?.batchId ?? null;
      options.root.classList.add('hidden');
      options.collapsedRoot?.classList.toggle('hidden', !currentBatch);
      expand(null);
      options.onLayoutChange?.(false);
    },
    reloadPreferences() {
      restorePreferences();
    }
  };
}
