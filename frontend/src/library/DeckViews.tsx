import { Eye, History, Pin, SlidersHorizontal } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { CatalogItem, ReadinessColor, UnitSearchHit } from '../api';
import { StatusBadge } from '../components/ui/StatusBadge';
import { InlineRich } from '../deck/MathText';
import { READINESS_STYLE, ReadinessBadge } from '../deck/ReadinessBadge';
import { VisibilityBadge } from '../deck/VisibilityBadge';
import { cn } from '../lib/cn';
import { DeckMenu } from '../pages/DeckMenu';
import { FORMAT_LABELS, SOURCE_META } from './sourceMeta';

const R_ORDER: ReadinessColor[] = ['RED', 'AMBER', 'BLUE', 'GREEN'];

function ReadinessMiniBar({ readiness }: { readiness: CatalogItem['readiness'] }) {
  const total = R_ORDER.reduce((acc, k) => acc + (readiness[k] ?? 0), 0);
  if (!total) return null;
  return (
    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-surface-sunken" title="Geodesic readiness mix">
      {R_ORDER.map((k) => {
        const n = readiness[k] ?? 0;
        return n > 0 ? <span key={k} className={READINESS_STYLE[k].bar} style={{ width: `${(n / total) * 100}%` }} /> : null;
      })}
    </div>
  );
}

interface ViewProps {
  items: CatalogItem[];
  selected: number[];
  onToggle: (id: number) => void;
  onEditMeta: (item: CatalogItem) => void;
  onChanged: () => void;
  selectable: boolean;
}

