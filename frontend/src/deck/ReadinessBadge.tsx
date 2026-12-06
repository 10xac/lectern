import type { GeodesicMeta, ReadinessColor, Slide } from '../api';
import { InfoTip } from '../components/ui/InfoTip';
import { cn } from '../lib/cn';

const LEGACY_PREFIX = /^\s*\[(RED|AMBER|BLUE|GREEN)(?:\s*[^\]0-9]*Scrutiny\s*([0-9]+(?:\.[0-9]+)?))?\]\s*(.+)$/i;

export const READINESS_STYLE: Record<ReadinessColor, {
  label: string;
  meaning: string;
  pill: string;
  dot: string;
  stripe: string;
  bar: string;
}> = {
  RED: {
    label: 'High Scrutiny',
    meaning: 'Novel formal claim, unverified AI derivation, or high-impact cut. Inspect & question first (high attention leverage, not an error).',
    pill: 'border-rose-300 bg-rose-50 text-rose-700',
    dot: 'bg-rose-600',
    stripe: 'border-l-4 border-l-rose-500',
    bar: 'bg-rose-500',
  },
  AMBER: {
    label: 'Bridge Frontier',
    meaning: 'Active learning bridge connecting concepts you already know to unfamiliar abstractions.',
    pill: 'border-amber-300 bg-amber-50 text-amber-800',
    dot: 'bg-amber-500',
    stripe: 'border-l-4 border-l-amber-500',
    bar: 'bg-amber-500',
  },
  BLUE: {
    label: 'Context & Method',
    meaning: 'Supporting methodology, empirical tables, or background framing with moderate review priority.',
    pill: 'border-sky-300 bg-sky-50 text-sky-700',
    dot: 'bg-sky-600',
    stripe: 'border-l-4 border-l-sky-500',
    bar: 'bg-sky-500',
  },
  GREEN: {
    label: 'Assimilated',
    meaning: 'Mastered or verified — anchored in your Psychic Concept Twin or marked mastered in the Ledger.',
    pill: 'border-emerald-300 bg-emerald-50 text-emerald-700',
    dot: 'bg-emerald-600',
    stripe: 'border-l-4 border-l-emerald-500',
    bar: 'bg-emerald-500',
  },
};

export function parseSlideGeodesic(slide: Slide): { cleanTitle: string; geodesic: GeodesicMeta | null } {
  const spec = slide.spec ?? {};
  const rawGeo = spec.geodesic as Partial<GeodesicMeta> | undefined;
  const match = LEGACY_PREFIX.exec(slide.title ?? '');
  const cleanTitle = match ? match[3].trim() : slide.title;
  const rawColor = (rawGeo?.readiness ?? (match ? match[1].toUpperCase() : '')).toUpperCase();
  if (rawColor !== 'RED' && rawColor !== 'AMBER' && rawColor !== 'BLUE' && rawColor !== 'GREEN') {
    return { cleanTitle, geodesic: null };
  }
  const score = typeof rawGeo?.scrutiny_score === 'number'
    ? rawGeo.scrutiny_score
    : match && match[2] ? Number(match[2]) : undefined;
  return {
    cleanTitle,
    geodesic: {
      readiness: rawColor,
      scrutiny_score: score,
      epistemic_gap: rawGeo?.epistemic_gap,
      nabla_risk: rawGeo?.nabla_risk,
      collapsed: rawGeo?.collapsed,
    },
  };
}

/** Semantic color badge for Nabla geodesic readiness (`RED | AMBER | BLUE | GREEN`) with interactive metric breakdown. */
export function ReadinessBadge({ geo, compact = false }: { geo: GeodesicMeta | null; compact?: boolean }) {
  if (!geo) return null;
  const st = READINESS_STYLE[geo.readiness];
  const pct = typeof geo.scrutiny_score === 'number' ? Math.round(geo.scrutiny_score * 100) : null;
  const scoreStr = pct !== null ? (geo.scrutiny_score ?? 0).toFixed(2) : null;

  if (compact) {
    return (
      <span
        className={cn('inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold', st.pill)}
        title={`${geo.readiness} · ${st.label}${scoreStr ? ` · Scrutiny ${scoreStr} (${pct}% attention priority)` : ''} — ${st.meaning}`}
      >
        <span className={cn('h-1.5 w-1.5 rounded-full', st.dot)} />
        {geo.readiness}{scoreStr ? ` · Scrutiny ${scoreStr}` : ''}
      </span>
    );
  }

  return (
    <span className={cn('inline-flex items-center gap-2 rounded-full border px-2.5 py-0.5 text-xs font-semibold', st.pill)}>
      <span className={cn('h-2 w-2 rounded-full', st.dot)} />
      <span>{geo.readiness} · {st.label}</span>
      {scoreStr !== null && pct !== null && (
        <span className="inline-flex items-center gap-1.5 border-l border-current/20 pl-2 font-mono text-[11px] opacity-95">
          <span>Scrutiny {scoreStr}</span>
          <span className="h-1.5 w-10 overflow-hidden rounded-full bg-black/10" aria-hidden>
            <span className={cn('block h-full rounded-full', st.bar)} style={{ width: `${Math.max(8, pct)}%` }} />
          </span>
        </span>
      )}
      <InfoTip title={`${geo.readiness} · ${st.label}`} ariaLabel={`Explain ${geo.readiness} readiness and scrutiny score`}>
        <p>{st.meaning}</p>
        {scoreStr !== null && (
          <p>
            <strong>Scrutiny {scoreStr} ({pct}%):</strong> Attention priority on <code>0.00–1.00</code> combining your comprehension gap and structural risk.
          </p>
        )}
        {(typeof geo.epistemic_gap === 'number' || typeof geo.nabla_risk === 'number') && (
          <p className="font-mono text-[11px]">
            {typeof geo.epistemic_gap === 'number' && <>Epistemic gap: {geo.epistemic_gap.toFixed(2)} </>}
            {typeof geo.nabla_risk === 'number' && <>· Nabla risk: {geo.nabla_risk.toFixed(2)}</>}
          </p>
        )}
      </InfoTip>
    </span>
  );
}
