import { BookOpen, Info, Lightbulb, ShieldAlert, Sparkles, TriangleAlert } from 'lucide-react';
import type { MouseEvent } from 'react';
import type { Slide } from '../api';
import { cn } from '../lib/cn';
import { InlineRich, MathDisplay } from './MathText';
import { FigureBlock, VideoBlock } from './MediaUnit';
import { parseSlideGeodesic, READINESS_STYLE } from './ReadinessBadge';

interface MdBlock {
  type: 'heading' | 'paragraph' | 'math' | 'table' | 'code' | 'quote' | 'image' | 'video' | 'audio';
  id: string;
  level?: number;
  text?: string;
  latex?: string;
  lang?: string;
  src?: string;
  caption?: string;
  columns?: string[];
  rows?: string[][];
}

const CALLOUT_THEMES: Record<string, { box: string; badge: string; Icon: typeof Info }> = {
  IMPORTANT: { box: 'border-l-rose-500 bg-rose-50/70', badge: 'bg-rose-600 text-white', Icon: ShieldAlert },
  WARNING: { box: 'border-l-amber-500 bg-amber-50/80', badge: 'bg-amber-600 text-white', Icon: TriangleAlert },
  TIP: { box: 'border-l-emerald-500 bg-emerald-50/70', badge: 'bg-emerald-600 text-white', Icon: Lightbulb },
  NOTE: { box: 'border-l-sky-500 bg-sky-50/70', badge: 'bg-sky-600 text-white', Icon: Info },
  THEOREM: { box: 'border-l-indigo-600 bg-indigo-50/70', badge: 'bg-indigo-600 text-white', Icon: Sparkles },
  LEMMA: { box: 'border-l-indigo-500 bg-indigo-50/60', badge: 'bg-indigo-600 text-white', Icon: Sparkles },
  PROOF: { box: 'border-l-slate-500 bg-slate-50', badge: 'bg-slate-700 text-white', Icon: BookOpen },
};

function emitPick(e: MouseEvent, picking: boolean, id: string) {
  if (!picking) return;
  e.preventDefault();
  e.stopPropagation();
  window.postMessage({ lecternPick: id }, '*');
}

function blocksOf(slide: Slide): MdBlock[] {
  const raw = slide.spec && Array.isArray(slide.spec.blocks) ? (slide.spec.blocks as MdBlock[]) : null;
  if (raw && raw.length > 0) return raw;
  return slide.body.split(/\n\n+/).filter(Boolean).map((p, i) => ({
    type: 'paragraph', id: `p-${i + 1}`, text: p,
  }));
}

function RenderCallout({ id, text, pickCls, onClick }: {
  id: string; text: string; pickCls: string; onClick: (e: MouseEvent) => void;
}) {
  const alert = /^\[!(IMPORTANT|NOTE|WARNING|TIP|THEOREM|LEMMA|PROOF)\]\s*/i.exec(text);
  const kind = alert ? alert[1].toUpperCase() : '';
  const clean = alert ? text.slice(alert[0].length).trim() : text;
  const theme = CALLOUT_THEMES[kind];
  if (!theme) {
    return (
      <blockquote data-lectern-id={id} onClick={onClick}
        className={cn('rounded-r-lg border-l-4 border-brand bg-brand-soft/40 px-4 py-3 text-sm leading-relaxed text-ink', pickCls)}>
        <InlineRich text={clean} />
      </blockquote>
    );
  }
  const Icon = theme.Icon;
  return (
    <blockquote data-lectern-id={id} onClick={onClick}
      className={cn('rounded-r-lg border border-line-soft border-l-4 px-4 py-3 text-sm leading-relaxed text-ink', theme.box, pickCls)}>
      <div className="mb-1.5 flex items-center gap-1.5">
        <span className={cn('inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider', theme.badge)}>
          <Icon className="h-3 w-3" aria-hidden />
          {kind}
        </span>
      </div>
      <div className="text-[14.5px] leading-relaxed text-ink-strong">
        <InlineRich text={clean} />
      </div>
    </blockquote>
  );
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
      <div data-lectern-id={b.id} onClick={onClick} className={pickCls}>
        <MathDisplay latex={b.latex ?? ''} id={b.id} />
      </div>
    );
  }
  if (b.type === 'image' && b.src) {
    return <FigureBlock src={b.src} caption={b.caption} id={b.id} picking={picking} onPick={onClick} />;
  }
  if (b.type === 'video' && b.src) {
    return <VideoBlock src={b.src} caption={b.caption} id={b.id} picking={picking} onPick={onClick} />;
  }
  if (b.type === 'audio' && b.src) {
    return (
      <div data-lectern-id={b.id} onClick={onClick} className={cn('my-2 rounded-lg border border-line-soft bg-surface-sunken p-3', pickCls)}>
        {b.caption && <div className="mb-1.5 text-xs font-medium text-ink-soft">{b.caption}</div>}
        <audio src={b.src} controls preload="metadata" className="w-full" />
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
            <tr>{(b.columns ?? []).map((c, i) => <th key={i} className="border-b border-line px-3 py-2 font-semibold"><InlineRich text={c} /></th>)}</tr>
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
    return <RenderCallout id={b.id} text={b.text ?? ''} pickCls={pickCls} onClick={onClick} />;
  }
  return (
    <p data-lectern-id={b.id} onClick={onClick} className={cn('text-[15px] leading-7 text-ink', pickCls)}>
      <InlineRich text={b.text ?? ''} />
    </p>
  );
}

/** Scrollable academic Markdown and long-form Document view with KaTeX, media & pickable anchors. */
export function MarkdownUnit({ slide, picking = false }: { slide: Slide; picking?: boolean }) {
  const blocks = blocksOf(slide);
  const { geodesic } = parseSlideGeodesic(slide);
  const stripe = geodesic ? READINESS_STYLE[geodesic.readiness].stripe : '';
  return (
    <article aria-label={`${slide.kind === 'doc' ? 'Document' : 'Markdown'} unit ${slide.n}`}
      className={cn('rounded-lg border border-line-soft bg-surface p-6 shadow-card sm:p-8', stripe)}>
      <div className="mx-auto max-w-3xl space-y-4">
        {blocks.map((b) => <RenderBlock key={b.id} b={b} picking={picking} />)}
      </div>
    </article>
  );
}
