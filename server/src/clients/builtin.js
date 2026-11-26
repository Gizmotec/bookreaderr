// Built-in BitTorrent engine (WebTorrent). No extra apps needed.
import WebTorrent from 'webtorrent';
import { settings } from '../store.js';

let client = null;
const AUDIO_RE = /\.(m4b|m4a|mp3|flac|ogg|opus|aac|wav|wma|mp4)$/i;
const isAudio = (f) => AUDIO_RE.test(f.name);

function getClient() {
  if (client) return client;
  const s = settings();
  client = new WebTorrent({
    torrentPort: Number(process.env.TORRENT_PORT || 6881),
    dhtPort: Number(process.env.TORRENT_PORT || 6881),
    downloadLimit: s.maxDownloadKbps > 0 ? s.maxDownloadKbps * 1024 : -1,
    uploadLimit: s.maxUploadKbps > 0 ? s.maxUploadKbps * 1024 : -1,
  });
  client.on('error', (err) => console.error('[torrent] client error:', err.message));
  return client;
}

export function applyLimits() {
  if (!client) return;
  const s = settings();
  client.throttleDownload(s.maxDownloadKbps > 0 ? s.maxDownloadKbps * 1024 : -1);
  client.throttleUpload(s.maxUploadKbps > 0 ? s.maxUploadKbps * 1024 : -1);
}

function find(hash) {
  return getClient().torrents.find((t) => t.infoHash === hash) || null;
}

export async function add({ magnet, torrentFile, savePath, hash }) {
  const c = getClient();
  const existing = hash && find(hash);
  if (existing) return { hash: existing.infoHash };
  return new Promise((resolve, reject) => {
    const t = c.add(torrentFile || magnet, { path: savePath }, (tor) => resolve({ hash: tor.infoHash }));
    t.on('error', (e) => reject(e));
    // If metadata takes a while, resolve as soon as the info hash is known.
    if (t.infoHash) resolve({ hash: t.infoHash });
    else t.once('infoHash', () => resolve({ hash: t.infoHash }));
  });
}

export async function status(hash) {
  const t = find(hash);
  if (!t) return null;
  const ready = !!t.name && t.length > 0;
  return {
    name: t.name || null,
    size: t.length || 0,
    progress: ready ? t.progress : 0,
    downloadSpeed: t.downloadSpeed,
    uploadSpeed: t.uploadSpeed,
    peers: t.numPeers,
    ratio: t.ratio,
    eta: Number.isFinite(t.timeRemaining) ? Math.round(t.timeRemaining / 1000) : null,
    // Count as done once every audio file is complete (some torrents have junk files nobody seeds).
    done: ready && (t.done || (t.files.some(isAudio) && t.files.filter(isAudio).every((f) => f.done))),
    paused: t.paused,
    metadata: ready,
    contentPath: t.path && t.name ? `${t.path}/${t.name}` : null,
  };
}

export async function pause(hash) {
  const t = find(hash);
  if (t) { t.pause(); t.wires.forEach((w) => w.destroy()); }
}

export async function resume(hash) {
  const t = find(hash);
  if (t) t.resume();
}

export async function remove(hash) {
  const t = find(hash);
  if (!t) return;
  await new Promise((r) => t.destroy({ destroyStore: false }, () => r()));
}

export function shutdown() {
  if (client) client.destroy();
}
