// The shapes of lectern's HTTP API (re-exported by api.ts).

export type UnitKind = 'slide' | 'markdown' | 'doc' | 'table' | 'graph' | 'media';
export type SourceKind = 'html' | 'pptx' | 'gslides' | 'folder' | 'dossier' | 'markdown' | 'table' | 'graph' | 'media';
export type ReadinessColor = 'RED' | 'AMBER' | 'BLUE' | 'GREEN';

export interface GeodesicMeta {
  readiness: ReadinessColor;
  scrutiny_score?: number;
  epistemic_gap?: number;
  nabla_risk?: number;
  collapsed?: boolean;
}

export interface UnitElement {
  id: string;
  tag: string;
  label?: string;
}

export interface Slide {
  n: number;
  kind?: UnitKind;
  title: string;
  body: string;
  notes: string;
  html: string | null;
  spec?: Record<string, unknown> | null;
  persona: string | null;
  file_id?: string | null;
  /** Where the slide came from in the uploaded file (e.g. a reveal.js section id), if anywhere. */
  ref?: string | null;
}

/** The fields of a slide people can edit (PATCH) or start a new slide with (POST). */
export interface SlideChange {
  kind?: UnitKind;
  title?: string;
  body?: string;
  notes?: string;
  html?: string;
  spec?: Record<string, unknown> | null;
}

export interface Attachment {
  id: number;
  deck_id: number;
  name: string;
  chunks: number;
}

export type Visibility = 'private' | 'public' | 'password';

export interface DeckSummary {
  id: number;
  title: string;
  source: SourceKind;
  visibility?: Visibility;
}

export interface Deck extends DeckSummary {
  outline: string;
  /** The deck's own HTML document with a `<!--lectern-slide-->` marker where each slide goes. */
  shell?: string | null;
  /** The uploaded original, if the deck came from a file (null when built slide by slide). */
  file_id?: string | null;
  meta?: Record<string, unknown> | null;
  slides: Slide[];
  attachments: Attachment[];
}

export interface Citation {
  block_id: string;
  slide: number | null;
  attachment: number | null;
  influence?: string | null;
  file?: string | null;
  ledger?: string | null;
}

export type Degree = 'high' | 'medium' | 'low' | 'general';
export type InfluenceKind = 'idea' | 'reasoning' | 'explanation' | 'note' | 'citation' | 'reference';
export type ComponentKind = 'whole' | 'text' | 'image' | 'chart' | 'layout' | 'concept' | 'element';

export interface Ref {
  type: 'url' | 'file' | 'ledger';
  url?: string | null;
  file_id?: string | null;
  event_id?: string | null;
  label?: string | null;
}

/** One DNA record: what shaped a slide, some slides or the whole deck, and how strongly. */
export interface InfluenceIn {
  scope: { kind: 'slide' | 'slides' | 'deck'; slides: number[] };
  target: { component: ComponentKind; element_id?: string | null; label?: string | null };
  kind: InfluenceKind;
  degree: Degree;
  title: string;
  body: string;
  refs: Ref[];
  author: { type: 'human' | 'ai'; name: string; tool?: string | null; model?: string | null };
}

export interface Influence extends InfluenceIn {
  id: string;
  deck_id: number;
  via: string;
  created_at: number;
  updated_at: number;
}

export interface StoredFile {
  id: string;
  path: string;
  deck_id: number | null;
  role: string;
  mime: string;
  size: number;
  version: number;
  status: 'live' | 'missing';
}

export interface DnaNode {
  id: string;
  type: 'deck' | 'slide' | 'component' | 'influence' | 'file' | 'url' | 'ledger';
  label: string;
  layer: number;
  degree?: Degree;
  kind?: string;
  author?: string;
  component?: string;
  event_id?: string;
  stale?: boolean;
}

export interface DnaEdge {
  from: string;
  to: string;
  type: 'shapes' | 'derived' | 'cites' | 'contains';
  degree?: Degree;
  weight?: number;
}

