import { act, fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type Deck, type LedgerEvent } from '../api';
import { fakeDeckServer } from '../test/fakeDeckServer';
import { renderApp } from '../test/render';

vi.mock('../api', () => import('../test/apiMock'));

const MULTIMODAL_DECK: Deck = {
  id: 7,
  title: 'Affine Luhmannian Epistemology',
  source: 'dossier',
  outline: '1. Affine Theory\n2. Benchmark Matrix\n3. Concept Topology',
  meta: {
    nabla_stream: 'scope:personal:u_1/paper',
    state_digest: 'b19a00ff1122',
    sync_url: 'https://dev-nabla.10academy.org/api/lectern/verdicts',
  },
  attachments: [],
  slides: [
    {
      n: 1,
      kind: 'markdown',
      title: 'Section 1: Affine Projection',
      body: 'Social to psychic coordinate map.',
      notes: 'Derived from Luhmann 1984.',
      html: null,
      persona: null,
      spec: {
        markdown: '## Section 1\n\n$$y_u = A_u x + b_u$$',
        blocks: [
          { type: 'heading', id: 'sec-1', level: 2, text: 'Section 1: Affine Map' },
          { type: 'quote', id: 'quote-1', text: '[!IMPORTANT] Structural coupling preserves closure.' },
          { type: 'math', id: 'eq-1', latex: 'y_u = A_u x + b_u' },
          { type: 'paragraph', id: 'p-1', text: 'Affine map rotates altitude and shifts preference origin.' },
        ],
        elements: [
          { id: 'sec-1', tag: 'h2', label: 'Section 1: Affine Map' },
          { id: 'eq-1', tag: 'math', label: 'y_u = A_u x + b_u' },
        ],
      },
    },
    {
      n: 2,
      kind: 'table',
      title: 'Empirical Benchmark Matrix',
      body: 'Columns: Metric, Control, Nabla',
      notes: '',
      html: null,
      persona: null,
      spec: {
        columns: ['Metric', 'Control', 'Nabla'],
        rows: [
          ['InjecAgent Block', '0.88', '1.00'],
          ['Comprehension Velocity', '0.21', '0.38'],
        ],
        stats: { Nabla: { min: 0.38, max: 1.0, mean: 0.69 } },
        elements: [{ id: 'row-1', tag: 'tr', label: 'Row 1: InjecAgent Block' }],
      },
    },
    {
      n: 3,
      kind: 'graph',
      title: 'Social-Psychic Concept Graph',
      body: 'Nodes and edges',
      notes: '',
      html: null,
      persona: null,
      spec: {
        nodes: [
          { id: 'c_social', label: 'Social Ledger', type: 'social', mastery: 0.91 },
          { id: 'c_psychic', label: 'Psychic Twin', type: 'psychic', mastery: 0.84, debt_gap: 0.12 },
        ],
        edges: [{ from: 'c_social', to: 'c_psychic', type: 'couples', label: 'affine map' }],
        summary: { node_count: 2, edge_count: 1 },
        elements: [{ id: 'node-c_psychic', tag: 'node', label: 'Psychic Twin' }],
      },
    },
  ],
};

const SAMPLE_EVENT: LedgerEvent = {
  event_id: 'e_arch_1',
  deck_id: 7,
  seq: 1,
  hlc: '2026-12-05T01:05:00Z#0',
  emitter_id: 'author:yabebal',
  emitter_class: 'participant',
  channel: 'user-chat',
  declared_mode: 'action',
  payload_type: 'decision',
  title: 'Mandate affine stalk transport over cosine similarity',
  summary: 'Preserves two-sided Luhmannian preference translation b_u.',
  scope_slides: [1],
  element_id: 'eq-1',
  refs: [
    {
      ref_id: 'e_arch_1#0',
      target_event: 'e_web_5',
      ord: 1,
      taken_as: 'evidence',
      acceptance: 'accepted',
      cut_info: 'Affine stalk map',
      cut_basis: 'Algebraic invariance',
    },
  ],
  pointers: [],
  meta: {},
  origin: 'imported',
  prev_hash: '0'.repeat(32),
  hash: 'a1b2c3d4e5f60718a1b2c3d4e5f60718',
  created_at: 1,
  synced_at: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  fakeDeckServer();
  vi.mocked(api.getDeck).mockResolvedValue(structuredClone(MULTIMODAL_DECK));
  vi.mocked(api.ledger).mockResolvedValue({
    meta: MULTIMODAL_DECK.meta ?? {},
    chain: { valid: true, count: 1, imported_count: 1, local_count: 0, head_hash: SAMPLE_EVENT.hash },
    events: [SAMPLE_EVENT],
  });
});

