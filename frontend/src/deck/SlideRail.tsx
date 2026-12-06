import { FileCode2, FileText, Image, Network, Table2 } from 'lucide-react';
import { useState, type MouseEvent } from 'react';
import type { Slide, UnitKind } from '../api';
import { cn } from '../lib/cn';
import { parseSlideGeodesic, READINESS_STYLE, ReadinessBadge } from './ReadinessBadge';
import { SlideFrame } from './SlideFrame';
import { SlideMenu } from './SlideMenu';
import type { SlideActions } from './useSlideActions';

function RailPreview({ slide, shell, active }: { slide: Slide; shell?: string | null; active: boolean }) {
  const kind: UnitKind = slide.kind ?? 'slide';
  const { cleanTitle, geodesic } = parseSlideGeodesic(slide);
  const stripe = geodesic ? READINESS_STYLE[geodesic.readiness].stripe : '';
  if (kind === 'slide') {
    return <SlideFrame slide={slide} shell={shell} thumb className={cn('rounded border', active ? 'border-brand' : 'border-line-soft', stripe)} />;
  }
  const Icon = kind === 'table' ? Table2 : kind === 'graph' ? Network : kind === 'media' ? Image : kind === 'doc' ? FileText : FileCode2;
  const spec = slide.spec ?? {};
  const meta = kind === 'table' && Array.isArray(spec.rows)
    ? `${spec.rows.length} rows`
    : kind === 'graph' && Array.isArray(spec.nodes)
      ? `${spec.nodes.length} nodes`
      : kind === 'media' && typeof spec.media_kind === 'string'
        ? spec.media_kind.toUpperCase()
        : kind.toUpperCase();
  return (
    <div className={cn('flex aspect-video w-full flex-col justify-between rounded border bg-gradient-to-br from-surface to-surface-muted p-2.5',
      active ? 'border-brand' : 'border-line-soft', stripe)} aria-hidden>
      <div className="flex items-center justify-between gap-1 text-[10px] font-semibold uppercase tracking-wide text-brand">
        <span className="inline-flex items-center gap-1"><Icon className="h-3.5 w-3.5" /><span>{meta}</span></span>
        <ReadinessBadge geo={geodesic} compact />
      </div>
      <p className="line-clamp-2 text-[11px] font-medium leading-snug text-ink-strong">{cleanTitle || `Unit ${slide.n}`}</p>
    </div>
  );
}

interface Props {
  slides: Slide[];
  shell?: string | null;
  current: number;
  onSelect: (n: number) => void;
  selected: number[];
  onToggle: (n: number, range: boolean) => void;
  selectable: boolean;
  actions?: SlideActions;
}

/** The slides on the left: thumbnails to open one, checkboxes (or shift-click) to select several. */
export function SlideRail({ slides, shell, current, onSelect, selected, onToggle, selectable, actions }: Props) {
  const [menuFor, setMenuFor] = useState<number | null>(null);
  const open = (e: MouseEvent, n: number) => {
    if (selectable && (e.shiftKey || e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      onToggle(n, e.shiftKey);
    } else onSelect(n);
  };
  const contextMenu = (e: MouseEvent, n: number) => {
    if (!actions) return;
    e.preventDefault();
    setMenuFor(n);
  };
  return (
    <nav aria-label="Slides" className="min-h-0">
      <ol className="flex gap-3 overflow-x-auto p-3 lg:flex-col lg:overflow-x-visible">
        {slides.map((s) => {
          const active = s.n === current;
          const chosen = selected.includes(s.n);
          const { cleanTitle, geodesic } = parseSlideGeodesic(s);
          return (
            <li key={s.n} className="group relative w-40 shrink-0 lg:w-auto">
              {selectable && (
                <input type="checkbox" aria-label={`Select slide ${s.n}`} checked={chosen} onChange={() => undefined} onClick={(e) => onToggle(s.n, e.shiftKey)}
                  className="absolute right-2 top-2 z-10 h-4 w-4 cursor-pointer accent-[rgb(var(--brand))]" />
              )}
              {actions && (
                <SlideMenu slide={s} count={slides.length} actions={actions} open={menuFor === s.n} onOpenChange={(o) => setMenuFor((at) => (o ? s.n : at === s.n ? null : at))}
                  className={cn('absolute left-2 top-2 z-10 h-7 w-7 bg-surface/90 opacity-0 focus-visible:opacity-100 group-hover:opacity-100 aria-expanded:opacity-100',
                    active && 'opacity-100')} />
              )}
              <button type="button" aria-label={`Slide ${s.n}: ${cleanTitle || 'untitled'}`} aria-current={active ? 'true' : undefined}
                onClick={(e) => open(e, s.n)} onContextMenu={(e) => contextMenu(e, s.n)}
                className={cn('block w-full rounded-md p-1.5 text-left transition-colors hover:bg-surface-hover', active && 'bg-surface-selected', chosen && 'ring-2 ring-brand/40')}>
                <RailPreview slide={s} shell={shell} active={active} />
                <span className="mt-1.5 flex items-start gap-1.5 text-xs">
                  <span className={cn('shrink-0 font-semibold leading-snug', active ? 'text-brand' : 'text-ink-muted')}>{s.n}</span>
                  <span className="min-w-0 flex-1 break-words leading-snug text-ink">{cleanTitle || `Slide ${s.n}`}</span>
                  {s.kind === 'slide' && geodesic && <span className={cn('mt-1 h-2 w-2 shrink-0 rounded-full', READINESS_STYLE[geodesic.readiness].dot)} />}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
