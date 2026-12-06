import type { GeodesicMeta, ReadinessColor, Slide } from '../api';
import { cn } from '../lib/cn';

const LEGACY_PREFIX = /^\s*\[(RED|AMBER|BLUE|GREEN)(?:\s*[^\]0-9]*Scrutiny\s*([0-9]+(?:\.[0-9]+)?))?\]\s*(.+)$/i;

export const READINESS_STYLE: Record<ReadinessColor, {
  label: string;
  pill: string;
  dot: string;
  stripe: string;
  bar: string;
}> = {
  RED: {
    label: 'High Scrutiny',
    pill: 'border-rose-300 bg-rose-50 text-rose-700',
    dot: 'bg-rose-600',
    stripe: 'border-l-4 border-l-rose-500',
    bar: 'bg-rose-500',
  },
  AMBER: {
    label: 'Bridge Frontier',
    pill: 'border-amber-300 bg-amber-50 text-amber-800',
    dot: 'bg-amber-500',
    stripe: 'border-l-4 border-l-amber-500',
    bar: 'bg-amber-500',
  },
  BLUE: {
    label: 'Context & Method',
    pill: 'border-sky-300 bg-sky-50 text-sky-700',
    dot: 'bg-sky-600',
    stripe: 'border-l-4 border-l-sky-500',
    bar: 'bg-sky-500',
  },
  GREEN: {
    label: 'Assimilated',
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

/** Semantic color badge for Nabla geodesic readiness (`RED | AMBER | BLUE | GREEN`). */
export function ReadinessBadge({ geo, compact = false }: { geo: GeodesicMeta | null; compact?: boolean }) {
  if (!geo) return null;
  const st = READINESS_STYLE[geo.readiness];
  const pct = typeof geo.scrutiny_score === 'number' ? Math.round(geo.scrutiny_score * 100) : null;
  if (compact) {
    return (
      <span className={cn('inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold', st.pill)}
        title={`${geo.readiness} — ${st.label}${pct !== null ? ` (Scrutiny ${pct}%)` : ''}`}>
        <span className={cn('h-1.5 w-1.5 rounded-full', st.dot)} />
        {geo.readiness}{pct !== null ? ` · ${(geo.scrutiny_score ?? 0).toFixed(2)}` : ''}
      </span>
    );
  }
  return (
    <span className={cn('inline-flex items-center gap-2 rounded-full border px-2.5 py-0.5 text-xs font-semibold', st.pill)}>
      <span className={cn('h-2 w-2 rounded-full', st.dot)} />
      <span>{geo.readiness} · {st.label}</span>
      {pct !== null && (
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] opacity-90">
          <span>{(geo.scrutiny_score ?? 0).toFixed(2)}</span>
          <span className="h-1.5 w-10 overflow-hidden rounded-full bg-black/10">
            <span className={cn('block h-full rounded-full', st.bar)} style={{ width: `${Math.max(8, pct)}%` }} />
          </span>
        </span>
      )}
    </span>
  );
}
