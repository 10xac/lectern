import { ChevronLeft, ChevronRight, GripVertical, NotebookPen, Plus, X } from 'lucide-react';
import { useEffect, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { api, type Deck, type Visibility } from '../api';
import { Button } from '../components/ui/Button';
import { HelpDrawer } from '../components/ui/HelpDrawer';
import { useSlideChat } from '../hooks/useSlideChat';
import { cn } from '../lib/cn';
import { AuthorData } from './AuthorData';
import { BulkNotes } from './BulkNotes';
import { DeckBar } from './DeckBar';
import { HistoryDrawer } from './HistoryDrawer';
import { elementsOfUnit, InfluenceDrawer } from './InfluenceDrawer';
import { ShareDialog } from './ShareDialog';
import { SidePanel } from './SidePanel';
import { NotesPanel, SlideTitle, type EditSlide } from './SlideEdits';
import { SlideActionDialogs } from './SlideMenu';
import { SlideRail } from './SlideRail';
import { TraceDrawer } from './TraceDrawer';
import { UnitStage } from './UnitStage';
import { useDeckView } from './useDeckView';
import { useSlideActions } from './useSlideActions';

const SIDE_MIN = 280;
const SIDE_MAX = 820;
const SIDE_DEFAULT = 420;
const SIDE_KEY = 'lectern.sidePanelWidth';

function readSideWidth(): number {
  try {
    const n = Number(window.localStorage.getItem(SIDE_KEY));
    return Number.isFinite(n) && n >= SIDE_MIN && n <= SIDE_MAX ? n : SIDE_DEFAULT;
  } catch {
    return SIDE_DEFAULT;
  }
}

function ResizeHandle({ width, onChange, onDragState }: {
  width: number; onChange: (w: number) => void; onDragState: (dragging: boolean) => void;
}) {
  const [start, setStart] = useState<{ x: number; w: number } | null>(null);
  const clamp = (v: number) => Math.max(SIDE_MIN, Math.min(SIDE_MAX, Math.round(v)));
  const persist = (v: number) => {
    const next = clamp(v);
    onChange(next);
    try { window.localStorage.setItem(SIDE_KEY, String(next)); } catch { /* ignore */ }
  };
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setStart({ x: e.clientX, w: width });
    onDragState(true);
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => start && persist(start.w + (start.x - e.clientX));
  const onUp = () => (setStart(null), onDragState(false));
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); persist(width + 32); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); persist(width - 32); }
  };
  return (
    <div role="separator" aria-orientation="vertical" aria-label="Resize slide and side panel"
      aria-valuemin={SIDE_MIN} aria-valuemax={SIDE_MAX} aria-valuenow={width} tabIndex={0}
      title="Drag to resize · Double-click to reset"
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      onDoubleClick={() => persist(SIDE_DEFAULT)} onKeyDown={onKey}
      className="hidden w-2 shrink-0 cursor-col-resize select-none items-center justify-center border-l border-line-soft bg-surface-muted/70 text-ink-muted transition-colors hover:bg-brand-soft hover:text-brand focus-visible:bg-brand-soft lg:flex">
      <GripVertical className="h-4 w-3" aria-hidden />
    </div>
  );
}

export interface ViewerProps {
  deck: Deck;
  /** "/deck" inside the app, "/d" for a shared link. */
  base: string;
  canEdit: boolean;
  admin: boolean;
  author?: string;
  editSlide: EditSlide;
  reload: () => void;
  /** Replace the deck (after a change that returns the whole deck, e.g. a move). */
  setDeck: (deck: Deck) => void;
  onVisibility: (v: Visibility) => void;
}