export interface DnaGraph {
  nodes: DnaNode[];
  edges: DnaEdge[];
}

export interface User {
  id: number;
  email: string;
  role: 'admin' | 'member';
  status: 'invited' | 'active' | 'disabled';
}

export interface Me {
  auth: boolean;
  user: User | null;
  csrf: string | null;
}

export interface AccessToken {
  id: string;
  name: string;
  created_at: number;
  expires_at: number;
  revoked_at: number | null;
  last_used_at: number | null;
}

export interface ModelSettings {
  settings: { name: string; value: string; source: string }[];
  keys: { name: string; set: boolean; source: string; last4: string | null }[];
  store_configured: boolean;
  system1: { kind: string; provider: string | null; model: string | null; key: string; why: string };
}

export interface Reconciled {
  missing: StoredFile[];
  unregistered: string[];
  suggestions: Record<string, string>;
}

/** How sure a job's answer is: per source, fused (Bayesian and Dempster-Shafer), and triage's view. */
export interface Confidence {
  verdict: 'answer' | 'qualify' | 'ask' | 'abstain';
  why: string;
  triage: { by: string; class: string; engage: number; hops: number; note: string };
  fusion: { best: string; p_best: number; z: number; kappa: number } | null;
  sources: { source: string; status: string; r: number; g: number; reason: string }[];
}

export interface Answer {
  answer: string;
  citations: Citation[];
  agent: string;
  trace_id: number | null;
  outcome: string;
  confidence?: Confidence | null;
}

export interface TraceStep {
  index: number;
  node: string;
  outcome: string;
  block_ids: string[];
  ms: number | null;
}

export interface Trace {
  id: number;
  deck_id: number | null;
  template: string;
  agent: string;
  outcome: string;
  steps: TraceStep[];
}

export type SourceName = 'P' | 'W' | 'K' | 'M';
export type JobStatus =
  | 'queued' | 'triaging' | 'researching' | 'fusing'
  | 'answered' | 'abstained' | 'asked' | 'failed' | 'cancelled';

export interface SourceReport {
  source: SourceName;
  status: 'done' | 'skipped' | 'failed' | 'timeout';
  reason: string;
  answer: string;
  r: number;
  g: number;
  block_ids: string[];
  tool_calls: number;
}

export interface Job {
  id: string;
  deck_id: number;
  slide: number | null;
  question: string;
  status: JobStatus;
  answer: Answer | null;
  sources: SourceReport[];
  notes: string[];
  error: string | null;
}

/** One SSE event of a job: `status`, `triage`, `researcher`, `budget`, `fuse` or `done`. */
export interface JobEvent {
  kind: string;
  data: Record<string, unknown>;
}

export interface ThreadMessage {
  id: number;
  deck_id: number;
  slide: number | null;
  role: 'user' | 'agent';
  text: string;
  job_id: string | null;
  answer: Answer | null;
}

export interface Sharing {
  visibility: Visibility;
  has_password: boolean;
}

/** An app (such as claude.ai) a person connected to lectern over OAuth. */
export interface Connection {
  id: string;
  user_id: number;
  email: string;
  client: string;
  created_at: number;
  last_used_at: number | null;
}

export interface OAuthClient {
  id: string;
  name: string;
  redirect_uris: string[];
  created_at: number;
  last_used_at: number | null;
  disabled: boolean;
}

/** What the OAuth consent page shows. */
export interface ConsentView {
  client: string;
  redirect_host: string | null;
  scopes: string[];
}

export type VerdictStatus = 'accepted' | 'rejected' | 'mastered' | 'bridge_needed';

export interface ReferenceCut {
  ref_id?: string | null;
  target_event?: string | null;
  target_ref?: string | null;
  ord: number;
  taken_as: string;
  acceptance: 'accepted' | 'rejected' | 'pending';
  cut_info: string;
  cut_basis: string;
}

