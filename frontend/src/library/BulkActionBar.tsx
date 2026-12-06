import { Archive, ArchiveRestore, Pin, RotateCcw, Sparkles, Tag, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { api, type BulkDeckAction, type LifecycleState } from '../api';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Field';
import { useToast } from '../components/ui/Toast';

interface Props {
  selectedIds: number[];
  visibleIds: number[];
  lifecycle: LifecycleState | 'all';
  onSelectAll: (ids: number[]) => void;
  onClear: () => void;
  onDone: () => void;
}

/** Bulk lifecycle, recategorization, relabeling and AI reanalysis toolbar. */
export function BulkActionBar({ selectedIds, visibleIds, lifecycle, onSelectAll, onClear, onDone }: Props) {
  const [category, setCategory] = useState('');
  const [topics, setTopics] = useState('');
  const [busy, setBusy] = useState(false);
  const { show } = useToast();

  if (selectedIds.length === 0) return null;

  const run = async (action: BulkDeckAction, extra: { category?: string; topics?: string[] } = {}) => {
    setBusy(true);
    try {
      const res = await api.bulkDecks({ deck_ids: selectedIds, action, ...extra });
      show(`${action.replace('_', ' ')}: ${res.affected} workspace(s)`);
      onClear();
      onDone();
    } catch (e) {
      show((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="toolbar" aria-label="Bulk deck actions"
      className="flex flex-wrap items-center gap-2 rounded-lg border border-brand/30 bg-brand-soft/60 px-3.5 py-2.5 text-xs">
      <span className="font-semibold text-brand-strong">{selectedIds.length} selected</span>
      {selectedIds.length < visibleIds.length && (
        <Button size="sm" variant="ghost" onClick={() => onSelectAll(visibleIds)}>
          Select page ({visibleIds.length})
        </Button>
      )}

      <div className="flex flex-wrap items-center gap-1.5 border-l border-brand/20 pl-2">
        <Input aria-label="Bulk category" placeholder="Set category…" value={category}
          onChange={(e) => setCategory(e.target.value)} className="h-7 w-36 text-xs" />
        <Button size="sm" disabled={!category.trim() || busy}
          onClick={() => { void run('set_category', { category: category.trim() }); setCategory(''); }}>
          Recategorize
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-l border-brand/20 pl-2">
        <Input aria-label="Bulk topics" placeholder="Add tags (comma)…" value={topics}
          onChange={(e) => setTopics(e.target.value)} className="h-7 w-36 text-xs" />
        <Button size="sm" disabled={!topics.trim() || busy}
          onClick={() => {
            const parsed = topics.split(',').map((t) => t.trim()).filter(Boolean);
            void run('add_topics', { topics: parsed });
            setTopics('');
          }}>
          <Tag className="h-3 w-3" /> Relabel
        </Button>
      </div>

      <div className="ml-auto flex flex-wrap items-center gap-1.5">
        <Button size="sm" disabled={busy} onClick={() => void run('reanalyze')}>
          <Sparkles className="h-3.5 w-3.5 text-brand" /> AI Reanalyze
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run('pin')}>
          <Pin className="h-3.5 w-3.5" /> Pin
        </Button>
        {lifecycle === 'archived' ? (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run('unarchive')}>
            <ArchiveRestore className="h-3.5 w-3.5" /> Unarchive
          </Button>
        ) : lifecycle !== 'trashed' ? (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run('archive')}>
            <Archive className="h-3.5 w-3.5" /> Archive
          </Button>
        ) : null}
        {lifecycle === 'trashed' ? (
          <>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run('restore')}>
              <RotateCcw className="h-3.5 w-3.5" /> Restore
            </Button>
            <Button size="sm" variant="danger" disabled={busy} onClick={() => void run('prune_permanent')}>
              <Trash2 className="h-3.5 w-3.5" /> Prune Forever
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run('trash')}>
            <Trash2 className="h-3.5 w-3.5 text-danger" /> Trash
          </Button>
        )}
        <Button size="sm" variant="ghost" aria-label="Clear bulk selection" onClick={onClear}>
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
