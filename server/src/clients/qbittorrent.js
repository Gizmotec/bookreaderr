// qBittorrent WebUI API client (for people who already run qBit in their *arr stack).
import { settings } from '../store.js';

let sid = null; // full cookie pair, e.g. "SID=abc" or "QBT_SID_8080=abc" (qBittorrent 5.2+)

function base(o) {
  const s = o || settings();
  const url = (s.qbitUrl || '').replace(/\/+$/, '');
  if (!url) throw new Error('qBittorrent URL is not set.');
  return { url, username: s.qbitUsername || '', password: s.qbitPassword || '' };
}

async function login(o) {
  const { url, username, password } = base(o);
  let res;
  try {
    res = await fetch(`${url}/api/v2/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: url },
      body: new URLSearchParams({ username, password }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new Error(`Cannot reach qBittorrent at ${url}. Check the URL.`);
  }
  const text = await res.text();
  if (!res.ok || text.trim() === 'Fails.') throw new Error('qBittorrent login failed. Check username and password.');
  const cookie = res.headers.get('set-cookie') || '';
  // qBittorrent 5.2 renamed the cookie from SID to QBT_SID_<port>. Keep whatever name it sends.
  const m = cookie.match(/\b((?:QBT_)?SID(?:_\d+)?)=([^;]+)/);
  sid = m ? `${m[1]}=${m[2]}` : sid || 'SID=none';
  return sid;
}

async function api(path, { method = 'GET', body, o } = {}, retry = true) {
  const { url } = base(o);
  if (!sid) await login(o);
  const res = await fetch(`${url}${path}`, {
    method,
    body,
    headers: { Cookie: sid, Referer: url },
    signal: AbortSignal.timeout(20000),
  });
  if (res.status === 403 && retry) {
    sid = null;
    return api(path, { method, body, o }, false);
  }
  if (!res.ok) throw new Error(`qBittorrent ${res.status}`);
  const ct = res.headers.get('content-type') || '';
  return ct.includes('json') ? res.json() : res.text();
}

export async function test(o) {
  sid = null;
  await login(o);
  const version = await api('/api/v2/app/version', { o });
  sid = null;
  return { version };
}

export async function add({ magnet, torrentFile, hash }) {
  const s = settings();
  const form = new FormData();
  if (magnet) form.append('urls', magnet);
  if (torrentFile) form.append('torrents', new Blob([torrentFile], { type: 'application/x-bittorrent' }), 'release.torrent');
  if (s.qbitCategory) form.append('category', s.qbitCategory);
  if (s.qbitSavePath) form.append('savepath', s.qbitSavePath);
  form.append('tags', 'bookreaderr');
  if (s.seedAfterDownload && s.seedRatioLimit > 0) form.append('ratioLimit', String(s.seedRatioLimit));
  const out = await api('/api/v2/torrents/add', { method: 'POST', body: form });
  if (typeof out === 'string' && out.trim() === 'Fails.') {
    // Usually means "already added". That's fine if we know the hash.
    if (!hash) throw new Error('qBittorrent refused the torrent');
  }
  return { hash };
}

const STATE_PAUSED = new Set(['pausedDL', 'stoppedDL', 'pausedUP', 'stoppedUP']);

export async function status(hash) {
  const list = await api(`/api/v2/torrents/info?hashes=${hash}`);
  const t = Array.isArray(list) ? list[0] : null;
  if (!t) return null;
  return {
    name: t.name,
    size: t.size || t.total_size || 0,
    progress: t.progress,
    downloadSpeed: t.dlspeed,
    uploadSpeed: t.upspeed,
    peers: (t.num_seeds || 0) + (t.num_leechs || 0),
    ratio: t.ratio,
    eta: t.eta >= 8640000 ? null : t.eta,
    done: t.progress >= 1,
    paused: STATE_PAUSED.has(t.state),
    metadata: t.state !== 'metaDL',
    error: t.state === 'error' || t.state === 'missingFiles' ? t.state : null,
    contentPath: t.content_path || (t.save_path ? `${t.save_path}/${t.name}` : null),
  };
}

export async function pause(hash) {
  const body = new URLSearchParams({ hashes: hash });
  await api('/api/v2/torrents/stop', { method: 'POST', body }).catch(() => api('/api/v2/torrents/pause', { method: 'POST', body }));
}

export async function resume(hash) {
  const body = new URLSearchParams({ hashes: hash });
  await api('/api/v2/torrents/start', { method: 'POST', body }).catch(() => api('/api/v2/torrents/resume', { method: 'POST', body }));
}

export async function remove(hash, deleteFiles = false) {
  await api('/api/v2/torrents/delete', {
    method: 'POST',
    body: new URLSearchParams({ hashes: hash, deleteFiles: String(deleteFiles) }),
  });
}
