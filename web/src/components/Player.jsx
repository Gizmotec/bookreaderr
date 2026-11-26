import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Pause, Play, SkipBack, SkipForward, Moon, ListMusic, Bookmark, Volume2, Volume1, VolumeX,
  Maximize2, ChevronDown, PanelRight, X, LoaderCircle, Check, Minus, Plus,
} from 'lucide-react';
import Cover from './Cover';
import { IconButton, Eq, toast } from './ui';
import { usePlayer, chapterAt } from '../store/player';
import { clock, humanDuration } from '../lib/format';
import { api } from '../api';

const SPEEDS = [0.75, 1, 1.1, 1.2, 1.3, 1.5, 1.75, 2, 2.5, 3];
const SLEEP = [5, 10, 15, 30, 45, 60, 90];

// ---------- building blocks ----------

// Seek bar with hover preview and drag. Times are relative to `start`.
export function Scrubber({ value, max, onSeek, format = clock, size = 'sm', className = '' }) {
  const ref = useRef(null);
  const [hover, setHover] = useState(null);
  const [drag, setDrag] = useState(null);
  const shown = drag ?? value;
  const pct = max ? Math.min(100, Math.max(0, (shown / max) * 100)) : 0;
  const at = (e) => {
    const r = ref.current.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * max;
  };
  return (
    <div
      ref={ref}
      className={`group relative flex cursor-pointer touch-none items-center ${size === 'lg' ? 'h-5' : 'h-4'} ${className}`}
      onPointerMove={(e) => {
        const t = at(e);
        setHover({ t, x: (t / max) * 100 });
        if (drag != null) setDrag(t);
      }}
      onPointerLeave={() => setHover(null)}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag(at(e));
      }}
      onPointerUp={(e) => {
        if (drag != null) onSeek(at(e));
        setDrag(null);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') onSeek(Math.max(0, value - 15));
        if (e.key === 'ArrowRight') onSeek(Math.min(max, value + 30));
      }}
      role="slider"
      tabIndex={0}
      aria-valuemin={0}
      aria-valuemax={Math.round(max)}
      aria-valuenow={Math.round(value)}
      aria-label="Seek"
    >
      <div className={`relative w-full overflow-hidden rounded-full bg-white/[0.22] ${size === 'lg' ? 'h-[5px]' : 'h-1'}`}>
        <div className={`absolute inset-y-0 left-0 rounded-full ${drag != null || hover ? 'bg-accent-400' : 'bg-ink-100'}`} style={{ width: `${pct}%` }} />
      </div>
      <div
        className={`pointer-events-none absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink-100 shadow-md transition-opacity ${drag != null || hover ? 'opacity-100' : 'opacity-0'}`}
        style={{ left: `${pct}%` }}
      />
      {hover && (
        <div className="tabular pointer-events-none absolute bottom-full mb-2 -translate-x-1/2 rounded bg-ink-100 px-1.5 py-0.5 text-[11px] font-semibold text-black" style={{ left: `${hover.x}%` }}>
          {format(drag ?? hover.t)}
        </div>
      )}
    </div>
  );
}

function Popover({ open, onClose, children, align = 'center' }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const h = (e) => ref.current && !ref.current.contains(e.target) && onClose();
    const k = (e) => e.key === 'Escape' && onClose();
    setTimeout(() => document.addEventListener('pointerdown', h), 0);
    window.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('pointerdown', h);
      window.removeEventListener('keydown', k);
    };
  }, [open, onClose]);
  if (!open) return null;
  const pos = { center: 'left-1/2 -translate-x-1/2', left: 'left-0', right: 'right-0' }[align];
  return (
    <div ref={ref} className={`fade-in absolute bottom-full z-30 mb-3 rounded-lg bg-ink-800 p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.6)] ${pos}`}>
      {children}
    </div>
  );
}

