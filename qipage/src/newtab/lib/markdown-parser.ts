import type { AggregatedResultItem, MultiSearchBatch, ResultStatus, SearchEngine } from '../../types';
import { ENGINE_METADATA, ENGINE_ORDER } from './search-actions';

// ============================================================================
// 白名单 Markdown AST 类型定义（零原站 HTML、零危险链接协议）
// ============================================================================

export type MarkdownInlineNode =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; children: MarkdownInlineNode[] }
  | { kind: 'em'; children: MarkdownInlineNode[] }
  | { kind: 'del'; children: MarkdownInlineNode[] }
  | { kind: 'code'; text: string }
  | { kind: 'link'; url: string; children: MarkdownInlineNode[] };

export type InlineNode = MarkdownInlineNode;

export interface MarkdownListItem {
  children: MarkdownInlineNode[];
  nested: MarkdownBlock[];
}

export type MarkdownHeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export type MarkdownBlock =
  | { kind: 'paragraph'; children: MarkdownInlineNode[] }
  | { kind: 'heading'; level: MarkdownHeadingLevel; children: MarkdownInlineNode[] }
  | { kind: 'list'; ordered: boolean; start: number; items: MarkdownListItem[] }
  | { kind: 'code'; language: string; text: string }
  | { kind: 'quote'; children: MarkdownInlineNode[] }
  | { kind: 'table'; header: MarkdownInlineNode[][]; rows: MarkdownInlineNode[][][] }
  | { kind: 'rule' };

// ============================================================================
// URL 安全校验与行内/块级解析器
// ============================================================================

/**
 * 严格白名单链接校验：仅接受合法的 `http:` 与 `https:` 协议 URL，
 * 拦截 `javascript:`、`data:`、`vbscript:`、`file:` 及畸形地址。
 */
export function isSafeHttpUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const INLINE_PATTERN =
  /(\\[\\`*_[\]<>]|`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|\*[^*\n]+\*|_[^_\n]+_|~~[^~]+~~|\[[^\]]+\]\([^)\s]+\))/g;

