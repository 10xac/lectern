import { Sparkles } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api, type CatalogItem } from '../api';
import { Button } from '../components/ui/Button';
import { ErrorText } from '../components/ui/ErrorText';
import { Field, Input, TextArea } from '../components/ui/Field';
import { Drawer } from '../components/ui/Overlay';
import { useToast } from '../components/ui/Toast';

interface Props {
  item: CatalogItem;
  onSaved: () => void;
  onClose: () => void;
}

/** Edit category, topic tags, summary & folder for a workspace or run 1-click AI reanalysis. */
export function DeckMetaModal({ item, onSaved, onClose }: Props) {
  const [category, setCategory] = useState(item.category);
  const [topics, setTopics] = useState(item.topics.join(', '));
  const [summary, setSummary] = useState(item.summary);
  const [folder, setFolder] = useState(item.folder ?? '');
  const [pinned, setPinned] = useState(item.pinned);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { show } = useToast();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.patchDeckCatalog(item.id, {
        category: category.trim() || 'Uncategorized',
        topics: topics.split(',').map((t) => t.trim()).filter(Boolean),
        summary: summary.trim(),
        folder: folder.trim(),
        pinned,
      });
      show('Metadata updated');
      onSaved();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const runAi = async () => {
    setBusy(true);
    setError(null);
    try {
      const updated = await api.reanalyzeDeck(item.id);
      setCategory(updated.category);
      setTopics(updated.topics.join(', '));
      setSummary(updated.summary);
      show('AI metadata reanalysis complete');
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer title={`Classify & Relabel: ${item.title}`} onClose={onClose} size="md"
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" form="deck-meta-form" variant="primary" busy={busy}>Save Metadata</Button>
        </>
      }>
      <div className="mb-4 flex items-center justify-between rounded-lg border border-brand/25 bg-brand-soft/40 px-3.5 py-2.5 text-xs">
        <span className="text-ink-soft">Refresh category, topics &amp; abstract from units and mastery verdicts:</span>
        <Button size="sm" onClick={() => void runAi()} busy={busy}>
          <Sparkles className="h-3.5 w-3.5 text-brand" /> AI Reanalyze
        </Button>
      </div>
      <form id="deck-meta-form" onSubmit={(e) => void submit(e)} className="space-y-3">
        <Field label="Category">{(id) => <Input id={id} value={category} onChange={(e) => setCategory(e.target.value)} />}</Field>
        <Field label="Topics (comma-separated)">{(id) => <Input id={id} value={topics} onChange={(e) => setTopics(e.target.value)} placeholder="sheaf, affine, distributed-systems" />}</Field>
        <Field label="Folder / Collection Path">{(id) => <Input id={id} value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="research/2026" />}</Field>
        <Field label="Summary / Abstract">{(id) => <TextArea id={id} rows={4} value={summary} onChange={(e) => setSummary(e.target.value)} />}</Field>
        <label className="flex items-center gap-2 text-sm text-ink-strong">
          <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} className="h-4 w-4 accent-[rgb(var(--brand))]" />
          Pin workspace to top of library
        </label>
        <ErrorText>{error}</ErrorText>
      </form>
    </Drawer>
  );
}