export function PlayPause({ size = 'md', className = '' }) {
  const playing = usePlayer((s) => s.playing);
  const buffering = usePlayer((s) => s.buffering && s.playing);
  const toggle = usePlayer((s) => s.toggle);
  const box = { sm: 'size-9', md: 'size-8', lg: 'size-16', xl: 'size-[72px]' }[size];
  const icon = { sm: 'size-4', md: 'size-4', lg: 'size-7', xl: 'size-8' }[size];
  return (
    <button
      onClick={toggle}
      className={`grid shrink-0 place-items-center rounded-full bg-ink-100 text-black transition duration-150 hover:scale-[1.06] active:scale-95 ${box} ${className}`}
      aria-label={playing ? 'Pause' : 'Play'}
      title={playing ? 'Pause (Space)' : 'Play (Space)'}
    >
      {buffering ? <LoaderCircle className={`${icon} animate-spin`} /> : playing ? <Pause className={`${icon} fill-current`} strokeWidth={0} /> : <Play className={`${icon} ml-[2px] fill-current`} strokeWidth={0} />}
    </button>
  );
}

// Circular "jump" button with the number of seconds inside, like Audible.
function Jump({ secs, big }) {
  const skip = usePlayer((s) => s.skip);
  const back = secs < 0;
  const d = big ? 36 : 22;
  return (
    <button
      onClick={() => skip(secs)}
      className="group relative grid shrink-0 place-items-center text-ink-400 transition hover:text-ink-100 active:scale-90"
      style={{ width: d + 8, height: d + 8 }}
      aria-label={`${back ? 'Back' : 'Forward'} ${Math.abs(secs)} seconds`}
      title={`${back ? 'Back' : 'Forward'} ${Math.abs(secs)}s (${back ? '←' : '→'})`}
    >
      <svg viewBox="0 0 24 24" width={d} height={d} fill="none" stroke="currentColor" strokeWidth={big ? 1.6 : 1.9} strokeLinecap="round" strokeLinejoin="round" style={{ transform: back ? 'none' : 'scaleX(-1)' }}>
        <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" />
        <path d="M3.5 3.5v4.5H8" />
      </svg>
      <span className={`tabular absolute font-bold ${big ? 'text-[11px]' : 'text-[8px]'}`} style={{ paddingTop: big ? 2 : 1 }}>
        {Math.abs(secs)}
      </span>
    </button>
  );
}

function SpeedControl({ big }) {
  const speed = usePlayer((s) => s.speed);
  const setSpeed = usePlayer((s) => s.setSpeed);
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className={`tabular rounded-full font-bold transition ${big ? 'h-9 min-w-14 px-3 text-sm' : 'h-7 min-w-11 px-2 text-xs'} ${speed !== 1 ? 'text-accent-400' : 'text-ink-400 hover:text-ink-100'}`}
        title="Playback speed"
      >
        {speed}×
      </button>
      <Popover open={open} onClose={() => setOpen(false)} align={big ? 'left' : 'center'}>
        <div className="w-[248px] p-2">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[13px] font-semibold text-ink-400">Speed</span>
            <div className="flex items-center gap-1">
              <button className="grid size-7 place-items-center rounded-full bg-ink-700 hover:bg-ink-600" onClick={() => setSpeed(Math.max(0.5, +(speed - 0.05).toFixed(2)))} aria-label="Slower">
                <Minus className="size-3.5" />
              </button>
              <span className="tabular w-12 text-center text-sm font-bold">{speed}×</span>
              <button className="grid size-7 place-items-center rounded-full bg-ink-700 hover:bg-ink-600" onClick={() => setSpeed(Math.min(3.5, +(speed + 0.05).toFixed(2)))} aria-label="Faster">
                <Plus className="size-3.5" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {SPEEDS.map((s) => (
              <button key={s} onClick={() => setSpeed(s)} className={`tabular h-8 rounded text-xs font-bold transition ${speed === s ? 'bg-ink-100 text-black' : 'text-ink-200 hover:bg-ink-700'}`}>
                {s}
              </button>
            ))}
          </div>
        </div>
      </Popover>
    </div>
  );
}

