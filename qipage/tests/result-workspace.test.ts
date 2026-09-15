import { describe, expect, it } from 'vitest';
import { parseMarkdown, resultOpenActionLabel, buildDiagnosticsReport } from '../src/newtab/result-workspace';
import type { AggregatedResultItem, MultiSearchBatch } from '../src/types';

/**
 * 结果区渲染的 Markdown 子集必须覆盖采集端实际产出的结构：
 * 标题、段落、粗体、斜体、嵌套列表、引用、链接、代码块与表格。
 * 解析结果只生成白名单 DOM，任何原站 HTML 都只能作为文本出现。
 */

type Block = ReturnType<typeof parseMarkdown>[number];
type Inline = { kind: string; text?: string; url?: string; children?: Inline[] };

const flatten = (nodes: Inline[] | undefined): string =>
  (nodes ?? []).map(node => node.kind === 'text' ? node.text ?? '' : node.kind === 'code' ? node.text ?? '' : flatten(node.children)).join('');

describe('result workspace markdown', () => {
  it('uses a continuation action for an unconfirmed Gemini submission', () => {
    expect(resultOpenActionLabel({ engine: 'gemini', status: 'submitted_unconfirmed' }))
      .toBe('打开 Gemini 继续');
    expect(resultOpenActionLabel({ engine: 'gemini', status: 'complete' })).toBe('查看原页');
    expect(resultOpenActionLabel({ engine: 'chatgpt', status: 'submitted_unconfirmed' })).toBe('查看原页');
  });
  it('parses headings, paragraphs and inline emphasis', () => {
    const blocks = parseMarkdown('# 结论\n\n先解决**采集可靠性**，再优化*阅读体验*。');
    expect(blocks[0]).toMatchObject({ kind: 'heading', level: 1 });
    const paragraph = blocks[1] as Extract<Block, { kind: 'paragraph' }>;
    expect(paragraph.kind).toBe('paragraph');
    expect(paragraph.children.map(node => node.kind)).toEqual(['text', 'strong', 'text', 'em', 'text']);
  });

  it('nests deeper-indented list items inside their parent item', () => {
    const blocks = parseMarkdown([
      '1. 后台标签页不要依赖 innerText',
      '2. 用 DOM 遍历得到结构',
      '   - 标题、列表、表格',
      '   - 代码块与链接',
      '',
      '结尾段落'
    ].join('\n'));

    const list = blocks[0] as Extract<Block, { kind: 'list' }>;
    expect(list.kind).toBe('list');
    expect(list.ordered).toBe(true);
    expect(list.items).toHaveLength(2);
    expect(flatten(list.items[0].children)).toBe('后台标签页不要依赖 innerText');
    expect(list.items[1].nested).toHaveLength(1);
    const nested = list.items[1].nested[0] as Extract<Block, { kind: 'list' }>;
    expect(nested.ordered).toBe(false);
    expect(nested.items.map(item => flatten(item.children))).toEqual(['标题、列表、表格', '代码块与链接']);
    expect(blocks.at(-1)).toMatchObject({ kind: 'paragraph' });
  });

  it('keeps code fences verbatim and never treats them as blocks', () => {
    const blocks = parseMarkdown('```ts\nconst a = 1;\n\n# 不是标题\n```');
    expect(blocks).toEqual([{ kind: 'code', language: 'ts', text: 'const a = 1;\n\n# 不是标题' }]);
  });

  it('parses quotes, tables and links', () => {
    const blocks = parseMarkdown([
      '> 思考过程必须排除。',
      '',
      '| 引擎 | 风险 |',
      '| --- | --- |',
      '| DeepSeek | 思考区与答案同容器 |',
      '',
      '参考 [Chrome 文档](https://developer.chrome.com/docs/extensions/)。'
    ].join('\n'));

    expect(blocks[0].kind).toBe('quote');
    const table = blocks[1] as Extract<Block, { kind: 'table' }>;
    expect(table.header).toHaveLength(2);
    expect(table.header.map(cell => flatten(cell)).join('')).toBe('引擎风险');
    expect(table.rows).toHaveLength(1);
    expect(flatten(table.rows[0][0])).toBe('DeepSeek');

    const paragraph = blocks[2] as Extract<Block, { kind: 'paragraph' }>;
    const link = paragraph.children.find(node => node.kind === 'link') as Extract<Inline, { kind: 'link' }>;
    expect(link.url).toBe('https://developer.chrome.com/docs/extensions/');
  });

  it('renders attacker-controlled HTML as literal text', () => {
    const blocks = parseMarkdown('\\<img src=x onerror="alert(1)"\\> 与 \\*\\*加粗\\*\\*');
    const paragraph = blocks[0] as Extract<Block, { kind: 'paragraph' }>;
    expect(flatten(paragraph.children)).toBe('<img src=x onerror="alert(1)"> 与 **加粗**');
    // 只有 text 节点，没有任何 HTML/元素节点进入结果树
    expect(paragraph.children.every(node => node.kind === 'text')).toBe(true);
  });

  it('marks non-http links so the renderer can refuse them', () => {
    const blocks = parseMarkdown('[点我](javascript:alert(1))');
    const paragraph = blocks[0] as Extract<Block, { kind: 'paragraph' }>;
    const link = paragraph.children.find(node => node.kind === 'link') as Extract<Inline, { kind: 'link' }>;
    expect(link.url.startsWith('javascript:')).toBe(true);
  });
});

