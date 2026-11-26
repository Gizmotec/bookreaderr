import { Link } from 'react-router-dom';
import { useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, ArrowDownToLine, Play, Pause, Star, LoaderCircle } from 'lucide-react';
import Cover from './Cover';
import { usePlayer } from '../store/player';
import { joinNames, minutes, humanDuration } from '../lib/format';
import { getIt } from '../lib/actions';
import { api } from '../api';

// Green round button that slides up on hover (Spotify pattern).
function HoverAction({ onClick, label, busy, children, always }) {
  return (
    <button
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      }}
      aria-label={label}
      title={label}
      className={`absolute right-2 bottom-2 grid size-12 place-items-center rounded-full bg-accent-400 text-black shadow-[0_8px_16px_rgba(0,0,0,0.35)] transition-all duration-200 hover:scale-105 hover:bg-accent-300 active:scale-95 ${
        always ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 max-md:hidden'
      }`}
    >
      {busy ? <LoaderCircle className="size-5 animate-spin" /> : children}
    </button>
  );
}

function CatalogMeta({ b }) {
  if (b.inLibrary)
    return (
      <span className="flex items-center gap-1 font-semibold text-accent-400">
        <Check className="size-3.5" strokeWidth={3} /> In your library
      </span>
    );
  if (b.downloading)
    return (
      <span className="flex items-center gap-1 font-semibold text-ink-100">
        <ArrowDownToLine className="size-3.5" /> Downloading
      </span>
    );
  if (b.wanted) return <span className="font-semibold text-ink-100">On your Wanted list</span>;
  return (
    <span className="flex items-center gap-2">
      {b.rating ? (
        <span className="flex items-center gap-1">
          <Star className="size-3 fill-current" />
          {b.rating.toFixed(1)}
        </span>
      ) : null}
      {b.runtimeMin ? <span>{minutes(b.runtimeMin)}</span> : null}
    </span>
  );
}

// A book from the catalog.
export function CatalogCard({ b, className = '' }) {
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState(null);
  const play = usePlayer((s) => s.play);
  const book = state ? { ...b, ...state } : b;
  return (
    <Link to={`/book/${b.asin}`} className={`group block min-w-0 rounded-md p-3 transition-colors duration-200 hover:bg-ink-800 ${className}`}>
      <div className="relative">
        <Cover src={b.cover} title={b.title} author={b.authors?.[0]} />
        {book.inLibrary ? (
          <HoverAction label="Play" onClick={async () => play(await api.get(`/api/library/${book.inLibrary}`))}>
            <Play className="ml-0.5 size-5 fill-current" strokeWidth={0} />
          </HoverAction>
        ) : !book.downloading && !book.wanted ? (
          <HoverAction
            label="Get it"
            busy={busy}
            onClick={async () => {
              setBusy(true);
              const grabbed = await getIt(b);
              setState(grabbed ? { downloading: true } : { wanted: true });
              setBusy(false);
            }}
          >
            <ArrowDownToLine className="size-5" strokeWidth={2.5} />
          </HoverAction>
        ) : null}
      </div>
      <div className="mt-3">
        <div className="truncate text-[15px] font-semibold">{b.title}</div>
        <div className="mt-0.5 truncate text-[13px] text-ink-400">{joinNames(b.authors, 1)}</div>
        <div className="mt-1 text-xs text-ink-400">
          <CatalogMeta b={book} />
        </div>
      </div>
    </Link>
  );
}

// A book in your library.
export function LibraryCard({ b, className = '' }) {
  const play = usePlayer((s) => s.play);
  const toggle = usePlayer((s) => s.toggle);
  const current = usePlayer((s) => s.book?.id === b.id);
  const playing = usePlayer((s) => s.playing && s.book?.id === b.id);
  const pos = b.progress?.position || 0;
  const pct = b.progress?.finished ? 100 : b.duration ? Math.min(100, (pos / b.duration) * 100) : 0;
  const sub = b.progress?.finished ? 'Finished' : pos > 5 ? `${humanDuration(b.duration - pos)} left` : humanDuration(b.duration);
  return (
    <Link to={`/library/${b.id}`} className={`group block min-w-0 rounded-md p-3 transition-colors duration-200 hover:bg-ink-800 ${className}`}>
      <div className="relative">
        <Cover src={b.cover} title={b.title} author={b.authors?.[0]} />
        <HoverAction label={playing ? 'Pause' : 'Play'} always={current} onClick={() => (current ? toggle() : play(b))}>
          {playing ? <Pause className="size-5 fill-current" strokeWidth={0} /> : <Play className="ml-0.5 size-5 fill-current" strokeWidth={0} />}
        </HoverAction>
      </div>
      <div className="mt-3">
        <div className={`truncate text-[15px] font-semibold ${current ? 'text-accent-400' : ''}`}>{b.title}</div>
        <div className="mt-0.5 truncate text-[13px] text-ink-400">{joinNames(b.authors, 1) || 'Unknown author'}</div>
        {pct > 0 ? (
          <div className="mt-2 flex items-center gap-2">
            <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/15">
              <div className={`h-full rounded-full ${b.progress?.finished ? 'bg-ink-400' : 'bg-accent-400'}`} style={{ width: `${pct}%` }} />
            </div>
            <span className="tabular shrink-0 text-[11px] text-ink-400">{sub}</span>
          </div>
        ) : (
          <div className="mt-1 text-xs text-ink-400">{sub}</div>
        )}
      </div>
    </Link>
  );
}

