import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowDownToLine, Star, Check, Play } from 'lucide-react';
import { cached, peekCache, api } from '../api';
import { CatalogCard, LibraryCard, QuickTile, Shelf, ShelfSkeleton, shelfItem } from '../components/BookCard';
import Cover from '../components/Cover';
import { Button, Chips, Empty } from '../components/ui';
import { CategoryGrid } from './Category';
import { useLibrary, isListening } from '../store/library';
import { usePlayer } from '../store/player';
import { getIt } from '../lib/actions';
import { joinNames, minutes, stripHtml } from '../lib/format';

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

// Rotating feature banner: the #1 book of each genre.
function Spotlight({ items }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  const play = usePlayer((s) => s.play);

  useEffect(() => {
    if (paused || items.length < 2) return;
    const t = setTimeout(() => setI((n) => (n + 1) % items.length), 7000);
    return () => clearTimeout(t);
  }, [i, paused, items.length]);

  const { b, label } = items[Math.min(i, items.length - 1)];
  return (
    <section className="@container px-3" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div className="relative overflow-hidden rounded-lg bg-ink-800">
        <div key={b.asin} className="fade-in flex flex-col gap-6 p-5 @2xl:flex-row @2xl:items-end @2xl:p-6">
          <Link to={`/book/${b.asin}`} className="w-40 shrink-0 @2xl:w-[200px]">
            <Cover src={b.cover} title={b.title} author={b.authors?.[0]} rounded="rounded-md" />
          </Link>
          <div className="min-w-0 flex-1 pb-1">
            <div className="text-[13px] font-semibold text-ink-300">{label}</div>
            <Link to={`/book/${b.asin}`} className="mt-1 line-clamp-2 block text-[clamp(26px,5.2cqw,52px)] leading-[1.02] font-extrabold tracking-[-0.035em] hover:underline">
              {b.title}
            </Link>
            <div className="mt-3 flex flex-wrap items-center gap-x-2 text-sm text-ink-300">
              <span className="font-semibold text-ink-100">{joinNames(b.authors, 2)}</span>
              {b.narrators?.length > 0 && <span>· Narrated by {joinNames(b.narrators, 1)}</span>}
              {b.runtimeMin ? <span>· {minutes(b.runtimeMin)}</span> : null}
              {b.rating ? (
                <span className="flex items-center gap-1">
                  · <Star className="size-3.5 fill-current" /> {b.rating.toFixed(1)}
                </span>
              ) : null}
            </div>
            {b.summary && <p className="mt-3 line-clamp-2 max-w-2xl text-sm text-ink-400">{stripHtml(b.summary)}</p>}
            <div className="mt-5 flex items-center gap-3">
              {b.inLibrary ? (
                <Button variant="primary" onClick={async () => play(await api.get(`/api/library/${b.inLibrary}`))}>
                  <Play className="size-4 fill-current" strokeWidth={0} /> Play
                </Button>
              ) : b.downloading ? (
                <Button variant="light" onClick={() => nav('/activity')}>
                  <ArrowDownToLine className="size-4" /> Downloading
                </Button>
              ) : (
                <Button
                  variant="primary"
                  loading={busy}
                  onClick={async () => {
                    setBusy(true);
                    await getIt(b);
                    setBusy(false);
                  }}
                >
                  {!busy && <ArrowDownToLine className="size-4" strokeWidth={2.5} />} Get it
                </Button>
              )}
              <Button variant="outline" onClick={() => nav(`/book/${b.asin}`)}>
                Details
              </Button>
              {b.inLibrary && (
                <span className="flex items-center gap-1 text-[13px] font-semibold text-accent-400">
                  <Check className="size-4" strokeWidth={3} /> In your library
                </span>
              )}
            </div>
          </div>
        </div>
        {items.length > 1 && (
          <div className="absolute top-5 right-5 flex gap-1.5 sm:top-6 sm:right-6">
            {items.map((x, n) => (
              <button key={x.b.asin + n} onClick={() => setI(n)} aria-label={`Show ${x.b.title}`} className="group grid h-4 place-items-center">
                <span className={`block h-1 rounded-full transition-all duration-300 ${n === i ? 'w-6 bg-ink-100' : 'w-1.5 bg-ink-500 group-hover:bg-ink-300'}`} />
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

// Spotify-style genre tiles: neutral tile, a cover tilted in the corner.
export function GenreTiles({ categories, shelves }) {
  const [remote, setRemote] = useState(peekCache('/api/discover/genre-art') || null);
  useEffect(() => {
    if (!remote) cached('/api/discover/genre-art', 6 * 3600 * 1000).then(setRemote).catch(() => {});
  }, [remote]);
  const art = useMemo(() => {
    if (remote && Object.keys(remote).length) return remote;
    const m = {};
    for (const s of shelves || []) if (s.categoryId) m[s.categoryId] = s.items[0]?.cover;
    return m;
  }, [shelves, remote]);
  return (
    <section className="px-3">
      <h2 className="mb-4 text-2xl font-bold tracking-[-0.02em]">Browse genres</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(220px,1fr))] sm:gap-4">
        {categories.map((c) => (
          <Link key={c.id} to={`/category/${c.id}?name=${encodeURIComponent(c.name)}`} className="group relative h-28 overflow-hidden rounded-lg bg-ink-800 p-4 transition-colors hover:bg-ink-700">
            <span className="relative z-10 line-clamp-3 block max-w-[68%] text-base leading-tight font-bold tracking-[-0.01em] text-balance [text-shadow:0_1px_8px_rgba(0,0,0,0.45)] sm:text-[17px]">{c.name}</span>
            {art[c.id] && (
              <img src={art[c.id]} alt="" loading="lazy" className="absolute -right-3 -bottom-2 size-[88px] rotate-[22deg] rounded shadow-[0_6px_16px_rgba(0,0,0,0.5)] transition duration-300 group-hover:rotate-[16deg]" />
            )}
          </Link>
        ))}
      </div>
    </section>
  );
}

export default function Home() {
  const books = useLibrary((s) => s.books);
  const [home, setHome] = useState(peekCache('/api/discover/home') || null);
  const [error, setError] = useState(null);
  const [genre, setGenre] = useState('all');
  const [forYou, setForYou] = useState(null);
  const libKey = (books || []).filter((b) => b.mine && b.asin).length;
  useEffect(() => {
    cached('/api/discover/for-you', 30 * 60 * 1000)
      .then((r) => setForYou(r.shelves))
      .catch(() => setForYou([]));
  }, [libKey]);

  useEffect(() => {
    cached('/api/discover/home', 30 * 60 * 1000)
      .then(setHome)
      .catch((e) => setError(e.message));
  }, []);

  const lib = (books || []).filter((b) => b.mine);
  const listening = lib.filter(isListening).sort((a, b) => b.progress.updatedAt - a.progress.updatedAt);
  const quick = [...listening, ...lib.filter((b) => !listening.includes(b)).sort((a, b) => b.addedAt - a.addedAt)].slice(0, 8);
  const recent = [...lib].sort((a, b) => b.addedAt - a.addedAt).slice(0, 20);
  const spotlight = (home?.shelves || [])
    .filter((s) => s.key !== 'new' && s.items[0])
    .slice(0, 6)
    .map((s) => ({ b: s.items.find((x) => x.summary) || s.items[0], label: `#1 in ${s.title}` }));
  const chipCats = (home?.shelves || []).filter((s) => s.categoryId);

  return (
    <div className="pb-12">
      <div className="px-3 pt-2 md:px-5">
        <h1 className="px-3 text-[28px] font-bold tracking-[-0.03em] md:hidden">{greeting()}</h1>
        <Chips
          className="mt-3 px-3 md:mt-0"
          value={genre}
          onChange={setGenre}
          options={[{ value: 'all', label: 'All' }, ...chipCats.map((s) => ({ value: s.categoryId, label: s.title }))]}
        />
      </div>

      {genre !== 'all' ? (
        <div className="mt-6 px-3 md:px-5">
          <CategoryGrid id={genre} />
        </div>
      ) : (
        <div className="mt-6 space-y-10 px-3 md:px-5">
          {quick.length > 0 && (
            <section className="px-3">
              <h2 className="mb-4 hidden text-[28px] font-bold tracking-[-0.03em] md:block">{greeting()}</h2>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-2">
                {quick.map((b) => (
                  <QuickTile key={b.id} b={b} />
                ))}
              </div>
            </section>
          )}

          {spotlight.length > 0 && <Spotlight items={spotlight} />}

          {listening.length > 0 && (
            <Shelf title="Continue listening" to="/library">
              {listening.map((b) => (
                <LibraryCard key={b.id} b={b} className={shelfItem} />
              ))}
            </Shelf>
          )}

          {recent.length > 0 && (
            <Shelf title="Recently added" to="/library">
              {recent.map((b) => (
                <LibraryCard key={b.id} b={b} className={shelfItem} />
              ))}
            </Shelf>
          )}

          {error && !home && (
            <Empty title="Could not load the catalog">
              {error}. Check that this server can reach the internet.
            </Empty>
          )}

          {!home && !error && (
            <>
              <div className="px-3">
                <div className="skeleton h-[248px] rounded-lg" />
              </div>
              <ShelfSkeleton />
              <ShelfSkeleton />
            </>
          )}

          {forYou?.map((s) => (
            <Shelf key={s.key} title={s.title} subtitle="Listeners also got">
              {s.items.map((b) => (
                <CatalogCard key={b.asin} b={b} className={shelfItem} />
              ))}
            </Shelf>
          ))}

          {home?.shelves.map((s) => (
            <Shelf key={s.key} title={s.title} subtitle={s.key === 'new' ? 'Just out' : 'Best sellers in'} to={s.categoryId ? `/category/${s.categoryId}?name=${encodeURIComponent(s.title)}` : undefined}>
              {s.items.map((b) => (
                <CatalogCard key={b.asin} b={b} className={shelfItem} />
              ))}
            </Shelf>
          ))}

          {home?.categories?.length > 0 && <GenreTiles categories={home.categories} shelves={home.shelves} />}
        </div>
      )}
    </div>
  );
}
