import type { MouseEvent } from 'react';
import type { Slide } from '../api';
import { cn } from '../lib/cn';

interface MdBlock {
  type: 'heading' | 'paragraph' | 'math' | 'table' | 'code' | 'quote';
  id: string;
  level?: number;
  text?: string;
  latex?: string;
  lang?: string;
  columns?: string[];
  rows?: string[][];
}

function emitPick(e: MouseEvent, picking: boolean, id: string) {
  if (!picking) return;
  e.preventDefault();
  e.stopPropagation();
  window.postMessage({ lecternPick: id }, '*');
}

function InlineRich({ text }: { text: string }) {
  const parts = text.split(/(\$[^$]+\$|`[^`]+`|\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
          return <code key={i} className="rounded bg-brand-soft/60 px-1.5 py-0.5 font-mono text-[0.92em] text-brand-strong">{part.slice(1, -1)}</code>;
        }
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
          return <code key={i} className="rounded bg-surface-sunken px-1.5 py-0.5 font-mono text-[0.9em] text-ink-strong">{part.slice(1, -1)}</code>;
        }
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return <strong key={i} className="font-semibold text-ink-strong">{part.slice(2, -2)}</strong>;
        }
        return part;
      })}
    </>
  );
}

function blocksOf(slide: Slide): MdBlock[] {
  const raw = slide.spec && Array.isArray(slide.spec.blocks) ? (slide.spec.blocks as MdBlock[]) : null;
  if (raw && raw.length > 0) return raw;
  return slide.body.split(/\n\n+/).filter(Boolean).map((p, i) => ({
    type: 'paragraph', id: `p-${i + 1}`, text: p,
  }));
}

function RenderBlock({ b, picking }: { b: MdBlock; picking: boolean }) {
  const pickCls = picking ? 'cursor-crosshair outline outline-2 outline-dashed outline-brand/70 outline-offset-2 rounded' : '';
  const onClick = (e: MouseEvent) => emitPick(e, picking, b.id);
  if (b.type === 'heading') {
    const cls = b.level === 1 ? 'text-2xl font-bold' : b.level === 2 ? 'text-xl font-semibold border-b border-line-soft pb-1.5' : 'text-lg font-semibold';
    return <h3 data-lectern-id={b.id} onClick={onClick} className={cn('font-display text-ink-strong', cls, pickCls)}><InlineRich text={b.text ?? ''} /></h3>;
  }
  if (b.type === 'math') {
    return (
      <div data-lectern-id={b.id} onClick={onClick} className={cn('my-2 flex items-center justify-between gap-4 overflow-x-auto rounded-lg border border-brand/25 bg-brand-soft/30 px-5 py-3.5', pickCls)}>
        <code className="font-mono text-sm leading-relaxed text-ink-strong">{b.latex}</code>
        <span className="shrink-0 font-mono text-xs text-ink-muted">({b.id})</span>
      </div>
    );
  }
  if (b.type === 'code') {
    return (
      <div data-lectern-id={b.id} onClick={onClick} className={cn('overflow-hidden rounded-lg border border-line bg-slate-900 text-slate-100', pickCls)}>
        {b.lang && <div className="border-b border-slate-700 bg-slate-800/80 px-3 py-1 font-mono text-[11px] text-slate-300">{b.lang}</div>}
        <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed">{b.text}</pre>
      </div>
    );
  }
  if (b.type === 'table') {
    return (
      <div data-lectern-id={b.id} onClick={onClick} className={cn('overflow-x-auto rounded-lg border border-line-soft', pickCls)}>
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-surface-sunken text-xs uppercase tracking-wide text-ink-muted">
            <tr>{(b.columns ?? []).map((c, i) => <th key={i} className="border-b border-line px-3 py-2 font-semibold">{c}</th>)}</tr>
          </thead>
          <tbody>
            {(b.rows ?? []).map((r, ri) => (
              <tr key={ri} className="border-b border-line-soft last:border-0">
                {r.map((cell, ci) => <td key={ci} className="px-3 py-2 text-ink"><InlineRich text={cell} /></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (b.type === 'quote') {
    const alert = /^\[!(IMPORTANT|NOTE|WARNING|TIP)\]\s*/i.exec(b.text ?? '');
    const clean = alert ? (b.text ?? '').slice(alert[0].length) : (b.text ?? '');
    return (
      <blockquote data-lectern-id={b.id} onClick={onClick} className={cn('rounded-r-lg border-l-4 border-brand bg-brand-soft/40 px-4 py-2.5 text-sm text-ink', pickCls)}>
        {alert && <span className="mr-2 inline-block rounded bg-brand px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">{alert[1]}</span>}
        <InlineRich text={clean} />
      </blockquote>
    );
  }
  return (
    <p data-lectern-id={b.id} onClick={onClick} className={cn('text-[15px] leading-7 text-ink', pickCls)}>
      <InlineRich text={b.text ?? ''} />
    </p>
  );
}

/** Scrollable academic Markdown and long-form Document view with pickable element anchors. */
export function MarkdownUnit({ slide, picking = false }: { slide: Slide; picking?: boolean }) {
  const blocks = blocksOf(slide);
  return (
    <article aria-label={`${slide.kind === 'doc' ? 'Document' : 'Markdown'} unit ${slide.n}`}
      className="rounded-lg border border-line-soft bg-surface p-6 shadow-card sm:p-8">
      <div className="mx-auto max-w-3xl space-y-4">
        {blocks.map((b) => <RenderBlock key={b.id} b={b} picking={picking} />)}
      </div>
    </article>
  );
}
