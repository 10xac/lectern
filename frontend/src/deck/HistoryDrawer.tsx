import { Activity, Clock, Eye, History, RotateCcw, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, type CatalogItem, type DeckHistoryView } from '../api';
import { Button } from '../components/ui/Button';
import { ErrorText } from '../components/ui/ErrorText';
import { Drawer } from '../components/ui/Overlay';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useToast } from '../components/ui/Toast';

interface Props {
  deckId: number;
  canEdit: boolean;
  onRestored: () => void;
  onClose: () => void;
}

function fmtDuration(sec: number): string {
  if (sec < 60) return `${Math.round(sec)}s`;
  const m = Math.floor(sec / 60);
  return m < 60 ? `${m}m ${Math.round(sec % 60)}s` : `${(m / 60).toFixed(1)}h`;
}

function StatsSummaryCard({ stats, canEdit, busy, onReanalyze }: {
  stats: CatalogItem; canEdit: boolean; busy: boolean; onReanalyze: () => void;
}) {
  return (
    <section className="space-y-3 rounded-lg border border-line-soft bg-surface-sunken/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Classification</div>
          <div className="mt-0.5 font-display text-base font-semibold text-ink-strong">{stats.category}</div>
        </div>
        {canEdit && (
          <Button size="sm" onClick={onReanalyze} busy={busy}>
            <Sparkles className="h-3.5 w-3.5 text-brand" /> AI Reanalyze Metadata
          </Button>
        )}
      </div>
      {stats.summary && <p className="text-xs leading-relaxed text-ink-soft">{stats.summary}</p>}
      <div className="flex flex-wrap gap-1.5">
        {stats.topics.map((t) => <StatusBadge key={t} tone="teal">#{t}</StatusBadge>)}
        {stats.formats.map((f) => <StatusBadge key={f} tone="neutral">{f}</StatusBadge>)}
      </div>
      <div className="grid grid-cols-2 gap-2.5 pt-1 sm:grid-cols-4">
        <div className="rounded-md border border-line-soft bg-surface p-2.5">
          <div className="flex items-center gap-1 text-[11px] text-ink-muted"><Eye className="h-3 w-3" /> Views</div>
          <div className="mt-0.5 font-display text-base font-semibold text-ink-strong">{stats.view_count}</div>
        </div>
        <div className="rounded-md border border-line-soft bg-surface p-2.5">
          <div className="flex items-center gap-1 text-[11px] text-ink-muted"><Clock className="h-3 w-3" /> Study Time</div>
          <div className="mt-0.5 font-display text-base font-semibold text-ink-strong">{fmtDuration(stats.study_seconds)}</div>
        </div>
        <div className="rounded-md border border-line-soft bg-surface p-2.5">
          <div className="flex items-center gap-1 text-[11px] text-ink-muted"><History className="h-3 w-3" /> Unit Edits</div>
          <div className="mt-0.5 font-display text-base font-semibold text-ink-strong">{stats.edit_count}</div>
        </div>
        <div className="rounded-md border border-line-soft bg-surface p-2.5">
          <div className="flex items-center gap-1 text-[11px] text-ink-muted"><Activity className="h-3 w-3" /> Mastery</div>
          <div className="mt-0.5 font-display text-base font-semibold text-emerald-700">{stats.mastery_pct}%</div>
        </div>
      </div>
    </section>
  );
}

/** Usage analytics, AI metadata reanalysis and restorable unit edit history for one workspace. */
export function HistoryDrawer({ deckId, canEdit, onRestored, onClose }: Props) {
  const [data, setData] = useState<DeckHistoryView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { show } = useToast();

  const load = useCallback(async () => {
    try { setData(await api.deckHistory(deckId)); } catch (e) { setError((e as Error).message); }
  }, [deckId]);

  useEffect(() => { void load(); }, [load]);

  const reanalyze = async () => {
    setBusy(true);
    setError(null);
    try {
      const stats = await api.reanalyzeDeck(deckId);
      setData((prev) => ({ stats, revisions: prev?.revisions ?? [] }));
      show('Metadata & taxonomy reanalyzed');
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const restore = async (revId: number) => {
    setBusy(true);
    setError(null);
    try {
      await api.restoreRevision(deckId, revId);
      await load();
      onRestored();
      show(`Restored revision #${revId}`);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <Drawer title="Usage Stats, Taxonomy & Revision History" onClose={onClose} size="lg"
      footer={<Button onClick={onClose}>Close</Button>}>
      <div className="space-y-5">
        <ErrorText>{error}</ErrorText>
        {data?.stats && (
          <StatsSummaryCard stats={data.stats} canEdit={canEdit} busy={busy} onReanalyze={() => void reanalyze()} />
        )}
        <section className="space-y-2">
          <h3 className="font-display text-sm font-semibold text-ink-strong">Unit Revision Log</h3>
          {!data?.revisions.length ? (
            <p className="text-xs text-ink-muted">No unit edits recorded yet.</p>
          ) : (
            <ul className="divide-y divide-line-soft rounded-lg border border-line-soft bg-surface">
              {data.revisions.map((rev) => (
                <li key={rev.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 font-medium text-ink-strong">
                      <StatusBadge tone="brand">{rev.action}</StatusBadge>
                      <span className="truncate">Unit {rev.slide_n}: {rev.title || 'untitled'}</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-ink-muted">
                      {rev.summary} · {new Date(rev.created_at * 1000).toLocaleString()}
                    </div>
                  </div>
                  {canEdit && rev.action !== 'delete' && (
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void restore(rev.id)}>
                      <RotateCcw className="h-3.5 w-3.5" /> Restore
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Drawer>
  );
}
