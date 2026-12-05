import { ArrowUpDown, Search } from 'lucide-react';
import { useMemo, useState, type MouseEvent } from 'react';
import type { Slide } from '../api';
import { Input } from '../components/ui/Field';
import { cn } from '../lib/cn';

interface TableSpec {
  columns?: string[];
  rows?: string[][];
  stats?: Record<string, { min: number; max: number; mean: number }>;
}

function pickElement(e: MouseEvent, picking: boolean, id: string) {
  if (!picking) return;
  e.preventDefault();
  e.stopPropagation();
  window.postMessage({ lecternPick: id }, '*');
}

/** Interactive Table surface: instant row filtering, column sorting, numeric summaries and row picking. */
export function TableUnit({ slide, picking = false }: { slide: Slide; picking?: boolean }) {
  const spec = (slide.spec ?? {}) as TableSpec;
  const columns = useMemo(() => spec.columns ?? ['Value'], [spec.columns]);
  const rawRows = useMemo(() => spec.rows ?? [], [spec.rows]);
  const stats = spec.stats ?? {};
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ col: number; asc: boolean } | null>(null);

  const indexed = useMemo(() => {
    const q = query.trim().toLowerCase();
    const kept = rawRows
      .map((cells, idx) => ({ idx: idx + 1, cells }))
      .filter((r) => !q || r.cells.some((c) => c.toLowerCase().includes(q)));
    if (!sort) return kept;
    return [...kept].sort((a, b) => {
      const av = a.cells[sort.col] ?? '';
      const bv = b.cells[sort.col] ?? '';
      const an = Number(av.replace(/[,%]/g, ''));
      const bn = Number(bv.replace(/[,%]/g, ''));
      const cmp = Number.isFinite(an) && Number.isFinite(bn) && av !== '' && bv !== '' ? an - bn : av.localeCompare(bv);
      return sort.asc ? cmp : -cmp;
    });
  }, [rawRows, query, sort]);

  const toggleSort = (col: number) =>
    setSort((cur) => (cur?.col === col ? { col, asc: !cur.asc } : { col, asc: true }));
  const pickCls = picking ? 'cursor-crosshair outline outline-1 outline-dashed outline-brand/70' : '';

  return (
    <section aria-label={`Table unit ${slide.n}`} className="rounded-lg border border-line-soft bg-surface p-4 shadow-card sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-ink-muted" aria-hidden />
          <Input aria-label="Filter table rows" placeholder="Filter rows…" value={query}
            onChange={(e) => setQuery(e.target.value)} className="pl-8 text-sm" />
        </div>
        <span className="text-xs text-ink-muted">{indexed.length} / {rawRows.length} rows</span>
      </div>
      {Object.keys(stats).length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2 text-xs">
          {Object.entries(stats).slice(0, 4).map(([col, st]) => (
            <span key={col} className="rounded border border-line-soft bg-surface-muted px-2.5 py-1 text-ink-soft">
              <strong className="text-ink-strong">{col}</strong>: min {st.min} · mean {st.mean} · max {st.max}
            </span>
          ))}
        </div>
      )}
      <div className="max-h-[480px] overflow-auto rounded border border-line-soft">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="sticky top-0 bg-surface-sunken text-xs text-ink-strong">
            <tr>
              <th className="w-12 border-b border-line px-2.5 py-2 text-ink-muted">#</th>
              {columns.map((col, ci) => (
                <th key={ci} data-lectern-id={`col-${ci}`}
                  onClick={(e) => (picking ? pickElement(e, true, `col-${ci}`) : toggleSort(ci))}
                  className={cn('cursor-pointer select-none border-b border-line px-3 py-2 font-semibold hover:bg-surface-hover', pickCls)}>
                  <span className="inline-flex items-center gap-1">{col}<ArrowUpDown className="h-3 w-3 text-ink-muted" aria-hidden /></span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {indexed.map((row) => (
              <tr key={row.idx} data-lectern-id={`row-${row.idx}`} onClick={(e) => pickElement(e, picking, `row-${row.idx}`)}
                className={cn('border-b border-line-soft last:border-0 hover:bg-surface-muted/60', pickCls)}>
                <td className="px-2.5 py-2 font-mono text-xs text-ink-muted">{row.idx}</td>
                {columns.map((_, ci) => <td key={ci} className="px-3 py-2 text-ink">{row.cells[ci] ?? ''}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
