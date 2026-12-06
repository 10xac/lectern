import { Maximize2, Play, Volume2, X } from 'lucide-react';
import { useState, type MouseEvent } from 'react';
import type { Slide } from '../api';
import { cn } from '../lib/cn';
import { InlineRich } from './MathText';

function resolveEmbedUrl(url: string): string | null {
  try {
    const u = new URL(url, window.location.origin);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const vid = u.searchParams.get('v');
      if (vid) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(vid)}`;
      if (u.pathname.startsWith('/embed/')) return `https://www.youtube-nocookie.com${u.pathname}`;
    }
    if (host === 'youtu.be') {
      const vid = u.pathname.slice(1).split('/')[0];
      if (vid) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(vid)}`;
    }
    if (host === 'vimeo.com') {
      const vid = u.pathname.slice(1).split('/')[0];
      if (/^\d+$/.test(vid)) return `https://player.vimeo.com/video/${vid}`;
    }
    if (host === 'loom.com' && u.pathname.startsWith('/share/')) {
      const vid = u.pathname.slice('/share/'.length).split('/')[0];
      if (vid) return `https://www.loom.com/embed/${encodeURIComponent(vid)}`;
    }
  } catch {
    return null;
  }
  return null;
}

/** Zoomable academic figure / image block with full-screen Lightbox inspection. */
export function FigureBlock({ src, caption, id, picking = false, onPick }: {
  src: string; caption?: string; id?: string; picking?: boolean; onPick?: (e: MouseEvent) => void;
}) {
  const [zoomed, setZoomed] = useState(false);
  const pickCls = picking ? 'cursor-crosshair outline outline-2 outline-dashed outline-brand/70 outline-offset-2' : '';
  return (
    <>
      <figure data-lectern-id={id} onClick={onPick}
        className={cn('group my-3 overflow-hidden rounded-lg border border-line-soft bg-surface-sunken/60 p-3', pickCls)}>
        <div className="relative flex justify-center overflow-hidden rounded bg-surface">
          <img src={src} alt={caption || 'Figure'} loading="lazy"
            onClick={(e) => { if (!picking) { e.stopPropagation(); setZoomed(true); } }}
            className="max-h-[480px] w-auto cursor-zoom-in object-contain transition-transform group-hover:scale-[1.01]" />
          {!picking && (
            <button type="button" aria-label="Zoom figure" onClick={() => setZoomed(true)}
              className="absolute right-2 top-2 rounded-md border border-line-soft bg-surface/90 p-1.5 text-ink-muted opacity-0 shadow-sm transition-opacity hover:text-ink-strong group-hover:opacity-100">
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        {caption && (
          <figcaption className="mt-2 text-center text-xs text-ink-muted">
            {id && <span className="mr-1.5 font-mono font-semibold text-ink-soft">[{id}]</span>}
            <InlineRich text={caption} />
          </figcaption>
        )}
      </figure>
      {zoomed && (
        <div role="dialog" aria-modal="true" aria-label={caption || 'Zoomed figure'}
          onClick={() => setZoomed(false)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/80 p-6">
          <button type="button" aria-label="Close zoom" onClick={() => setZoomed(false)}
            className="absolute right-5 top-5 rounded-full bg-white/15 p-2 text-white hover:bg-white/25">
            <X className="h-5 w-5" />
          </button>
          <img src={src} alt={caption || 'Figure'} className="max-h-[85vh] max-w-[92vw] rounded-lg object-contain shadow-2xl" />
          {caption && <p className="mt-3 max-w-2xl text-center text-sm text-white/90">{caption}</p>}
        </div>
      )}
    </>
  );
}

/** Responsive HTML5 video or privacy-enhanced YouTube / Vimeo / Loom embed. */
export function VideoBlock({ src, caption, id, picking = false, onPick }: {
  src: string; caption?: string; id?: string; picking?: boolean; onPick?: (e: MouseEvent) => void;
}) {
  const embedUrl = resolveEmbedUrl(src);
  const pickCls = picking ? 'cursor-crosshair outline outline-2 outline-dashed outline-brand/70 outline-offset-2' : '';
  return (
    <figure data-lectern-id={id} onClick={onPick}
      className={cn('my-3 overflow-hidden rounded-lg border border-line-soft bg-slate-950', pickCls)}>
      {embedUrl ? (
        <div className="aspect-video w-full">
          <iframe src={embedUrl} title={caption || 'Embedded video'}
            allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen sandbox="allow-scripts allow-same-origin allow-presentation"
            className="h-full w-full border-0" />
        </div>
      ) : (
        <video src={src} controls preload="metadata" className="aspect-video max-h-[520px] w-full bg-black" />
      )}
      {(caption || id) && (
        <figcaption className="flex items-center gap-2 bg-surface px-3.5 py-2 text-xs text-ink-muted">
          <Play className="h-3.5 w-3.5 shrink-0 text-brand" aria-hidden />
          {id && <span className="font-mono font-semibold text-ink-soft">[{id}]</span>}
          <span className="truncate">{caption || src}</span>
        </figcaption>
      )}
    </figure>
  );
}

/** Standalone Media unit (`kind === 'media'`) for uploaded figures, videos and audio recordings. */
export function MediaUnit({ slide, picking = false }: { slide: Slide; picking?: boolean }) {
  const spec = slide.spec ?? {};
  const mediaKind = String(spec.media_kind ?? 'image');
  const src = String(spec.src ?? '');
  const caption = String(spec.caption ?? slide.title);
  const eid = mediaKind === 'video' ? 'vid-1' : mediaKind === 'audio' ? 'aud-1' : 'fig-1';
  const emit = (e: MouseEvent) => {
    if (!picking) return;
    e.preventDefault();
    e.stopPropagation();
    window.postMessage({ lecternPick: eid }, '*');
  };
  if (mediaKind === 'video') {
    return <VideoBlock src={src} caption={caption} id={eid} picking={picking} onPick={emit} />;
  }
  if (mediaKind === 'audio') {
    return (
      <div data-lectern-id={eid} onClick={emit}
        className="rounded-lg border border-line-soft bg-surface p-6 shadow-card">
        <div className="mb-3 flex items-center gap-2 font-medium text-ink-strong">
          <Volume2 className="h-5 w-5 text-brand" /> {caption}
        </div>
        <audio src={src} controls preload="metadata" className="w-full" />
      </div>
    );
  }
  return <FigureBlock src={src} caption={caption} id={eid} picking={picking} onPick={emit} />;
}
