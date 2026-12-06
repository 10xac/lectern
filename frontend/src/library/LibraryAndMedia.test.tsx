import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type CatalogResponse, type Deck } from '../api';
import { fakeDeckServer } from '../test/fakeDeckServer';
import { renderApp } from '../test/render';

vi.mock('../api', () => import('../test/apiMock'));

const RICH_DECK: Deck = {
  id: 42,
  title: 'Affine Epistemic Sheaves',
  source: 'dossier',
  outline: '1. Equations & Media',
  attachments: [],
  slides: [
    {
      n: 1,
      kind: 'markdown',
      title: '[RED · Scrutiny 0.86] Section 3: Affine Formulation',
      body: 'Equation & media',
      notes: '',
      html: null,
      persona: null,
      spec: {
        blocks: [
          { type: 'quote', id: 'q-1', text: '[!IMPORTANT] Offset $b_u \\neq 0$ preserves cuts.' },
          { type: 'math', id: 'eq-1', latex: 'E(x) = \\sum_{e} \\|A_u x_u + b_u\\|_2^2' },
          { type: 'image', id: 'fig-1', src: '/media/42/diagram.png', caption: 'Sheaf stalk diagram' },
          { type: 'video', id: 'vid-1', src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', caption: 'Lecture clip' },
        ],
      },
    },
  ],
};

const CATALOG_DATA: CatalogResponse = {
  items: [
    {
      id: 42,
      title: 'Affine Epistemic Sheaves',
      source: 'dossier',
      folder: 'research',
      visibility: 'private',
      category: 'Research & Mathematics',
      topics: ['sheaf', 'affine'],
      summary: 'Coupled social and psychic twin projection.',
      pinned: true,
      lifecycle: 'active',
      formats: ['markdown', 'math', 'image', 'video'],
      readiness: { RED: 1, GREEN: 1 },
      mastery_pct: 50,
      slide_count: 2,
      view_count: 9,
      study_seconds: 240,
      edit_count: 3,
      created_at: 10,
      updated_at: 20,
      last_viewed_at: 30,
      reanalyzed_at: 25,
    },
  ],
  total: 1,
  page: 1,
  page_size: 24,
  has_more: false,
  facets: {
    categories: [['Research & Mathematics', 1]],
    formats: [['math', 1], ['video', 1]],
    topics: [['sheaf', 1]],
    sources: [['dossier', 1]],
    readiness: { RED: 1, AMBER: 0, BLUE: 0, GREEN: 1 },
    lifecycle: { active: 1, archived: 0, trashed: 0, pinned: 1 },
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  fakeDeckServer();
});

describe('KaTeX math, geodesic readiness colors, media embeds & library navigator', () => {
  it('renders KaTeX equations, semantic RED readiness badge, zoomable figures & YouTube embeds', async () => {
    vi.mocked(api.getDeck).mockResolvedValue(structuredClone(RICH_DECK));
    renderApp('/deck/42');

    // Clean title (legacy "[RED · Scrutiny 0.86]" stripped) + explicit Scrutiny label + tooltip popover
    expect(await screen.findByRole('heading', { name: 'Section 3: Affine Formulation' })).toBeTruthy();
    expect(screen.getAllByText(/High Scrutiny/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Scrutiny 0\.86/i).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByLabelText('Explain RED readiness and scrutiny score'));
    expect(screen.getByRole('tooltip')).toBeTruthy();

    // Open contextual Guide drawer from DeckBar
    fireEvent.click(screen.getAllByRole('button', { name: /Guide/i })[0]);
    expect(screen.getByRole('dialog', { name: 'Lectern Metrics and Workspace Guide' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    // KaTeX DOM nodes rendered for both inline $b_u \neq 0$ and display equation
    expect(document.querySelectorAll('.katex').length).toBeGreaterThanOrEqual(2);

    // Privacy-enhanced YouTube iframe + zoomable figure lightbox
    const iframe = document.querySelector('iframe');
    expect(iframe?.getAttribute('src')).toContain('youtube-nocookie.com/embed/dQw4w9WgXcQ');
    fireEvent.click(screen.getByLabelText('Zoom figure'));
    expect(screen.getByRole('dialog', { name: 'Sheaf stalk diagram' })).toBeTruthy();
  });

  it('switches Grid vs Table view, runs bulk actions, and searches units via RRF', async () => {
    vi.mocked(api.catalog).mockResolvedValue(structuredClone(CATALOG_DATA));
    vi.mocked(api.bulkDecks).mockResolvedValue({ action: 'archive', affected: 1 });
    vi.mocked(api.searchUnits).mockResolvedValue({
      engine: 'pgvector_hnsw+rrf',
      hits: [{
        deck_id: 42, deck_title: 'Affine Epistemic Sheaves', category: 'Research & Mathematics',
        slide_n: 1, kind: 'markdown', title: 'Section 3: Affine Formulation',
        snippet: 'Offset $b_u$ translates preference origin.', formats: ['markdown', 'math'],
        readiness: 'RED', scrutiny_score: 0.86, score: 0.032,
      }],
    });

    renderApp('/');
    expect(await screen.findByText('Affine Epistemic Sheaves')).toBeTruthy();

    // Switch to dense Table view
    fireEvent.click(screen.getByRole('button', { name: 'Table view' }));
    expect(screen.getByRole('table', { name: 'Decks' })).toBeTruthy();

    // Select deck and trigger bulk Archive
    fireEvent.click(screen.getByLabelText('Select Affine Epistemic Sheaves'));
    const toolbar = screen.getByRole('toolbar', { name: 'Bulk deck actions' });
    await act(async () => {
      fireEvent.click(within(toolbar).getByRole('button', { name: /^Archive$/i }));
    });
    expect(api.bulkDecks).toHaveBeenCalledWith({ deck_ids: [42], action: 'archive' });

    // Switch to Unit RRF search
    fireEvent.change(screen.getByLabelText('Search target'), { target: { value: 'units' } });
    expect(await screen.findByText(/pgvector_hnsw\+rrf/)).toBeTruthy();
    expect(screen.getByText('Section 3: Affine Formulation')).toBeTruthy();
  });

  it('mounts the /docs Documentation Library with KaTeX and callouts', async () => {
    renderApp('/docs');
    expect(await screen.findByRole('heading', { name: /Lectern Documentation & Metrics Guide/i })).toBeTruthy();
    expect(await screen.findByText(/RED means high attention leverage/i)).toBeTruthy();
    expect(document.querySelectorAll('.katex').length).toBeGreaterThanOrEqual(1);
  });
});
