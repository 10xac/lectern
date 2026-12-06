import { Download, Plus, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, BASE, type LedgerEvent, type LedgerView, type VerdictStatus } from '../api';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorText } from '../components/ui/ErrorText';
import { Input, Select, TextArea } from '../components/ui/Field';
import { InfoTip } from '../components/ui/InfoTip';
import { useToast } from '../components/ui/Toast';
import { cn } from '../lib/cn';

const STATUSES: VerdictStatus[] = ['accepted', 'mastered', 'bridge_needed', 'rejected'];

function EventCard({ ev, highlighted }: { ev: LedgerEvent; highlighted: boolean }) {
  const exp = ev.declared_mode === 'experience';
  return (
    <li data-highlight={highlighted || undefined}
      className={cn('rounded-lg border p-3 text-xs transition-colors',
        highlighted ? 'border-brand bg-brand-soft/40 ring-1 ring-brand' : 'border-line-soft bg-surface')}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-mono font-semibold text-ink-strong">{ev.event_id}</span>
        <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase',
          exp ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800')}>
          {ev.declared_mode}
        </span>
        <span className="rounded bg-surface-sunken px-1.5 py-0.5 text-[10px] text-ink-soft">{ev.payload_type}</span>
        {ev.origin === 'lectern' && (
          <span className="ml-auto text-[10px] text-ink-muted">{ev.synced_at ? 'synced' : 'local'}</span>
        )}
      </div>
      <p className="mt-1.5 font-medium text-ink-strong">{ev.title}</p>
      {ev.summary && <p className="mt-1 leading-relaxed text-ink-soft">{ev.summary}</p>}
      {ev.refs.length > 0 && (
        <ul className="mt-2 space-y-1 border-t border-line-soft pt-1.5">
          {ev.refs.map((r, i) => (
            <li key={i} className="flex flex-wrap items-center gap-1 text-[11px] text-ink-soft">
              <span className={cn('rounded px-1.5 py-0.2 font-semibold',
                r.acceptance === 'rejected' ? 'bg-rose-100 text-rose-700' : 'bg-sky-100 text-sky-800')}>
                {r.acceptance}
              </span>
              <span>({r.taken_as})</span>
              {r.target_event && <span className="font-mono text-ink-muted">→ {r.target_event}</span>}
              {r.cut_info && <span>· {r.cut_info}</span>}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function VerdictForm({ deckId, slide, onSaved, onCancel }: {
  deckId: number; slide: number; onSaved: () => void; onCancel: () => void;
}) {
  const [status, setStatus] = useState<VerdictStatus>('accepted');
  const [title, setTitle] = useState('');
  const [rationale, setRationale] = useState('');
  const [altitude, setAltitude] = useState('L3');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { show } = useToast();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.addLedgerVerdict(deckId, { status, title, rationale, slide, altitude });
      show('Ledger verdict recorded');
      onSaved();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-2 rounded-lg border border-line bg-surface-muted p-3">
      <div className="grid grid-cols-2 gap-2">
        <Select aria-label="Verdict status" value={status} onChange={(e) => setStatus(e.target.value as VerdictStatus)}>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
        <Select aria-label="Altitude" value={altitude} onChange={(e) => setAltitude(e.target.value)}>
          {['L3', 'L2', 'L1', 'L0'].map((a) => <option key={a} value={a}>{a}</option>)}
        </Select>
      </div>
      <Input aria-label="Verdict title" required placeholder="Decision cut or comprehension note" value={title} onChange={(e) => setTitle(e.target.value)} />
      <TextArea aria-label="Verdict rationale" rows={2} placeholder="Basis or proof check…" value={rationale} onChange={(e) => setRationale(e.target.value)} />
      <ErrorText>{error}</ErrorText>
      <div className="flex justify-end gap-2">
        <Button size="sm" onClick={onCancel}>Cancel</Button>
        <Button size="sm" type="submit" variant="primary" busy={busy}>Save verdict</Button>
      </div>
    </form>
  );
}

interface Props {
  deckId: number;
  slide: number;
  highlightEventId?: string | null;
  canEdit: boolean;
}

/** Bidirectional Nabla-compatible Ledger tab: inspect chain, filter cuts, record verdicts & sync. */
export function LedgerPanel({ deckId, slide, highlightEventId, canEdit }: Props) {
  const [scope, setScope] = useState<'slide' | 'deck'>('deck');
  const [view, setView] = useState<LedgerView | null>(null);
  const [composing, setComposing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { show } = useToast();

  const load = useCallback(() => {
    void api.ledger(deckId, scope === 'slide' ? slide : undefined).then(setView, () => setView(null));
  }, [deckId, slide, scope]);

  useEffect(() => { load(); }, [load]);

  const sync = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.syncLedger(deckId, {});
      show(`Synced ${res.synced_count} ledger event(s) to Nabla`);
      load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const stream = typeof view?.meta.nabla_stream === 'string' ? view.meta.nabla_stream : null;
  const syncUrl = typeof view?.meta.sync_url === 'string' ? view.meta.sync_url : null;

  return (
    <section aria-label="Ledger" className="space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {view?.chain.valid !== false ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-medium text-emerald-700">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />Chain verified · {view?.chain.count ?? 0}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 font-medium text-rose-700">
            <ShieldAlert className="h-3.5 w-3.5" aria-hidden />Chain mismatch
          </span>
        )}
        <button type="button" onClick={() => setScope((s) => (s === 'deck' ? 'slide' : 'deck'))}
          className="rounded border border-line px-2 py-0.5 text-ink-soft hover:text-ink">
          {scope === 'deck' ? 'Whole workspace' : `Unit ${slide}`}
        </button>
        <InfoTip title="Epistemic Ledger & Luhmannian Cuts" ariaLabel="Explain Ledger terms">
          <p><strong>Chain verified:</strong> SHA-256 hash chain over every imported Nabla cut and local review verdict.</p>
          <p><strong>action vs experience:</strong> <code>action</code> = deliberate system/author cut; <code>experience</code> = external world/literature observation.</p>
          <p><strong>Altitudes:</strong> <code>L3</code> Formal math · <code>L2</code> Architecture · <code>L1</code> Procedure · <code>L0</code> Code/Ops. Save <code>mastered</code> to raise workspace Mastery %.</p>
        </InfoTip>
        <a href={`${BASE}/decks/${deckId}/ledger/export`} download={`deck-${deckId}-ledger.jsonl`}
          className="ml-auto inline-flex items-center gap-1 text-ink-soft hover:text-brand">
          <Download className="h-3.5 w-3.5" aria-hidden />JSONL
        </a>
      </div>
      {stream && <p className="truncate font-mono text-[11px] text-ink-muted">Stream: {stream}</p>}
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setComposing((v) => !v)}><Plus className="h-3.5 w-3.5" aria-hidden />Record verdict</Button>
          {syncUrl && (
            <Button size="sm" variant="ghost" busy={busy} onClick={() => void sync()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden />Sync to Nabla
            </Button>
          )}
        </div>
      )}
      {composing && <VerdictForm deckId={deckId} slide={slide} onCancel={() => setComposing(false)} onSaved={() => { setComposing(false); load(); }} />}
      <ErrorText>{error}</ErrorText>
      {view && view.events.length === 0 && (
        <EmptyState title="No ledger events yet" description="Import a Nabla dossier or record a comprehension verdict." className="py-6" />
      )}
      {view && view.events.length > 0 && (
        <ol className="space-y-2" aria-label="Ledger events">
          {view.events.map((ev) => (
            <EventCard key={ev.event_id} ev={ev} highlighted={ev.event_id === highlightEventId} />
          ))}
        </ol>
      )}
    </section>
  );
}
