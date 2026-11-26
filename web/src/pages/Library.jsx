import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, Library as LibIcon, Search, LayoutGrid, List, Play, Pause, Clock3 } from 'lucide-react';
import { api } from '../api';
import { LibraryCard, gridCls } from '../components/BookCard';
import Cover from '../components/Cover';
import { Button, Chips, Empty, IconButton, Eq, toast } from '../components/ui';
import { useIsAdmin } from '../store/auth';
import { useLibrary, isListening, isFinished, isNew } from '../store/library';
import { usePlayer } from '../store/player';
import { humanDuration, ago, joinNames } from '../lib/format';

const lsGet = (k, d) => {
  try {
    return localStorage.getItem(k) || d;
  } catch {
    return d;
  }
};

function Row({ b, n }) {
  const play = usePlayer((s) => s.play);
  const toggle = usePlayer((s) => s.toggle);
  const current = usePlayer((s) => s.book?.id === b.id);
  const playing = usePlayer((s) => s.playing && s.book?.id === b.id);
  const pos = b.progress?.position || 0;
  const pct = b.progress?.finished ? 100 : b.duration ? (pos / b.duration) * 100 : 0;
  return (
    <Link to={`/library/${b.id}`} className="group grid grid-cols-[32px_1fr_auto] items-center gap-4 rounded-md px-4 py-2 transition hover:bg-white/[0.07] md:grid-cols-[32px_minmax(0,1.4fr)_minmax(0,1fr)_120px_64px]">
      <button
        onClick={(e) => {
          e.preventDefault();
          current ? toggle() : play(b);
        }}
        className="tabular grid justify-items-end text-[15px] text-ink-400"
        aria-label={playing ? 'Pause' : 'Play'}
      >
        {playing ? <Eq className="h-3.5 group-hover:hidden" /> : <span className="group-hover:hidden">{n}</span>}
        {playing ? <Pause className="hidden size-4 fill-current text-ink-100 group-hover:block" strokeWidth={0} /> : <Play className="hidden size-4 fill-current text-ink-100 group-hover:block" strokeWidth={0} />}
      </button>
      <div className="flex min-w-0 items-center gap-3">
        <Cover src={b.cover} title={b.title} className="size-10" rounded="rounded" shadow={false} />
        <div className="min-w-0">
          <div className={`truncate text-[15px] ${current ? 'font-semibold text-accent-400' : ''}`}>{b.title}</div>
          <div className="truncate text-[13px] text-ink-400">{joinNames(b.authors, 2) || 'Unknown author'}</div>
        </div>
      </div>
      <div className="hidden min-w-0 items-center gap-3 md:flex">
        {pct > 0 ? (
          <>
            <div className="h-1 w-24 shrink-0 overflow-hidden rounded-full bg-white/15">
              <div className={`h-full rounded-full ${b.progress?.finished ? 'bg-ink-400' : 'bg-accent-400'}`} style={{ width: `${pct}%` }} />
            </div>
            <span className="truncate text-[13px] text-ink-400">{b.progress?.finished ? 'Finished' : `${humanDuration(b.duration - pos)} left`}</span>
          </>
        ) : (
          <span className="text-[13px] text-ink-500">Not started</span>
        )}
      </div>
      <span className="hidden text-[13px] text-ink-400 md:block">{ago(b.addedAt)}</span>
      <span className="tabular text-right text-[13px] text-ink-400">{humanDuration(b.duration)}</span>
    </Link>
  );
}

