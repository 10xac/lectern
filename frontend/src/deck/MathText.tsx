import katex from 'katex';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { cn } from '../lib/cn';

function renderLatexHtml(latex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(latex.trim(), {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      output: 'htmlAndMathml',
    });
  } catch {
    return '';
  }
}

/** Inline math ($...$ or \(...\)), bold (**...**), inline code (`...`) and safe external links. */
export function InlineRich({ text }: { text: string }) {
  const tokenRe = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$[^$\n]+?\$|\\\([\s\S]+?\\\)|`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
  const parts = text.split(tokenRe);
  return (
    <>
      {parts.map((part, i) => {
        if (!part) return null;
        if ((part.startsWith('$$') && part.endsWith('$$') && part.length > 4) || (part.startsWith('\\[') && part.endsWith('\\]'))) {
          const expr = part.slice(2, -2);
          const html = renderLatexHtml(expr, true);
          return html
            ? <span key={i} className="my-2 block overflow-x-auto" dangerouslySetInnerHTML={{ __html: html }} />
            : <code key={i} className="font-mono text-sm">{expr}</code>;
        }
        if ((part.startsWith('$') && part.endsWith('$') && part.length > 2) || (part.startsWith('\\(') && part.endsWith('\\)'))) {
          const expr = part.startsWith('$') ? part.slice(1, -1) : part.slice(2, -2);
          const html = renderLatexHtml(expr, false);
          return html
            ? <span key={i} className="mx-0.5 inline-block align-baseline" dangerouslySetInnerHTML={{ __html: html }} />
            : <code key={i} className="rounded bg-brand-soft/60 px-1 py-0.5 font-mono text-[0.92em]">{expr}</code>;
        }
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
          return <code key={i} className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-[0.9em] text-ink-strong">{part.slice(1, -1)}</code>;
        }
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return <strong key={i} className="font-semibold text-ink-strong">{part.slice(2, -2)}</strong>;
        }
        const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(part);
        if (linkMatch) {
          return (
            <a key={i} href={linkMatch[2]} target="_blank" rel="noopener noreferrer"
              className="font-medium text-brand underline decoration-brand/40 underline-offset-2 hover:decoration-brand">
              {linkMatch[1]}
            </a>
          );
        }
        return part;
      })}
    </>
  );
}

/** Display equation block rendered with KaTeX + equation anchor tag & Copy TeX button. */
export function MathDisplay({ latex, id, className }: { latex: string; id?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const html = renderLatexHtml(latex, true);
  const copy = () => {
    void navigator.clipboard?.writeText(latex);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };
  return (
    <div className={cn('group relative my-3 flex items-center justify-between gap-4 overflow-x-auto rounded-lg border border-brand/20 bg-gradient-to-r from-brand-soft/35 to-surface px-5 py-4', className)}>
      <div className="min-w-0 flex-1 overflow-x-auto text-ink-strong">
        {html ? <div dangerouslySetInnerHTML={{ __html: html }} /> : <code className="font-mono text-sm">{latex}</code>}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {id && <span className="font-mono text-xs text-ink-muted">({id})</span>}
        <button type="button" onClick={(e) => { e.stopPropagation(); copy(); }} aria-label="Copy LaTeX"
          className="rounded border border-line-soft bg-surface p-1 text-ink-muted opacity-0 transition-opacity hover:text-ink-strong group-hover:opacity-100 focus-visible:opacity-100">
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      </div>
    </div>
  );
}