function unescapeMarkdown(text: string): string {
  return text.replace(/\\([\\`*_[\]<>])/g, '$1');
}

/**
 * 解析 Markdown 行内语法（粗体、斜体、删除线、行内代码、安全链接与转义字符）。
 * 任何非 http(s) 协议链接（如 `javascript:`）在解析阶段即直接降级为普通行内子节点，
 * 不会输出危险链接节点；所有原站 HTML 标签仅作为纯文本节点输出。
 */
export function parseInlineNodes(source: string): MarkdownInlineNode[] {
  const nodes: MarkdownInlineNode[] = [];
  let lastIndex = 0;

  for (const match of source.matchAll(INLINE_PATTERN)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      nodes.push({ kind: 'text', text: unescapeMarkdown(source.slice(lastIndex, index)) });
    }
    const token = match[0];
    if (token.startsWith('\\')) {
      nodes.push({ kind: 'text', text: token.slice(1) });
    } else if (token.startsWith('`')) {
      nodes.push({ kind: 'code', text: token.slice(1, -1) });
    } else if (token.startsWith('**') || token.startsWith('__')) {
      nodes.push({ kind: 'strong', children: parseInlineNodes(token.slice(2, -2)) });
    } else if (token.startsWith('~~')) {
      nodes.push({ kind: 'del', children: parseInlineNodes(token.slice(2, -2)) });
    } else if (token.startsWith('*') || token.startsWith('_')) {
      nodes.push({ kind: 'em', children: parseInlineNodes(token.slice(1, -1)) });
    } else {
      const link = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      if (link) {
        const safeUrl = link[2].trim();
        const children = parseInlineNodes(link[1]);
        if (isSafeHttpUrl(safeUrl)) {
          nodes.push({ kind: 'link', url: safeUrl, children });
        } else {
          // 拒绝 javascript: 等危险协议，安全降级为纯文本/行内节点。
          nodes.push(...children);
        }
      } else {
        nodes.push({ kind: 'text', text: unescapeMarkdown(token) });
      }
    }
    lastIndex = index + token.length;
  }

  if (lastIndex < source.length) {
    nodes.push({ kind: 'text', text: unescapeMarkdown(source.slice(lastIndex)) });
  }
  return nodes;
}

/**
 * 将行内节点树压平为纯文本（适用于摘要提取、无障碍标签与单测校验）。
 */
export function flattenInlineText(nodes: readonly MarkdownInlineNode[]): string {
  return nodes
    .map(node => {
      if (node.kind === 'text' || node.kind === 'code') return node.text;
      return flattenInlineText(node.children);
    })
    .join('');
}

const FENCE_PATTERN = /^\s*(`{3,}|~{3,})\s*(\S*)/;
const TABLE_ROW_PATTERN = /^\s*\|.*\|\s*$/;
const TABLE_DIVIDER_PATTERN = /^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/;
const HEADING_PATTERN = /^(#{1,6})\s+(.*)$/;
const QUOTE_PATTERN = /^\s*>/;
const RULE_PATTERN = /^\s*(-{3,}|\*{3,})\s*$/;
const LIST_ITEM_PATTERN = /^(\s*)(?:[-*•]|(\d+)[.)])\s+(.*)$/;
const INDENT_UNIT = 2;

function splitTableRow(line: string): MarkdownInlineNode[][] {
  return line
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map(cell => parseInlineNodes(cell.trim().replace(/\\\|/g, '|')));
}

function clampHeadingLevel(length: number): MarkdownHeadingLevel {
  return Math.min(6, Math.max(1, length)) as MarkdownHeadingLevel;
}

function parseBlocks(
  lines: string[],
  startIndex: number,
  baseIndent: number
): { blocks: MarkdownBlock[]; next: number } {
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
      const closingPattern = new RegExp(`^\\s*${marker[0]}{3,}\\s*$`);
      index += 1;
      while (index < lines.length && !closingPattern.test(lines[index])) {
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
      blocks.push({
        kind: 'heading',
        level: clampHeadingLevel(heading[1].length),
        children: parseInlineNodes(heading[2].trim())
      });
      index += 1;
      continue;
    }

    if (
      TABLE_ROW_PATTERN.test(line) &&
      index + 1 < lines.length &&
      TABLE_DIVIDER_PATTERN.test(lines[index + 1])
    ) {
      const header = splitTableRow(line);
      const rows: MarkdownInlineNode[][][] = [];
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
      blocks.push({ kind: 'quote', children: parseInlineNodes(quote.join(' ').trim()) });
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
        const itemIndent = itemMatch[1].replace(/\t/g, '  ').length;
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
        items.push({ children: parseInlineNodes(text), nested });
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
    if (paragraph.length) {
      blocks.push({ kind: 'paragraph', children: parseInlineNodes(paragraph.join(' ')) });
    } else {
      index += 1;
    }
  }

  return { blocks, next: index };
}

/**
 * 白名单 Markdown 块级与行内解析器：
 * 支持标题、段落、粗体、斜体、删除线、行内代码、嵌套列表、引用、安全链接、
 * 带语言标识的代码块、表格、分隔线；不输出原站 HTML 或危险链接协议。
 */
export function parseMarkdownBlocks(source: string): MarkdownBlock[] {
  if (!source) return [];
  return parseBlocks(source.replace(/\r\n/g, '\n').split('\n'), 0, 0).blocks;
}

// ============================================================================
// 多引擎结果展示元数据与一键汇总 Markdown 导出
// ============================================================================

export const RESULT_STATUS_LABELS: Record<ResultStatus, string> = {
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

/**
 * 单卡打开原页按钮文案：Gemini `submitted_unconfirmed` 保持专属引导“打开 Gemini 继续”。
 */
export function getResultOpenActionLabel(
  item: Pick<AggregatedResultItem, 'engine' | 'status'>
): string {
  return item.engine === 'gemini' && item.status === 'submitted_unconfirmed'
    ? '打开 Gemini 继续'
    : '查看原页';
}

/**
 * 提取单张结果卡的纯文本复制内容。
 */
export function getResultItemCopyText(item: AggregatedResultItem | undefined): string {
  if (!item) return '';
  return (
    item.plainText ||
    item.content ||
    item.links
      .map(link => [link.title, link.snippet, link.url].filter(Boolean).join('\n'))
      .join('\n\n') ||
    ''
  );
}

function escapeMarkdownBracket(text: string): string {
  return text.replace(/[[\]]/g, '\\$&');
}

/**
 * 将单个引擎的结果整理为安全 Markdown 段落（用于单卡导出与多引擎汇总）。
 */
export function formatResultItemMarkdown(item: AggregatedResultItem): string {
  const statusLabel = RESULT_STATUS_LABELS[item.status] ?? item.status;

  if (item.engine === 'google' && item.links.length > 0) {
    return item.links
      .map((link, idx) => {
        const title = escapeMarkdownBracket(link.title.trim() || link.url);
        const heading = isSafeHttpUrl(link.url) ? `${idx + 1}. [${title}](${link.url})` : `${idx + 1}. ${title}`;
        return link.snippet?.trim() ? `${heading}\n   ${link.snippet.trim()}` : heading;
      })
      .join('\n\n');
  }

  const bodyText = item.content?.trim() || item.plainText?.trim() || '';
  if (bodyText) {
    const safeSources = item.links
      .slice(0, 8)
      .filter(link => isSafeHttpUrl(link.url))
      .map(link => `- [${escapeMarkdownBracket(link.title.trim() || link.url)}](${link.url})`);
    if (safeSources.length > 0) {
      return `${bodyText}\n\n### 参考来源\n${safeSources.join('\n')}`;
    }
    return bodyText;
  }

  if (item.error?.trim()) {
    return `> [${statusLabel}] ${item.error.trim()}`;
  }

  return `> [${statusLabel}] 暂无内容`;
}