describe('multimodal units and bidirectional ledger', () => {
  it('renders Markdown equations, filters Tables, and inspects Graph nodes', async () => {
    renderApp('/deck/7');
    expect(await screen.findByText('y_u = A_u x + b_u')).toBeTruthy();
    expect(screen.getByText(/Structural coupling preserves closure/)).toBeTruthy();

    // Switch to unit 2 (Table) and filter rows
    fireEvent.click(screen.getByRole('button', { name: /^Slide 2:/ }));
    expect(await screen.findByText('InjecAgent Block')).toBeTruthy();
    expect(screen.getByText('Comprehension Velocity')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Filter table rows'), { target: { value: 'Velocity' } });
    expect(screen.queryByText('InjecAgent Block')).toBeNull();
    expect(screen.getByText('Comprehension Velocity')).toBeTruthy();

    // Switch to unit 3 (Graph) and click a node to inspect it
    fireEvent.click(screen.getByRole('button', { name: /^Slide 3:/ }));
    const nodeBtn = await screen.findByRole('button', { name: /Node Psychic Twin/ });
    fireEvent.click(nodeBtn);
    expect(screen.getByText(/mastery 84%/i)).toBeTruthy();
  });

  it('jumps from a ledger citation chip to the Ledger tab and records + syncs a verdict', async () => {
    vi.mocked(api.messages).mockResolvedValue([
      {
        id: 1,
        deck_id: 7,
        slide: 1,
        role: 'agent',
        text: 'We mandated affine stalk maps [ledger:e_arch_1].',
        job_id: 'j1',
        answer: {
          answer: 'We mandated affine stalk maps [ledger:e_arch_1].',
          citations: [{ block_id: 'ledger:e_arch_1', slide: null, attachment: null, ledger: 'e_arch_1' }],
          agent: 'slide-1',
          trace_id: 11,
          outcome: 'answered',
        },
      },
    ]);
    vi.mocked(api.addLedgerVerdict).mockResolvedValue({
      ...SAMPLE_EVENT,
      event_id: 'ev_local_1',
      seq: 2,
      origin: 'lectern',
      payload_type: 'comprehension_verdict',
      title: 'Verified equation eq-1',
    });
    vi.mocked(api.syncLedger).mockResolvedValue({
      synced_count: 1,
      url: 'https://dev-nabla.10academy.org/api/lectern/verdicts',
    });

    renderApp('/deck/7');
    const chip = await screen.findByRole('button', { name: 'ledger · e_arch_1' });
    fireEvent.click(chip);

    const panel = await screen.findByRole('region', { name: 'Ledger' });
    expect(within(panel).getByText(/Chain verified/)).toBeTruthy();
    expect(within(panel).getByText('Mandate affine stalk transport over cosine similarity')).toBeTruthy();

    fireEvent.click(within(panel).getByRole('button', { name: /Record verdict/i }));
    fireEvent.change(within(panel).getByLabelText('Verdict title'), {
      target: { value: 'Verified equation eq-1' },
    });
    await act(async () => {
      fireEvent.click(within(panel).getByRole('button', { name: 'Save verdict' }));
    });
    expect(api.addLedgerVerdict).toHaveBeenCalled();
  });
});
