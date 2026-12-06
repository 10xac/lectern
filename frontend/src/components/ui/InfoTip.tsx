import { CircleHelp } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/cn';

interface Props {
  title: string;
  children: ReactNode;
  docsTo?: string;
  align?: 'left' | 'right';
  className?: string;
  trigger?: ReactNode;
  ariaLabel?: string;
}

/** Accessible hover + click/keyboard popover explaining scores, badges & epistemic terms. */
export function InfoTip({
  title,
  children,
  docsTo = '/docs/user-guide-and-metrics.md',
  align = 'left',
  className,
  trigger,
  ariaLabel,
}: Props) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const wrapRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <span
      ref={wrapRef}
      className={cn('relative inline-flex items-center', className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={ariaLabel ?? `About ${title}`}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={cn(
          'inline-flex items-center rounded text-ink-muted transition-colors hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand',
          !trigger && 'p-0.5',
        )}
      >
        {trigger ?? <CircleHelp className="h-3.5 w-3.5" aria-hidden />}
      </button>
      {open && (
        <div
          id={id}
          role="tooltip"
          onClick={(e) => e.stopPropagation()}
          className={cn(
            'absolute top-full z-50 mt-1.5 w-72 rounded-lg border border-line bg-surface p-3 text-left text-xs font-normal normal-case tracking-normal text-ink shadow-xl',
            align === 'right' ? 'right-0' : 'left-0',
          )}
        >
          <div className="font-display text-xs font-semibold text-ink-strong">{title}</div>
          <div className="mt-1 space-y-1.5 leading-relaxed text-ink-soft">{children}</div>
          {docsTo && (
            <div className="mt-2 border-t border-line-soft pt-1.5">
              <Link to={docsTo} className="font-medium text-brand hover:underline" onClick={() => setOpen(false)}>
                Read full Metrics &amp; User Guide →
              </Link>
            </div>
          )}
        </div>
      )}
    </span>
  );
}
