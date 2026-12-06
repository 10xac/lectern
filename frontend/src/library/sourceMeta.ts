import { FileCode2, FolderKanban, Image, Network, Presentation, Table2 } from 'lucide-react';
import type { CatalogItem, CatalogResponse, DeckSummary, SourceKind } from '../api';

export const SOURCE_META: Record<SourceKind, {
  label: string;
  tone: 'cyan' | 'orange' | 'teal' | 'brand' | 'neutral';
  Icon: typeof Presentation;
}> = {
  html: { label: 'HTML', tone: 'cyan', Icon: Presentation },
  pptx: { label: 'PowerPoint', tone: 'orange', Icon: Presentation },
  gslides: { label: 'Google Slides', tone: 'teal', Icon: Presentation },
  dossier: { label: 'Nabla dossier', tone: 'brand', Icon: Network },
  markdown: { label: 'Markdown / Doc', tone: 'teal', Icon: FileCode2 },
  table: { label: 'Table', tone: 'orange', Icon: Table2 },
  graph: { label: 'Graph', tone: 'brand', Icon: Network },
  media: { label: 'Media', tone: 'cyan', Icon: Image },
  folder: { label: 'Workspace', tone: 'neutral', Icon: FolderKanban },
};

export const FORMAT_LABELS: Record<string, string> = {
  math: '∑ Math',
  table: '⊞ Table',
  graph: '◈ Graph',
  video: '▶ Video',
  image: '🖼 Image',
  audio: '♪ Audio',
  code: '</> Code',
  markdown: 'MD',
  doc: 'Doc',
  slide: 'Slide',
  media: 'Media',
};

export function fallbackCatalogFromDecks(decks: DeckSummary[]): CatalogResponse {
  const items: CatalogItem[] = decks.map((d) => ({
    id: d.id,
    title: d.title,
    source: d.source,
    folder: null,
    visibility: d.visibility ?? 'private',
    category: 'Presentations & Briefs',
    topics: [],
    summary: '',
    pinned: false,
    lifecycle: 'active',
    formats: [d.source],
    readiness: {},
    mastery_pct: 0,
    slide_count: 0,
    view_count: 0,
    study_seconds: 0,
    edit_count: 0,
    created_at: 0,
    updated_at: 0,
    last_viewed_at: null,
    reanalyzed_at: null,
  }));
  return {
    items,
    total: items.length,
    page: 1,
    page_size: 24,
    has_more: false,
    facets: {
      categories: items.length ? [['Presentations & Briefs', items.length]] : [],
      formats: [],
      topics: [],
      sources: [],
      readiness: { RED: 0, AMBER: 0, BLUE: 0, GREEN: 0 },
      lifecycle: { active: items.length, archived: 0, trashed: 0, pinned: 0 },
    },
  };
}
