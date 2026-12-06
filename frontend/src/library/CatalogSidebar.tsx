import { Archive, FolderTree, Pin, Sparkles, Trash2 } from 'lucide-react';
import type { CatalogFacets, CatalogQuery, ReadinessColor } from '../api';
import { InfoTip } from '../components/ui/InfoTip';
import { cn } from '../lib/cn';
import { READINESS_STYLE } from '../deck/ReadinessBadge';
import { FORMAT_LABELS } from './sourceMeta';

interface Props {
  facets: CatalogFacets;
  query: CatalogQuery;
  onChange: (patch: Partial<CatalogQuery>) => void;
}

const READINESS_KEYS: ReadinessColor[] = ['RED', 'AMBER', 'BLUE', 'GREEN'];

/** Faceted sidebar for navigating hundreds or thousands of decks by lifecycle, category, format & topic. */
export function CatalogSidebar({ facets, query, onChange }: Props) {
  const lc = query.lifecycle ?? 'active';
  const toggle = (key: keyof CatalogQuery, val: string) =>
    onChange({ [key]: query[key] === val ? '' : val, page: 1 });

  return (
    <aside aria-label="Library filters" className="w-full shrink-0 space-y-4 rounded-lg border border-line-soft bg-surface p-3.5 lg:w-60">
      <div className="space-y-1">
        <div className="px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Lifecycle</div>
        {[
          { id: 'active', label: 'Active Library', count: facets.lifecycle.active, Icon: Sparkles, pinned: false },
          { id: 'active', label: 'Pinned', count: facets.lifecycle.pinned, Icon: Pin, pinned: true },
          { id: 'archived', label: 'Archived', count: facets.lifecycle.archived, Icon: Archive, pinned: false },
          { id: 'trashed', label: 'Trash / Prune', count: facets.lifecycle.trashed, Icon: Trash2, pinned: false },
        ].map((item) => {
          const active = lc === item.id && Boolean(query.pinned) === item.pinned;
          const Icon = item.Icon;
          return (
            <button key={item.label} type="button"
              onClick={() => onChange({ lifecycle: item.id as CatalogQuery['lifecycle'], pinned: item.pinned, page: 1 })}
              className={cn('flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-colors',
                active ? 'bg-brand-soft text-brand-strong' : 'text-ink hover:bg-surface-hover')}>
              <span className="inline-flex items-center gap-2"><Icon className="h-3.5 w-3.5" /> {item.label}</span>
              <span className="font-mono text-[11px] text-ink-muted">{item.count}</span>
            </button>
          );
        })}
      </div>

      {facets.categories.length > 0 && (
        <div className="space-y-1 border-t border-line-soft pt-3">
          <div className="flex items-center gap-1 px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            <FolderTree className="h-3 w-3" /> Categories
          </div>
          {facets.categories.map(([cat, count]) => (
            <button key={cat} type="button" onClick={() => toggle('category', cat)}
              className={cn('flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs transition-colors',
                query.category === cat ? 'bg-brand-soft font-semibold text-brand-strong' : 'text-ink hover:bg-surface-hover')}>
              <span className="truncate">{cat}</span>
              <span className="ml-2 shrink-0 font-mono text-[11px] text-ink-muted">{count}</span>
            </button>
          ))}
        </div>
      )}

      {facets.formats.length > 0 && (
        <div className="space-y-1.5 border-t border-line-soft pt-3">
          <div className="px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Unit Formats</div>
          <div className="flex flex-wrap gap-1">
            {facets.formats.map(([fmt, count]) => (
              <button key={fmt} type="button" onClick={() => toggle('format', fmt)}
                className={cn('rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors',
                  query.format === fmt ? 'border-brand bg-brand-soft text-brand-strong' : 'border-line-soft bg-surface-sunken text-ink-soft hover:border-line')}>
                {FORMAT_LABELS[fmt] ?? fmt} <span className="opacity-70">{count}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-1.5 border-t border-line-soft pt-3">
        <div className="flex items-center justify-between px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
          <span>Geodesic Readiness</span>
          <InfoTip title="Geodesic Readiness Colors" ariaLabel="Explain Geodesic Readiness filter">
            <p><strong>RED:</strong> High Scrutiny (0.70–1.00) — novel/unverified claims; inspect first.</p>
            <p><strong>AMBER:</strong> Bridge Frontier (0.45–0.69) · <strong>BLUE:</strong> Context &amp; Method (0.20–0.44) · <strong>GREEN:</strong> Assimilated / Mastered.</p>
          </InfoTip>
        </div>
        <div className="grid grid-cols-2 gap-1">
          {READINESS_KEYS.map((rk) => (
            <button key={rk} type="button" onClick={() => toggle('readiness', rk)}
              title={`${rk} · ${READINESS_STYLE[rk].label}: ${READINESS_STYLE[rk].meaning}`}
              className={cn('flex items-center justify-between rounded border px-2 py-1 text-[11px] font-semibold',
                query.readiness === rk ? READINESS_STYLE[rk].pill : 'border-line-soft bg-surface text-ink-soft')}>
              <span className="inline-flex items-center gap-1">
                <span className={cn('h-2 w-2 rounded-full', READINESS_STYLE[rk].dot)} /> {rk}
              </span>
              <span className="font-mono text-[10px]">{facets.readiness[rk] ?? 0}</span>
            </button>
          ))}
        </div>
      </div>

      {facets.topics.length > 0 && (
        <div className="space-y-1.5 border-t border-line-soft pt-3">
          <div className="px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Topics</div>
          <div className="flex flex-wrap gap-1">
            {facets.topics.slice(0, 14).map(([topic, count]) => (
              <button key={topic} type="button" onClick={() => toggle('topic', topic)}
                className={cn('rounded-full border px-2 py-0.5 text-[11px]',
                  query.topic === topic ? 'border-brand bg-brand-soft font-semibold text-brand-strong' : 'border-line-soft text-ink-muted hover:text-ink')}>
                #{topic} <span className="opacity-60">{count}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