export interface LedgerPointer {
  rel: string;
  to: string;
}

export interface LedgerEvent {
  event_id: string;
  deck_id: number;
  seq: number;
  hlc: string;
  emitter_id: string;
  emitter_class: 'participant' | 'substrate';
  channel: string;
  declared_mode: 'action' | 'experience';
  payload_type: string;
  title: string;
  summary: string;
  scope_slides: number[];
  element_id?: string | null;
  refs: ReferenceCut[];
  pointers: LedgerPointer[];
  meta: Record<string, unknown>;
  origin: 'imported' | 'lectern';
  prev_hash: string;
  hash: string;
  created_at: number;
  synced_at?: number | null;
}

export interface LedgerView {
  meta: Record<string, unknown>;
  chain: {
    valid: boolean;
    count: number;
    imported_count: number;
    local_count: number;
    head_hash: string | null;
  };
  events: LedgerEvent[];
}

export interface VerdictIn {
  status: VerdictStatus;
  title: string;
  rationale?: string;
  slide?: number | null;
  element_id?: string | null;
  concept_ids?: string[];
  target_event_id?: string | null;
  altitude?: string | null;
  author?: string;
}

export type LifecycleState = 'active' | 'archived' | 'trashed';

export interface CatalogItem {
  id: number;
  title: string;
  source: SourceKind;
  folder?: string | null;
  visibility: Visibility;
  category: string;
  topics: string[];
  summary: string;
  pinned: boolean;
  lifecycle: LifecycleState;
  formats: string[];
  readiness: Partial<Record<ReadinessColor, number>>;
  mastery_pct: number;
  slide_count: number;
  view_count: number;
  study_seconds: number;
  edit_count: number;
  created_at: number;
  updated_at: number;
  last_viewed_at: number | null;
  reanalyzed_at: number | null;
}

export interface CatalogFacets {
  categories: [string, number][];
  formats: [string, number][];
  topics: [string, number][];
  sources: [string, number][];
  readiness: Record<ReadinessColor, number>;
  lifecycle: { active: number; archived: number; trashed: number; pinned: number };
}

export interface CatalogResponse {
  items: CatalogItem[];
  total: number;
  page: number;
  page_size: number;
  has_more: boolean;
  facets: CatalogFacets;
}

export interface CatalogQuery {
  q?: string;
  category?: string;
  topic?: string;
  format?: string;
  source?: string;
  readiness?: string;
  lifecycle?: LifecycleState | 'all';
  pinned?: boolean;
  sort?: 'recent' | 'updated' | 'created' | 'views' | 'edits' | 'mastery' | 'title';
  page?: number;
  page_size?: number;
}

export interface UnitSearchHit {
  deck_id: number;
  deck_title: string;
  category: string;
  slide_n: number;
  kind: UnitKind;
  title: string;
  snippet: string;
  formats: string[];
  readiness?: ReadinessColor | null;
  scrutiny_score?: number | null;
  score: number;
}

export interface UnitSearchResponse {
  hits: UnitSearchHit[];
  engine: string;
}

export type BulkDeckAction =
  | 'archive'
  | 'unarchive'
  | 'trash'
  | 'restore'
  | 'prune_permanent'
  | 'pin'
  | 'unpin'
  | 'set_category'
  | 'add_topics'
  | 'replace_topics'
  | 'move_folder'
  | 'reanalyze';

export interface DeckRevision {
  id: number;
  deck_id: number;
  slide_n: number;
  action: string;
  author: string;
  summary: string;
  kind: UnitKind;
  title: string;
  created_at: number;
}

export interface DeckHistoryView {
  stats: CatalogItem | null;
  revisions: DeckRevision[];
}

export interface DocSummary {
  path: string;
  title: string;
  group: string;
  summary: string;
  featured?: boolean;
}

export interface DocDetail extends DocSummary {
  markdown: string;
}
