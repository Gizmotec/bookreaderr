import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { Home, Search, Library, ArrowDownToLine, Settings, LogOut, ChevronLeft, ChevronRight, X, Volume2, Plus } from 'lucide-react';
import Logo, { LogoMark } from './Logo';
import Cover from './Cover';
import { PlayerBar, MiniPlayer, NowPlayingPanel, FullPlayer } from './Player';
import { Chips, IconButton } from './ui';
import { Avatar } from './People';
import { useAuth, useUser } from '../store/auth';
import { usePlayer } from '../store/player';
import { useLibrary, isListening, isFinished } from '../store/library';
import { api } from '../api';
import { humanDuration } from '../lib/format';

export const useSystem = create((set) => ({
  sys: null,
  refresh: async () => {
    try {
      set({ sys: await api.get('/api/system') });
    } catch {}
  },
}));

const NAV = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/search', label: 'Search', icon: Search },
  { to: '/activity', label: 'Downloads', icon: ArrowDownToLine },
  { to: '/settings', label: 'Settings', icon: Settings },
];

function NavPanel() {
  const sys = useSystem((s) => s.sys);
  return (
    <div className="rounded-lg bg-ink-900 px-3 pt-4 pb-2">
      <Link to="/" className="mb-3 block px-3">
        <Logo />
      </Link>
      <nav>
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex h-10 items-center gap-4 rounded-md px-3 text-[15px] font-bold transition ${isActive ? 'text-ink-100' : 'text-ink-400 hover:text-ink-100'}`}>
            {({ isActive }) => (
              <>
                <Icon className="size-[22px]" strokeWidth={isActive ? 2.4 : 1.9} />
                <span className="flex-1">{label}</span>
                {to === '/activity' && sys?.activeDownloads > 0 && <span className="tabular grid h-5 min-w-5 place-items-center rounded-full bg-accent-400 px-1.5 text-[11px] font-bold text-black">{sys.activeDownloads}</span>}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function LibraryPanel() {
  const all = useLibrary((s) => s.books);
  const books = useMemo(() => (all ? all.filter((b) => b.mine) : null), [all]);
  const nowId = usePlayer((s) => s.book?.id);
  const playing = usePlayer((s) => s.playing);
  const [filter, setFilter] = useState('all');
  const loc = useLocation();

  const list = useMemo(() => {
    let l = books || [];
    if (filter === 'listening') l = l.filter(isListening);
    if (filter === 'finished') l = l.filter(isFinished);
    // Most recently touched first, like Spotify's "Recents".
    return [...l].sort((a, b) => (b.progress?.updatedAt || b.addedAt || 0) - (a.progress?.updatedAt || a.addedAt || 0));
  }, [books, filter]);

  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-lg bg-ink-900">
      <div className="flex items-center justify-between px-4 pt-3 pb-2">
        <NavLink to="/library" className={({ isActive }) => `flex h-10 items-center gap-3 px-2 text-[15px] font-bold transition ${isActive ? 'text-ink-100' : 'text-ink-400 hover:text-ink-100'}`}>
          <Library className="size-[22px]" strokeWidth={1.9} />
          Your Library
        </NavLink>
        <Link to="/search" title="Find a book" className="grid size-8 place-items-center rounded-full text-ink-400 transition hover:bg-ink-800 hover:text-ink-100">
          <Plus className="size-5" />
        </Link>
      </div>
      <Chips
        className="px-4 pb-2"
        value={filter}
        onChange={(v) => setFilter(filter === v ? 'all' : v)}
        options={[
          { value: 'listening', label: 'Listening' },
          { value: 'finished', label: 'Finished' },
        ]}
      />
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {books && books.length === 0 && (
          <div className="m-2 rounded-lg bg-ink-800 p-4">
            <div className="text-[15px] font-bold">Start your library</div>
            <p className="mt-1 text-[13px] text-ink-300">Find a book you like and press “Get it”. It shows up here when it is ready.</p>
            <Link to="/" className="mt-4 inline-flex h-8 items-center rounded-full bg-ink-100 px-4 text-[13px] font-bold text-black transition hover:scale-[1.03]">
              Browse books
            </Link>
          </div>
        )}
        {list.map((b) => {
          const current = nowId === b.id;
          const active = loc.pathname === `/library/${b.id}`;
          const left = b.progress && !b.progress.finished ? b.duration - b.progress.position : null;
          return (
            <Link key={b.id} to={`/library/${b.id}`} className={`group flex items-center gap-3 rounded-md p-2 transition ${active ? 'bg-ink-800' : 'hover:bg-ink-800/70'}`}>
              <Cover src={b.cover} title={b.title} className="size-12" rounded="rounded" shadow={false} />
              <div className="min-w-0 flex-1">
                <div className={`truncate text-[15px] ${current ? 'font-semibold text-accent-400' : 'text-ink-100'}`}>{b.title}</div>
                <div className="truncate text-[13px] text-ink-400">
                  {b.progress?.finished ? 'Finished' : left != null && b.progress.position > 5 ? `${humanDuration(left)} left` : 'Audiobook'}
                  {b.authors?.[0] ? ` · ${b.authors[0]}` : ''}
                </div>
              </div>
              {current && playing && <Volume2 className="size-4 shrink-0 text-accent-400" />}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function UserMenu() {
  const user = useUser();
  const logout = useAuth((s) => s.logout);
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);
  if (!user) return null;
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen(!open)} className="grid size-12 place-items-center rounded-full bg-black/60 transition hover:scale-105 hover:bg-black" aria-label="Account menu" title={user.username}>
        <Avatar name={user.username} className="size-8 text-[13px]" />
      </button>
      {open && (
        <div className="fade-in absolute top-full right-0 z-50 mt-2 w-60 overflow-hidden rounded-md bg-ink-800 p-1 shadow-[0_16px_40px_rgba(0,0,0,0.6)]">
          <div className="px-3 pt-2.5 pb-3">
            <div className="truncate text-sm font-bold">{user.username}</div>
            <div className="text-xs text-ink-400">{user.role === 'admin' ? 'Admin' : 'Member'}</div>
          </div>
          <div className="border-t border-white/[0.06] pt-1">
            <Link to="/settings" onClick={() => setOpen(false)} className="flex h-10 items-center gap-3 rounded-sm px-3 text-sm font-medium text-ink-200 hover:bg-white/[0.08]">
              <Settings className="size-4" /> {user.role === 'admin' ? 'Settings & people' : 'Account'}
            </Link>
            <button onClick={logout} className="flex h-10 w-full items-center gap-3 rounded-sm px-3 text-sm font-medium text-ink-200 hover:bg-white/[0.08]">
              <LogOut className="size-4" /> Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function TopBar({ scrolled }) {
  const nav = useNavigate();
  const loc = useLocation();
  const [params] = useSearchParams();
  const onSearch = loc.pathname === '/search';
  const [q, setQ] = useState(onSearch ? params.get('q') || '' : '');
  const input = useRef(null);
  const sys = useSystem((s) => s.sys);
  const isAdmin = useUser()?.role === 'admin';

  useEffect(() => {
    if (!onSearch) setQ('');
    else input.current?.focus();
  }, [onSearch]);

  useEffect(() => {
    const k = (e) => {
      if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  const change = (v) => {
    setQ(v);
    nav(`/search${v ? `?q=${encodeURIComponent(v)}` : ''}`, { replace: onSearch });
  };

  return (
    <div className={`sticky top-0 z-20 hidden h-16 items-center gap-3 px-6 transition-colors duration-200 md:flex ${scrolled ? 'bg-ink-850/95 backdrop-blur' : 'bg-transparent'}`}>
      <div className="flex gap-2">
        <button onClick={() => nav(-1)} className="grid size-8 place-items-center rounded-full bg-black/60 text-ink-100 transition hover:bg-black" aria-label="Back">
          <ChevronLeft className="size-5" />
        </button>
        <button onClick={() => nav(1)} className="grid size-8 place-items-center rounded-full bg-black/60 text-ink-100 transition hover:bg-black" aria-label="Forward">
          <ChevronRight className="size-5" />
        </button>
      </div>
      <div className="group relative w-full max-w-[420px]">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-ink-400 group-focus-within:text-ink-100" />
        <input
          ref={input}
          value={q}
          onChange={(e) => change(e.target.value)}
          onFocus={() => !onSearch && nav('/search')}
          placeholder="What do you want to listen to?"
          className="h-12 w-full rounded-full border-2 border-transparent bg-ink-800 pr-10 pl-11 text-[15px] text-ink-100 outline-none transition placeholder:text-ink-400 hover:border-ink-700 hover:bg-ink-700 focus:border-ink-100"
        />
        {q ? (
          <button onClick={() => change('')} className="absolute top-1/2 right-3 -translate-y-1/2 text-ink-400 hover:text-ink-100" aria-label="Clear search">
            <X className="size-5" />
          </button>
        ) : (
          <kbd className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 rounded border border-ink-600 px-1.5 text-[11px] text-ink-500">/</kbd>
        )}
      </div>
      <div className="ml-auto flex items-center gap-2">
        {sys?.activeDownloads > 0 && (
          <Link to="/activity" className="flex h-8 items-center gap-2 whitespace-nowrap rounded-full bg-ink-100 px-3.5 text-[13px] font-bold text-black transition hover:scale-[1.03]">
            <ArrowDownToLine className="size-4" /> {sys.activeDownloads} downloading
          </Link>
        )}
        {isAdmin && sys && !sys.prowlarr && (
          <Link to="/settings" className="flex h-8 items-center rounded-full border border-ink-500 whitespace-nowrap px-3.5 text-[13px] font-bold text-ink-100 transition hover:scale-[1.03] hover:border-ink-100">
            Connect Prowlarr
          </Link>
        )}
        <UserMenu />
      </div>
    </div>
  );
}

function MobileTop() {
  const user = useUser();
  return (
    <div className="flex h-14 items-center justify-between px-4 md:hidden">
      <Link to="/">
        <LogoMark className="size-8" />
      </Link>
      <div className="flex gap-1">
        <Link to="/settings" aria-label="Account and settings" className="grid size-11 place-items-center rounded-full">
          {user ? <Avatar name={user.username} className="size-8 text-[13px]" /> : <Settings className="size-5 text-ink-400" />}
        </Link>
      </div>
    </div>
  );
}

function MobileNav() {
  const sys = useSystem((s) => s.sys);
  const items = [NAV[0], NAV[1], { to: '/library', label: 'Library', icon: Library }, NAV[2]];
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-black via-black/95 to-black/80 md:hidden">
      <div className="grid h-16 grid-cols-4">
        {items.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${isActive ? 'text-ink-100' : 'text-ink-400'}`}>
            {({ isActive }) => (
              <>
                <Icon className="size-6" strokeWidth={isActive ? 2.4 : 1.8} />
                {label}
                {to === '/activity' && sys?.activeDownloads > 0 && <span className="absolute top-2.5 right-[calc(50%-16px)] size-2 rounded-full bg-accent-400" />}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

export default function Layout() {
  const hasBook = usePlayer((s) => !!s.book);
  const refresh = useSystem((s) => s.refresh);
  const sys = useSystem((s) => s.sys);
  const loadLib = useLibrary((s) => s.load);
  const main = useRef(null);
  const loc = useLocation();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [refresh]);

  // Reload the library list when the server rescans or a book changes.
  useEffect(() => {
    loadLib();
  }, [sys?.library?.lastScan, sys?.library?.count, loadLib, loc.pathname]);

  useEffect(() => {
    main.current?.scrollTo({ top: 0 });
    setScrolled(false);
  }, [loc.pathname]);

  // Global keys: Space play/pause, arrows skip.
  useEffect(() => {
    const k = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || !usePlayer.getState().book) return;
      if (e.key === ' ' && document.activeElement?.tagName !== 'BUTTON') {
        e.preventDefault();
        usePlayer.getState().toggle();
      }
      if (e.key === 'ArrowLeft' && document.activeElement?.getAttribute('role') !== 'slider') usePlayer.getState().skip(-15);
      if (e.key === 'ArrowRight' && document.activeElement?.getAttribute('role') !== 'slider') usePlayer.getState().skip(30);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  return (
    <div className="flex h-full flex-col bg-ink-950">
      <div className="flex min-h-0 flex-1 gap-2 md:p-2 md:pb-0">
        <aside className="hidden w-[300px] shrink-0 flex-col gap-2 md:flex">
          <NavPanel />
          <LibraryPanel />
        </aside>
        <main ref={main} onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 8)} className={`@container relative min-w-0 flex-1 overflow-y-auto bg-ink-950 md:rounded-lg md:bg-ink-900 ${hasBook ? 'pb-36 md:pb-0' : 'pb-20 md:pb-0'}`}>
          <TopBar scrolled={scrolled} />
          <MobileTop />
          <Outlet />
        </main>
        <NowPlayingPanel />
      </div>
      <PlayerBar />
      <MiniPlayer />
      <MobileNav />
      <FullPlayer />
    </div>
  );
}
