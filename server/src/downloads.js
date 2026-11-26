// Download manager: grab -> torrent client -> import into library (like Sonarr/Radarr).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import parseTorrent from 'parse-torrent';
import { get, save, settings } from './store.js';
import { DATA_DIR, DOWNLOADS_DIR, LIBRARY_DIR } from './paths.js';
import * as builtin from './clients/builtin.js';
import * as qbit from './clients/qbittorrent.js';
import * as prowlarr from './prowlarr.js';
import * as finder from './finder.js';
import * as library from './library.js';
import { AUDIO_EXT } from './library.js';

const TORRENT_DIR = path.join(DATA_DIR, 'torrents');
const clientFor = (name) => (name === 'qbittorrent' ? qbit : builtin);
let ticking = false;

const safe = (s, fallback = 'Unknown') =>
  (String(s || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || fallback);

export function list() {
  return Object.values(get().downloads).sort((a, b) => b.addedAt - a.addedAt);
}

async function hashOf({ magnet, torrentFile }) {
  try {
    const p = await parseTorrent(torrentFile || magnet);
    return p.infoHash || null;
  } catch {
    return null;
  }
}

export async function grab({ release, book, magnet, requestedBy = [] }) {
  const s = settings();
  const source = magnet && magnet.startsWith('magnet:') ? { magnet } : await prowlarr.resolveTorrent(magnet ? { downloadUrl: magnet } : release);
  const hash = await hashOf(source);
  const existing = hash && list().find((d) => d.hash === hash && d.state !== 'removed');
  if (existing) {
    // Someone else already asked for it. Add this person so they get the book too.
    const fresh = requestedBy.filter((u) => u && !(existing.requestedBy ||= []).includes(u));
    if (!fresh.length) throw new Error('This torrent is already in your downloads.');
    existing.requestedBy.push(...fresh);
    if (existing.importedBookId) for (const uid of fresh) { const u = get().users?.[uid]; if (u && !u.books.includes(existing.importedBookId)) u.books.push(existing.importedBookId); }
    save();
    return existing;
  }

  const id = crypto.randomUUID();
  const clientName = s.downloadClient === 'qbittorrent' ? 'qbittorrent' : 'builtin';
  await fsp.mkdir(TORRENT_DIR, { recursive: true });
  if (source.torrentFile) await fsp.writeFile(path.join(TORRENT_DIR, `${id}.torrent`), source.torrentFile);

  const rec = {
    id,
    client: clientName,
    hash,
    magnet: source.magnet || null,
    hasTorrentFile: !!source.torrentFile,
    savePath: clientName === 'builtin' ? path.join(DOWNLOADS_DIR, id) : null,
    book: book || null,
    release: release ? { title: release.title, indexer: release.indexer, size: release.size, seeders: release.seeders, format: release.format, infoUrl: release.infoUrl } : { title: book?.title || 'Magnet link', indexer: 'Manual' },
    state: 'queued',
    progress: 0,
    downloadSpeed: 0,
    uploadSpeed: 0,
    peers: 0,
    ratio: 0,
    eta: null,
    size: release?.size || 0,
    error: null,
    addedAt: Date.now(),
    completedAt: null,
    importedBookId: null,
    requestedBy: [...new Set(requestedBy.filter(Boolean))],
  };
  get().downloads[id] = rec;
  if (book?.asin && get().wanted[book.asin]) get().wanted[book.asin].status = 'downloading';
  save();

  try {
    const res = await clientFor(clientName).add({ ...source, savePath: rec.savePath, hash });
    rec.hash = res.hash || hash;
    rec.state = 'downloading';
  } catch (e) {
    rec.state = 'failed';
    rec.error = e.message;
  }
  save();
  return rec;
}

function mapRemotePath(p) {
  const s = settings();
  if (!p) return p;
  if (s.qbitPathRemote && s.qbitPathLocal && p.startsWith(s.qbitPathRemote)) {
    return path.join(s.qbitPathLocal, p.slice(s.qbitPathRemote.length));
  }
  return p;
}

async function linkOrCopy(src, dest) {
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  if (fs.existsSync(dest)) return;
  try {
    await fsp.link(src, dest);
  } catch {
    await fsp.copyFile(src, dest);
  }
}

async function collectFiles(root) {
  const st = await fsp.stat(root);
  if (st.isFile()) return [{ abs: root, rel: path.basename(root) }];
  const out = [];
  async function walk(dir) {
    for (const e of await fsp.readdir(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) await walk(p);
      else out.push({ abs: p, rel: path.relative(root, p) });
    }
  }
  await walk(root);
  return out;
}

async function importDownload(rec, contentPath) {
  rec.state = 'importing';
  save();
  const local = rec.client === 'qbittorrent' ? mapRemotePath(contentPath) : contentPath;
  if (!local || !fs.existsSync(local)) throw new Error(`Downloaded files not found at ${local}. Check path mapping in Settings.`);
  const files = (await collectFiles(local)).filter((f) => AUDIO_EXT.has(path.extname(f.abs).toLowerCase()) || /\.(jpe?g|png|webp|cue|nfo|txt)$/i.test(f.abs));
  const isAudio = (f) => AUDIO_EXT.has(path.extname(f.abs).toLowerCase());
  if (!files.some(isAudio)) throw new Error('No audio files in this download.');
  // Some releases ship the same book in several formats. Keep only one.
  const exts = [...new Set(files.filter(isAudio).map((f) => path.extname(f.abs).toLowerCase().slice(1)))];
  if (exts.length > 1) {
    const pref = [...(settings().preferredFormats || []), 'm4b', 'm4a', 'mp3', 'flac', 'opus', 'ogg'];
    const keep = pref.find((e) => exts.includes(e)) || exts[0];
    for (let i = files.length - 1; i >= 0; i--) if (isAudio(files[i]) && path.extname(files[i].abs).toLowerCase() !== `.${keep}`) files.splice(i, 1);
  }

  const b = rec.book || {};
  const author = safe(b.authors?.[0] || 'Unknown Author');
  const title = safe(b.title || rec.release?.title || 'Unknown Title');
  const series = b.series?.[0];
  const folder = series?.title
    ? path.join(LIBRARY_DIR, author, safe(series.title), safe(`${series.sequence ? `Book ${series.sequence} - ` : ''}${title}`))
    : path.join(LIBRARY_DIR, author, title);

  for (const f of files) await linkOrCopy(f.abs, path.join(folder, f.rel));

  const meta = { ...b, importedAt: Date.now(), release: rec.release?.title };
  await fsp.writeFile(path.join(folder, 'bookreaderr.json'), JSON.stringify(meta, null, 2));
  if (b.cover && !files.some((f) => /^(cover|folder)\.(jpe?g|png)$/i.test(path.basename(f.abs)))) {
    try {
      const r = await fetch(b.cover, { signal: AbortSignal.timeout(15000) });
      if (r.ok) await fsp.writeFile(path.join(folder, 'cover.jpg'), Buffer.from(await r.arrayBuffer()));
    } catch {}
  }
  await library.scan();
  const rel = path.relative(LIBRARY_DIR, folder);
  rec.importedBookId = library.idFor(rel);
  // Put the book in the library of each person who asked for it.
  const wantedBy = (b.asin && get().wanted[b.asin]?.requestedBy) || [];
  for (const uid of new Set([...(rec.requestedBy || []), ...wantedBy])) {
    const u = get().users?.[uid];
    if (u && !u.books.includes(rec.importedBookId)) u.books.push(rec.importedBookId);
  }
  if (b.asin && get().wanted[b.asin]) delete get().wanted[b.asin];
}

async function tick() {
  if (ticking) return;
  ticking = true;
  const s = settings();
  try {
    for (const rec of list()) {
      if (rec.state === 'failed' || (rec.state === 'completed' && !rec.seeding)) continue;
      if (!rec.hash) continue;
      let st;
      try {
        st = await clientFor(rec.client).status(rec.hash);
      } catch (e) {
        rec.error = e.message;
        continue;
      }
      if (!st) continue;
      Object.assign(rec, {
        progress: st.progress,
        downloadSpeed: st.downloadSpeed,
        uploadSpeed: st.uploadSpeed,
        peers: st.peers,
        ratio: st.ratio,
        eta: st.eta,
        size: st.size || rec.size,
        name: st.name || rec.name,
        error: st.error || (rec.state === 'failed' ? rec.error : null),
      });
      if (rec.state === 'downloading' && st.paused) rec.state = 'paused';
      if (rec.state === 'paused' && !st.paused) rec.state = 'downloading';
      if (st.done && ['downloading', 'paused', 'queued'].includes(rec.state)) {
        try {
          await importDownload(rec, st.contentPath);
          rec.state = 'completed';
          rec.completedAt = Date.now();
          rec.seeding = !!s.seedAfterDownload;
          if (!s.seedAfterDownload && rec.client === 'builtin') await builtin.remove(rec.hash);
        } catch (e) {
          rec.state = 'failed';
          rec.error = e.message;
        }
      }
      if (rec.state === 'completed' && rec.seeding && rec.client === 'builtin' && s.seedRatioLimit > 0 && st.ratio >= s.seedRatioLimit) {
        rec.seeding = false;
        await builtin.remove(rec.hash);
      }
    }
    save();
  } finally {
    ticking = false;
  }
}

export async function pause(id) {
  const rec = get().downloads[id];
  if (!rec) return;
  await clientFor(rec.client).pause(rec.hash);
  rec.state = 'paused';
  save();
}

export async function resume(id) {
  const rec = get().downloads[id];
  if (!rec) return;
  await clientFor(rec.client).resume(rec.hash);
  rec.state = 'downloading';
  save();
}

export async function retryImport(id) {
  const rec = get().downloads[id];
  if (!rec) return;
  rec.state = 'downloading';
  rec.error = null;
  save();
  await tick();
}

export async function remove(id, deleteData = false) {
  const rec = get().downloads[id];
  if (!rec) return;
  try {
    if (rec.hash) await clientFor(rec.client).remove(rec.hash, deleteData);
  } catch {}
  if (deleteData && rec.savePath && rec.savePath.startsWith(DOWNLOADS_DIR + path.sep)) {
    await fsp.rm(rec.savePath, { recursive: true, force: true }).catch(() => {});
  }
  await fsp.rm(path.join(TORRENT_DIR, `${id}.torrent`), { force: true }).catch(() => {});
  if (rec.book?.asin && get().wanted[rec.book.asin]?.status === 'downloading') get().wanted[rec.book.asin].status = 'wanted';
  delete get().downloads[id];
  save();
}

// Re-attach built-in torrents after a restart.
export async function restore() {
  for (const rec of list()) {
    if (rec.client !== 'builtin') continue;
    const active = ['downloading', 'paused', 'queued'].includes(rec.state) || (rec.state === 'completed' && rec.seeding);
    if (!active) continue;
    const tf = path.join(TORRENT_DIR, `${rec.id}.torrent`);
    const source = rec.hasTorrentFile && fs.existsSync(tf) ? { torrentFile: await fsp.readFile(tf) } : { magnet: rec.magnet };
    if (!source.torrentFile && !source.magnet) continue;
    try {
      await builtin.add({ ...source, savePath: rec.savePath, hash: rec.hash });
      if (rec.state === 'paused') await builtin.pause(rec.hash);
    } catch (e) {
      rec.error = e.message;
    }
  }
}

// Wanted list (like Sonarr's "Wanted"): run the fallback ladder and grab the right release.
// Saves what happened on the wanted entry (outcome, note, when to try again).
export async function autoGrab(w, { budgetMs = Infinity, fromStep = 0 } = {}) {
  const s = settings();
  const h = await finder.hunt(w, { budgetMs, fromStep });
  if (!h.done) return { rec: null, hunt: h };
  w.lastSearchedAt = Date.now();
  w.searchCount = (w.searchCount || 0) + 1;
  if (h.outcome === 'found') {
    w.outcome = 'found';
    w.note = null;
    const rec = await grab({ release: h.best, book: w, requestedBy: w.requestedBy || [] });
    w.status = 'downloading';
    save();
    return { rec, hunt: h };
  }
  w.outcome = h.outcome;
  w.note = h.note;
  w.candidates = (h.possible || []).length + (h.packs || []).length;
  const every = (s.autoSearchIntervalHours || 6) * 3600000;
  w.nextSearchAt = h.retryAt || Date.now() + every;
  save();
  return { rec: null, hunt: h };
}

// Keep searching after the HTTP request has answered.
export function continueHunt(asin, fromStep) {
  const w = get().wanted[asin];
  if (!w) return;
  w.searching = true;
  save();
  autoGrab(w, { fromStep })
    .catch((e) => (w.lastError = e.message))
    .finally(() => {
      delete w.searching;
      save();
    });
}

async function wantedSweep() {
  const s = settings();
  if (!s.autoSearchWanted || !s.prowlarrUrl) return;
  const now = Date.now();
  const every = (s.autoSearchIntervalHours || 6) * 3600 * 1000;
  for (const w of Object.values(get().wanted)) {
    if (w.status !== 'wanted' || w.searching) continue;
    const due = w.nextSearchAt || (w.lastSearchedAt ? w.lastSearchedAt + every : 0);
    if (due > now) continue;
    try {
      await autoGrab(w);
    } catch (e) {
      w.lastError = e.message;
      w.nextSearchAt = now + every;
    }
    save();
  }
}

export async function start() {
  await restore();
  setInterval(() => tick().catch((e) => console.error('[downloads]', e)), 2000);
  setInterval(() => wantedSweep().catch(() => {}), 15 * 60 * 1000);
  setTimeout(() => wantedSweep().catch(() => {}), 30 * 1000);
}
