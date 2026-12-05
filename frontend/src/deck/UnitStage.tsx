import { FileCode2, FileText, Network, Presentation, Table2 } from 'lucide-react';
import { useState } from 'react';
import type { Slide, UnitKind } from '../api';
import { Button } from '../components/ui/Button';
import { GraphUnit } from './GraphUnit';
import { MarkdownUnit } from './MarkdownUnit';
import { SlideFrame } from './SlideFrame';
import { TableUnit } from './TableUnit';

const KIND_META: Record<UnitKind, { label: string; Icon: typeof Presentation }> = {
  slide: { label: 'Slide', Icon: Presentation },
  markdown: { label: 'Markdown', Icon: FileCode2 },
  doc: { label: 'Document', Icon: FileText },
  table: { label: 'Table', Icon: Table2 },
  graph: { label: 'Graph', Icon: Network },
};

interface Props {
  slide: Slide;
  shell?: string | null;
  picking?: boolean;
}

/** Polymorphic stage: renders Slides in 16:9 and Markdown, Docs, Tables and Graphs natively. */
export function UnitStage({ slide, shell, picking = false }: Props) {
  const kind: UnitKind = slide.kind ?? 'slide';
  const [cardMode, setCardMode] = useState(false);

  if (kind === 'slide') {
    return <SlideFrame slide={slide} shell={shell} picking={picking} className="rounded-lg shadow-card" />;
  }

  const { label, Icon } = KIND_META[kind];
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-ink-muted">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line-soft bg-surface px-2.5 py-0.5 font-medium text-ink-soft">
          <Icon className="h-3.5 w-3.5 text-brand" aria-hidden />
          {label}
        </span>
        {slide.html && (
          <Button size="sm" variant="ghost" onClick={() => setCardMode((v) => !v)}>
            {cardMode ? `Show ${label.toLowerCase()} view` : 'Show geodesic card'}
          </Button>
        )}
      </div>
      {cardMode && slide.html ? (
        <SlideFrame slide={slide} shell={shell} picking={picking} className="rounded-lg shadow-card" />
      ) : kind === 'table' ? (
        <TableUnit slide={slide} picking={picking} />
      ) : kind === 'graph' ? (
        <GraphUnit slide={slide} picking={picking} />
      ) : (
        <MarkdownUnit slide={slide} picking={picking} />
      )}
    </div>
  );
}
