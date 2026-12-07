import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Copy01Icon, Tick02Icon } from '@hugeicons/core-free-icons';
import {
  isSafeHttpUrl,
  parseMarkdownBlocks,
  type MarkdownBlock,
  type MarkdownInlineNode
} from '../../lib/markdown-parser';

export interface MarkdownContentProps {
  source: string;
  className?: string;
  onCopyCode?: (code: string) => void;
}

async function copyTextSafe(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Clipboard API unavailable; fall through to execCommand.
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

function renderInlineNodes(nodes: readonly MarkdownInlineNode[], keyPrefix: string): ReactNode {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (node.kind) {
      case 'text':
        return <Fragment key={key}>{node.text}</Fragment>;
      case 'strong':
        return <strong key={key}>{renderInlineNodes(node.children, key)}</strong>;
      case 'em':
        return <em key={key}>{renderInlineNodes(node.children, key)}</em>;
      case 'del':
        return <del key={key}>{renderInlineNodes(node.children, key)}</del>;
      case 'code':
        return <code key={key}>{node.text}</code>;
      case 'link': {
        if (!isSafeHttpUrl(node.url)) {
          return <Fragment key={key}>{renderInlineNodes(node.children, key)}</Fragment>;
        }
        return (
          <a key={key} href={node.url} target="_blank" rel="noopener noreferrer">
            {renderInlineNodes(node.children, key)}
          </a>
        );
      }
    }
  });
}

interface CodeBlockProps {
  language: string;
  text: string;
  onCopyCode?: (code: string) => void;
}

const CodeBlock = memo(function CodeBlock({ language, text, onCopyCode }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = useCallback(async () => {
    const ok = await copyTextSafe(text);
    if (!ok) return;
    onCopyCode?.(text);
    setCopied(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setCopied(false);
      timerRef.current = null;
    }, 1600);
  }, [text, onCopyCode]);

  return (
    <div className="qipage-code-block">
      <div className="qipage-code-header">
        <span className="font-mono text-[11px] font-medium tracking-wide uppercase opacity-80">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={event => {
            event.stopPropagation();
            void handleCopy();
          }}
          aria-label="复制代码块内容"
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-all duration-200 outline-none focus-visible:ring-2 focus-visible:ring-[#3291FF] ${
            copied
              ? 'bg-emerald-500/15 text-emerald-600 dark:bg-emerald-400/20 dark:text-emerald-300'
              : 'bg-black/[0.05] text-[var(--qipage-text-secondary)] hover:bg-black/[0.1] hover:text-[var(--qipage-text)] dark:bg-white/[0.08] dark:hover:bg-white/[0.14]'
          }`}
        >
          <span
            key={copied ? 'copied' : 'copy'}
            className="inline-flex items-center gap-1 animate-[glass-in_.24s_ease-out]"
          >
            <HugeiconsIcon icon={copied ? Tick02Icon : Copy01Icon} className="size-3.5 shrink-0" />
            <span>{copied ? '已复制' : '复制'}</span>
          </span>
        </button>
      </div>
      <pre className="qipage-scrollbar">
        <code data-language={language || undefined}>{text}</code>
      </pre>
    </div>
  );
});

function renderHeading(level: 1 | 2 | 3 | 4 | 5 | 6, key: string, children: ReactNode): ReactNode {
  switch (level) {
    case 1:
      return <h1 key={key}>{children}</h1>;
    case 2:
      return <h2 key={key}>{children}</h2>;
    case 3:
      return <h3 key={key}>{children}</h3>;
    case 4:
      return <h4 key={key}>{children}</h4>;
    case 5:
      return <h5 key={key}>{children}</h5>;
    case 6:
      return <h6 key={key}>{children}</h6>;
  }
}

function renderBlocks(
  blocks: readonly MarkdownBlock[],
  keyPrefix: string,
  onCopyCode?: (code: string) => void
): ReactNode {
  return blocks.map((block, idx) => {
    const key = `${keyPrefix}-b${idx}`;
    switch (block.kind) {
      case 'paragraph':
        return <p key={key}>{renderInlineNodes(block.children, key)}</p>;
      case 'heading':
        return renderHeading(block.level, key, renderInlineNodes(block.children, key));
      case 'list': {
        const items = block.items.map((item, itemIdx) => {
          const itemKey = `${key}-li${itemIdx}`;
          return (
            <li key={itemKey}>
              {renderInlineNodes(item.children, itemKey)}
              {item.nested.length > 0 && renderBlocks(item.nested, `${itemKey}-n`, onCopyCode)}
            </li>
          );
        });
        if (block.ordered) {
          return (
            <ol key={key} start={block.start > 1 ? block.start : undefined}>
              {items}
            </ol>
          );
        }
        return <ul key={key}>{items}</ul>;
      }
      case 'code':
        return <CodeBlock key={key} language={block.language} text={block.text} onCopyCode={onCopyCode} />;
      case 'quote':
        return <blockquote key={key}>{renderInlineNodes(block.children, key)}</blockquote>;
      case 'table':
        return (
          <div key={key} className="qipage-scrollbar overflow-x-auto">
            <table>
              <thead>
                <tr>
                  {block.header.map((cell, colIdx) => (
                    <th key={`${key}-th${colIdx}`}>{renderInlineNodes(cell, `${key}-th${colIdx}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rowIdx) => (
                  <tr key={`${key}-tr${rowIdx}`}>
                    {block.header.map((_, colIdx) => (
                      <td key={`${key}-td${rowIdx}-${colIdx}`}>
                        {renderInlineNodes(row[colIdx] ?? [], `${key}-td${rowIdx}-${colIdx}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      case 'rule':
        return <hr key={key} />;
    }
  });
}

export const MarkdownContent = memo(function MarkdownContent({
  source,
  className = '',
  onCopyCode
}: MarkdownContentProps) {
  const blocks = useMemo(() => parseMarkdownBlocks(source), [source]);

  if (blocks.length === 0) return null;

  return (
    <div className={`qipage-markdown ${className}`}>
      {renderBlocks(blocks, 'md', onCopyCode)}
    </div>
  );
});

export default MarkdownContent;