function SleepControl({ big }) {
  const sleep = usePlayer((s) => s.sleep);
  const setSleep = usePlayer((s) => s.setSleep);
  const [open, setOpen] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    if (sleep?.type !== 'time') return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [sleep]);
  const label = sleep?.type === 'time' ? clock(Math.max(0, (sleep.endsAt - Date.now()) / 1000)) : sleep?.type === 'chapter' ? 'Chapter' : null;
  const items = [{ label: 'Off', v: null }, ...SLEEP.map((m) => ({ label: `${m} min`, m })), { label: 'End of chapter', v: { type: 'chapter' } }];
  return (
    <div className="relative flex items-center">
      <IconButton label="Sleep timer" active={!!sleep} size={big ? 'lg' : 'sm'} onClick={() => setOpen(!open)}>
        <Moon className={big ? 'size-5' : 'size-4'} />
      </IconButton>
      {label && <span className={`tabular -ml-0.5 font-semibold text-accent-400 ${big ? 'text-sm' : 'text-[11px]'}`}>{label}</span>}
      <Popover open={open} onClose={() => setOpen(false)}>
        <div className="w-48">
          <div className="px-2.5 pt-1.5 pb-1 text-[13px] font-semibold text-ink-400">Sleep timer</div>
          {items.map((o) => {
            const on = (!sleep && !o.v && !o.m) || (sleep?.type === 'chapter' && o.v?.type === 'chapter');
            return (
              <button
                key={o.label}
                onClick={() => {
                  setSleep(o.m ? { type: 'time', endsAt: Date.now() + o.m * 60000 } : o.v);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded px-2.5 py-2 text-left text-sm hover:bg-ink-700 ${on ? 'text-accent-400' : 'text-ink-100'}`}
              >
                {o.label}
                {on && <Check className="size-4" />}
              </button>
            );
          })}
        </div>
      </Popover>
    </div>
  );
}

function VolumeControl() {
  const volume = usePlayer((s) => s.volume);
  const setVolume = usePlayer((s) => s.setVolume);
  const last = useRef(1);
  const Icon = volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  return (
    <div className="flex items-center gap-1">
      <IconButton
        label={volume === 0 ? 'Unmute' : 'Mute'}
        size="sm"
        onClick={() => {
          if (volume > 0) {
            last.current = volume;
            setVolume(0);
          } else setVolume(last.current || 1);
        }}
      >
        <Icon className="size-4" />
      </IconButton>
      <Scrubber value={volume} max={1} onSeek={setVolume} format={(v) => `${Math.round(v * 100)}%`} className="w-24" />
    </div>
  );
}

function useNow() {
  const book = usePlayer((s) => s.book);
  const position = usePlayer((s) => s.position);
  if (!book) return {};
  const { index, chapter } = chapterAt(book, position);
  const cStart = chapter?.start || 0;
  const cLen = Math.max(1, (chapter?.end || book.duration) - cStart);
  return { book, position, index, chapter, cStart, cLen, inCh: Math.max(0, position - cStart) };
}

async function addBookmark() {
  const { book, position } = usePlayer.getState();
  if (!book) return;
  const { chapter } = chapterAt(book, position);
  await api.post(`/api/library/${book.id}/bookmarks`, { position, note: chapter?.title || '' });
  toast.ok(`Bookmark saved at ${clock(position)}`);
}

// ---------- desktop player bar ----------
export function PlayerBar() {
  const { book, position, index, chapter, cStart, cLen, inCh } = useNow();
  const p = usePlayer();
  if (!book) return null;
  const bookPct = book.duration ? (position / book.duration) * 100 : 0;

  return (
    <footer className="hidden h-[84px] shrink-0 items-center gap-4 bg-ink-950 px-3 md:flex">
      {/* now playing */}
      <div className="flex w-[30%] min-w-[200px] items-center gap-3">
        <button onClick={() => p.setExpanded(true)} className="group relative" aria-label="Open full screen player">
          <Cover src={book.cover} title={book.title} className="size-14" rounded="rounded" shadow={false} />
          <span className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-black/70 opacity-0 transition group-hover:opacity-100">
            <Maximize2 className="size-3" />
          </span>
        </button>
        <div className="min-w-0">
          <Link to={`/library/${book.id}`} className="block truncate text-sm font-semibold hover:underline">
            {book.title}
          </Link>
          <div className="truncate text-xs text-ink-400">
            <span className="text-ink-300">{chapter?.title || '—'}</span>
            {book.chapters.length > 1 && <span> · {index + 1} of {book.chapters.length}</span>}
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <div className="h-[3px] w-20 overflow-hidden rounded-full bg-white/15">
              <div className="h-full rounded-full bg-accent-400" style={{ width: `${bookPct}%` }} />
            </div>
            <span className="tabular text-[11px] text-ink-500">{humanDuration((book.duration - position) / p.speed)} left</span>
          </div>
        </div>
        <IconButton label="Add bookmark" size="sm" className="ml-1" onClick={addBookmark}>
          <Bookmark className="size-4" />
        </IconButton>
      </div>

      {/* transport */}
      <div className="flex max-w-[722px] flex-1 flex-col items-center gap-1">
        <div className="flex items-center gap-3">
          <SpeedControl />
          <IconButton label="Previous chapter" size="sm" onClick={() => p.chapter(-1)}>
            <SkipBack className="size-4 fill-current" />
          </IconButton>
          <Jump secs={-15} />
          <PlayPause />
          <Jump secs={30} />
          <IconButton label="Next chapter" size="sm" onClick={() => p.chapter(1)} disabled={index >= book.chapters.length - 1}>
            <SkipForward className="size-4 fill-current" />
          </IconButton>
          <SleepControl />
        </div>
        <div className="flex w-full items-center gap-2 text-[11px] text-ink-400">
          <span className="tabular w-12 text-right">{clock(inCh)}</span>
          <Scrubber value={inCh} max={cLen} onSeek={(t) => p.seek(cStart + t)} className="flex-1" />
          <span className="tabular w-12">-{clock(cLen - inCh)}</span>
        </div>
      </div>

      {/* extras */}
      <div className="flex w-[30%] min-w-[200px] items-center justify-end gap-1">
        <IconButton label="Now playing view" size="sm" active={p.panel} onClick={() => p.setPanel(!p.panel)} className="max-xl:hidden">
          <PanelRight className="size-4" />
        </IconButton>
        <IconButton label="Chapters" size="sm" onClick={() => (window.innerWidth >= 1280 ? p.setPanel(true) : p.setExpanded(true))}>
          <ListMusic className="size-4" />
        </IconButton>
        <VolumeControl />
        <IconButton label="Full screen" size="sm" onClick={() => p.setExpanded(true)}>
          <Maximize2 className="size-4" />
        </IconButton>
      </div>
    </footer>
  );
}

// ---------- mobile mini player ----------
export function MiniPlayer() {
  const { book, position, chapter } = useNow();
  const setExpanded = usePlayer((s) => s.setExpanded);
  if (!book) return null;
  const bookPct = book.duration ? (position / book.duration) * 100 : 0;
  return (
    <div className="fixed inset-x-2 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-40 md:hidden">
      <div className="relative overflow-hidden rounded-lg bg-ink-700 shadow-[0_8px_30px_rgba(0,0,0,0.6)]">
        <div className="flex items-center gap-3 p-2 pr-3">
          <button onClick={() => setExpanded(true)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
            <Cover src={book.cover} title={book.title} className="size-10" rounded="rounded" shadow={false} />
            <div className="min-w-0">
              <div className="truncate text-[13px] font-semibold">{book.title}</div>
              <div className="truncate text-xs text-ink-400">{chapter?.title}</div>
            </div>
          </button>
          <Jump secs={-15} />
          <PlayPause size="sm" />
        </div>
        <div className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-white/15">
          <div className="h-full rounded-full bg-ink-100" style={{ width: `${bookPct}%` }} />
        </div>
      </div>
    </div>
  );
}

// ---------- chapter list (shared) ----------
function ChapterList({ compact }) {
  const { book, index } = useNow();
  const playing = usePlayer((s) => s.playing);
  const seek = usePlayer((s) => s.seek);
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'center' });
  }, [book?.id]);
  if (!book) return null;
  return (
    <div ref={ref}>
      {book.chapters.map((c, i) => {
        const active = i === index;
        return (
          <button
            key={i}
            data-active={active}
            onClick={() => seek(c.start + 0.01)}
            className={`group flex w-full items-center gap-3 rounded-md px-3 text-left transition hover:bg-white/[0.07] ${compact ? 'py-2' : 'py-2.5'}`}
          >
            <span className="tabular grid w-5 shrink-0 place-items-center text-[13px] text-ink-400">
              {active ? <Eq playing={playing} /> : <span className="group-hover:hidden">{i + 1}</span>}
              {!active && <Play className="hidden size-3.5 fill-current text-ink-100 group-hover:block" strokeWidth={0} />}
            </span>
            <span className={`min-w-0 flex-1 truncate text-sm ${active ? 'font-semibold text-accent-400' : i < index ? 'text-ink-400' : 'text-ink-100'}`}>{c.title}</span>
            <span className="tabular text-xs text-ink-400">{clock(c.end - c.start)}</span>
          </button>
        );
      })}
    </div>
  );
}

// ---------- desktop "Now playing" side panel ----------
export function NowPlayingPanel() {
  const { book, position, chapter } = useNow();
  const p = usePlayer();
  if (!book || !p.panel) return null;
  const pct = book.duration ? (position / book.duration) * 100 : 0;
  return (
    <aside className="hidden w-[340px] shrink-0 flex-col overflow-hidden rounded-lg bg-ink-900 xl:flex">
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <Link to={`/library/${book.id}`} className="truncate text-base font-bold hover:underline">
          {book.title}
        </Link>
        <IconButton label="Close panel" size="sm" onClick={() => p.setPanel(false)}>
          <X className="size-4" />
        </IconButton>
      </div>
      <div className="flex-1 overflow-y-auto px-4 pb-4">
        <button onClick={() => p.setExpanded(true)} className="block w-full" aria-label="Open full screen player">
          <Cover src={book.cover} title={book.title} author={book.authors?.[0]} className="w-full" rounded="rounded-lg" />
        </button>
        <div className="mt-4">
          <div className="truncate text-[22px] leading-tight font-bold tracking-[-0.02em]">{chapter?.title || book.title}</div>
          <div className="mt-1 truncate text-sm text-ink-400">{book.authors?.join(', ')}</div>
        </div>

        <div className="mt-5 rounded-lg bg-ink-800 p-4">
          <div className="flex items-baseline justify-between text-sm">
            <span className="font-bold">Your progress</span>
            <span className="tabular text-ink-400">{Math.round(pct)}%</span>
          </div>
          <div className="mt-3 h-1 overflow-hidden rounded-full bg-white/15">
            <div className="h-full rounded-full bg-accent-400" style={{ width: `${pct}%` }} />
          </div>
          <div className="tabular mt-2 flex justify-between text-xs text-ink-400">
            <span>{clock(position)}</span>
            <span>{humanDuration((book.duration - position) / p.speed)} left{p.speed !== 1 ? ` at ${p.speed}×` : ''}</span>
          </div>
        </div>

        <div className="mt-3 rounded-lg bg-ink-800 py-2">
          <div className="flex items-baseline justify-between px-4 pt-2 pb-2">
            <span className="text-sm font-bold">Chapters</span>
            <span className="text-xs text-ink-400">{book.chapters.length}</span>
          </div>
          <div className="px-1">
            <ChapterList compact />
          </div>
        </div>

        {book.narrators?.length > 0 && (
          <div className="mt-3 rounded-lg bg-ink-800 p-4">
            <div className="text-sm font-bold">Narrated by</div>
            <div className="mt-1 text-sm text-ink-400">{book.narrators.join(', ')}</div>
          </div>
        )}
      </div>
    </aside>
  );
}

// ---------- full screen player ----------
export function FullPlayer() {
  const { book, position, index, chapter, cStart, cLen, inCh } = useNow();
  const p = usePlayer();
  const [showChapters, setShowChapters] = useState(false);

  useEffect(() => {
    if (!p.expanded) return;
    const k = (e) => e.key === 'Escape' && p.setExpanded(false);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [p.expanded, p]);

  if (!book || !p.expanded) return null;
  const bookPct = book.duration ? (position / book.duration) * 100 : 0;

  return (
    <div className="sheet-up fixed inset-0 z-[60] flex flex-col bg-ink-950">
      <div className="flex items-center justify-between px-4 pt-[max(env(safe-area-inset-top),12px)] md:px-8 md:pt-6">
        <IconButton label="Close" size="lg" onClick={() => p.setExpanded(false)}>
          <ChevronDown className="size-6" />
        </IconButton>
        <div className="min-w-0 px-4 text-center">
          <div className="text-[11px] font-semibold text-ink-400">Playing from your library</div>
          <div className="truncate text-sm font-bold">{book.title}</div>
        </div>
        <IconButton label="Chapters" size="lg" active={showChapters} onClick={() => setShowChapters(!showChapters)} className="lg:invisible">
          <ListMusic className="size-5" />
        </IconButton>
      </div>

      <div className="mx-auto flex min-h-0 w-full max-w-[1180px] flex-1 gap-16 px-6 pb-[max(env(safe-area-inset-bottom),24px)] md:px-10">
        <div className={`flex min-h-0 flex-1 flex-col justify-center ${showChapters ? 'max-lg:hidden' : ''}`}>
          <div className="flex justify-center">
            <Cover src={book.cover} title={book.title} author={book.authors?.[0]} className="w-full max-w-[min(440px,44vh)]" rounded="rounded-lg" />
          </div>

          <div className="mx-auto mt-8 w-full max-w-[540px]">
            <div className="flex items-center gap-4">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[26px] leading-tight font-bold tracking-[-0.02em]">{chapter?.title || book.title}</div>
                <Link to={`/library/${book.id}`} onClick={() => p.setExpanded(false)} className="mt-0.5 block truncate text-[15px] text-ink-400 hover:text-ink-100 hover:underline">
                  {book.authors?.join(', ')}
                </Link>
              </div>
              <IconButton label="Add bookmark" size="lg" onClick={addBookmark}>
                <Bookmark className="size-5" />
              </IconButton>
            </div>

            <div className="mt-6">
              <Scrubber value={inCh} max={cLen} onSeek={(t) => p.seek(cStart + t)} size="lg" />
              <div className="tabular mt-1.5 flex justify-between text-xs text-ink-400">
                <span>{clock(inCh)}</span>
                <span>-{clock(cLen - inCh)}</span>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between">
              <IconButton label="Previous chapter" size="lg" onClick={() => p.chapter(-1)}>
                <SkipBack className="size-6 fill-current" />
              </IconButton>
              <Jump secs={-15} big />
              <PlayPause size="xl" />
              <Jump secs={30} big />
              <IconButton label="Next chapter" size="lg" onClick={() => p.chapter(1)} disabled={index >= book.chapters.length - 1}>
                <SkipForward className="size-6 fill-current" />
              </IconButton>
            </div>

            <div className="mt-7 flex items-center justify-between">
              <SpeedControl big />
              <SleepControl big />
              <div className="hidden md:block">
                <VolumeControl />
              </div>
              <span className="tabular text-xs text-ink-400">
                {Math.round(bookPct)}% · {humanDuration((book.duration - position) / p.speed)} left
              </span>
            </div>
          </div>
        </div>

        <div className={`min-h-0 w-full flex-col py-6 lg:flex lg:w-[380px] ${showChapters ? 'flex' : 'hidden'}`}>
          <div className="mb-2 flex items-baseline justify-between px-3">
            <h3 className="text-lg font-bold">Chapters</h3>
            <span className="text-xs text-ink-400">
              {index + 1} of {book.chapters.length}
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-lg bg-ink-900 p-1.5">
            <ChapterList />
          </div>
        </div>
      </div>
    </div>
  );
}
