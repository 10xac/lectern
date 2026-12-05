import { Maximize2, Minimize2, Moon, RotateCcw, Search, Sun, ZoomIn, ZoomOut } from 'lucide-react';
import { useMemo, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react';
import type { DnaEdge, DnaGraph as Graph, DnaNode } from '../api';

const CARD_W = 196;
const CARD_H = 74;
const COL_GAP = 26;
const ROW_H = 132;
const PAD_X = 44;
const PAD_Y = 54;
const LAYER_NAMES = ['Deck', 'Influences & Sources', 'Concepts & Targets', 'Slides'];

export const DEGREE_COLOURS: Record<string, string> = { high: '#CF1322', medium: '#FA8C16', low: '#16A34A', general: '#64748B' };
const TYPE_COLOUR: Record<string, string> = {
  deck: '#4F46E5', slide: '#2563EB', component: '#0D9488', file: '#0284C7', url: '#7C3AED', ledger: '#059669',
};

const PALETTE = {
  light: {
    canvas: '#F7F8FA', dots: '#D5D9DF', laneBg: 'rgba(236,239,243,0.58)', laneBorder: '#E2E8F0', laneInk: '#64748B',
    card: '#FFFFFF', cardBorder: '#CDD3DA', cardHi: '#F0F9FF', text: '#1E293B', muted: '#64748B',
    edge: '#94A3B8', barBg: '#FFFFFF', barBorder: '#E2E8F0',
  },
  dark: {
    canvas: '#101317', dots: '#252A31', laneBg: 'rgba(21,24,29,0.65)', laneBorder: '#262B33', laneInk: '#94A3B8',
    card: '#15181D', cardBorder: '#2E343D', cardHi: '#12201E', text: '#EEF0EC', muted: '#94A3B8',
    edge: '#5B6370', barBg: '#15181D', barBorder: '#262B33',
  },
} as const;

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

export function widthOf(graph: Graph): number {
  const counts: Record<number, number> = {};
  for (const n of graph.nodes) counts[n.layer] = (counts[n.layer] ?? 0) + 1;
  const maxCols = Math.max(1, ...Object.values(counts));
  return Math.max(540, PAD_X * 2 + maxCols * CARD_W + (maxCols - 1) * COL_GAP);
}

/** Place nodes in clean horizontal swimlanes by layer (deck top, influences, concepts, slides bottom). */
export function layout(graph: Graph): Record<string, { x: number; y: number; flip: boolean }> {
  const width = widthOf(graph);
  const layers = [...new Set(graph.nodes.map((n) => n.layer))].sort((a, b) => a - b);
  const at: Record<string, { x: number; y: number; flip: boolean }> = {};
  layers.forEach((layer, row) => {
    const inRow = graph.nodes.filter((n) => n.layer === layer);
    const totalW = inRow.length * CARD_W + Math.max(0, inRow.length - 1) * COL_GAP;
    const startX = (width - totalW) / 2 + CARD_W / 2;
    inRow.forEach((n, i) => {
      at[n.id] = { x: startX + i * (CARD_W + COL_GAP), y: PAD_Y + row * ROW_H + CARD_H / 2, flip: false };
    });
  });
  return at;
}

function connectedIds(focusId: string | null, edges: DnaEdge[]): Set<string> | null {
  if (!focusId) return null;
  const set = new Set<string>([focusId]);
  for (const e of edges) {
    if (e.from === focusId) set.add(e.to);
    if (e.to === focusId) set.add(e.from);
  }
  return set;
}

function edgePath(a: { x: number; y: number }, b: { x: number; y: number }): string {
  const down = b.y >= a.y;
  const sy = a.y + (down ? CARD_H / 2 : -CARD_H / 2);
  const ty = b.y + (down ? -CARD_H / 2 - 4 : CARD_H / 2 + 4);
  const dy = Math.max(28, Math.abs(ty - sy) * 0.52);
  return `M ${a.x} ${sy} C ${a.x} ${sy + (down ? dy : -dy)}, ${b.x} ${ty + (down ? -dy : dy)}, ${b.x} ${ty}`;
}

function NodeCard({ n, at, accent, pal, active, dimmed, onHover, onOpen }: {
  n: DnaNode; at: { x: number; y: number }; accent: string; pal: typeof PALETTE.light | typeof PALETTE.dark;
  active: boolean; dimmed: boolean; onHover: (id: string | null) => void; onOpen: (id: string) => void;
}) {
  const isInf = n.type === 'influence';
  const open = () => isInf && onOpen(n.id.slice(4));
  const key = (e: KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open());
  const x = at.x - CARD_W / 2;
  const y = at.y - CARD_H / 2;
  const badge = (n.degree ?? n.kind ?? n.type).toUpperCase();
  const sub = n.author ? `${n.kind ?? 'influence'} · ${n.author}` : (n.component ?? n.type);
  return (
    <g data-testid="dna-node" transform={`translate(${x},${y})`} opacity={dimmed ? 0.25 : 1}
      onMouseEnter={() => onHover(n.id)} onMouseLeave={() => onHover(null)} onClick={open} onKeyDown={key}
      role={isInf ? 'button' : undefined} tabIndex={isInf ? 0 : undefined}
      aria-label={isInf ? `Open influence ${n.label}` : undefined}
      className={isInf ? 'cursor-pointer outline-none' : 'cursor-default'}>
      <rect width={CARD_W} height={CARD_H} rx={10} fill={active ? pal.cardHi : pal.card}
        stroke={active ? accent : pal.cardBorder} strokeWidth={active ? 2 : 1.15} filter="url(#dna-shadow)" />
      <rect x={0} y={8} width={4.5} height={CARD_H - 16} rx={2.2} fill={accent} />
      <rect x={12} y={9} width={Math.min(82, badge.length * 6.5 + 14)} height={16} rx={8} fill={accent} fillOpacity={0.14} />
      <text x={19} y={20.5} fill={accent} fontSize={9.5} fontWeight={700} letterSpacing="0.03em">{clip(badge, 12)}</text>
      {n.stale && <text x={CARD_W - 14} y={20} textAnchor="end" fill="#D97706" fontSize={11} fontWeight={700}>⚠</text>}
      <text x={12} y={42} fill={pal.text} fontSize={11.5} fontWeight={600}>{clip(n.label, 27)}</text>
      <text x={12} y={60} fill={pal.muted} fontSize={10}>{clip(sub, 30)}</text>
      <title>{`${n.type}: ${n.label}${n.degree ? ` (${n.degree})` : ''}${n.author ? ` — ${n.author}` : ''}`}</title>
    </g>
  );
}

function Toolbar({ theme, onTheme, zoom, onZoom, onReset, query, onQuery, expanded, onExpand }: {
  theme: 'light' | 'dark'; onTheme: () => void; zoom: number; onZoom: (d: number) => void;
  onReset: () => void; query: string; onQuery: (q: string) => void; expanded?: boolean; onExpand?: () => void;
}) {
  const pal = PALETTE[theme];
  const btn = 'inline-flex h-7 items-center gap-1 rounded border px-2 text-[11px] font-medium transition-colors';
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b px-2.5 py-2"
      style={{ background: pal.barBg, borderColor: pal.barBorder, color: pal.text }}>
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 opacity-50" />
        <input value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Filter concepts / influences…"
          aria-label="Filter DNA graph" className="h-7 w-44 rounded border pl-7 pr-2 text-xs outline-none"
          style={{ background: pal.canvas, borderColor: pal.cardBorder, color: pal.text }} />
      </div>
      <div className="flex items-center gap-1">
        <button type="button" className={btn} style={{ borderColor: pal.cardBorder }} onClick={() => onZoom(-0.15)} aria-label="Zoom out"><ZoomOut className="h-3.5 w-3.5" /></button>
        <span className="min-w-[38px] text-center font-mono text-[11px] opacity-75">{Math.round(zoom * 100)}%</span>
        <button type="button" className={btn} style={{ borderColor: pal.cardBorder }} onClick={() => onZoom(0.15)} aria-label="Zoom in"><ZoomIn className="h-3.5 w-3.5" /></button>
        <button type="button" className={btn} style={{ borderColor: pal.cardBorder }} onClick={onReset} aria-label="Reset view"><RotateCcw className="h-3.5 w-3.5" /></button>
        <button type="button" className={btn} style={{ borderColor: pal.cardBorder }} onClick={onTheme} aria-label="Toggle graph theme">
          {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
        </button>
        {onExpand && (
          <button type="button" className={btn} style={{ borderColor: pal.cardBorder }} onClick={onExpand} aria-label={expanded ? 'Close expanded graph' : 'Expand graph'}>
            {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>
    </div>
  );
}

function GraphCanvas({ graph, at, layers, width, height, theme, zoom, pan, focusSet, query, hoverId, onHover, onOpen, onWheel, onDown, onDrag, onUp }: {
  graph: Graph; at: Record<string, { x: number; y: number }>; layers: number[]; width: number; height: number;
  theme: 'light' | 'dark'; zoom: number; pan: { x: number; y: number }; focusSet: Set<string> | null;
  query: string; hoverId: string | null; onHover: (id: string | null) => void; onOpen: (id: string) => void;
  onWheel: (e: WheelEvent<SVGSVGElement>) => void; onDown: (e: PointerEvent<SVGSVGElement>) => void;
  onDrag: (e: PointerEvent<SVGSVGElement>) => void; onUp: () => void;
}) {
  const pal = PALETTE[theme];
  const q = query.trim().toLowerCase();
  return (
    <svg className="block min-w-full select-none" width={width * zoom} height={height * zoom}
      viewBox={`0 0 ${width} ${height}`} role="group" aria-label="DNA graph"
      onWheel={onWheel} onPointerDown={onDown} onPointerUp={onUp} onPointerLeave={onUp} onPointerMove={onDrag}>
      <defs>
        <pattern id="dna-dots" width="18" height="18" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.15" fill={pal.dots} />
        </pattern>
        <filter id="dna-shadow" x="-8%" y="-8%" width="116%" height="124%">
          <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#0F172A" floodOpacity={theme === 'light' ? 0.08 : 0.35} />
        </filter>
        <marker id="dna-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill={pal.edge} />
        </marker>
      </defs>
      <rect width={width} height={height} fill="url(#dna-dots)" />
      <g transform={`translate(${pan.x},${pan.y})`}>
        {layers.map((layer, row) => (
          <g key={layer}>
            <rect x={16} y={PAD_Y + row * ROW_H - 18} width={width - 32} height={ROW_H - 18} rx={10}
              fill={pal.laneBg} stroke={pal.laneBorder} strokeDasharray="4 4" />
            <text x={28} y={PAD_Y + row * ROW_H - 4} fill={pal.laneInk} fontSize={10} fontWeight={700} letterSpacing="0.06em">
              {(LAYER_NAMES[layer] ?? `LAYER ${layer}`).toUpperCase()}
            </text>
          </g>
        ))}
        {graph.edges.map((e, i) => {
          const a = at[e.from];
          const b = at[e.to];
          if (!a || !b) return null;
          const hi = Boolean(focusSet && focusSet.has(e.from) && focusSet.has(e.to));
          const dim = Boolean(focusSet && !hi);
          const stroke = e.degree ? DEGREE_COLOURS[e.degree] : pal.edge;
          return (
            <path key={i} data-testid="dna-edge" d={edgePath(a, b)} fill="none" stroke={stroke}
              strokeOpacity={dim ? 0.14 : hi ? 0.98 : 0.72} strokeWidth={(e.weight ? 1.4 + 2.4 * e.weight : 1.5) + (hi ? 0.8 : 0)}
              strokeDasharray={e.type === 'cites' || e.type === 'derived' ? '6 4' : undefined} markerEnd="url(#dna-arrow)" />
          );
        })}
        {graph.nodes.map((n) => {
          const pos = at[n.id];
          if (!pos) return null;
          const accent = n.degree ? DEGREE_COLOURS[n.degree] : (TYPE_COLOUR[n.type] ?? '#64748B');
          const match = !q || `${n.label} ${n.author ?? ''} ${n.kind ?? ''} ${n.type}`.toLowerCase().includes(q);
          return <NodeCard key={n.id} n={n} at={pos} accent={accent} pal={pal} active={hoverId === n.id}
            dimmed={Boolean((focusSet && !focusSet.has(n.id)) || !match)} onHover={onHover} onOpen={onOpen} />;
        })}
      </g>
    </svg>
  );
}

/** Interactive Connected-Ideas DNA graph (default light mode, pan/zoom, bezier curves, spotlight). */
export function DnaGraph({ graph, onOpen, expanded = false, onExpand }: {
  graph: Graph; onOpen: (influenceId: string) => void; expanded?: boolean; onExpand?: () => void;
}) {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const at = useMemo(() => layout(graph), [graph]);
  const width = useMemo(() => widthOf(graph), [graph]);
  const layers = useMemo(() => [...new Set(graph.nodes.map((n) => n.layer))].sort((a, b) => a - b), [graph]);
  const height = Math.max(240, PAD_Y + Math.max(layers.length, 1) * ROW_H + 24);
  const focusSet = useMemo(() => connectedIds(hoverId, graph.edges), [hoverId, graph.edges]);
  const pal = PALETTE[theme];
  const hovered = graph.nodes.find((n) => n.id === hoverId);
  const onWheel = (e: WheelEvent<SVGSVGElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setZoom((z) => Math.max(0.45, Math.min(2, +(z - e.deltaY * 0.001).toFixed(2))));
  };
  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    if (!(e.target as Element).closest('[data-testid="dna-node"]')) setDrag({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };
  return (
    <div className="overflow-hidden rounded-lg border" style={{ borderColor: pal.barBorder, background: pal.canvas }}>
      <Toolbar theme={theme} onTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))} zoom={zoom}
        onZoom={(d) => setZoom((z) => Math.max(0.45, Math.min(2, +(z + d).toFixed(2))))}
        onReset={() => (setZoom(1), setPan({ x: 0, y: 0 }), setQuery(''))}
        query={query} onQuery={setQuery} expanded={expanded} onExpand={onExpand} />
      <div className={expanded ? 'h-[72vh] overflow-auto' : 'max-h-[430px] overflow-auto'}>
        <GraphCanvas graph={graph} at={at} layers={layers} width={width} height={height} theme={theme} zoom={zoom} pan={pan}
          focusSet={focusSet} query={query} hoverId={hoverId} onHover={setHoverId} onOpen={onOpen}
          onWheel={onWheel} onDown={onDown} onDrag={(e) => drag && setPan({ x: e.clientX - drag.x, y: e.clientY - drag.y })}
          onUp={() => setDrag(null)} />
      </div>
      <div className="flex min-h-[30px] items-center justify-between border-t px-3 py-1.5 text-[11px]"
        style={{ background: pal.barBg, borderColor: pal.barBorder, color: pal.muted }}>
        <span>{hovered ? `${hovered.type.toUpperCase()}: ${hovered.label}${hovered.author ? ` (${hovered.author})` : ''}` : 'Hover any card to trace its connections · Click an influence card to inspect or edit'}</span>
        <span className="font-mono">{graph.nodes.length} nodes · {graph.edges.length} edges</span>
      </div>
    </div>
  );
}

/** What the colours mean. */
export function DnaLegend() {
  return (
    <ul className="mt-2 flex flex-wrap gap-3 text-xs text-ink-muted" aria-label="Degree legend">
      {Object.entries(DEGREE_COLOURS).map(([d, c]) => (
        <li key={d} className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: c }} aria-hidden />{d}</li>
      ))}
      <li className="flex items-center gap-1"><span className="h-0 w-4 border-t border-dashed border-ink-muted" aria-hidden />cites / derived</li>
    </ul>
  );
}
