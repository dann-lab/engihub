import React, { useMemo } from 'react';
import katex from 'katex';
import DOMPurify from 'dompurify';

interface RichMathContentProps {
  content: string;
  className?: string;
}

function renderLatex(expr: string, displayMode: boolean): string {
  try {
    return katex.renderToString(expr.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return expr;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInlineFormatting(raw: string): string {
  // Extract inline code first so math/bold inside backticks is untouched
  const codePlaceholders: string[] = [];
  let text = raw.replace(/`([^`]+)`/g, (_, code) => {
    const idx = codePlaceholders.length;
    codePlaceholders.push(
      `<code class="px-1.5 py-0.5 rounded bg-ink-900/10 dark:bg-paper-100/10 font-mono text-[0.88em]">${escapeHtml(code)}</code>`
    );
    return `@@CODE_${idx}@@`;
  });

  // Render inline KaTeX $...$
  const mathPlaceholders: string[] = [];
  text = text.replace(/\$([^$\n]+?)\$/g, (_, expr) => {
    const idx = mathPlaceholders.length;
    mathPlaceholders.push(renderLatex(expr, false));
    return `@@MATH_${idx}@@`;
  });

  // Escape remaining HTML safely
  text = escapeHtml(text);

  // Bold & italic
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong class="font-semibold text-ink-900 dark:text-paper-50">$1</strong>');
  text = text.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');

  // Restore math and code placeholders
  text = text.replace(/@@MATH_(\d+)@@/g, (_, i) => mathPlaceholders[Number(i)] || '');
  text = text.replace(/@@CODE_(\d+)@@/g, (_, i) => codePlaceholders[Number(i)] || '');

  return text;
}

type BlockSegment =
  | { type: 'code'; lang: string; content: string }
  | { type: 'svg'; content: string }
  | { type: 'math'; content: string }
  | { type: 'markdown'; content: string };

function splitBlocks(input: string): BlockSegment[] {
  const segments: BlockSegment[] = [];
  // Match fenced code blocks (```lang ... ```) or display math ($$ ... $$)
  const regex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```|\$\$([\s\S]*?)\$\$/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'markdown', content: input.slice(lastIndex, match.index) });
    }
    if (match[2] !== undefined) {
      const lang = (match[1] || '').toLowerCase();
      const body = match[2].trim();
      if (lang === 'svg' && body.startsWith('<svg')) {
        segments.push({ type: 'svg', content: body });
      } else {
        segments.push({ type: 'code', lang, content: body });
      }
    } else if (match[3] !== undefined) {
      segments.push({ type: 'math', content: match[3].trim() });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({ type: 'markdown', content: input.slice(lastIndex) });
  }

  return segments;
}