/** One deck: the slide rail, the slide with its notes, and the Ask / Ask the deck / DNA panel. */
export function DeckViewer(props: ViewerProps) {
  const { deck, base, canEdit } = props;
  const view = useDeckView(deck);
  const actions = useSlideActions({ deck, setDeck: props.setDeck, go: view.go, editSlide: props.editSlide, onRenumber: () => view.setSelected([]) });
  const slideChat = useSlideChat(deck.id, view.current);
  const deckChat = useSlideChat(deck.id, null);
  const [share, setShare] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [bulkNotes, setBulkNotes] = useState(false);
  const [sideWidth, setSideWidth] = useState(readSideWidth);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    void api.recordTelemetry?.(deck.id, { kind: 'view', seconds: 0 })?.catch?.(() => undefined);
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void api.recordTelemetry?.(deck.id, { kind: 'study', seconds: 30 })?.catch?.(() => undefined);
      }
    }, 30_000);
    return () => window.clearInterval(id);
  }, [deck.id]);
  const slide = deck.slides.find((s) => s.n === view.current) ?? deck.slides[0];
  const edit = canEdit ? props.editSlide : undefined;
  if (!slide) return <p className="p-8 text-ink-muted">This deck has no slides.</p>;
  return (
    <div className="flex flex-col lg:h-[calc(100vh-64px)]">
      <DeckBar deck={deck} presentTo={`${base}/${deck.id}/present?slide=${slide.n}`} back={base === '/deck' ? '/' : undefined} canDownload={canEdit}
        onGuide={() => setGuideOpen(true)} onHistory={() => setHistoryOpen(true)} onShare={canEdit ? () => setShare(true) : undefined} onInfluence={canEdit ? () => void view.dna.open() : undefined} />
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className="shrink-0 border-b border-line-soft bg-surface lg:w-56 lg:overflow-y-auto lg:border-b-0 lg:border-r xl:w-60">
          {canEdit && view.selected.length > 0 && (
            <SelectionBar count={view.selected.length} onInfluence={() => void view.dna.open(undefined, view.selected)} onNotes={() => setBulkNotes(true)} onClear={() => view.setSelected([])} />
          )}
          <SlideRail slides={deck.slides} shell={deck.shell} current={slide.n} onSelect={view.go} selected={view.selected} onToggle={view.toggle}
            selectable={canEdit} actions={canEdit ? actions : undefined} />
        </aside>
        <div className={cn('min-w-0 flex-1 overflow-y-auto bg-surface-muted p-4 lg:p-6', dragging && 'pointer-events-none select-none')}>
          <div className="mx-auto max-w-5xl space-y-4">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1"><SlideTitle key={slide.n} slide={slide} edit={edit} /></div>
              <div className="flex shrink-0 items-center gap-1 pt-0.5">
                <Button variant="ghost" size="icon" aria-label="Previous slide" disabled={slide.n <= 1} onClick={() => view.go(slide.n - 1)}><ChevronLeft className="h-4 w-4" aria-hidden /></Button>
                <span className="text-sm tabular-nums text-ink-muted" aria-live="polite">{slide.n} / {deck.slides.length}</span>
                <Button variant="ghost" size="icon" aria-label="Next slide" disabled={slide.n >= deck.slides.length} onClick={() => view.go(slide.n + 1)}><ChevronRight className="h-4 w-4" aria-hidden /></Button>
              </div>
            </div>
            <UnitStage slide={slide} shell={deck.shell} picking={view.dna.picking} />
            <NotesPanel key={slide.n} slide={slide} edit={edit} open={notesOpen} onToggle={() => setNotesOpen((o) => !o)} />
            <AuthorData deck={deck} highlight={view.highlight} canEdit={canEdit} onDone={props.reload} />
          </div>
        </div>
        <ResizeHandle width={sideWidth} onChange={setSideWidth} onDragState={setDragging} />
        <aside style={{ '--side-w': `${sideWidth}px` } as CSSProperties}
          className="flex min-h-[560px] shrink-0 flex-col border-t border-line-soft bg-surface lg:min-h-0 lg:w-[var(--side-w)] lg:border-t-0">
          <SidePanel deckId={deck.id} slide={slide.n} tab={view.tab} onTab={view.setTab} onJump={view.jump} onTrace={view.setTraceId}
            onOpenInfluence={(id) => void view.dna.open(id)} dnaVersion={view.dna.version} admin={props.admin} canEdit={canEdit}
            highlightLedger={view.highlightLedger} slideChat={slideChat} deckChat={deckChat} />
        </aside>
      </div>
      {canEdit && <SlideActionDialogs actions={actions} />}
      {historyOpen && <HistoryDrawer deckId={deck.id} canEdit={canEdit} onRestored={props.reload} onClose={() => setHistoryOpen(false)} />}
      {guideOpen && <HelpDrawer onClose={() => setGuideOpen(false)} />}
      <Overlays {...props} view={view} slideN={slide.n} share={share} setShare={setShare} bulkNotes={bulkNotes} setBulkNotes={setBulkNotes} />
    </div>
  );
}

function SelectionBar({ count, onInfluence, onNotes, onClear }: { count: number; onInfluence: () => void; onNotes: () => void; onClear: () => void }) {
  return (
    <div className="sticky top-0 z-10 flex flex-wrap items-center gap-1 border-b border-line-soft bg-brand-soft px-3 py-2 text-xs" role="toolbar" aria-label="Selected slides">
      <span className="mr-auto font-medium text-brand-strong">{count} selected</span>
      <Button size="sm" variant="ghost" onClick={onInfluence}><Plus className="h-3.5 w-3.5" aria-hidden /> Add influence to selected</Button>
      <Button size="sm" variant="ghost" onClick={onNotes}><NotebookPen className="h-3.5 w-3.5" aria-hidden /> Edit notes</Button>
      <Button size="sm" variant="ghost" aria-label="Clear selection" onClick={onClear}><X className="h-3.5 w-3.5" aria-hidden /></Button>
    </div>
  );
}

type OverlayProps = ViewerProps & {
  view: ReturnType<typeof useDeckView>;
  slideN: number;
  share: boolean;
  setShare: (open: boolean) => void;
  bulkNotes: boolean;
  setBulkNotes: (open: boolean) => void;
};

/** The deck view's drawers and dialogs. */
function Overlays({ deck, view, slideN, share, setShare, bulkNotes, setBulkNotes, canEdit, author, editSlide, onVisibility }: OverlayProps) {
  const { dna } = view;
  const slide = deck.slides.find((s) => s.n === slideN);
  return (
    <>
      {view.traceId != null && <TraceDrawer traceId={view.traceId} onClose={() => view.setTraceId(null)} />}
      {share && <ShareDialog deckId={deck.id} onClose={() => setShare(false)} onChanged={onVisibility} />}
      {bulkNotes && <BulkNotes slides={deck.slides.filter((s) => view.selected.includes(s.n))} edit={editSlide} onClose={() => setBulkNotes(false)} />}
      {dna.drawer && (
        <InfluenceDrawer
          key={dna.drawer.existing?.id ?? `new-${slideN}-${dna.drawer.slides?.join(',') ?? ''}`}
          deckId={deck.id} slides={deck.slides} current={slideN} scoped={dna.drawer.slides} elements={elementsOfUnit(slide)}
          picking={dna.picking} picked={dna.picked} onPick={dna.pick} onStopPicking={dna.stopPicking}
          existing={dna.drawer.existing} readOnly={!canEdit} author={author} onClose={dna.close} onSaved={dna.saved}
        />
      )}
    </>
  );
}