// Compact tile for the top of Home (Spotify "quick access" grid).
export function QuickTile({ b }) {
  const play = usePlayer((s) => s.play);
  const toggle = usePlayer((s) => s.toggle);
  const current = usePlayer((s) => s.book?.id === b.id);
  const playing = usePlayer((s) => s.playing && s.book?.id === b.id);
  const pct = b.duration && b.progress ? (b.progress.position / b.duration) * 100 : 0;
  return (
    <Link to={`/library/${b.id}`} className="group relative flex h-16 items-center gap-3 overflow-hidden rounded-md bg-white/[0.08] pr-3 transition-colors hover:bg-white/[0.16]">
      <Cover src={b.cover} title={b.title} className="h-16 w-16" rounded="rounded-l-md" shadow={false} />
      <div className="min-w-0 flex-1">
        <div className={`line-clamp-2 text-sm leading-snug font-bold ${current ? 'text-accent-400' : ''}`}>{b.title}</div>
      </div>
      <button
        onClick={(e) => {
          e.preventDefault();
          current ? toggle() : play(b);
        }}
        className={`grid size-9 shrink-0 place-items-center rounded-full bg-accent-400 text-black shadow-lg transition hover:scale-105 ${playing ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
        aria-label={playing ? 'Pause' : 'Play'}
      >
        {playing ? <Pause className="size-4 fill-current" strokeWidth={0} /> : <Play className="ml-0.5 size-4 fill-current" strokeWidth={0} />}
      </button>
      {pct > 0 && (
        <div className="absolute bottom-0 left-16 right-0 h-[3px] bg-white/10">
          <div className="h-full bg-accent-400" style={{ width: `${pct}%` }} />
        </div>
      )}
    </Link>
  );
}

export function Shelf({ title, subtitle, to, children }) {
  const ref = useRef(null);
  const scroll = (d) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <section className="group/shelf">
      <div className="mb-1 flex items-end justify-between gap-4 px-3">
        <div className="min-w-0">
          {subtitle && <div className="text-[13px] text-ink-400">{subtitle}</div>}
          {to ? (
            <Link to={to} className="block truncate text-2xl font-bold tracking-[-0.02em] hover:underline">
              {title}
            </Link>
          ) : (
            <h2 className="truncate text-2xl font-bold tracking-[-0.02em]">{title}</h2>
          )}
        </div>
        {to && (
          <Link to={to} className="shrink-0 pb-1 text-sm font-bold text-ink-400 hover:text-ink-100 hover:underline">
            Show all
          </Link>
        )}
      </div>
      <div className="relative">
        <div ref={ref} className="no-scrollbar flex snap-x overflow-x-auto scroll-px-0">
          {children}
        </div>
        <button onClick={() => scroll(-1)} className="absolute top-[38%] -left-1 hidden size-9 -translate-y-1/2 place-items-center rounded-full bg-ink-700 text-ink-100 opacity-0 shadow-xl transition group-hover/shelf:opacity-100 hover:bg-ink-600 md:grid" aria-label="Scroll left">
          <ChevronLeft className="size-5" />
        </button>
        <button onClick={() => scroll(1)} className="absolute top-[38%] -right-1 hidden size-9 -translate-y-1/2 place-items-center rounded-full bg-ink-700 text-ink-100 opacity-0 shadow-xl transition group-hover/shelf:opacity-100 hover:bg-ink-600 md:grid" aria-label="Scroll right">
          <ChevronRight className="size-5" />
        </button>
      </div>
    </section>
  );
}

export const shelfItem = 'w-[44vw] max-w-[200px] shrink-0 snap-start sm:w-[188px]';
export const gridCls = 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 min-[1900px]:grid-cols-7';

export function ShelfSkeleton() {
  return (
    <div className="px-3">
      <div className="skeleton mb-4 h-7 w-56 rounded" />
      <div className="flex gap-6 overflow-hidden">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="w-[164px] shrink-0">
            <div className="skeleton aspect-square rounded-md" />
            <div className="skeleton mt-3 h-4 w-4/5 rounded" />
            <div className="skeleton mt-2 h-3 w-1/2 rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}
