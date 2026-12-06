import { ChevronLeft, ChevronRight, LayoutGrid, List, PanelLeftClose, PanelLeftOpen, Search } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type CatalogItem, type CatalogQuery, type CatalogResponse, type UnitSearchResponse } from '../api';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorText } from '../components/ui/ErrorText';
import { Input, Select } from '../components/ui/Field';
import { PageHeader } from '../components/ui/PageHeader';
import { UploadButton } from '../components/UploadButton';
import { Page } from '../layout/AppShell';
import { BulkActionBar } from '../library/BulkActionBar';
import { CatalogSidebar } from '../library/CatalogSidebar';
import { DeckMetaModal } from '../library/DeckMetaModal';
import { DeckGridView, DeckTableView, UnitSearchResults } from '../library/DeckViews';
import { fallbackCatalogFromDecks } from '../library/sourceMeta';

const ACCEPT_ALL =
  '.html,.htm,.pptx,.md,.markdown,.txt,.csv,.tsv,.nabla.json,.json,.png,.jpg,.jpeg,.webp,.svg,.mp4,.webm,.mp3';

function LibraryToolbar({ query, searchScope, viewMode, sidebarOpen, hasFilters, onPatch, onScope, onView, onToggleSidebar, onReset }: {
  query: CatalogQuery; searchScope: 'decks' | 'units'; viewMode: 'grid' | 'table'; sidebarOpen: boolean; hasFilters: boolean;
  onPatch: (p: Partial<CatalogQuery>) => void; onScope: (s: 'decks' | 'units') => void; onView: (v: 'grid' | 'table') => void;
  onToggleSidebar: () => void; onReset: () => void;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-line-soft bg-surface p-2.5">
      <Button size="sm" variant="ghost" aria-label="Toggle filter sidebar" onClick={onToggleSidebar}>
        {sidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
      </Button>
      <div className="relative min-w-[220px] flex-1">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-ink-muted" />
        <Input aria-label="Search library"
          placeholder={searchScope === 'units' ? 'Hybrid pgvector + BM25 search across equations, slides & media…' : 'Filter workspaces by title, category, topic or summary…'}
          value={query.q ?? ''} onChange={(e) => onPatch({ q: e.target.value, page: 1 })} className="pl-8" />
      </div>
      <Select aria-label="Search target" value={searchScope} onChange={(e) => onScope(e.target.value as 'decks' | 'units')} className="w-40">
        <option value="decks">Scope: Workspaces</option>
        <option value="units">Scope: All Units (RRF)</option>
      </Select>
      {searchScope === 'decks' && (
        <>
          <Select aria-label="Sort workspaces" value={query.sort ?? 'recent'}
            onChange={(e) => onPatch({ sort: e.target.value as CatalogQuery['sort'], page: 1 })} className="w-40">
            <option value="recent">Sort: Last Viewed</option>
            <option value="updated">Sort: Recently Updated</option>
            <option value="created">Sort: Newest Created</option>
            <option value="views">Sort: Most Viewed</option>
            <option value="edits">Sort: Most Edited</option>
            <option value="mastery">Sort: Mastery %</option>
            <option value="title">Sort: Title A–Z</option>
          </Select>
          <div className="inline-flex rounded-md border border-line-soft p-0.5" role="group" aria-label="View mode">
            <button type="button" aria-label="Card view" onClick={() => onView('grid')}
              className={`rounded px-2 py-1 text-xs ${viewMode === 'grid' ? 'bg-brand text-white' : 'text-ink-muted hover:text-ink'}`}>
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button type="button" aria-label="Table view" onClick={() => onView('table')}
              className={`rounded px-2 py-1 text-xs ${viewMode === 'table' ? 'bg-brand text-white' : 'text-ink-muted hover:text-ink'}`}>
              <List className="h-3.5 w-3.5" />
            </button>
          </div>
        </>
      )}
      {hasFilters && <Button size="sm" variant="ghost" onClick={onReset}>Reset filters</Button>}
    </div>
  );
}

/** Scalable Library Navigator: Card vs Table views, faceted taxonomy, hybrid pgvector unit search & bulk manager. */
export function DecksPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useState<CatalogQuery>({ lifecycle: 'active', sort: 'recent', page: 1, page_size: 24 });
  const [searchScope, setSearchScope] = useState<'decks' | 'units'>('decks');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [unitRes, setUnitRes] = useState<UnitSearchResponse | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const cat = await api.catalog?.(query);
      setCatalog(cat ?? fallbackCatalogFromDecks(await api.listDecks()));
      if (searchScope === 'units') {
        const hits = await api.searchUnits?.({
          q: query.q, format: query.format, category: query.category, readiness: query.readiness, limit: 40,
        });
        setUnitRes(hits ?? { hits: [], engine: 'local' });
      } else setUnitRes(null);
    } catch (e) { setError((e as Error).message); }
  }, [query, searchScope]);

  useEffect(() => { void load(); }, [load]);

  const patchQuery = (patch: Partial<CatalogQuery>) => {
    setSelected([]);
    setQuery((prev) => ({ ...prev, ...patch }));
  };
  const toggleSelect = (id: number) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const upload = (
    <UploadButton label="Upload deck" variant="primary" accept={ACCEPT_ALL}
      upload={api.uploadDeck} onDone={(d) => navigate(`/deck/${d.id}`)} />
  );
  const items = catalog?.items ?? [];
  const totalPages = catalog ? Math.max(1, Math.ceil(catalog.total / catalog.page_size)) : 1;
  const hasFilters = Boolean(query.q || query.category || query.format || query.topic || query.readiness || query.pinned || (query.lifecycle && query.lifecycle !== 'active'));

  return (
    <Page>
      <PageHeader title="Workspace Library"
        description="Presentations, LaTeX Markdown papers, CSV tables, Sheaf/Concept graphs, figures, videos and Nabla dossiers."
        actions={upload} />
      <ErrorText>{error}</ErrorText>
      <LibraryToolbar query={query} searchScope={searchScope} viewMode={viewMode} sidebarOpen={sidebarOpen}
        hasFilters={hasFilters} onPatch={patchQuery} onScope={setSearchScope} onView={setViewMode}
        onToggleSidebar={() => setSidebarOpen((o) => !o)}
        onReset={() => setQuery({ lifecycle: 'active', sort: 'recent', page: 1, page_size: 24 })} />
      {!catalog && !error && <p className="text-ink-muted" role="status">Loading decks…</p>}
      {catalog && (
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
          {sidebarOpen && catalog.facets.categories.length > 0 && (
            <CatalogSidebar facets={catalog.facets} query={query} onChange={patchQuery} />
          )}
          <div className="min-w-0 flex-1 space-y-3">
            <BulkActionBar selectedIds={selected} visibleIds={items.map((i) => i.id)}
              lifecycle={query.lifecycle ?? 'active'} onSelectAll={setSelected}
              onClear={() => setSelected([])} onDone={() => void load()} />
            {searchScope === 'units' && unitRes ? (
              <UnitSearchResults hits={unitRes.hits} engine={unitRes.engine} />
            ) : items.length === 0 ? (
              <EmptyState title={hasFilters ? 'No matching workspaces' : 'No decks yet'}
                description={hasFilters ? 'Try clearing or widening your filters.' : 'Upload one, or run make seed on the server.'}
                action={hasFilters ? undefined : upload} />
            ) : viewMode === 'table' ? (
              <DeckTableView items={items} selected={selected} onToggle={toggleSelect}
                onEditMeta={setEditingItem} onChanged={() => void load()} selectable />
            ) : (
              <DeckGridView items={items} selected={selected} onToggle={toggleSelect}
                onEditMeta={setEditingItem} onChanged={() => void load()} selectable />
            )}
            {searchScope === 'decks' && catalog.total > catalog.page_size && (
              <div className="flex items-center justify-between rounded-lg border border-line-soft bg-surface px-4 py-2 text-xs text-ink-muted">
                <span>Page {catalog.page} of {totalPages} ({catalog.total} workspaces)</span>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="ghost" disabled={catalog.page <= 1} onClick={() => patchQuery({ page: catalog.page - 1 })}>
                    <ChevronLeft className="h-3.5 w-3.5" /> Prev
                  </Button>
                  <Button size="sm" variant="ghost" disabled={!catalog.has_more} onClick={() => patchQuery({ page: catalog.page + 1 })}>
                    Next <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {editingItem && <DeckMetaModal item={editingItem} onSaved={() => void load()} onClose={() => setEditingItem(null)} />}
    </Page>
  );
}
