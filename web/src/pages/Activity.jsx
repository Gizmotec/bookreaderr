import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pause, Play, Trash2, Magnet, ArrowDown, ArrowUp, Users, Clock, RefreshCw, Download, Search, Bookmark, CircleCheck, CircleAlert, LoaderCircle } from 'lucide-react';
import { api, bustCache } from '../api';
import Cover from '../components/Cover';
import { Button, Empty, Modal, PageHeader, Segmented, inputCls, toast, Toggle } from '../components/ui';
import { bytes, eta, speed, ago, joinNames } from '../lib/format';
import { useSystem } from '../components/Layout';

const STATE = {
  queued: { label: 'Queued', cls: 'text-ink-300' },
  downloading: { label: 'Downloading', cls: 'text-accent-300' },
  paused: { label: 'Paused', cls: 'text-ink-400' },
  importing: { label: 'Importing', cls: 'text-ink-200' },
  completed: { label: 'In library', cls: 'text-accent-300' },
  failed: { label: 'Failed', cls: 'text-red-300' },
};

function DownloadRow({ d, onChange }) {
  const [del, setDel] = useState(false);
  const [deleteData, setDeleteData] = useState(false);
  const s = STATE[d.state] || STATE.queued;
  const pct = Math.round((d.progress || 0) * 1000) / 10;
  const act = async (fn) => {
    try {
      await fn();
      onChange();
    } catch (e) {
      toast.err(e.message);
    }
  };
  const title = d.book?.title || d.name || d.release?.title;
  return (
    <div className="fade-in flex gap-4 rounded-lg bg-ink-800 p-3 md:p-4">
      <Cover src={d.book?.cover} title={title} className="size-16 shrink-0 md:size-20" rounded="rounded" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] font-semibold">{title}</div>
            <div className="truncate text-xs text-ink-400" title={d.release?.title}>
              {d.book?.authors?.length ? `${joinNames(d.book.authors)} · ` : ''}
              {d.release?.indexer} · {d.release?.title}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {d.state === 'downloading' && (
              <Button variant="bare" size="icon" onClick={() => act(() => api.post(`/api/downloads/${d.id}/pause`))} aria-label="Pause">
                <Pause className="size-4" />
              </Button>
            )}
            {d.state === 'paused' && (
              <Button variant="bare" size="icon" onClick={() => act(() => api.post(`/api/downloads/${d.id}/resume`))} aria-label="Resume">
                <Play className="size-4" />
              </Button>
            )}
            {d.state === 'failed' && (
              <Button variant="bare" size="icon" onClick={() => act(() => api.post(`/api/downloads/${d.id}/retry`))} aria-label="Retry" title="Retry import">
                <RefreshCw className="size-4" />
              </Button>
            )}
            <Button variant="bare" size="icon" onClick={() => setDel(true)} aria-label="Remove">
              <Trash2 className="size-4" />
            </Button>
          </div>
        </div>

        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
          <div className={`h-full rounded-full transition-all duration-700 ${d.state === 'completed' ? 'bg-accent-400' : d.state === 'failed' ? 'bg-red-400' : 'bg-accent-400'}`} style={{ width: `${d.state === 'completed' ? 100 : pct}%` }} />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-400 tabular-nums">
          <span className={`flex items-center gap-1 font-semibold ${s.cls}`}>
            {d.state === 'importing' || d.state === 'queued' ? <LoaderCircle className="size-3 animate-spin" /> : d.state === 'completed' ? <CircleCheck className="size-3" /> : d.state === 'failed' ? <CircleAlert className="size-3" /> : null}
            {s.label}
            {d.state === 'downloading' && ` · ${pct}%`}
          </span>
          {['downloading', 'paused'].includes(d.state) && (
            <>
              <span className="flex items-center gap-1">
                <ArrowDown className="size-3" /> {speed(d.downloadSpeed)}
              </span>
              <span className="flex items-center gap-1">
                <Users className="size-3" /> {d.peers}
              </span>
              <span className="flex items-center gap-1">
                <Clock className="size-3" /> {eta(d.eta)}
              </span>
            </>
          )}
          {d.state === 'completed' && d.seeding && (
            <span className="flex items-center gap-1">
              <ArrowUp className="size-3" /> Seeding {speed(d.uploadSpeed)} · ratio {(d.ratio || 0).toFixed(2)}
            </span>
          )}
          <span>{bytes(d.size)}</span>
          <span>{d.client === 'qbittorrent' ? 'qBittorrent' : 'Built-in'}</span>
          <span>{ago(d.addedAt)}</span>
          {d.state === 'completed' && d.importedBookId && (
            <Link to={`/library/${d.importedBookId}`} className="font-semibold text-accent-300 hover:underline">
              Open book →
            </Link>
          )}
        </div>
        {d.error && <div className="mt-2 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-300">{d.error}</div>}
      </div>

      <Modal open={del} onClose={() => setDel(false)} title="Remove download?">
        <div className="space-y-5 p-5">
          <p className="text-sm text-ink-300">This stops the torrent and removes it from the list. Books already in your library stay there.</p>
          <Toggle checked={deleteData} onChange={setDeleteData} label="Also delete downloaded data" hint="Removes the files in the downloads folder (not your library copy)." />
          <div className="flex justify-end gap-2">
            <Button onClick={() => setDel(false)}>Cancel</Button>
            <Button variant="danger" onClick={() => act(() => api.del(`/api/downloads/${d.id}${deleteData ? '?deleteData=1' : ''}`)).then(() => setDel(false))}>
              Remove
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function WantedRow({ w, onChange }) {
  const [busy, setBusy] = useState(false);
  const search = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/api/wanted/${w.asin}/search`);
      toast.ok(r.grabbed ? `Downloading “${w.title}”` : r.searching ? 'Still searching in more ways. This row updates when it is done.' : r.note || 'No exact match yet.');
      onChange();
    } catch (e) {
      toast.err(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="fade-in flex items-center gap-4 rounded-lg bg-ink-800 p-3">
      <Link to={`/book/${w.asin}`}>
        <Cover src={w.cover} title={w.title} className="size-14 shrink-0" rounded="rounded" />
      </Link>
      <div className="min-w-0 flex-1">
        <Link to={`/book/${w.asin}`} className="block truncate text-[15px] font-semibold hover:underline">
          {w.title}
        </Link>
        <div className="truncate text-xs text-ink-400">{joinNames(w.authors)}</div>
        {w.note && w.status !== 'downloading' && <div className="mt-1 line-clamp-2 text-xs text-ink-300">{w.note}</div>}
        <div className="mt-1 text-xs text-ink-500">
          {w.status === 'downloading'
            ? 'Downloading'
            : w.searching
              ? 'Searching now…'
              : [w.lastSearchedAt ? `Searched ${ago(w.lastSearchedAt)}` : 'Not searched yet', w.nextSearchAt && w.nextSearchAt > Date.now() ? `next try ${new Date(w.nextSearchAt).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : null]
                  .filter(Boolean)
                  .join(' · ')}
        </div>
      </div>
      <Button variant="ghost" size="sm" onClick={search} loading={busy || w.searching} disabled={w.status === 'downloading'}>
        {!busy && <Search className="size-3.5" />} Search now
      </Button>
      <Button
        variant="bare"
        size="icon"
        onClick={async () => {
          await api.del(`/api/wanted/${w.asin}`);
          bustCache('/api/');
          onChange();
        }}
        aria-label="Remove from wanted"
      >
        <Trash2 className="size-4" />
      </Button>
    </div>
  );
}

