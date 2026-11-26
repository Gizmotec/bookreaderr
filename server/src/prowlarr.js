// Prowlarr integration: search all your indexers at once.
import { settings } from './store.js';

function base() {
  const s = settings();
  if (!s.prowlarrUrl || !s.prowlarrApiKey) throw new Error('Prowlarr is not set up. Add the URL and API key in Settings.');
  return { url: s.prowlarrUrl.replace(/\/+$/, ''), key: s.prowlarrApiKey };
}

async function api(path, opts = {}, override) {
  const { url, key } = override || base();
  let res;
  try {
    res = await fetch(`${url}${path}`, {
      ...opts,
      headers: { 'X-Api-Key': key, Accept: 'application/json', ...(opts.headers || {}) },
      signal: AbortSignal.timeout(opts.timeout || 90000),
    });
  } catch (e) {
    throw new Error(e.name === 'TimeoutError' ? 'Prowlarr took too long to answer.' : `Cannot reach Prowlarr at ${url}. Check the URL.`);
  }
  if (res.status === 401) throw new Error('Prowlarr rejected the API key.');
  if (!res.ok) throw new Error(`Prowlarr ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

export async function test(url, key) {
  const status = await api('/api/v1/system/status', { timeout: 10000 }, { url: url.replace(/\/+$/, ''), key });
  const indexers = await api('/api/v1/indexer', { timeout: 10000 }, { url: url.replace(/\/+$/, ''), key });
  return { version: status.version, indexers: indexers.filter((i) => i.enable).length };
}

const norm = (s) => (s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

function detectFormat(title) {
  const t = title.toLowerCase();
  if (/\bm4b\b/.test(t)) return 'm4b';
  if (/\bflac\b/.test(t)) return 'flac';
  if (/\bm4a\b|\baac\b/.test(t)) return 'm4a';
  if (/\bmp3\b|\d{2,3}\s?kbps|cbr|vbr/.test(t)) return 'mp3';
  if (/\bepub\b|\bpdf\b|\bmobi\b|\bazw3?\b|ebook/.test(t)) return 'ebook';
  return null;
}

function score(r, book) {
  const s = settings();
  let sc = Math.log2((r.seeders || 0) + 1) * 10;
  const t = norm(r.title);
  if (book) {
    const words = norm(book.title).split(' ').filter((w) => w.length > 2);
    const hit = words.filter((w) => t.includes(w)).length;
    sc += words.length ? (hit / words.length) * 40 : 0;
    const author = norm((book.authors || [])[0] || '').split(' ').pop();
    if (author && t.includes(author)) sc += 15;
  }
  const fmt = r.format;
  const pref = s.preferredFormats || [];
  if (fmt && pref.includes(fmt)) sc += (pref.length - pref.indexOf(fmt)) * 6;
  if (fmt === 'ebook') sc -= 100;
  if (/abridged/.test(t) && !/unabridged/.test(t)) sc -= 10;
  return Math.round(sc);
}

export async function search(query, book) {
  const s = settings();
  const params = new URLSearchParams({ query, type: 'search', limit: '100' });
  for (const c of s.prowlarrCategories || [3030]) params.append('categories', String(c));
  const results = await api(`/api/v1/search?${params}`);
  return results
    .filter((r) => r.protocol === 'torrent')
    .map((r) => {
      const out = {
        guid: r.guid,
        title: r.title,
        size: r.size,
        seeders: r.seeders ?? 0,
        leechers: r.leechers ?? 0,
        indexer: r.indexer,
        indexerId: r.indexerId,
        downloadUrl: r.downloadUrl || null,
        magnetUrl: r.magnetUrl || null,
        infoUrl: r.infoUrl || null,
        infoHash: r.infoHash || null,
        publishDate: r.publishDate,
        format: detectFormat(r.title),
      };
      out.score = score(out, book);
      return out;
    })
    .sort((a, b) => b.score - a.score);
}

// Turn a release into something a torrent client can take: a magnet link or a .torrent file buffer.
export async function resolveTorrent(release) {
  if (release.magnetUrl && release.magnetUrl.startsWith('magnet:')) return { magnet: release.magnetUrl };
  const url = release.downloadUrl || release.magnetUrl;
  if (!url) throw new Error('Release has no download link');
  if (url.startsWith('magnet:')) return { magnet: url };
  let current = url;
  for (let i = 0; i < 5; i++) {
    const res = await fetch(current, { redirect: 'manual', signal: AbortSignal.timeout(30000) });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) break;
      if (loc.startsWith('magnet:')) return { magnet: loc };
      current = new URL(loc, current).toString();
      continue;
    }
    if (!res.ok) throw new Error(`Could not fetch torrent (${res.status})`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf[0] !== 0x64) {
      const text = buf.toString('utf8', 0, 200);
      if (text.startsWith('magnet:')) return { magnet: text.trim() };
      throw new Error('Indexer did not return a valid .torrent file');
    }
    return { torrentFile: buf };
  }
  throw new Error('Too many redirects fetching torrent');
}
