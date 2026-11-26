import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpDown, Download, Search, Sparkles, Users, Server } from 'lucide-react';
import { Modal, Button, Spinner, toast, inputCls } from './ui';
import { api, bustCache } from '../api';
import { bytes, ago } from '../lib/format';
import { useSystem } from './Layout';

const FMT = {
  ebook: 'bg-red-500/10 text-red-300',
};

export default function ReleasesPanel({ open, onClose, book, onGrabbed }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [grabbing, setGrabbing] = useState(null);
  const [sort, setSort] = useState('score');
  const nav = useNavigate();
  const refreshSys = useSystem((s) => s.refresh);

  const run = async (query) => {
    setLoading(true);
    setError(null);
    setResults(null);
    try {
      const params = new URLSearchParams({ q: query });
      if (book?.asin) params.set('asin', book.asin);
      setResults(await api.get(`/api/releases?${params}`));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open || !book) return;
    const initial = `${book.title} ${book.authors?.[0] || ''}`.trim();
    setQ(initial);
    run(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, book?.asin]);

  const grab = async (release) => {
    setGrabbing(release.guid);
    try {
      await api.post('/api/grab', { release, book });
      bustCache('/api/');
      refreshSys();
      toast.ok('Download started');
      onGrabbed?.();
      onClose();
      nav('/activity');
    } catch (e) {
      toast.err(e.message);
    } finally {
      setGrabbing(null);
    }
  };

  const sorted = results
    ? [...results].sort((a, b) => (sort === 'seeders' ? b.seeders - a.seeders : sort === 'size' ? b.size - a.size : (b.confident ? 1 : 0) - (a.confident ? 1 : 0) || b.score - a.score))
    : null;
  const best = results?.find((r) => r.format !== 'ebook' && r.seeders > 0);

  return (
    <Modal open={open} onClose={onClose} title={`Find a download · ${book?.title || ''}`} wide>
      <div className="space-y-4 p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(q);
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-500" />
            <input value={q} onChange={(e) => setQ(e.target.value)} className={`${inputCls} pl-10`} placeholder="Search your indexers…" />
          </div>
          <Button variant="ghost" type="submit" loading={loading}>
            Search
          </Button>
        </form>

        {loading && (
          <div className="flex flex-col items-center gap-3 py-14 text-sm text-ink-400">
            <Spinner className="size-7" />
            Searching all your indexers…
          </div>
        )}

        {error && (
          <div className="rounded-lg bg-red-500/10 p-5 text-sm">
            <div className="font-semibold text-red-300">Search failed</div>
            <div className="mt-1 text-ink-300">{error}</div>
            {/Prowlarr is not set up/.test(error) && (
              <Link to="/settings" onClick={onClose} className="mt-3 inline-flex items-center gap-2 text-accent-300 hover:underline">
                <Server className="size-4" /> Open Settings
              </Link>
            )}
          </div>
        )}

        {sorted && !sorted.length && <div className="py-12 text-center text-sm text-ink-400">No releases found. Try a shorter search, like just the title.</div>}

        {best && (
          <div className="flex flex-wrap items-center gap-4 rounded-lg bg-ink-700 p-4">
            <Sparkles className="size-5 shrink-0 text-accent-400" />
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-medium text-accent-400">Best match</div>
              <div className="truncate text-sm font-medium">{best.title}</div>
              <div className="mt-0.5 text-xs text-ink-400">
                {best.indexer} · {bytes(best.size)} · {best.seeders} seeders
              </div>
            </div>
            <Button variant="primary" onClick={() => grab(best)} loading={grabbing === best.guid}>
              <Download className="size-4" /> Download
            </Button>
          </div>
        )}

        {sorted?.length > 0 && (
          <div>
            <div className="mb-2 flex items-center justify-between px-1 text-xs text-ink-400">
              <span>{sorted.length} releases</span>
              <button className="flex items-center gap-1 hover:text-ink-100" onClick={() => setSort(sort === 'score' ? 'seeders' : sort === 'seeders' ? 'size' : 'score')}>
                <ArrowUpDown className="size-3.5" /> Sort: {sort === 'score' ? 'best match' : sort}
              </button>
            </div>
            <div className="divide-y divide-white/[0.05] overflow-hidden rounded-lg bg-ink-800">
              {sorted.map((r) => (
                <div key={r.guid} className="flex items-center gap-3 px-4 py-3 transition hover:bg-white/[0.05]">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium" title={r.title}>
                      {r.infoUrl ? (
                        <a href={r.infoUrl} target="_blank" rel="noreferrer" className="hover:underline">
                          {r.title}
                        </a>
                      ) : (
                        r.title
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-400">
                      {r.confident && <span className="rounded-md bg-accent-400 px-1.5 py-0.5 font-bold text-black">Exact match</span>}
                      {r.format && <span className={`rounded-md px-1.5 py-0.5 font-semibold uppercase ${FMT[r.format] || 'bg-white/[0.07] text-ink-200'}`}>{r.format}</span>}
                      <span>{r.indexer}</span>
                      <span>{bytes(r.size)}</span>
                      <span className={`flex items-center gap-1 ${r.seeders > 5 ? 'text-accent-300' : r.seeders > 0 ? 'text-ink-200' : 'text-red-300'}`}>
                        <Users className="size-3" /> {r.seeders}
                      </span>
                      {r.publishDate && <span>{ago(r.publishDate)}</span>}
                    </div>
                  </div>
                  <Button variant="ghost" size="icon" onClick={() => grab(r)} disabled={!!grabbing} aria-label="Download">
                    {grabbing === r.guid ? <Spinner className="size-4" /> : <Download className="size-4" />}
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