/** Visual Card Grid view with category/format chips, readiness bar, stats & multi-select. */
export function DeckGridView({ items, selected, onToggle, onEditMeta, onChanged, selectable }: ViewProps) {
  return (
    <ul aria-label="Decks" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {items.map((deck) => {
        const source = SOURCE_META[deck.source] ?? SOURCE_META.html;
        const Icon = source.Icon;
        const chosen = selected.includes(deck.id);
        return (
          <li key={deck.id} className={cn('group relative rounded-lg border bg-surface transition-shadow hover:shadow-card',
            chosen ? 'border-brand ring-2 ring-brand/30' : 'border-line-soft')}>
            {selectable && (
              <input type="checkbox" aria-label={`Select ${deck.title}`} checked={chosen} onChange={() => onToggle(deck.id)}
                className="absolute left-3 top-3 z-10 h-4 w-4 cursor-pointer accent-[rgb(var(--brand))]" />
            )}
            <Link to={`/deck/${deck.id}`} className="flex h-full flex-col">
              <div className="relative flex aspect-[16/8] items-center justify-center rounded-t-lg bg-gradient-to-br from-brand-soft to-surface-sunken px-4">
                <Icon className="h-9 w-9 text-brand/65 transition-transform group-hover:scale-110" aria-hidden />
                {deck.pinned && <Pin className="absolute bottom-2 left-3 h-3.5 w-3.5 text-brand" aria-label="Pinned" />}
                {deck.slide_count > 0 && (
                  <span className="absolute bottom-2 right-3 rounded bg-surface/90 px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink-muted">
                    {deck.slide_count} units
                  </span>
                )}
              </div>
              <ReadinessMiniBar readiness={deck.readiness} />
              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-brand">{deck.category}</div>
                  <h2 className="mt-0.5 line-clamp-2 font-display text-base font-medium leading-snug text-ink-strong group-hover:text-brand">
                    {deck.title}
                  </h2>
                  {deck.summary && <p className="mt-1 line-clamp-2 text-xs text-ink-muted">{deck.summary}</p>}
                </div>
                <div className="mt-3 space-y-2">
                  <div className="flex flex-wrap gap-1">
                    <StatusBadge tone={source.tone}>{source.label}</StatusBadge>
                    <VisibilityBadge visibility={deck.visibility} />
                    {deck.formats.filter((f) => f !== deck.source).slice(0, 3).map((f) => (
                      <span key={f} className="rounded border border-line-soft bg-surface-sunken px-1.5 py-0.5 text-[10px] font-medium text-ink-soft">
                        {FORMAT_LABELS[f] ?? f}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center justify-between border-t border-line-soft pt-2 text-[11px] text-ink-muted">
                    <span className="inline-flex items-center gap-2.5">
                      <span className="inline-flex items-center gap-1" title="Total views (including shared links)"><Eye className="h-3 w-3" /> {deck.view_count} views</span>
                      <span className="inline-flex items-center gap-1" title="Saved slide/unit revisions"><History className="h-3 w-3" /> {deck.edit_count} edits</span>
                    </span>
                    {deck.mastery_pct > 0 && <span className="font-semibold text-emerald-700" title="Share of units marked GREEN or assimilated in Ledger">{deck.mastery_pct}% mastered</span>}
                  </div>
                </div>
              </div>
            </Link>
            {selectable && (
              <button type="button" aria-label={`Classify ${deck.title}`} title="Classify & relabel"
                onClick={() => onEditMeta(deck)}
                className="absolute right-10 top-2 rounded-md bg-surface/85 p-1.5 text-ink-muted hover:text-ink-strong">
                <SlidersHorizontal className="h-4 w-4" />
              </button>
            )}
            <DeckMenu deck={deck} onChanged={onChanged} className="absolute right-2 top-2 bg-surface/85" />
          </li>
        );
      })}
    </ul>
  );
}

/** Dense Data Table view for scanning & bulk-managing hundreds of workspaces per screen. */
export function DeckTableView({ items, selected, onToggle, onEditMeta, onChanged, selectable }: ViewProps) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line-soft bg-surface shadow-sm">
      <table aria-label="Decks" className="w-full border-collapse text-left text-xs">
        <thead className="border-b border-line bg-surface-sunken text-[11px] uppercase tracking-wider text-ink-muted">
          <tr>
            {selectable && <th className="w-8 px-3 py-2.5" />}
            <th className="px-3 py-2.5">Workspace</th>
            <th className="px-3 py-2.5">Category &amp; Topics</th>
            <th className="px-3 py-2.5">Formats</th>
            <th className="px-3 py-2.5">Units</th>
            <th className="px-3 py-2.5">Mastery</th>
            <th className="px-3 py-2.5">Views / Edits</th>
            <th className="w-24 px-3 py-2.5 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line-soft">
          {items.map((deck) => {
            const chosen = selected.includes(deck.id);
            return (
              <tr key={deck.id} className={cn('hover:bg-surface-hover', chosen && 'bg-brand-soft/40')}>
                {selectable && (
                  <td className="px-3 py-2.5">
                    <input type="checkbox" aria-label={`Select ${deck.title}`} checked={chosen} onChange={() => onToggle(deck.id)}
                      className="h-4 w-4 cursor-pointer accent-[rgb(var(--brand))]" />
                  </td>
                )}
                <td className="max-w-xs px-3 py-2.5">
                  <Link to={`/deck/${deck.id}`} className="font-display text-sm font-medium text-ink-strong hover:text-brand">
                    {deck.pinned && <Pin className="mr-1 inline h-3 w-3 text-brand" />}
                    {deck.title}
                  </Link>
                  <div className="mt-0.5 flex items-center gap-1.5"><VisibilityBadge visibility={deck.visibility} /></div>
                </td>
                <td className="px-3 py-2.5">
                  <div className="font-medium text-ink">{deck.category}</div>
                  <div className="mt-0.5 flex flex-wrap gap-1">
                    {deck.topics.slice(0, 3).map((t) => <span key={t} className="text-[11px] text-ink-muted">#{t}</span>)}
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap gap-1">
                    {deck.formats.slice(0, 4).map((f) => (
                      <span key={f} className="rounded border border-line-soft bg-surface-sunken px-1.5 py-0.5 text-[10px]">
                        {FORMAT_LABELS[f] ?? f}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="px-3 py-2.5 font-mono text-ink">{deck.slide_count || '—'}</td>
                <td className="w-28 px-3 py-2.5">
                  <ReadinessMiniBar readiness={deck.readiness} />
                  <span className="mt-1 block font-mono text-[11px] text-emerald-700">{deck.mastery_pct}%</span>
                </td>
                <td className="px-3 py-2.5 font-mono text-ink-muted" title={`${deck.view_count} views · ${deck.edit_count} saved revisions`}>{deck.view_count} views · {deck.edit_count} edits</td>
                <td className="px-3 py-2.5 text-right">
                  <div className="inline-flex items-center gap-1">
                    {selectable && (
                      <button type="button" aria-label={`Classify ${deck.title}`} onClick={() => onEditMeta(deck)}
                        className="rounded p-1 text-ink-muted hover:bg-surface-sunken hover:text-ink-strong">
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <DeckMenu deck={deck} onChanged={onChanged} />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Hybrid `pgvector` + BM25 RRF unit-level search hits across all decks. */
export function UnitSearchResults({ hits, engine }: { hits: UnitSearchHit[]; engine: string }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-ink-muted">
        <span>Found <strong>{hits.length}</strong> matching units across library</span>
        <span className="rounded border border-line-soft bg-surface px-2 py-0.5 font-mono text-[11px]">engine: {engine}</span>
      </div>
      <ul aria-label="Matching units" className="space-y-2.5">
        {hits.map((h) => (
          <li key={`${h.deck_id}-${h.slide_n}`} className="rounded-lg border border-line-soft bg-surface p-4 shadow-sm hover:border-brand/40">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link to={`/deck/${h.deck_id}?slide=${h.slide_n}`} className="font-display text-base font-semibold text-ink-strong hover:text-brand">
                {h.title || `Unit ${h.slide_n}`}
              </Link>
              <div className="flex flex-wrap items-center gap-1.5">
                {h.readiness && <ReadinessBadge geo={{ readiness: h.readiness, scrutiny_score: h.scrutiny_score ?? undefined }} compact />}
                {h.formats.map((f) => (
                  <span key={f} className="rounded border border-line-soft bg-surface-sunken px-1.5 py-0.5 text-[10px] font-medium">
                    {FORMAT_LABELS[f] ?? f}
                  </span>
                ))}
              </div>
            </div>
            <div className="mt-0.5 text-xs text-ink-muted">
              In <Link to={`/deck/${h.deck_id}`} className="font-medium text-brand hover:underline">{h.deck_title}</Link> · Unit #{h.slide_n} · {h.category}
            </div>
            <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-ink">
              <InlineRich text={h.snippet} />
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
