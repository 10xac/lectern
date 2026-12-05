import { RotateCcw, Search, ZoomIn, ZoomOut } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Slide } from '../api';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Field';
import { cn } from '../lib/cn';

interface GNode {
  id: string;
  label: string;
  type: string;
  mastery?: number;
  delegated_exposure?: number;
  debt_gap?: number;
  energy?: number;
  summary?: string;
}

interface GEdge {
  from: string;
  to: string;
  type: string;
  label: string;
}

const cleanNodeEid = (id: string) => `node-${id.replace(/[^\w.-]+/g, '_')}`;

function placeNodes(nodes: GNode[], mode: 'layered' | 'radial') {
  const w = 780;
  const h = 420;
  const pos: Record<string, { x: number; y: number }> = {};
  if (mode === 'radial' || nodes.length <= 2) {
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(w, h) * 0.34;
    nodes.forEach((n, i) => {
      const ang = (2 * Math.PI * i) / Math.max(nodes.length, 1) - Math.PI / 2;
      pos[n.id] = { x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) };
    });
    return { w, h, pos };
  }
  const groups = [...new Set(nodes.map((n) => n.type))];
  groups.forEach((g, row) => {
    const inRow = nodes.filter((n) => n.type === g);
    inRow.forEach((n, col) => {
      pos[n.id] = {
        x: ((col + 1) * w) / (inRow.length + 1),
        y: 64 + (row * (h - 128)) / Math.max(groups.length - 1, 1),
      };
    });
  });
  return { w, h, pos };
}

function nodeTone(n: GNode): string {
  if ((n.debt_gap ?? 0) >= 0.3) return '#DC2626';
  if ((n.mastery ?? 0) >= 0.7) return '#16A34A';
  if (n.type.includes('frontier')) return '#D97706';
  return '#2563EB';
}

function GraphCanvas({ nodes, edges, w, h, pos, zoom, q, selectedId, picking, onNodeClick }: {
  nodes: GNode[]; edges: GEdge[]; w: number; h: number; pos: Record<string, { x: number; y: number }>;
  zoom: number; q: string; selectedId: string | null; picking: boolean; onNodeClick: (n: GNode) => void;
}) {
  return (
    <div className="overflow-auto rounded-lg border border-line-soft bg-surface-muted/50">
      <svg viewBox={`0 0 ${w} ${h}`} style={{ transform: `scale(${zoom})`, transformOrigin: 'center' }} className="h-[360px] w-full">
        {edges.map((e, i) => {
          const a = pos[e.from];
          const b = pos[e.to];
          if (!a || !b) return null;
          const hi = selectedId === e.from || selectedId === e.to;
          return (
            <g key={i}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={hi ? '#4F46E5' : '#94A3B8'} strokeWidth={hi ? 2.2 : 1.3} />
              <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 5} textAnchor="middle" className="fill-slate-500 text-[10px]">{e.label}</text>
            </g>
          );
        })}
        {nodes.map((n) => {
          const at = pos[n.id];
          if (!at) return null;
          const match = !q || n.label.toLowerCase().includes(q) || n.id.toLowerCase().includes(q);
          const active = selectedId === n.id;
          const tone = nodeTone(n);
          return (
            <g key={n.id} transform={`translate(${at.x},${at.y})`} opacity={match ? 1 : 0.25}
              role="button" tabIndex={0} aria-label={`Node ${n.label}`} data-lectern-id={cleanNodeEid(n.id)}
              onClick={() => onNodeClick(n)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onNodeClick(n)}
              className={cn('cursor-pointer outline-none', picking && 'cursor-crosshair')}>
              <rect x={-78} y={-24} width={156} height={48} rx={10} fill="#FFFFFF"
                stroke={active || picking ? tone : '#CBD5E1'} strokeWidth={active ? 2.4 : 1.3} />
              <circle cx={-62} cy={0} r={5} fill={tone} />
              <text x={-50} y={-3} className="fill-slate-900 text-[11px] font-semibold">{n.label.slice(0, 20)}</text>
              <text x={-50} y={12} className="fill-slate-500 text-[10px]">
                {n.type}{typeof n.mastery === 'number' ? ` · ${Math.round(n.mastery * 100)}%` : ''}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Interactive SVG Graph viewer for Concept Space, Sheaf (H0/H1) and Provenance topologies. */
export function GraphUnit({ slide, picking = false }: { slide: Slide; picking?: boolean }) {
  const spec = (slide.spec ?? {}) as { nodes?: GNode[]; edges?: GEdge[] };
  const nodes = useMemo(() => spec.nodes ?? [], [spec.nodes]);
  const edges = useMemo(() => spec.edges ?? [], [spec.edges]);
  const [mode, setMode] = useState<'layered' | 'radial'>('layered');
  const [zoom, setZoom] = useState(1);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(nodes[0]?.id ?? null);

  const { w, h, pos } = useMemo(() => placeNodes(nodes, mode), [nodes, mode]);
  const q = query.trim().toLowerCase();
  const selected = nodes.find((n) => n.id === selectedId) ?? null;

  const onNodeClick = (n: GNode) => {
    if (picking) { window.postMessage({ lecternPick: cleanNodeEid(n.id) }, '*'); return; }
    setSelectedId(n.id);
  };

  return (
    <section aria-label={`Graph unit ${slide.n}`} className="rounded-lg border border-line-soft bg-surface p-4 shadow-card">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-ink-muted" aria-hidden />
          <Input aria-label="Filter graph nodes" placeholder="Search nodes…" value={query}
            onChange={(e) => setQuery(e.target.value)} className="pl-8 text-sm" />
        </div>
        <Button size="sm" variant="ghost" onClick={() => setMode((m) => (m === 'layered' ? 'radial' : 'layered'))}>
          Layout: {mode}
        </Button>
        <div className="ml-auto flex items-center gap-1">
          <Button size="icon" variant="ghost" aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.15).toFixed(2)))}><ZoomOut className="h-4 w-4" /></Button>
          <Button size="icon" variant="ghost" aria-label="Reset zoom" onClick={() => setZoom(1)}><RotateCcw className="h-3.5 w-3.5" /></Button>
          <Button size="icon" variant="ghost" aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.15).toFixed(2)))}><ZoomIn className="h-4 w-4" /></Button>
        </div>
      </div>
      <GraphCanvas nodes={nodes} edges={edges} w={w} h={h} pos={pos} zoom={zoom} q={q}
        selectedId={selectedId} picking={picking} onNodeClick={onNodeClick} />
      {selected && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-md border border-line-soft bg-surface-muted px-3.5 py-2.5 text-xs">
          <strong className="text-ink-strong">{selected.label}</strong>
          <span className="font-mono text-ink-muted">{selected.id}</span>
          {typeof selected.mastery === 'number' && <span className="rounded bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">mastery {Math.round(selected.mastery * 100)}%</span>}
          {typeof selected.debt_gap === 'number' && selected.debt_gap > 0 && <span className="rounded bg-rose-50 px-2 py-0.5 font-medium text-rose-700">debt +{Math.round(selected.debt_gap * 100)}%</span>}
          {selected.summary && <span className="text-ink-soft">{selected.summary}</span>}
        </div>
      )}
    </section>
  );
}
