import { Bot, ChevronLeft, ChevronRight, GripVertical, Layers, MessageSquare, NotebookPen, Plus, X } from 'lucide-react';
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
type MobilePane = 'content' | 'slides' | 'panel';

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

function MobileWorkspaceSwitcher({ pane, onPane, slideN, total, busyCount, onPrev, onNext }: {
  pane: MobilePane; onPane: (p: MobilePane) => void; slideN: number; total: number;
  busyCount: number; onPrev: () => void; onNext: () => void;
}) {
  const pill = (active: boolean) => cn(
    'inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
    active ? 'bg-brand text-white shadow-sm' : 'text-ink-soft hover:bg-surface-hover',
  );
  return (
    <div className="sticky top-0 z-20 flex items-center gap-1.5 border-b border-line-soft bg-surface px-3 py-2 lg:hidden" role="navigation" aria-label="Mobile workspace view">
      <div className="flex flex-1 rounded-lg border border-line-soft bg-surface-sunken p-0.5">
        <button type="button" onClick={() => onPane('content')} className={pill(pane === 'content')}>
          Unit {slideN}/{total}
        </button>
        <button type="button" onClick={() => onPane('slides')} className={pill(pane === 'slides')}>
          <Layers className="h-3.5 w-3.5" aria-hidden /> All ({total})
        </button>
        <button type="button" onClick={() => onPane('panel')} className={pill(pane === 'panel')}>
          <Bot className="h-3.5 w-3.5" aria-hidden /> Chat &amp; DNA
          {busyCount > 0 && <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" aria-hidden />}
        </button>
      </div>
      <div className="flex shrink-0 items-center gap-0.5">
        <Button variant="ghost" size="icon" aria-label="Previous unit" disabled={slideN <= 1} onClick={onPrev}><ChevronLeft className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" aria-label="Next unit" disabled={slideN >= total} onClick={onNext}><ChevronRight className="h-4 w-4" /></Button>
      </div>
    </div>
  );
}

export interface ViewerProps {
  deck: Deck;
  base: string;
  canEdit: boolean;
  admin: boolean;
  author?: string;
  editSlide: EditSlide;
  reload: () => void;
  setDeck: (deck: Deck) => void;
  onVisibility: (v: Visibility) => void;
}

/** One deck: responsive mobile switcher (`< lg`) and 3-pane resizable split (`lg+`). */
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
  const [mobilePane, setMobilePane] = useState<MobilePane>('content');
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
  const busyJobs = slideChat.jobs.length + deckChat.jobs.length;

  return (
    <div className="flex flex-col lg:h-[calc(100vh-64px)]">
      <DeckBar deck={deck} presentTo={`${base}/${deck.id}/present?slide=${slide.n}`} back={base === '/deck' ? '/' : undefined} canDownload={canEdit}
        onGuide={() => setGuideOpen(true)} onHistory={() => setHistoryOpen(true)} onShare={canEdit ? () => setShare(true) : undefined} onInfluence={canEdit ? () => void view.dna.open() : undefined} />
      <MobileWorkspaceSwitcher pane={mobilePane} onPane={setMobilePane} slideN={slide.n} total={deck.slides.length}
        busyCount={busyJobs} onPrev={() => view.go(slide.n - 1)} onNext={() => view.go(slide.n + 1)} />
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className={cn('shrink-0 border-b border-line-soft bg-surface lg:w-56 lg:overflow-y-auto lg:border-b-0 lg:border-r xl:w-60',
          mobilePane !== 'slides' && 'max-lg:hidden')}>
          {canEdit && view.selected.length > 0 && (
            <SelectionBar count={view.selected.length} onInfluence={() => void view.dna.open(undefined, view.selected)} onNotes={() => setBulkNotes(true)} onClear={() => view.setSelected([])} />
          )}
          <SlideRail slides={deck.slides} shell={deck.shell} current={slide.n}
            onSelect={(n) => { view.go(n); setMobilePane('content'); }}
            selected={view.selected} onToggle={view.toggle} selectable={canEdit} actions={canEdit ? actions : undefined} />
        </aside>
        <div className={cn('relative min-w-0 flex-1 overflow-y-auto bg-surface-muted p-3 sm:p-4 lg:p-6',
          dragging && 'pointer-events-none select-none', mobilePane !== 'content' && 'max-lg:hidden')}>
          <div className="mx-auto max-w-5xl space-y-4 pb-16 lg:pb-0">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1"><SlideTitle key={slide.n} slide={slide} edit={edit} /></div>
              <div className="hidden shrink-0 items-center gap-1 pt-0.5 lg:flex">
                <Button variant="ghost" size="icon" aria-label="Previous slide" disabled={slide.n <= 1} onClick={() => view.go(slide.n - 1)}><ChevronLeft className="h-4 w-4" aria-hidden /></Button>
                <span className="text-sm tabular-nums text-ink-muted" aria-live="polite">{slide.n} / {deck.slides.length}</span>
                <Button variant="ghost" size="icon" aria-label="Next slide" disabled={slide.n >= deck.slides.length} onClick={() => view.go(slide.n + 1)}><ChevronRight className="h-4 w-4" aria-hidden /></Button>
              </div>
            </div>
            <UnitStage slide={slide} shell={deck.shell} picking={view.dna.picking} />
            <NotesPanel key={slide.n} slide={slide} edit={edit} open={notesOpen} onToggle={() => setNotesOpen((o) => !o)} />
            <AuthorData deck={deck} highlight={view.highlight} canEdit={canEdit} onDone={props.reload} />
          </div>
          <button type="button" aria-label="Open slide chat" onClick={() => { view.setTab('ask'); setMobilePane('panel'); }}
            className="fixed bottom-4 right-4 z-20 inline-flex items-center gap-2 rounded-full bg-brand px-4 py-2.5 text-xs font-semibold text-white shadow-lg hover:bg-brand-hover lg:hidden">
            <MessageSquare className="h-4 w-4" aria-hidden /> Chat · Slide {slide.n}
          </button>
        </div>
        <ResizeHandle width={sideWidth} onChange={setSideWidth} onDragState={setDragging} />
        <aside style={{ '--side-w': `${sideWidth}px` } as CSSProperties}
          className={cn('flex shrink-0 flex-col bg-surface max-lg:h-[calc(100dvh-168px)] lg:min-h-0 lg:w-[var(--side-w)]',
            mobilePane !== 'panel' && 'max-lg:hidden')}>
          <SidePanel deckId={deck.id} slide={slide.n} tab={view.tab} onTab={view.setTab}
            onJump={(cit) => { view.jump(cit); setMobilePane('content'); }}
            onTrace={view.setTraceId} onOpenInfluence={(id) => void view.dna.open(id)}
            dnaVersion={view.dna.version} admin={props.admin} canEdit={canEdit}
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