describe('diagnostics report', () => {
  const batch = (overrides: Partial<AggregatedResultItem> = {}) => ({
    batchId: 'batch_1',
    query: 'SECRET_QUESTION_TEXT',
    createdAt: 1,
    updatedAt: 2,
    items: {
      google: { engine: 'google', status: 'complete', content: '', links: [], updatedAt: 2 },
      chatgpt: { engine: 'chatgpt', status: 'complete', content: '', links: [], updatedAt: 2 },
      grok: { engine: 'grok', status: 'complete', content: '', links: [], updatedAt: 2 },
      gemini: {
        engine: 'gemini',
        status: 'submitted_unconfirmed',
        content: 'SECRET_ANSWER_TEXT',
        plainText: 'SECRET_ANSWER_TEXT',
        links: [],
        updatedAt: 2,
        errorCode: 'submission_unconfirmed',
        diagnostics: [
          { stage: 'submission_dispatched', ms: 91, nativeVisibility: 'hidden', schedulingDelayMs: 3 },
          {
            stage: 'submitted_unconfirmed',
            ms: 30000,
            nativeVisibility: 'hidden',
            delivery: {
              windowMs: 2000, rafFrames: 0, timerTurns: 0, idleCallbacks: 0, idleDeadlineMs: 0,
              postTaskCallbacks: 0, postTaskDelayMs: 0, messageTurns: 0, intersectionCallbacks: 0,
              transitionEvents: 0, animationEvents: 0, completedResourceEntries: 0, completedRpcEntries: 0, errorBeacons: 0,
              pageErrors: 1, errorSignatures: ['TypeError: x is not a function\n  at file.js:10:20'],
              stalledFiniteAnimations: 2,
              editorFocused: true, selectionInEditor: true, sendControlMounted: true, sendControlEnabled: true,
              enterDefaultPrevented: true, enterHandledByPage: true, editorRetainedInput: true,
              userActivationActive: false, documentHasFocus: false
            }
          }
        ],
        ...overrides
      },
      deepseek: { engine: 'deepseek', status: 'complete', content: '', links: [], updatedAt: 2 }
    }
  }) as unknown as MultiSearchBatch;

  it('reports version, statuses and the delivery probe', () => {
    const report = JSON.parse(buildDiagnosticsReport(batch(), '1.1.10'));
    expect(report.v).toBe('1.1.10');
    expect(report.engines.gemini.status).toBe('submitted_unconfirmed');
    expect(report.engines.gemini.errorCode).toBe('submission_unconfirmed');
    const entry = report.engines.gemini.diagnostics.at(-1);
    expect(entry.delivery.completedResourceEntries).toBe(0);
    expect(entry.delivery.userActivationActive).toBe(false);
    expect(entry.delivery.documentHasFocus).toBe(false);
    expect(entry.nativeVisibility).toBeUndefined(); // 落盘字段名是 vis，保持与既有诊断一致
    expect(entry.vis).toBe('hidden');
  });

  it('never includes the question, the answer, or any URL', () => {
    const json = buildDiagnosticsReport(batch(), '1.1.10');
    expect(json).not.toContain('SECRET_QUESTION_TEXT');
    expect(json).not.toContain('SECRET_ANSWER_TEXT');
    expect(json).not.toContain('batch_1');
    expect(json).not.toMatch(/https?:\/\//);
  });
});

describe('delivery probe error signatures', () => {
  it('carries bounded redacted signatures and no raw urls', () => {
    const long = 'TypeError: boom\n    at https://gemini.gstatic.com/_/mss/boq-bard-web/x.js:10:20\n    at ' + 'z'.repeat(500);
    const json = buildDiagnosticsReport({
      batchId: 'b', query: 'SECRET', createdAt: 1, updatedAt: 1,
      items: {
        gemini: {
          engine: 'gemini', status: 'submitted_unconfirmed', content: '', links: [], updatedAt: 1,
          diagnostics: [{
            stage: 'submitted_unconfirmed', ms: 1,
            delivery: {
              windowMs: 2000, rafFrames: 0, timerTurns: 3, idleCallbacks: 3, idleDeadlineMs: 0,
              postTaskCallbacks: 0, postTaskDelayMs: 0, messageTurns: 200, intersectionCallbacks: 0,
              transitionEvents: 0, animationEvents: 0, completedResourceEntries: 0, completedRpcEntries: 0,
              errorBeacons: 0, pageErrors: 1, errorSignatures: [long.slice(0, 180)],
              stalledFiniteAnimations: 3, editorFocused: true, selectionInEditor: true,
              sendControlMounted: true, sendControlEnabled: true, enterDefaultPrevented: null,
              enterHandledByPage: true, editorRetainedInput: true,
              userActivationActive: false, documentHasFocus: false
            }
          }]
        }
      }
    } as unknown as MultiSearchBatch, '1.1.12');
    expect(json).not.toMatch(/https?:\/\//);
    expect(json).not.toContain('SECRET');
    const report = JSON.parse(json);
    const signatures = report.engines.gemini.diagnostics[0].delivery.errorSignatures;
    expect(Array.isArray(signatures)).toBe(true);
    expect(signatures.length).toBeLessThanOrEqual(2);
    expect(signatures[0].length).toBeLessThanOrEqual(180);
  });
});
