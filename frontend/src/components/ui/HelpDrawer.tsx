import { BookOpen, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { READINESS_STYLE } from '../../deck/ReadinessBadge';
import { cn } from '../../lib/cn';
import { Drawer } from './Overlay';
import { buttonStyles } from './styles';

type TopicKey = 'readiness' | 'ask' | 'ledger' | 'library';

const TABS: [TopicKey, string][] = [
  ['readiness', 'Colors & Scrutiny'],
  ['ask', 'Ask & Fusion'],
  ['ledger', 'DNA & Ledger'],
  ['library', 'Search & Stats'],
];

function ReadinessSection() {
  const tiers = [
    ['RED', '0.70–1.00', 'Novel claim, formal proof, or unverified AI derivation. Inspect & question first — RED means high attention leverage, NOT an error.'],
    ['AMBER', '0.45–0.69', 'Bridge frontier connecting concepts you already know to new abstractions. Ideal next step on your study path.'],
    ['BLUE', '0.20–0.44', 'Supporting methodology, empirical comparison tables, or background context.'],
    ['GREEN', '0.00–0.19', 'Assimilated / mastered — anchored in your Psychic Concept Twin or marked mastered in the Ledger.'],
  ] as const;
  return (
    <div className="space-y-3 text-xs leading-relaxed text-ink">
      <p className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5 text-amber-900">
        <strong>What does <code>RED · High Scrutiny · Scrutiny 0.86</code> mean?</strong><br />
        <code>0.86</code> (86%) is the composite <strong>Scrutiny Priority</strong> combining your <em>Epistemic Gap</em> (distance from mastered concepts) and <em>Nabla Risk</em> (structural impact if wrong).
      </p>
      <div className="space-y-2">
        {tiers.map(([key, range, desc]) => {
          const st = READINESS_STYLE[key];
          return (
            <div key={key} className="rounded-lg border border-line-soft bg-surface-muted/60 p-2.5">
              <div className="flex items-center justify-between">
                <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold', st.pill)}>
                  <span className={cn('h-2 w-2 rounded-full', st.dot)} /> {key} · {st.label}
                </span>
                <span className="font-mono text-[11px] text-ink-muted">Scrutiny {range}</span>
              </div>
              <p className="mt-1.5 text-ink-soft">{desc}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AskSection() {
  return (
    <div className="space-y-2.5 text-xs leading-relaxed text-ink-soft">
      <div className="rounded-lg border border-line-soft p-2.5">
        <div className="font-semibold text-ink-strong">Verdict Chips (<code>answer</code> · <code>qualify</code> · <code>ask</code> · <code>abstain</code>)</div>
        <p className="mt-1">Lectern triages every question and refuses to guess blindly: <code>answer</code> means grounded agreement, <code>qualify</code> surfaces caveats/conflict, <code>ask</code> requests clarification, and <code>abstain</code> halts when evidence is missing.</p>
      </div>
      <div className="rounded-lg border border-line-soft p-2.5">
        <div className="font-semibold text-ink-strong"><code>fused 88%</code> · <code>P(best)</code> · <code>κ</code> · <code>Z</code></div>
        <p className="mt-1"><strong>fused % / P(best)</strong> is the posterior belief in the winning answer across researchers. <strong>κ (kappa)</strong> measures Dempster–Shafer conflict between sources (0 = agreement, high κ = contradiction). <strong>Z</strong> is normalizing mass.</p>
      </div>
      <div className="rounded-lg border border-line-soft p-2.5">
        <div className="font-semibold text-ink-strong">Sources: <code>deck</code> · <code>memory</code> · <code>web</code> · <code>model</code></div>
        <p className="mt-1">Each researcher reports reliability <strong>r</strong> and guessing baseline <strong>g</strong>; chip % shows effective weight <code>r × (1 − g)</code>. Primary <code>deck</code> units always outweigh recalled <code>memory</code>.</p>
      </div>
    </div>
  );
}

function LedgerSection() {
  return (
    <div className="space-y-2.5 text-xs leading-relaxed text-ink-soft">
      <div className="rounded-lg border border-line-soft p-2.5">
        <div className="font-semibold text-ink-strong">DNA Provenance (<code>high</code> · <code>medium</code> · <code>background</code>)</div>
        <p className="mt-1">Maps which theorems, datasets, files, or Nabla events shaped each unit or specific element (<code>eq-1</code>, table row, graph node), with SHA-256 staleness checks.</p>
      </div>
      <div className="rounded-lg border border-line-soft p-2.5">
        <div className="font-semibold text-ink-strong">Ledger Modes &amp; Verdicts</div>
        <p className="mt-1"><strong>action</strong> = deliberate decision/verdict cut; <strong>experience</strong> = observed external world/literature state. Record <code>mastered</code> to raise workspace <strong>Mastery %</strong> and sync back to Nabla.</p>
      </div>
      <div className="rounded-lg border border-line-soft p-2.5">
        <div className="font-semibold text-ink-strong">Altitudes (<code>L3 → L0</code>)</div>
        <p className="mt-1"><strong>L3</strong> Formal equations/axioms · <strong>L2</strong> System architecture · <strong>L1</strong> Procedural workflow · <strong>L0</strong> Concrete code, SQL &amp; runtime execution.</p>
      </div>
    </div>
  );
}

function LibrarySection() {
  return (
    <div className="space-y-2.5 text-xs leading-relaxed text-ink-soft">
      <div className="rounded-lg border border-line-soft p-2.5">
        <div className="font-semibold text-ink-strong"><code>Scope: Workspaces</code> vs <code>Scope: All Units (RRF)</code></div>
        <p className="mt-1"><strong>Workspaces</strong> filters decks by category, format, and <code>#topics</code>. <strong>All Units (RRF)</strong> runs Reciprocal Rank Fusion over PostgreSQL <code>pgvector</code> HNSW semantic vectors + BM25 lexical search across individual slides, equations &amp; media.</p>
      </div>
      <div className="rounded-lg border border-line-soft p-2.5">
        <div className="font-semibold text-ink-strong">Views, Edits &amp; Mastery %</div>
        <p className="mt-1"><strong>Views</strong> counts workspace opens (including public shared links), <strong>Edits</strong> counts saved unit revisions (restorable in <em>Stats &amp; History</em>), and <strong>Mastery %</strong> tracks assimilated units.</p>
      </div>
    </div>
  );
}

/** Contextual slide-over guide explaining every Lectern badge, number, and workflow. */
export function HelpDrawer({ onClose, initialTab = 'readiness' }: { onClose: () => void; initialTab?: TopicKey }) {
  const [tab, setTab] = useState<TopicKey>(initialTab);
  return (
    <Drawer
      title={<span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-brand" /> Lectern Metrics &amp; Guide</span>}
      label="Lectern Metrics and Workspace Guide"
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-1 rounded-lg border border-line-soft bg-surface-sunken p-1">
          {TABS.map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={cn(
                'rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
                tab === k ? 'bg-surface text-brand-strong shadow-sm' : 'text-ink-soft hover:text-ink',
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === 'readiness' && <ReadinessSection />}
        {tab === 'ask' && <AskSection />}
        {tab === 'ledger' && <LedgerSection />}
        {tab === 'library' && <LibrarySection />}
        <div className="border-t border-line-soft pt-3">
          <Link to="/docs" onClick={onClose} className={cn(buttonStyles({ variant: 'primary' }), 'w-full justify-center')}>
            <BookOpen className="h-4 w-4" aria-hidden /> Open Full Documentation Library (/docs)
          </Link>
        </div>
      </div>
    </Drawer>
  );
}
