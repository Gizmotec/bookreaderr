import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search as SearchIcon, X, Magnet } from 'lucide-react';
import { api, cached, peekCache } from '../api';
import { CatalogCard, LibraryCard, gridCls, Shelf, shelfItem } from '../components/BookCard';
import { Button, Empty, Spinner } from '../components/ui';
import ReleasesPanel from '../components/ReleasesPanel';
import { GenreTiles } from './Home';
import { useLibrary } from '../store/library';

export default function Search() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const q = params.get('q') || '';
  const [mobileQ, setMobileQ] = useState(q);
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [raw, setRaw] = useState(null);
  const [home, setHome] = useState(peekCache('/api/discover/home') || null);
  const lib = useLibrary((s) => s.books) || [];

  useEffect(() => {
    if (!home) cached('/api/discover/home', 30 * 60 * 1000).then(setHome).catch(() => {});
  }, [home]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setResults(null);
      return;
    }
    let live = true;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await api.get(`/api/discover/search?q=${encodeURIComponent(term)}`);
        if (live) setResults(r.items);
      } catch {
        if (live) setResults([]);
      } finally {
        if (live) setLoading(false);
      }
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q]);

  const term = q.trim().toLowerCase();
  const libMatches = term.length >= 2 ? lib.filter((b) => [b.title, ...(b.authors || []), ...(b.narrators || []), b.series?.[0]?.title].join(' ').toLowerCase().includes(term)) : [];
  const setMobile = (v) => {
    setMobileQ(v);
    nav(`/search${v ? `?q=${encodeURIComponent(v)}` : ''}`, { replace: true });
  };

  return (
    <div className="px-3 pt-2 pb-12 md:px-5">
      {/* Mobile search field (desktop uses the top bar) */}
      <div className="relative mx-3 mb-6 md:hidden">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-black" />
        <input autoFocus value={mobileQ} onChange={(e) => setMobile(e.target.value)} placeholder="What do you want to listen to?" className="h-12 w-full rounded-md bg-ink-100 pr-10 pl-11 text-[15px] font-medium text-black outline-none placeholder:text-ink-500" />
        {mobileQ && (
          <button onClick={() => setMobile('')} className="absolute top-1/2 right-3 -translate-y-1/2 text-black" aria-label="Clear">
            <X className="size-5" />
          </button>
        )}
      </div>

      {term.length < 2 ? (
        home?.categories?.length ? (
          <GenreTiles categories={home.categories} shelves={home.shelves} />
        ) : (
          <Empty icon={SearchIcon} title="Search the catalog">
            Titles, authors, narrators and series. Press / anywhere to search.
          </Empty>
        )
      ) : (
        <div className="space-y-10">
          {libMatches.length > 0 && (
            <Shelf title="In your library">
              {libMatches.map((b) => (
                <LibraryCard key={b.id} b={b} className={shelfItem} />
              ))}
            </Shelf>
          )}

          <section>
            <div className="mb-1 flex items-center justify-between gap-4 px-3">
              <h2 className="text-2xl font-bold tracking-[-0.02em]">Audiobooks</h2>
              <div className="flex items-center gap-3">
                {loading && <Spinner className="size-4" />}
                <Button variant="outline" size="sm" onClick={() => setRaw({ title: q.trim(), authors: [] })}>
                  <Magnet className="size-3.5" /> Search indexers
                </Button>
              </div>
            </div>
            {results && results.length === 0 && !loading ? (
              <Empty icon={SearchIcon} title={`No results for “${q.trim()}”`}>
                Check the spelling, or search your indexers directly.
              </Empty>
            ) : (
              <div className={gridCls}>
                {(results || []).map((b) => (
                  <CatalogCard key={b.asin} b={b} className="fade-in" />
                ))}
                {!results &&
                  Array.from({ length: 10 }).map((_, i) => (
                    <div key={i} className="p-3">
                      <div className="skeleton aspect-square rounded-md" />
                      <div className="skeleton mt-3 h-4 w-4/5 rounded" />
                    </div>
                  ))}
              </div>
            )}
          </section>
        </div>
      )}

      <ReleasesPanel open={!!raw} onClose={() => setRaw(null)} book={raw} />
    </div>
  );
}