export default function Activity() {
  const [tab, setTab] = useState('queue');
  const [downloads, setDownloads] = useState(null);
  const [wanted, setWanted] = useState(null);
  const [magnetOpen, setMagnetOpen] = useState(false);
  const [magnet, setMagnet] = useState('');
  const [mTitle, setMTitle] = useState('');
  const [mAuthor, setMAuthor] = useState('');
  const [adding, setAdding] = useState(false);
  const refreshSys = useSystem((s) => s.refresh);

  const load = () => {
    api.get('/api/downloads').then(setDownloads).catch(() => {});
    api.get('/api/wanted').then(setWanted).catch(() => {});
  };
  useEffect(() => {
    load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, []);

  const active = (downloads || []).filter((d) => d.state !== 'completed');
  const done = (downloads || []).filter((d) => d.state === 'completed');
  const totalDown = active.reduce((a, d) => a + (d.state === 'downloading' ? d.downloadSpeed || 0 : 0), 0);
  const totalUp = (downloads || []).reduce((a, d) => a + (d.uploadSpeed || 0), 0);

  const addMagnet = async () => {
    setAdding(true);
    try {
      await api.post('/api/grab', { magnet: magnet.trim(), book: mTitle ? { title: mTitle, authors: mAuthor ? [mAuthor] : [] } : null });
      toast.ok('Download started');
      setMagnetOpen(false);
      setMagnet('');
      setMTitle('');
      setMAuthor('');
      refreshSys();
      load();
    } catch (e) {
      toast.err(e.message);
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-6 pt-2 pb-12 md:px-8">
      <PageHeader title="Activity" subtitle={`↓ ${speed(totalDown)}   ↑ ${speed(totalUp)}`}>
        <Button variant="primary" onClick={() => setMagnetOpen(true)}>
          <Magnet className="size-4" /> Add magnet
        </Button>
      </PageHeader>

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'queue', label: 'Queue', count: active.length },
          { value: 'wanted', label: 'Wanted', count: wanted?.length },
          { value: 'history', label: 'History', count: done.length },
        ]}
      />

      <div className="mt-6 space-y-3">
        {tab === 'queue' &&
          (active.length ? (
            active.map((d) => <DownloadRow key={d.id} d={d} onChange={load} />)
          ) : (
            downloads && (
              <Empty icon={Download} title="Nothing downloading" action={<Link to="/"><Button>Find something to listen to</Button></Link>}>
                Pick a book in Discover and press “Get it”. Progress shows up here.
              </Empty>
            )
          ))}
        {tab === 'wanted' &&
          (wanted?.length ? (
            wanted.map((w) => <WantedRow key={w.asin} w={w} onChange={load} />)
          ) : (
            wanted && (
              <Empty icon={Bookmark} title="No wanted books">
                Press “Want” on any book. Bookreaderr checks your indexers every few hours and grabs it when it shows up.
              </Empty>
            )
          ))}
        {tab === 'history' && (done.length ? done.map((d) => <DownloadRow key={d.id} d={d} onChange={load} />) : downloads && <Empty title="No finished downloads yet" />)}
      </div>

      <Modal open={magnetOpen} onClose={() => setMagnetOpen(false)} title="Add a magnet or torrent link">
        <div className="space-y-4 p-5">
          <textarea value={magnet} onChange={(e) => setMagnet(e.target.value)} rows={4} placeholder="magnet:?xt=urn:btih:…  or  https://…/file.torrent" className={`${inputCls} h-auto py-3 font-mono text-xs`} />
          <div className="grid grid-cols-2 gap-3">
            <input value={mTitle} onChange={(e) => setMTitle(e.target.value)} placeholder="Book title (optional)" className={inputCls} />
            <input value={mAuthor} onChange={(e) => setMAuthor(e.target.value)} placeholder="Author (optional)" className={inputCls} />
          </div>
          <p className="text-xs text-ink-500">Title and author decide the library folder. Leave them empty to use the torrent name.</p>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setMagnetOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={addMagnet} loading={adding} disabled={!magnet.trim()}>
              <Download className="size-4" /> Download
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