export default function Library() {
  const books = useLibrary((s) => s.books);
  const load = useLibrary((s) => s.load);
  const isAdmin = useIsAdmin();
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('recent');
  const [view, setView] = useState(lsGet('bookreaderr.view', 'grid'));
  const [q, setQ] = useState('');
  const [scanning, setScanning] = useState(false);

  const setV = (v) => {
    setView(v);
    try {
      localStorage.setItem('bookreaderr.view', v);
    } catch {}
  };

  const scan = async () => {
    setScanning(true);
    try {
      const r = await api.post('/api/library/scan');
      await load(true);
      toast.ok(`Library scanned · ${r.count} books`);
    } finally {
      setScanning(false);
    }
  };

  const all = useMemo(() => (books || []).filter((b) => b.mine), [books]);
  const others = useMemo(() => (books || []).filter((b) => !b.mine), [books]);
  const counts = { all: all.length, listening: all.filter(isListening).length, new: all.filter(isNew).length, finished: all.filter(isFinished).length, server: others.length };
  const shown = useMemo(() => {
    let list = filter === 'server' ? others : all;
    if (filter === 'listening') list = list.filter(isListening);
    if (filter === 'new') list = list.filter(isNew);
    if (filter === 'finished') list = list.filter(isFinished);
    const t = q.trim().toLowerCase();
    if (t) list = list.filter((b) => [b.title, ...(b.authors || []), ...(b.narrators || [])].join(' ').toLowerCase().includes(t));
    const by = {
      recent: (a, b) => (b.progress?.updatedAt || b.addedAt || 0) - (a.progress?.updatedAt || a.addedAt || 0),
      added: (a, b) => b.addedAt - a.addedAt,
      title: (a, b) => a.title.localeCompare(b.title),
      author: (a, b) => (a.authors?.[0] || '').localeCompare(b.authors?.[0] || ''),
    }[sort];
    return [...list].sort(by);
  }, [all, others, filter, q, sort]);

  return (
    <div className="px-3 pt-2 pb-12 md:px-5">
      <div className="flex flex-wrap items-end justify-between gap-4 px-3">
        <div>
          <h1 className="text-[32px] leading-tight font-bold tracking-[-0.03em]">Your Library</h1>
          <p className="mt-1 text-sm text-ink-400">
            {all.length} audiobooks · {humanDuration(all.reduce((a, b) => a + (b.duration || 0), 0))} of listening
          </p>
        </div>
        {isAdmin && (
          <Button variant="outline" size="sm" onClick={scan} loading={scanning}>
            {!scanning && <RefreshCw className="size-3.5" />} Scan folder
          </Button>
        )}
      </div>

      {books && all.length === 0 && others.length === 0 ? (
        <Empty
          icon={LibIcon}
          title="Your library is empty"
          action={
            <Link to="/">
              <Button variant="light">Browse books</Button>
            </Link>
          }
        >
          Get a book from Home, or put audiobook folders in your library folder and press Scan folder.
        </Empty>
      ) : (
        <>
          <div className="mt-6 flex flex-wrap items-center gap-3 px-3">
            <Chips
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: 'All', count: counts.all },
                { value: 'listening', label: 'Listening', count: counts.listening },
                { value: 'new', label: 'Not started', count: counts.new },
                { value: 'finished', label: 'Finished', count: counts.finished },
                ...(others.length ? [{ value: 'server', label: 'More on this server', count: counts.server }] : []),
              ]}
            />
            <div className="ml-auto flex items-center gap-1">
              <div className="group relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search in Your Library" className="h-8 w-9 rounded-md bg-transparent pr-2 pl-8 text-[13px] text-ink-100 outline-none transition-all placeholder:text-transparent focus:w-56 focus:bg-ink-800 focus:placeholder:text-ink-500" />
              </div>
              <select value={sort} onChange={(e) => setSort(e.target.value)} className="h-8 cursor-pointer rounded-md bg-transparent px-2 text-[13px] font-medium text-ink-400 outline-none hover:text-ink-100">
                <option value="recent">Recents</option>
                <option value="added">Recently added</option>
                <option value="title">Title</option>
                <option value="author">Author</option>
              </select>
              <IconButton label="Grid view" size="sm" active={view === 'grid'} onClick={() => setV('grid')}>
                <LayoutGrid className="size-4" />
              </IconButton>
              <IconButton label="List view" size="sm" active={view === 'list'} onClick={() => setV('list')}>
                <List className="size-4" />
              </IconButton>
            </div>
          </div>

          <div className="mt-4">
            {view === 'grid' ? (
              <div className={gridCls}>
                {shown.map((b) => (
                  <LibraryCard key={b.id} b={b} className="fade-in" />
                ))}
              </div>
            ) : (
              <div className="px-0">
                <div className="mb-2 grid grid-cols-[32px_1fr_auto] gap-4 border-b border-white/[0.08] px-7 pb-2 text-[13px] text-ink-400 md:grid-cols-[32px_minmax(0,1.4fr)_minmax(0,1fr)_120px_64px]">
                  <span className="text-right">#</span>
                  <span>Title</span>
                  <span className="hidden md:block">Progress</span>
                  <span className="hidden md:block">Added</span>
                  <Clock3 className="ml-auto size-4" />
                </div>
                <div className="px-3">
                  {shown.map((b, i) => (
                    <Row key={b.id} b={b} n={i + 1} />
                  ))}
                </div>
              </div>
            )}
            {books && shown.length === 0 && <div className="py-16 text-center text-sm text-ink-400">Nothing matches.</div>}
          </div>
        </>
      )}
    </div>
  );
}
