import { ArrowLeft, BookOpen, FileText, Search, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, type DocDetail, type DocSummary, type Slide } from '../api';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorText } from '../components/ui/ErrorText';
import { Input } from '../components/ui/Field';
import { PageHeader } from '../components/ui/PageHeader';
import { buttonStyles } from '../components/ui/styles';
import { MarkdownUnit } from '../deck/MarkdownUnit';
import { Page } from '../layout/AppShell';
import { cn } from '../lib/cn';

const DEFAULT_DOC = 'user-guide-and-metrics.md';

function DocSidebar({
  items,
  activePath,
  filter,
  onFilter,
  onPick,
}: {
  items: DocSummary[];
  activePath: string;
  filter: string;
  onFilter: (v: string) => void;
  onPick: (path: string) => void;
}) {
  const q = filter.trim().toLowerCase();
  const visible = items.filter(
    (d) => !q || `${d.title} ${d.path} ${d.summary}`.toLowerCase().includes(q),
  );
  const groups = Array.from(new Set(visible.map((d) => d.group)));

  return (
    <aside aria-label="Documentation files" className="w-full shrink-0 space-y-3 rounded-lg border border-line-soft bg-surface p-3.5 lg:w-72">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-ink-muted" />
        <Input
          aria-label="Filter documentation"
          placeholder="Search guides & specs…"
          value={filter}
          onChange={(e) => onFilter(e.target.value)}
          className="pl-8"
        />
      </div>
      {groups.map((group) => (
        <div key={group} className="space-y-1 border-t border-line-soft pt-2.5 first:border-t-0 first:pt-0">
          <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">{group}</div>
          <ul className="space-y-0.5">
            {visible.filter((d) => d.group === group).map((doc) => {
              const active = doc.path === activePath;
              return (
                <li key={doc.path}>
                  <button
                    type="button"
                    onClick={() => onPick(doc.path)}
                    className={cn(
                      'flex w-full items-start gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors',
                      active ? 'bg-brand-soft font-semibold text-brand-strong' : 'text-ink hover:bg-surface-hover',
                    )}
                  >
                    {doc.featured ? (
                      <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" aria-hidden />
                    ) : (
                      <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-muted" aria-hidden />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{doc.title}</span>
                      <span className="block truncate font-mono text-[10px] font-normal text-ink-muted">{doc.path}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </aside>
  );
}

/** Mounted `/docs` Documentation Library (KaTeX math, callouts, GFM tables & specs). */
export function DocsPage({ standalone = false }: { standalone?: boolean }) {
  const params = useParams();
  const navigate = useNavigate();
  const requested = params['*']?.trim() || DEFAULT_DOC;
  const [items, setItems] = useState<DocSummary[]>([]);
  const [detail, setDetail] = useState<DocDetail | null>(null);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api.docsIndex().then((res) => setItems(res.items), (e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    setError(null);
    void api.docFile(requested).then(setDetail, (e: Error) => setError(e.message));
  }, [requested]);

  const docSlide = useMemo<Slide | null>(() => {
    if (!detail) return null;
    return {
      n: 1,
      kind: 'doc',
      title: detail.title,
      body: detail.markdown,
      notes: '',
      html: '',
      persona: null,
      spec: { markdown: detail.markdown, path: detail.path },
    };
  }, [detail]);

  return (
    <Page>
      <PageHeader
        title="Lectern Documentation & Metrics Guide"
        description="Reference guides for Geodesic Readiness colors, Scrutiny scores, Ask fusion math, DNA provenance, Epistemic Ledger & specs."
        actions={
          standalone ? (
            <Link to="/" className={buttonStyles()}>
              <ArrowLeft className="h-4 w-4" aria-hidden /> Workspace Library
            </Link>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line-soft bg-surface px-3 py-1 text-xs text-ink-muted">
              <BookOpen className="h-3.5 w-3.5 text-brand" aria-hidden /> {items.length} docs mounted
            </span>
          )
        }
      />
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <DocSidebar
          items={items}
          activePath={detail?.path ?? requested}
          filter={filter}
          onFilter={setFilter}
          onPick={(p) => navigate(`/docs/${p}`)}
        />
        <div className="min-w-0 flex-1">
          {docSlide ? (
            <MarkdownUnit slide={docSlide} />
          ) : !error ? (
            <EmptyState title="Loading documentation…" description="Rendering Markdown & KaTeX equations." />
          ) : null}
        </div>
      </div>
    </Page>
  );
}
