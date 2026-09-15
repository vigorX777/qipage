import type { NativeVisibility, ResultDiagnostic, ResultStage, ResultStatus, SearchEngine } from '../types';

/**
 * Runs inside an engine tab. It observes only rendered text and sends plain,
 * structured data back to the extension; no page HTML is returned.
 *
 * Design notes from the v1.1 field failures:
 * - Background tabs are not painted, so `innerText` and `offsetParent` are not
 *   reliable there. Every read therefore goes through the DOM tree walk below,
 *   which yields identical text whether the tab is visible or hidden.
 * - Reasoning blocks (DeepSeek `.ds-think-content`, 思考过程) must never be
 *   reported as the final answer.
 * - The collector stays installed after completion so the newtab page can ask
 *   for a re-read without sending the question again.
 */

type CollectorHandles = { batchId: string; collect: (force?: boolean) => void; stop: () => void };
type CollectorWindow = Window & {
  __qipageCollector?: CollectorHandles;
  __qipageLastBaseline?: { batchId: string; content: string };
};

export function installResultCollector(
  batchId: string,
  engine: SearchEngine,
  baselineContent = '',
  query = '',
  captureBaseline = true,
  batchCreatedAt = Date.now()
): { success: boolean; status: string; stage?: ResultStage } {
  const collectorWindow = window as CollectorWindow;
  if (collectorWindow.__qipageCollector?.batchId === batchId) {
    return { success: true, status: 'already_installed' };
  }
  collectorWindow.__qipageCollector?.stop();

  const startedAt = Date.now();
  const TIMEOUT_MS = 5 * 60 * 1000;
  let deadline = startedAt + TIMEOUT_MS;
  const STABLE_COMPLETE_MS = engine === 'grok' ? 4000 : engine === 'gemini' || engine === 'deepseek' ? 3000 : 1600;
  let lastDeliveredSignature = '';
  let inFlightSignature = '';
  let queuedDelivery: { signature: string; message: Record<string, unknown> } | undefined;
  let latestContent = '';
  let lastChangedAt = Date.now();
  let stopped = false;
  let hasNewContent = !baselineContent;
  let pendingTimer: number | undefined;
  const diagnostics: ResultDiagnostic[] = [];
  const askedBaseline = collectorWindow.__qipageLastBaseline?.batchId === batchId
    ? collectorWindow.__qipageLastBaseline.content
    : '';
  const baseline = baselineContent || askedBaseline;
  const normalizedQuery = query.replace(/\s+/g, ' ').trim();
  const isOnlyUserQuery = (text: string) =>
    Boolean(normalizedQuery) && text.replace(/\s+/g, ' ').trim() === normalizedQuery;

  const readNativeVisibility = (): NativeVisibility => {
    const value = document.visibilityState;
    return value === 'visible' || value === 'hidden' || value === 'prerender' ? value : 'unknown';
  };

  const mark = (stage: ResultStage) => {
    const now = Date.now();
    const at = now - startedAt;
    const previous = diagnostics[diagnostics.length - 1];
    if (previous && previous.stage === stage) return;
    diagnostics.push({
      stage,
      ms: at,
      atMs: Math.max(0, now - batchCreatedAt),
      durationMs: Math.max(0, at),
      nativeVisibility: readNativeVisibility(),
      resultLength: 0
    });
  };

  /** Last diagnostic stage; used when a caller does not pass one explicitly. */
  const currentStage = (): ResultStage =>
    diagnostics.length ? diagnostics[diagnostics.length - 1].stage : 'injected';

  const send = (
    status: ResultStatus,
    content = '',
    links: Array<{ title: string; url: string; snippet?: string }> = [],
    extra: { error?: string; errorCode?: string; stage?: ResultStage; plainText?: string } = {}
  ) => {
    const stage = extra.stage ?? currentStage();
    const currentDiagnostic = diagnostics[diagnostics.length - 1];
    if (currentDiagnostic?.stage === stage) {
      currentDiagnostic.resultLength = Math.min(200_000, (extra.plainText ?? content).length);
    }
    const payload = {
      status,
      content,
      links,
      error: extra.error ?? '',
      errorCode: extra.errorCode ?? '',
      stage
    };
    if (content) latestContent = content;
    const snapshotLength = Math.min(200_000, (extra.plainText ?? content).length);
    const message = {
      type: 'RESULT_COLLECTOR_UPDATE',
        batchId,
        engine,
        status,
        content,
        links,
        error: extra.error,
        errorCode: extra.errorCode,
        stage,
        plainText: extra.plainText,
      diagnostics: [
        ...diagnostics,
        {
          stage: 'collector_snapshot' as const,
          ms: Date.now() - startedAt,
          atMs: Math.max(0, Date.now() - batchCreatedAt),
          durationMs: 0,
          nativeVisibility: readNativeVisibility(),
          resultLength: snapshotLength
        }
      ]
    };
    const signature = JSON.stringify({ ...payload, plainText: extra.plainText ?? '' });
    if (signature === lastDeliveredSignature) return;
    if (inFlightSignature) {
      if (signature !== inFlightSignature) queuedDelivery = { signature, message };
      return;
    }
    const deliver = (delivery: { signature: string; message: Record<string, unknown> }): void => {
      inFlightSignature = delivery.signature;
      try {
        const pending = chrome.runtime.sendMessage(delivery.message);
        if (!pending || typeof (pending as Promise<unknown>).then !== 'function') {
          lastDeliveredSignature = delivery.signature;
          inFlightSignature = '';
          const next = queuedDelivery;
          queuedDelivery = undefined;
          if (next && next.signature !== lastDeliveredSignature) deliver(next);
          return;
        }
        Promise.resolve(pending).then(response => {
          if ((response as { success?: boolean } | undefined)?.success === false) {
            throw new Error('collector update rejected');
          }
          lastDeliveredSignature = delivery.signature;
          inFlightSignature = '';
          const next = queuedDelivery;
          queuedDelivery = undefined;
          if (next && next.signature !== lastDeliveredSignature) deliver(next);
        }).catch(() => {
          inFlightSignature = '';
          // Keep the newest snapshot queued. A later MutationObserver callback or
          // workspace pulse retries it without creating a tight failure loop.
          if (!queuedDelivery) queuedDelivery = delivery;
        });
      } catch {
        inFlightSignature = '';
        if (!queuedDelivery) queuedDelivery = delivery;
      }
    };
    const retry = queuedDelivery?.signature === signature ? queuedDelivery : { signature, message };
    queuedDelivery = undefined;
    deliver(retry);
  };

  /** True when the node or one of its ancestors is display:none (layout-free check). */
  const isRendered = (element: Element): boolean => {
    let node: Element | null = element;
    while (node) {
      if (node instanceof HTMLElement && node.style && node.style.display === 'none') return false;
      try {
        if (window.getComputedStyle(node).display === 'none') return false;
      } catch {
        // Detached nodes may not resolve computed style; keep walking.
      }
      node = node.parentElement;
    }
    return true;
  };

  /**
   * Visibility without layout metrics: background tabs report `offsetParent` as
   * null and a zero-size rect, so geometry must not be used here.
   */
  const visible = (element: Element): element is HTMLElement => {
    const node = element as HTMLElement;
    if (!(node instanceof HTMLElement)) return false;
    if (!node.isConnected) return false;
    if (node.hidden) return false;
    if (node.getAttribute('aria-hidden') === 'true') return false;
    return isRendered(node);
  };

  const hasText = (element: Element) => (element.textContent ?? '').trim().length > 0;

  const pickAll = (selectors: readonly string[]): HTMLElement[] => {
    for (const selector of selectors) {
      let nodes: NodeListOf<Element>;
      try {
        nodes = document.querySelectorAll(selector);
      } catch {
        continue;
      }
      const matches: HTMLElement[] = [];
      for (const node of Array.from(nodes)) {
        if (!visible(node)) continue;
        if (!hasText(node)) continue;
        matches.push(node as unknown as HTMLElement);
      }
      if (matches.length) return matches;
    }
    return [];
  };

  // ==========================================
  // 页面结构描述（2026-09 实站核对）
  // ==========================================
  const ANSWER_SELECTORS: Record<string, readonly string[]> = {
    chatgpt: [
      '[data-message-author-role="assistant"] .markdown',
      '[data-message-author-role="assistant"]',
      'article[data-testid^="conversation-turn-"] .markdown'
    ],
    grok: [
      'article[aria-label="Grok"]',
      'article[aria-label*="Grok 的回答"]',
      '[data-testid="message-bubble"][data-role="assistant"]',
      '[data-testid="message-bubble"] [data-testid="markdown"]',
      '[data-testid="markdown"]',
      '.response-content-markdown',
      '.prose'
    ],
    gemini: [
      'model-response .markdown-main-panel',
      'model-response .model-response-text',
      'model-response message-content',
      'model-response'
    ],
    deepseek: [
      '.ds-assistant-message-main-content',
      '.ds-markdown:not(.ds-think-content):not(.ds-think-content *)',
      '[class*="ds-markdown"]:not([class*="think"])'
    ]
  };

  /** Reasoning / thinking blocks that must never be reported as the answer. */
  const THINKING_SELECTORS: Record<string, readonly string[]> = {
    chatgpt: ['[data-message-author-role="assistant"] [class*="reasoning"]', '[class*="thinking"]'],
    grok: ['[data-testid="thinking"]', '[data-testid*="reasoning"]', '[class*="think"]'],
    gemini: ['model-thoughts', '.thoughts-content', '[class*="thought"]'],
    deepseek: ['.ds-think-content']
  };

  /** Never read the composer, uploads, banners or file previews as an answer. */
  const EXCLUDED_SELECTORS = [
    'form',
    'footer',
    'textarea',
    '[contenteditable="true"]',
    '[role="textbox"]',
    '[data-testid*="composer"]',
    '[data-testid*="upload"]',
    '[class*="query-bar"]',
    '[class*="chat-input"]',
    '[class*="think"]'
  ];

  const GLOBAL_THINKING = '.ds-think-content, [class*="ds-think-content"], [data-testid="thinking"], model-thoughts';

  const insideExcluded = (element: Element): boolean =>
    EXCLUDED_SELECTORS.some(selector => {
      try {
        return element.closest(selector) !== null;
      } catch {
        return false;
      }
    });

  const isThinking = (element: Element): boolean => {
    const selectors = [...(THINKING_SELECTORS[engine] ?? []), GLOBAL_THINKING];
    return selectors.some(selector => {
      try {
        return element.closest(selector) !== null;
      } catch {
        return false;
      }
    });
  };

  // ==========================================
  // 可见性无关的文本与结构提取
  // ==========================================
  const BLOCK_TAGS = new Set([
    'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DD', 'DETAILS', 'DIV', 'DL', 'DT', 'FIELDSET',
    'FIGCAPTION', 'FIGURE', 'FOOTER', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR',
    'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TBODY', 'TD', 'TFOOT', 'TH',
    'THEAD', 'TR', 'UL'
  ]);

  const CONTENT_NOISE = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'CANVAS', 'IFRAME', 'BUTTON']);

  /** Block-preserving plain text: newline at every block boundary, no layout use. */
  const plainText = (element: Element): string => {
    let out = '';
    const walk = (node: Node) => {
      if (node.nodeType === 3) {
        out += node.nodeValue ?? '';
        return;
      }
      if (node.nodeType !== 1) return;
      const el = node as Element;
      if (el !== element && isThinking(el)) return;
      const tag = el.tagName;
      if (CONTENT_NOISE.has(tag)) return;
      const isBlock = BLOCK_TAGS.has(tag);
      if (isBlock && out && !out.endsWith('\n')) out += '\n';
      if (tag === 'BR') out += '\n';
      for (const child of Array.from(el.childNodes)) walk(child);
      if (isBlock && out && !out.endsWith('\n')) out += '\n';
    };
    walk(element);
    return out.replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  };

  const collectLinks = (root: Element) => Array.from(root.querySelectorAll<HTMLAnchorElement>('a[href]'))
    .map(anchor => ({
      title: plainText(anchor).slice(0, 300) || (anchor.getAttribute('aria-label') ?? '').slice(0, 300),
      url: anchor.href
    }))
    .filter(link => link.title && /^https?:\/\//i.test(link.url))
    .slice(0, 20);

  /** 转义会干扰 Markdown 结构或可能被误读为 HTML 的字符。 */
  const escapeMarkdown = (text: string) => text.replace(/([\\`*_[\]<>])/g, '\\$1');

  const inlineOf = (node: Node): string => {
    if (node.nodeType === 3) return escapeMarkdown((node.nodeValue ?? '').replace(/\s+/g, ' '));
    if (node.nodeType !== 1) return '';
    const el = node as Element;
    if (isThinking(el)) return '';
    const tag = el.tagName;
    if (CONTENT_NOISE.has(tag)) return '';
    if (tag === 'BR') return '\n';
    const inner = Array.from(el.childNodes).map(inlineOf).join('').trim();
    if (!inner) return '';
    switch (tag) {
      case 'STRONG':
      case 'B':
        return `**${inner}**`;
      case 'EM':
      case 'I':
        return `*${inner}*`;
      case 'DEL':
      case 'S':
        return `~~${inner}~~`;
      case 'CODE':
        return `\`${inner.replace(/`/g, "'")}\``;
      case 'A': {
        const href = (el as HTMLAnchorElement).href;
        return /^https?:\/\//i.test(href) ? `[${inner}](${href})` : inner;
      }
      default:
        return inner;
    }
  };

  const listItemMarkdown = (item: Element, ordered: boolean, index: number, start: number, indent: string): string => {
    const bullet = ordered ? `${start + index}. ` : '- ';
    const chunks: string[] = [];
    for (const child of Array.from(item.childNodes)) {
      const el = child.nodeType === 1 ? child as Element : null;
      if (el && (el.tagName === 'UL' || el.tagName === 'OL')) continue;
      const text = inlineOf(child).trim();
      if (text) chunks.push(text);
    }
    const head = `${indent}${bullet}${chunks.join(' ') || inlineOf(item).trim()}`.trimEnd();
    const nested: string[] = [];
    for (const child of Array.from(item.children)) {
      if (child.tagName === 'UL' || child.tagName === 'OL') nested.push(renderList(child, `${indent}  `));
    }
    return [head, ...nested.filter(Boolean)].join('\n');
  };

  function renderList(list: Element, indent: string): string {
    const ordered = list.tagName === 'OL';
    const start = ordered ? Number((list as HTMLOListElement).start) || 1 : 1;
    const items = Array.from(list.children).filter(child => child.tagName === 'LI');
    return items
      .map((item, index) => listItemMarkdown(item, ordered, index, start, indent))
      .filter(Boolean)
      .join('\n');
  }

  /** 表格单元格只保留单行内联内容，避免换行破坏表格结构。 */
  const cellMarkdown = (cell: Element) => inlineOf(cell).replace(/\s*\n\s*/g, ' ').trim().replace(/\|/g, '\\|');

  const renderTable = (table: Element): string => {
    const rows = Array.from(table.querySelectorAll('tr')).map(row =>
      Array.from(row.querySelectorAll('th, td')).map(cellMarkdown)
    ).filter(row => row.length);
    if (!rows.length) return '';
    const columns = Math.max(...rows.map(row => row.length));
    const pad = (row: string[]) => `| ${Array.from({ length: columns }, (_, index) => row[index] ?? '').join(' | ')} |`;
    const divider = `| ${Array.from({ length: columns }, () => '---').join(' | ')} |`;
    return [pad(rows[0]), divider, ...rows.slice(1).map(pad)].join('\n');
  };

  const BLOCK_LEVEL = new Set(['DIV', 'P', 'UL', 'OL', 'TABLE', 'PRE', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HR', 'SECTION', 'ARTICLE', 'FIGURE']);

  const renderBlock = (node: Node): string => {
    if (node.nodeType === 3) return escapeMarkdown((node.nodeValue ?? '').replace(/\s+/g, ' ').trim());
    if (node.nodeType !== 1) return '';
    const el = node as Element;
    if (isThinking(el)) return '';
    const tag = el.tagName;
    if (CONTENT_NOISE.has(tag)) return '';
    switch (tag) {
      case 'H1': case 'H2': case 'H3': case 'H4': case 'H5': case 'H6': {
        const text = inlineOf(el).trim();
        return text ? `${'#'.repeat(Number(tag[1]))} ${text}\n\n` : '';
      }
      case 'P': {
        const text = inlineOf(el).trim();
        return text ? `${text}\n\n` : '';
      }
      case 'PRE': {
        const code = el.textContent ?? '';
        if (!code.trim()) return '';
        const language = el.querySelector('code')?.className?.match(/language-([\w+#-]+)/)?.[1] ?? '';
        return `\`\`\`${language}\n${code.replace(/\n+$/, '')}\n\`\`\`\n\n`;
      }
      case 'UL': case 'OL': {
        const list = renderList(el, '');
        return list ? `${list}\n\n` : '';
      }
      case 'TABLE': {
        const table = renderTable(el);
        return table ? `${table}\n\n` : '';
      }
      case 'BLOCKQUOTE': {
        const quote = blockText(el).trim();
        return quote ? `${quote.split('\n').map(line => `> ${line}`).join('\n')}\n\n` : '';
      }
      case 'HR':
        return '---\n\n';
      default: {
        if (BLOCK_LEVEL.has(tag)) return blockText(el);
        const text = inlineOf(el).trim();
        return text ? `${text}\n\n` : '';
      }
    }
  };

  function blockText(root: Element): string {
    // 列表必须整体渲染，列表项需要父级序号与层级才能生成正确的 Markdown。
    if (root.tagName === 'UL' || root.tagName === 'OL') return renderList(root, '');
    const blocks: string[] = [];
    let inline: string[] = [];
    const flushInline = () => {
      const text = inline.join('').replace(/\s+/g, ' ').trim();
      if (text) blocks.push(`${text}\n\n`);
      inline = [];
    };
    for (const child of Array.from(root.childNodes)) {
      if (child.nodeType === 1) {
        const el = child as Element;
        if (BLOCK_LEVEL.has(el.tagName) || CONTENT_NOISE.has(el.tagName)) {
          flushInline();
          const rendered = renderBlock(child);
          if (rendered.trim()) blocks.push(rendered);
          continue;
        }
      }
      inline.push(inlineOf(child));
    }
    flushInline();
    return blocks.join('');
  }

  const toMarkdown = (root: Element): string => blockText(root)
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // ==========================================
  // 生成状态判断
  // ==========================================
  const BUSY_SELECTORS = [
    'button[data-testid="stop-button"]',
    'button[data-testid="stop-generating-button"]',
    'button[data-testid*="stop"]',
    'button[aria-label="Stop"]',
    'button[aria-label="停止"]',
    'button[aria-label="停止回答"]',
    'button[aria-label="停止生成"]',
    'button[aria-label="Stop response"]',
    'button[aria-label="Stop generating"]',
    'button[aria-label*="Stop generating"]',
    '[role="button"][aria-label="停止"]',
    '[role="button"][aria-label*="停止生成"]'
  ];

  /** `innerText` is meaningless in a background tab, so match on attributes only. */
  const isBusy = (): boolean => BUSY_SELECTORS.some(selector => {
    try {
      const element = document.querySelector(selector);
      return element !== null && visible(element) && !(element as HTMLButtonElement).disabled;
    } catch {
      return false;
    }
  });

  // ==========================================
  // 本轮回答定位
  // ==========================================
  /** 记录采集器安装时已有节点的内容；站点复用同一节点流式写入时仍能识别新回答。 */
  const baselineNodes = new WeakMap<Element, string>();

  const answerPool = (): HTMLElement[] => {
    const all = pickAll(ANSWER_SELECTORS[engine] ?? []);
    return all.filter(candidate => !insideExcluded(candidate) && !isThinking(candidate));
  };

  // 安装瞬间记录历史回答。节点未变化时排除，内容变化后允许作为本轮结果。
  if (captureBaseline) {
    for (const candidate of answerPool()) baselineNodes.set(candidate, plainText(candidate));
  }

  const NO_ANSWER_TEXT = ['正在思考', '思考中', '正在生成', '生成中', 'Thinking', 'Thinking...'];

  const pickAnswer = (): { element: HTMLElement | null; reason: 'baseline' | 'text' | 'none' } => {
    const pool = answerPool();
    if (!pool.length) return { element: null, reason: 'none' };
    for (let index = pool.length - 1; index >= 0; index--) {
      const element = pool[index];
      const text = plainText(element);
      if (!text) continue;
      // Generic prose selectors can also match the user's prompt on Grok and Gemini.
      // Never expose an exact copy of the submitted question as an assistant answer.
      if (isOnlyUserQuery(text)) continue;
      const initialText = baselineNodes.get(element);
      if (initialText !== undefined && text === initialText) continue;
      if (!hasNewContent && baseline && text === baseline) continue;
      if (NO_ANSWER_TEXT.some(placeholder => text.length <= 12 && text.includes(placeholder))) continue;
      return { element, reason: baseline ? 'baseline' : 'text' };
    }
    return { element: null, reason: baseline ? 'baseline' : 'text' };
  };

  const lastContent = (): string => {
    return latestContent;
  };

  /**
   * Grok 会在搜索／思考阶段长时间没有文字变化，单凭“静止一段时间”会误报完成。
   * 完成后当前回答旁会出现重新生成操作。复制按钮可能在流式生成期间就存在，
   * 因而不能作为完成证据，否则一次较长的思考停顿就会被误判为最终答案。
   */
  const hasCompletionEvidence = (answer: Element): boolean => {
    if (engine === 'gemini') {
      const response = answer.closest('model-response');
      if (!response) return false;
      return ['button[aria-label="重做"]', 'button[aria-label="Redo"]',
        'button[aria-label*="Regenerate"]'].some(selector => {
        const button = response.querySelector(selector);
        return button !== null && visible(button) && !(button as HTMLButtonElement).disabled;
      });
    }
    if (engine === 'deepseek') {
      const boundary = answer.closest('[data-virtual-list-item-key]') ?? answer.parentElement;
      if (!boundary) return false;
      const semanticSelectors = [
        '[role="button"][aria-label*="重新生成"]',
        '[role="button"][aria-label*="Regenerate"]',
        '[role="button"][title*="重新生成"]',
        '[role="button"][title*="Regenerate"]'
      ];
      if (semanticSelectors.some(selector => boundary.querySelector(selector))) return true;
      // Current DeepSeek action buttons have no accessible name. Keep the fallback
      // scoped to this answer and version it by the regenerate icon path.
      return Array.from(boundary.querySelectorAll<HTMLElement>('[role="button"][aria-disabled]'))
        .some(button => button.getAttribute('aria-disabled') !== 'true' &&
          button.querySelector('svg path[d^="M7.92136 0.349152"]') !== null);
    }
    if (engine !== 'grok') return true;
    const boundary = answer.closest('article, [role="article"], [data-testid="message-bubble"]');
    const roots: Element[] = [];
    if (boundary) roots.push(boundary);
    else {
      roots.push(answer);
      if (answer.parentElement) roots.push(answer.parentElement);
      if (answer.parentElement?.parentElement) roots.push(answer.parentElement.parentElement);
    }
    const selectors = [
      'button[data-testid*="regenerate"]',
      'button[aria-label*="Regenerate"]',
      'button[aria-label*="重新生成"]',
      'button[aria-label*="Try again"]',
      'button[aria-label*="重试"]'
    ];
    for (const root of roots) {
      if (selectors.some(selector => {
        try { return root.querySelector(selector) !== null; } catch { return false; }
      })) return true;
      const actionText = Array.from(root.querySelectorAll('button'))
        .map(button => (button.textContent ?? '').trim())
        .some(text => text === 'Regenerate' || text === '重新生成' || text === 'Try again' || text === '重试');
      if (actionText) return true;
    }
    return false;
  };

  const collectGoogle = () => {
    const results: Array<{ title: string; url: string; snippet?: string }> = [];
    const seen = new Set<string>();
    const anchors = document.querySelectorAll<HTMLAnchorElement>('#search a:has(h3), #rso a:has(h3)');
    const SNIPPET_SELECTORS = [
      '[data-sncf]',
      '[data-content-feature="1"]',
      '.VwiC3b',
      '.yXK7lf',
      '.lEBKkf',
      '.s3v9rd',
      '.IsZvec',
      'div[style*="-webkit-line-clamp"]',
      'div[data-snf]',
      'div[data-snc]',
      '.BNeawe'
    ].join(', ');

    for (const anchor of anchors) {
      const title = anchor.querySelector('h3')?.textContent?.trim().slice(0, 500) ?? '';
      const url = anchor.href;
      if (!title || !/^https?:\/\//i.test(url) || seen.has(url)) continue;
      seen.add(url);

      // 定位包含标题与摘要的结果卡片（注意：不能将 [data-snhf] 作为卡片，因为它是标题专属特征容器）
      const headerFeature = anchor.closest('[data-snhf]');
      const card = anchor.closest('.MjjYud, .g, .tF2Cxc, [data-hveid]:not(a), #rso > div')
        ?? headerFeature?.parentElement
        ?? anchor.closest('.yuRUbf')?.parentElement
        ?? anchor.parentElement?.parentElement?.parentElement
        ?? anchor.parentElement;

      // 1. 优先使用已知 Google 摘要选择器从卡片中查找（排除包含在 anchor 或 heading 内的节点）
      let snippetNode: Element | null = null;
      if (card) {
        const candidates = card.querySelectorAll<HTMLElement>(SNIPPET_SELECTORS);
        for (const candidate of candidates) {
          const isInsideAnchor = candidate.contains ? candidate.contains(anchor) || anchor.contains(candidate) : false;
          if (!isInsideAnchor && !candidate.querySelector('h3')) {
            snippetNode = candidate;
            break;
          }
        }
      }

      // 2. 次级回退：Google SERP 结构中 [data-snhf] 标题容器的紧邻兄弟通常即为内容摘要
      if (!snippetNode && headerFeature?.nextElementSibling) {
        snippetNode = headerFeature.nextElementSibling;
      }

      // 3. 通用兜底：沿标题容器兄弟节点向后寻找具有描述性文本的容器
      if (!snippetNode && card) {
        const header = anchor.closest('[data-snhf], .yuRUbf') ?? anchor;
        let next = header.nextElementSibling;
        while (next) {
          const text = plainText(next);
          if (text.length >= 15 && !next.querySelector('h3')) {
            snippetNode = next;
            break;
          }
          next = next.nextElementSibling;
        }
      }

      const snippet = snippetNode ? plainText(snippetNode).slice(0, 1200) : '';
      results.push({ title, url, ...(snippet ? { snippet } : {}) });
      if (results.length === 10) break;
    }
    if (results.length) {
      mark('complete');
      const text = results.map(r => [r.title, r.snippet, r.url].filter(Boolean).join('\n')).join('\n\n');
      send('complete', '', results, { stage: 'complete', plainText: text });
      return;
    }
    if (Date.now() - startedAt > 20000) {
      mark('failed');
      send('failed', '', [], { error: '未能读取 Google 搜索结果，可在原页面查看', errorCode: 'google_empty', stage: 'failed' });
    }
  };

  const collectAI = () => {
    const { element, reason } = pickAnswer();
    if (!element) {
      mark('waiting_answer');
      if (Date.now() > deadline) {
        mark('failed');
        send('failed', '', [], { error: '等待回答超时，可在原页面查看', errorCode: 'timeout', stage: 'failed' });
        return;
      }
      // A previously bound answer exists but no new one yet; keep the old text.
      const kept = lastContent();
      send(kept ? 'streaming' : 'waiting', kept, [], { stage: currentStage() });
      void reason;
      return;
    }

    const content = toMarkdown(element).slice(0, 200000);
    const text = plainText(element).slice(0, 200000);
    if (!content && !text) return;
    if (!hasNewContent && (text === baseline || content === baseline)) {
      send('waiting', '', [], { stage: currentStage() });
      return;
    }
    hasNewContent = true;
    if (content !== lastContent()) lastChangedAt = Date.now();
    const links = collectLinks(element);
    const busy = isBusy();
    const confirmedComplete = hasCompletionEvidence(element);
    // Grok 搜索／思考阶段可能长时间静止；没有最终操作控件时不能用静止时长
    // 猜测完成。其他引擎仍以停止按钮消失和正文稳定共同确认。
    const stable = !busy && Date.now() - lastChangedAt >= STABLE_COMPLETE_MS &&
      confirmedComplete;
    if (stable) {
      mark('complete');
      send('complete', content, links, { stage: 'complete', plainText: text });
      return;
    }
    if (Date.now() > deadline) {
      mark('failed');
      send('failed', content, links, {
        error: '回答生成超时，已保留当前内容，可在原页面继续查看',
        errorCode: 'timeout',
        stage: 'failed',
        plainText: text
      });
      return;
    }
    mark(busy ? 'generating' : 'answer_detected');
    send('streaming', content, links, { stage: currentStage(), plainText: text });
  };

  const collect = (force = false) => {
    if (stopped) return;
    if (engine === 'google') {
      collectGoogle();
      return;
    }
    if (force) {
      lastChangedAt = Date.now();
      deadline = Date.now() + TIMEOUT_MS;
    }
    collectAI();
  };

  const schedule = () => {
    if (stopped || pendingTimer !== undefined) return;
    pendingTimer = window.setTimeout(() => {
      pendingTimer = undefined;
      collect();
    }, 120);
  };
  const observer = new MutationObserver(schedule);
  try {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['aria-busy', 'aria-disabled', 'disabled', 'class']
    });
  } catch {
    // Detached document during navigation; the interval still covers collection.
  }
  // MutationObserver 是主路径；短轮询只补站点在 Shadow/虚拟列表更新时漏掉的变化。
  const interval = window.setInterval(collect, engine === 'google' ? 350 : 700);

  /** Cancel any debounce and collect immediately. Manual refresh can reset stability. */
  const refill = (force = true) => {
    if (stopped) return;
    if (pendingTimer !== undefined) {
      window.clearTimeout(pendingTimer);
      pendingTimer = undefined;
    }
    collect(force);
  };

  function stop() {
    if (stopped) return;
    stopped = true;
    observer.disconnect();
    window.clearInterval(interval);
    if (pendingTimer !== undefined) window.clearTimeout(pendingTimer);
    if (collectorWindow.__qipageCollector?.batchId === batchId) delete collectorWindow.__qipageCollector;
    try {
      chrome.runtime.onMessage.removeListener(reReadListener);
    } catch {
      // Extension context invalidated; nothing left to detach from.
    }
  }

  /** Answers "重新读取" from the newtab page without sending the question again. */
  function reReadListener(message: unknown): undefined {
    const request = message as { type?: string; batchId?: string } | null;
    if (!request || request.type !== 'RE_COLLECT_RESULT' || request.batchId !== batchId) return undefined;
    refill();
    return undefined;
  }

  try {
    chrome.runtime.onMessage.addListener(reReadListener);
  } catch {
    // Older harnesses may not expose onMessage; the interval still refreshes.
  }

  collectorWindow.__qipageCollector = { batchId, collect: refill, stop };
  collectorWindow.__qipageLastBaseline = { batchId, content: baseline };
  mark('injected');
  send('waiting', '', [], { stage: 'injected' });
  collect();
  return { success: true, status: 'installed', stage: currentStage() };
}

/** Stops a collector from an older batch without closing the user's tab. */
export function stopResultCollector(): boolean {
  const collectorWindow = window as Window & { __qipageCollector?: CollectorHandles };
  if (!collectorWindow.__qipageCollector) return false;
  collectorWindow.__qipageCollector.stop();
  return true;
}

/** Re-reads the bound tab on demand; used by the background 重新读取 handler. */
export function refillResultCollector(batchId: string): { success: boolean; status: string } {
  const collectorWindow = window as Window & { __qipageCollector?: CollectorHandles };
  const collector = collectorWindow.__qipageCollector;
  if (!collector || collector.batchId !== batchId) return { success: false, status: 'not_installed' };
  collector.collect(true);
  return { success: true, status: 'refilling' };
}

/** Background-service-worker pulse: read immediately without resetting answer stability. */
export function pulseResultCollector(batchId: string): { success: boolean; status: string } {
  const collectorWindow = window as Window & { __qipageCollector?: CollectorHandles };
  const collector = collectorWindow.__qipageCollector;
  if (!collector || collector.batchId !== batchId) return { success: false, status: 'not_installed' };
  collector.collect(false);
  return { success: true, status: 'pulsed' };
}