function renderMarkdownBlock(md: string): string {
  const lines = md.split('\n');
  const htmlParts: string[] = [];
  let inUl = false;
  let inOl = false;
  let tableRows: string[][] = [];

  const flushLists = () => {
    if (inUl) {
      htmlParts.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      htmlParts.push('</ol>');
      inOl = false;
    }
  };

  const flushTable = () => {
    if (tableRows.length === 0) return;
    const [header, ...rest] = tableRows;
    const bodyRows = rest.filter((row) => !row.every((c) => /^[-:\s]+$/.test(c)));
    htmlParts.push('<div class="overflow-x-auto my-3 border border-ink-900/15 dark:border-paper-100/15 rounded-lg">');
    htmlParts.push('<table class="w-full text-left text-xs sm:text-sm border-collapse">');
    if (header) {
      htmlParts.push('<thead class="bg-ink-900/5 dark:bg-paper-100/5"><tr>');
      for (const cell of header) {
        htmlParts.push(`<th class="px-3 py-2 font-semibold border-b border-ink-900/15 dark:border-paper-100/15">${renderInlineFormatting(cell)}</th>`);
      }
      htmlParts.push('</tr></thead>');
    }
    htmlParts.push('<tbody>');
    for (const row of bodyRows) {
      htmlParts.push('<tr class="border-b last:border-b-0 border-ink-900/10 dark:border-paper-100/10">');
      for (const cell of row) {
        htmlParts.push(`<td class="px-3 py-2 align-top">${renderInlineFormatting(cell)}</td>`);
      }
      htmlParts.push('</tr>');
    }
    htmlParts.push('</tbody></table></div>');
    tableRows = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    // Table row
    if (line.startsWith('|') && line.endsWith('|') && line.length > 2) {
      flushLists();
      const cells = line
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      tableRows.push(cells);
      continue;
    } else if (tableRows.length > 0) {
      flushTable();
    }

    if (!line) {
      flushLists();
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      flushLists();
      const level = headingMatch[1].length;
      const cls =
        level <= 2
          ? 'text-base sm:text-lg font-display font-bold mt-4 mb-2 text-ink-900 dark:text-paper-50'
          : 'text-sm sm:text-base font-display font-semibold mt-3 mb-1.5 text-ink-900 dark:text-paper-50';
      htmlParts.push(`<h${Math.min(level + 1, 5)} class="${cls}">${renderInlineFormatting(headingMatch[2])}</h${Math.min(level + 1, 5)}>`);
      continue;
    }

    // Unordered list
    const ulMatch = line.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      if (inOl) {
        htmlParts.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        htmlParts.push('<ul class="list-disc pl-5 space-y-1.5 my-2">');
        inUl = true;
      }
      htmlParts.push(`<li>${renderInlineFormatting(ulMatch[1])}</li>`);
      continue;
    }

    // Ordered list
    const olMatch = line.match(/^\d+[.)]\s+(.+)$/);
    if (olMatch) {
      if (inUl) {
        htmlParts.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        htmlParts.push('<ol class="list-decimal pl-5 space-y-1.5 my-2">');
        inOl = true;
      }
      htmlParts.push(`<li>${renderInlineFormatting(olMatch[1])}</li>`);
      continue;
    }

    // Blockquote
    if (line.startsWith('>')) {
      flushLists();
      htmlParts.push(
        `<blockquote class="border-l-2 border-signal-500 pl-3 py-1 my-2 text-ink-700 dark:text-paper-300 bg-signal-500/5 rounded-r">${renderInlineFormatting(line.slice(1).trim())}</blockquote>`
      );
      continue;
    }

    flushLists();
    htmlParts.push(`<p class="my-2 leading-relaxed">${renderInlineFormatting(line)}</p>`);
  }

  flushLists();
  flushTable();

  return DOMPurify.sanitize(htmlParts.join('\n'), {
    USE_PROFILES: { html: true, mathMl: true, svg: true },
    ADD_ATTR: ['class', 'style', 'aria-hidden'],
  });
}

export const RichMathContent: React.FC<RichMathContentProps> = ({ content, className = '' }) => {
  const blocks = useMemo(() => splitBlocks(content || ''), [content]);

  return (
    <div className={`rich-math-content text-sm sm:text-[15px] text-ink-800 dark:text-paper-200 break-words ${className}`}>
      {blocks.map((seg, idx) => {
        if (seg.type === 'code') {
          return (
            <div key={idx} className="my-3 rounded-lg overflow-hidden border border-ink-900/15 dark:border-paper-100/15 bg-ink-950 text-paper-100">
              {seg.lang && (
                <div className="px-3 py-1 text-[11px] font-mono uppercase tracking-wider text-paper-400 bg-ink-900 border-b border-paper-100/10">
                  {seg.lang}
                </div>
              )}
              <pre className="p-3 overflow-x-auto text-xs sm:text-sm font-mono leading-relaxed">
                <code>{seg.content}</code>
              </pre>
            </div>
          );
        }

        if (seg.type === 'svg') {
          const cleanSvg = DOMPurify.sanitize(seg.content, {
            USE_PROFILES: { svg: true, svgFilters: true },
            FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed'],
          });
          return (
            <div
              key={idx}
              className="my-4 p-4 rounded-xl border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-900/80 overflow-x-auto flex justify-center"
              dangerouslySetInnerHTML={{ __html: cleanSvg }}
            />
          );
        }

        if (seg.type === 'math') {
          const cleanMath = DOMPurify.sanitize(renderLatex(seg.content, true), {
            USE_PROFILES: { html: true, mathMl: true, svg: true },
            ADD_ATTR: ['class', 'style', 'aria-hidden'],
          });
          return (
            <div
              key={idx}
              className="my-3 py-2 px-3 overflow-x-auto rounded-lg bg-ink-900/[0.03] dark:bg-paper-100/[0.04] border border-ink-900/10 dark:border-paper-100/10"
              dangerouslySetInnerHTML={{ __html: cleanMath }}
            />
          );
        }

        const cleanHtml = renderMarkdownBlock(seg.content);
        if (!cleanHtml.trim()) return null;
        return <div key={idx} dangerouslySetInnerHTML={{ __html: cleanHtml }} />;
      })}
    </div>
  );
};