export interface FormatMultiEngineMarkdownOptions {
  /** 要导出的引擎顺序子集，默认全部 5 引擎 */
  engines?: readonly SearchEngine[];
  /** 是否包含尚无内容或失败的引擎小节，默认 true */
  includeEmpty?: boolean;
  /** 是否在顶部写入更新时间，默认 true */
  includeTimestamp?: boolean;
}

/**
 * 一键汇总多引擎结果批次为干净的 Markdown 文档（支持复制全部 5 引擎结果或导出 `.md`）。
 */
export function formatMultiEngineMarkdown(
  batch: MultiSearchBatch,
  options?: FormatMultiEngineMarkdownOptions
): string {
  const engines = options?.engines?.length ? [...options.engines] : [...ENGINE_ORDER];
  const includeEmpty = options?.includeEmpty !== false;
  const includeTimestamp = options?.includeTimestamp !== false;

  const progress = summarizeBatchProgress(batch, engines);
  const metaParts = [`启页多引擎汇总`, `${progress.completed}/${progress.total} 已完成`];
  if (includeTimestamp && Number.isFinite(batch.updatedAt)) {
    const date = new Date(batch.updatedAt);
    const pad = (n: number) => String(n).padStart(2, '0');
    metaParts.push(
      `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    );
  }

  const sections: string[] = [`# ${batch.query.trim() || '多引擎搜索结果'}\n\n> ${metaParts.join(' · ')}`];

  for (const engine of engines) {
    const item = batch.items[engine];
    if (!item) continue;
    const hasContent = Boolean(item.content?.trim() || item.plainText?.trim() || item.links.length > 0);
    if (!includeEmpty && !hasContent) continue;

    const engineName = ENGINE_METADATA[engine]?.name || engine;
    const statusLabel = RESULT_STATUS_LABELS[item.status] ?? item.status;
    sections.push(`## ${engineName}（${statusLabel}）\n\n${formatResultItemMarkdown(item)}`);
  }

  return sections.join('\n\n---\n\n');
}

export interface BatchProgressSummary {
  total: number;
  completed: number;
  active: number;
  failed: number;
  isLive: boolean;
  /** 如 `3/5 已完成 · 2 个处理中` 或 `5/5 已完成` */
  progressText: string;
  /** 严格遵守 GlassBadge 短词红线：进行中返回 `'LIVE'`，结束后返回 `null` */
  liveBadge: 'LIVE' | null;
  /** 收起态紧凑计数，如 `3/5` */
  compactRatio: string;
}

/**
 * 统计多引擎结果批次进度，供工作区顶栏与底部收起态悬浮状态岛复用。
 */
export function summarizeBatchProgress(
  batch: MultiSearchBatch | null,
  engines?: readonly SearchEngine[]
): BatchProgressSummary {
  const list = engines?.length ? [...engines] : [...ENGINE_ORDER];
  if (!batch) {
    return {
      total: list.length,
      completed: 0,
      active: 0,
      failed: 0,
      isLive: false,
      progressText: `0/${list.length} 已完成`,
      liveBadge: null,
      compactRatio: `0/${list.length}`
    };
  }

  const items = list
    .map(engine => batch.items[engine])
    .filter((item): item is AggregatedResultItem => Boolean(item));
  const total = items.length || list.length;
  const completed = items.filter(item => item.status === 'complete').length;
  const active = items.filter(
    item =>
      item.status === 'streaming' ||
      item.status === 'waiting' ||
      item.status === 'submitted_unconfirmed' ||
      item.status === 'opening'
  ).length;
  const failed = items.filter(
    item =>
      item.status === 'failed' ||
      item.status === 'need_login' ||
      item.status === 'need_permission' ||
      item.status === 'closed'
  ).length;

  return {
    total,
    completed,
    active,
    failed,
    isLive: active > 0,
    progressText:
      active > 0 ? `${completed}/${total} 已完成 · ${active} 个处理中` : `${completed}/${total} 已完成`,
    liveBadge: active > 0 ? 'LIVE' : null,
    compactRatio: `${completed}/${total}`
  };
}
