import { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { Play, Pause, BookCheck, RotateCcw, Trash2, Bookmark, X, Clock3, Info, Plus, Check } from 'lucide-react';
import { useIsAdmin } from '../store/auth';
import { api } from '../api';
import { Button, Eq, IconButton, Modal, Spinner, toast } from '../components/ui';
import { DetailHeader, Dot, ActionBar, BigCircle, Description, InfoCard } from './Book';
import { usePlayer, chapterAt } from '../store/player';
import { useLibrary } from '../store/library';
import { bytes, clock, humanDuration, joinNames } from '../lib/format';

export default function LibraryBook() {
  const { id } = useParams();
  const nav = useNavigate();
  const [b, setB] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const p = usePlayer();
  const reloadLib = useLibrary((s) => s.load);
  const isAdmin = useIsAdmin();
  const isCurrent = p.book?.id === id;

  const load = () => api.get(`/api/library/${id}`).then(setB).catch(() => setB(false));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (b === false) return <div className="p-10 text-center text-ink-400">Book not found. It may have been moved. Try a library scan.</div>;
  if (!b)
    return (
      <div className="grid h-[60vh] place-items-center">
        <Spinner className="size-7" />
      </div>
    );

  const pos = isCurrent ? p.position : b.progress?.finished ? 0 : b.progress?.position || 0;
  const finished = b.progress?.finished && !isCurrent;
  const pct = finished ? 100 : b.duration ? (pos / b.duration) * 100 : 0;
  const { index: chIdx } = chapterAt(b, pos);
  const started = pos > 5;
  const series = b.series?.[0];

  const markFinished = async (done) => {
    if (done) await api.put(`/api/progress/${b.id}`, { position: b.duration, duration: b.duration, finished: true });
    else await api.del(`/api/progress/${b.id}`);
    if (isCurrent && !done) p.seek(0);
    toast.ok(done ? 'Marked as finished' : 'Progress reset');
    load();
    reloadLib();
  };

  const remove = async () => {
    if (isCurrent) p.close();
    await api.del(`/api/library/${b.id}?deleteFiles=1`);
    toast.ok('Deleted from your library');
    reloadLib(true);
    nav('/library');
  };

  const setMine = async (on) => {
    try {
      if (on) await api.post(`/api/library/${b.id}/mine`);
      else await api.del(`/api/library/${b.id}/mine`);
      toast.ok(on ? 'Added to your library' : 'Removed from your library. The files stay on the server.');
      load();
      reloadLib();
    } catch (e) {
      toast.err(e.message);
    }
  };

  const delBookmark = async (bm) => {
    await api.del(`/api/library/${b.id}/bookmarks/${bm.id}`);
    load();
  };

  return (
    <div className="pb-12">
      <DetailHeader
        cover={b.cover}
        title={b.title}
        author={b.authors?.[0]}
        label={series ? `${series.title}${series.sequence ? ` · Book ${series.sequence}` : ''}` : 'In your library'}
        meta={
          <>
            <span className="font-bold text-ink-100">{joinNames(b.authors, 2) || 'Unknown author'}</span>
            <Dot /> {b.chapters.length} chapters
            <Dot /> {humanDuration(b.duration)}
          </>
        }
      />

      <ActionBar>
        <BigCircle label={isCurrent && p.playing ? 'Pause' : 'Play'} onClick={() => (isCurrent ? p.toggle() : p.play(b, b.progress?.finished ? 0 : undefined))}>
          {isCurrent && p.playing ? <Pause className="size-6 fill-current" strokeWidth={0} /> : <Play className="ml-1 size-6 fill-current" strokeWidth={0} />}
        </BigCircle>
        {b.progress?.finished ? (
          <IconButton label="Reset progress" size="lg" onClick={() => markFinished(false)}>
            <RotateCcw className="size-6" strokeWidth={1.7} />
          </IconButton>
        ) : (
          <IconButton label="Mark as finished" size="lg" onClick={() => markFinished(true)}>
            <BookCheck className="size-6" strokeWidth={1.7} />
          </IconButton>
        )}
        {b.asin && (
          <IconButton label="Book details" size="lg" onClick={() => nav(`/book/${b.asin}`)}>
            <Info className="size-7" strokeWidth={1.6} />
          </IconButton>
        )}
        {b.mine ? (
          <IconButton label="Remove from your library" size="lg" active onClick={() => setMine(false)}>
            <span className="grid size-7 place-items-center rounded-full bg-accent-400 text-black">
              <Check className="size-4" strokeWidth={3} />
            </span>
          </IconButton>
        ) : (
          <IconButton label="Add to your library" size="lg" onClick={() => setMine(true)}>
            <span className="grid size-7 place-items-center rounded-full border-2 border-current">
              <Plus className="size-4" strokeWidth={2.5} />
            </span>
          </IconButton>
        )}
        {isAdmin && (
          <IconButton label="Delete from the server" size="lg" onClick={() => setConfirm(true)}>
            <Trash2 className="size-6" strokeWidth={1.7} />
          </IconButton>
        )}
        {(started || finished) && (
          <div className="ml-auto hidden w-64 sm:block">
            <div className="flex justify-between text-xs text-ink-400">
              <span className="font-semibold text-ink-100">{finished ? 'Finished' : `${humanDuration(b.duration - pos)} left`}</span>
              <span className="tabular">{Math.round(pct)}%</span>
            </div>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/15">
              <div className={`h-full rounded-full ${finished ? 'bg-ink-400' : 'bg-accent-400'}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}
      </ActionBar>

      <div className="grid gap-8 px-6 md:px-8 @4xl:grid-cols-[1fr_340px]">
        <section className="min-w-0">
          {/* Track-list style chapters */}
          <div className="grid grid-cols-[32px_1fr_auto] items-center gap-4 border-b border-white/[0.08] px-4 pb-2 text-[13px] text-ink-400">
            <span className="text-right">#</span>
            <span>Chapter</span>
            <Clock3 className="size-4" />
          </div>
          <div className="mt-2">
            {b.chapters.map((c, i) => {
              const active = i === chIdx && (started || isCurrent);
              const done = !finished && started && i < chIdx;
              return (
                <button
                  key={i}
                  onClick={() => p.play(b, c.start + 0.01)}
                  className="group grid w-full grid-cols-[32px_1fr_auto] items-center gap-4 rounded-md px-4 py-2.5 text-left transition hover:bg-white/[0.07]"
                >
                  <span className="tabular grid justify-items-end text-[15px] text-ink-400">
                    {active && isCurrent ? <Eq playing={p.playing} /> : <span className="group-hover:hidden">{i + 1}</span>}
                    {!(active && isCurrent) && <Play className="hidden size-3.5 fill-current text-ink-100 group-hover:block" strokeWidth={0} />}
                  </span>
                  <span className="min-w-0">
                    <span className={`block truncate text-[15px] ${active ? 'font-semibold text-accent-400' : done ? 'text-ink-400' : 'text-ink-100'}`}>{c.title}</span>
                    <span className="tabular block text-[13px] text-ink-400">Starts at {clock(c.start)}</span>
                  </span>
                  <span className="tabular text-sm text-ink-400">{clock(c.end - c.start)}</span>
                </button>
              );
            })}
          </div>

          {b.description && (
            <div className="mt-10 max-w-3xl">
              <h2 className="mb-3 text-2xl font-bold tracking-[-0.02em]">About this audiobook</h2>
              <Description html={b.description} />
            </div>
          )}
        </section>

        <aside className="space-y-3">
          <div className="rounded-lg bg-ink-800 p-5">
            <h3 className="mb-3 text-base font-bold">Bookmarks</h3>
            {b.bookmarks?.length ? (
              <div className="-mx-2">
                {b.bookmarks.map((bm) => (
                  <div key={bm.id} className="group flex items-center gap-3 rounded-md px-2 py-2 hover:bg-white/[0.06]">
                    <Bookmark className="size-4 shrink-0 fill-accent-400 text-accent-400" />
                    <button onClick={() => p.play(b, bm.position)} className="min-w-0 flex-1 text-left text-sm">
                      <span className="tabular font-semibold">{clock(bm.position)}</span>
                      {bm.note && <span className="ml-2 truncate text-ink-400">{bm.note}</span>}
                    </button>
                    <button onClick={() => delBookmark(bm)} className="text-ink-500 opacity-0 transition group-hover:opacity-100 hover:text-ink-100" aria-label="Remove bookmark">
                      <X className="size-4" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-ink-400">Press the bookmark button in the player to save a moment.</p>
            )}
          </div>
          <InfoCard
            rows={[
              ['Written by', joinNames(b.authors, 4)],
              ['Narrated by', joinNames(b.narrators, 3)],
              ['Length', humanDuration(b.duration)],
              ['Files', `${b.files.length} ${b.files.length === 1 ? 'file' : 'files'} · ${bytes(b.size)}`],
              ['Format', [...new Set(b.files.map((f) => f.name.split('.').pop().toUpperCase()))].join(', ')],
              ['Folder', <span key="f" className="font-mono text-xs break-all text-ink-300">{b.rel}</span>],
            ]}
          />
          {b.asin && (
            <Link to={`/book/${b.asin}`} className="block px-1 text-sm font-bold text-ink-400 hover:text-ink-100 hover:underline">
              More by {b.authors?.[0]} →
            </Link>
          )}
        </aside>
      </div>

      <Modal open={confirm} onClose={() => setConfirm(false)} title="Delete this audiobook?">
        <div className="px-6 pb-6">
          <p className="text-sm text-ink-300">
            This deletes <b className="text-ink-100">{b.title}</b> and its files from the server, for everyone. You cannot undo this.
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <Button variant="bare" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={remove}>
              Delete
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
