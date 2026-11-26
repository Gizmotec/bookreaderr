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

export const norm = (s) => (s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/['’]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'into', 'your', 'you', 'are', 'how', 'what', 'that', 'this', 'novel', 'book', 'audiobook', 'edition', 'unabridged']);
// Significant words. Numbers always count ("Tutorial 7" must not match books 1-3).
const words = (s) => norm(s).split(' ').filter((w) => (w.length > 1 || /\d/.test(w)) && !STOP.has(w));
const ARTICLES = new Set(['the', 'a', 'an']);
const CONNECTORS = new Set(['of', 'and', 'in', 'on', 'to', 'the', 'from', 'for', 'with', 'at', 'a', 'an']);
const TAGS = new Set(['by', 'audiobook', 'audio', 'unabridged', 'mp3', 'm4b', 'aac', 'flac', 'read', 'narrated', 'ebook', 'retail', 'www', 'com', 'org']);

// Store titles carry extra words that torrent names almost never have:
// "(Brutes of Bristlebrook Trilogy Book 4)", ": A LitRPG Adventure", "[Dramatized Adaptation]".
export function cleanTitle(t) {
  return String(t || '')
    .replace(/\(.*?\)|\[.*?\]/g, ' ')
    .split(/\s*[:–—]\s*|\s+-\s+/)[0]
    .replace(/\b(a|an)\s+novel\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
export const surname = (name) => norm(name).split(' ').filter((w) => w.length > 1).pop() || '';

function detectFormat(title) {
  const t = title.toLowerCase();
  if (/\bm4b\b/.test(t)) return 'm4b';
  if (/\bflac\b/.test(t)) return 'flac';
  if (/\bm4a\b|\baac\b/.test(t)) return 'm4a';
  if (/\bmp3\b|\d{2,3}\s?kbps|\bcbr\b|\bvbr\b/.test(t)) return 'mp3';
  if (/\bepub\b|\bpdf\b|\bmobi\b|\bazw3?\b|\bebook\b|\bcbz\b/.test(t)) return 'ebook';
  return null;
}

// Newznab category groups. Audio (3000) and Books (7000) are what we want; "Other" (8000)
// and no category are allowed too, because many public sites file audiobooks there.
const BAD_CATS = [1000, 2000, 4000, 5000, 6000]; // console, movies, PC/games, TV, XXX
const catGroup = (id) => Math.floor(id / 1000) * 1000;
function categoryKind(cats) {
  const ids = (cats || []).map((c) => c.id).filter((id) => id < 100000);
  if (ids.includes(3030)) return 'audiobook';
  if (!ids.length) return 'unknown';
  if (ids.some((id) => catGroup(id) === 3000 || catGroup(id) === 7000 || catGroup(id) === 8000)) return 'ok';
  if (ids.every((id) => BAD_CATS.includes(catGroup(id)))) return 'bad';
  return 'ok';
}
const VIDEO = /\b(1080p|720p|2160p|480p|x264|x265|h264|h265|hevc|bluray|blu ray|webrip|web dl|hdtv|dvdrip|bdrip|s\d{1,2}e\d{1,2}|season \d+|complete series)\b/;
// Signs that a release is an audiobook. Plain "mp3" or "kbps" do not count: music has them too.
const AUDIO_HINT = /\b(audiobook|audiobooks|audio book|audibook|unabridged|abridged|narrated|read by|m4b|aax|audible)\b/;

// How well a release matches the book. Looks at three things:
// - titleHit: share of the title's significant words found in the release name
// - phrase: the title appears as one phrase, not inside a longer, different title
//   ("The Woods" must not match "The Boy from the Woods")
// - author: an author's surname is in the release name
function relevance(r, book) {
  const t = norm(r.title);
  const toks = t.split(' ');
  const want = words(cleanTitle(book.title));
  const authorToks = new Set((book.authors || []).flatMap((a) => norm(a).split(' ')));
  // Words that may stand before the title: author, series name and number ("Bobiverse 6 The Infinite Extent").
  const series = (book.series || [])[0];
  const okBefore = new Set([...authorToks, ...(series?.title ? norm(series.title).split(' ') : []), 'book', 'vol', 'volume', 'part', 'series']);
  const subtitleWords = words(book.subtitle || '');
  const authors = [...(book.authors || [])].map(surname).filter(Boolean);
  const author = authors.some((a) => new RegExp(`\\b${a}\\b`).test(t));
  if (!want.length) return { titleHit: 1, author, phrase: true, shortTitle: true };
  const hit = want.filter((w) => new RegExp(`\\b${w}\\b`).test(t)).length / want.length;
  const numbersOk = want.filter((w) => /\d/.test(w)).every((w) => new RegExp(`\\b0*${w.replace(/^0+/, '')}\\b`).test(t));

  // Phrase check: find the title words in a row, then look at the words around them.
  let ph = norm(cleanTitle(book.title)).split(' ');
  while (ph.length > 1 && ARTICLES.has(ph[0])) ph = ph.slice(1);
  let phrase = false;
  for (let i = 0; i + ph.length <= toks.length && !phrase; i++) {
    if (ph.some((w, j) => toks[i + j] !== w)) continue;
    const before = toks.slice(0, i).filter((w) => !okBefore.has(w) && !TAGS.has(w) && !ARTICLES.has(w) && !/^\d+$/.test(w) && w.length > 1);
    const next = toks[i + ph.length];
    // A connector after a short title means a longer, different title ("Secrets of ...")
    // unless what follows is this book's own subtitle ("Vietnam: An Epic Tragedy").
    const rest = toks.slice(i + ph.length, i + ph.length + 8).join(' ');
    const ownSubtitle = subtitleWords.length > 0 && subtitleWords.filter((w) => new RegExp(`\\b${w}\\b`).test(rest)).length / subtitleWords.length >= 0.6;
    phrase = before.length === 0 && !(next && CONNECTORS.has(next) && want.length <= 3 && !ownSubtitle);
  }
  return { titleHit: hit, author, phrase, numbersOk, shortTitle: want.length <= 2 };
}

function score(r, book) {
  const s = settings();
  const t = norm(r.title);
  let sc = Math.min(30, Math.log2((r.seeders || 0) + 1) * 6);
  if (book) {
    const rel = r.rel;
    sc += rel.titleHit * 35;
    if (rel.phrase) sc += 15;
    if (rel.author) sc += 25;
    if (!rel.numbersOk) sc -= 30;
    const series = book.series?.[0];
    if (series?.sequence && new RegExp(`\\b0?${String(series.sequence).replace('.', '\\.')}\\b`).test(t)) sc += 5;
  }
  if (r.kind === 'audiobook') sc += 15;
  if (AUDIO_HINT.test(t)) sc += 10;
  const fmt = r.format;
  const pref = s.preferredFormats || [];
  if (fmt && pref.includes(fmt)) sc += (pref.length - pref.indexOf(fmt)) * 3;
  if (/\babridged\b/.test(t) && !/\bunabridged\b/.test(t)) sc -= 10;
  return Math.round(sc);
}

// A release is good enough to grab on its own when it clearly is this book.
export function isConfident(r, book, minSeeders = 1) {
  if ((r.seeders || 0) < minSeeders || r.format === 'ebook' || r.kind === 'bad' || r.video) return false;
  const rel = r.rel;
  if (!rel || !rel.numbersOk) return false;
  const hinted = r.kind === 'audiobook' || AUDIO_HINT.test(norm(r.title));
  // Short or common titles ("Secrets", "The Woods"): exact phrase AND the author.
  if (rel.shortTitle) return rel.phrase && rel.author;
  // Longer titles: most words, plus the author or a clear audiobook sign.
  if (rel.titleHit < 0.8 && !rel.phrase) return false;
  return rel.author || (hinted && rel.phrase);
}

export async function rawSearch(query, categories = []) {
  const params = new URLSearchParams({ query, type: 'search', limit: '100' });
  for (const c of categories) params.append('categories', String(c));
  try {
    return await api(`/api/v1/search?${params}`);
  } catch (e) {
    if (/not set up|API key|Cannot reach/.test(e.message)) throw e;
    return []; // one slow or broken query should not sink the others
  }
}

function shape(r, book) {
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
    kind: categoryKind(r.categories),
    video: VIDEO.test(norm(r.title)),
  };
  if (book) {
    // Judge against the book's own title, and against its titles in other stores (if known).
    const variants = [book, ...(book._alts || []).map((a) => ({ ...book, title: a.title, subtitle: a.subtitle }))];
    const rank = (x) => (x.numbersOk ? 8 : 0) + (x.phrase ? 4 : 0) + (x.author ? 2 : 0) + x.titleHit;
    out.rel = variants.map((v) => relevance(out, v)).reduce((a, b) => (rank(b) > rank(a) ? b : a));
  }
  out.score = score(out, book);
  if (book) out.confident = isConfident(out, book, settings().minSeeders || 1);
  return out;
}

export function mergeShape(lists, book) {
  const seen = new Map();
  for (const list of lists)
    for (const r of list) {
      if (r.protocol !== 'torrent') continue;
      const key = (r.infoHash || '').toLowerCase() || `${r.indexerId}:${r.guid}`;
      if (!seen.has(key) || (r.seeders || 0) > (seen.get(key).seeders || 0)) seen.set(key, r);
    }
  return [...seen.values()]
    .map((r) => shape(r, book))
    .filter((r) => r.kind !== 'bad' && !r.video && r.format !== 'ebook')
    .sort((a, b) => (b.confident ? 1 : 0) - (a.confident ? 1 : 0) || b.score - a.score);
}

// Find releases for a book from the catalog. Several short searches, no category
// filter (many public sites do not tag audiobooks), merged and then filtered here.
export async function findForBook(book) {
  const title = cleanTitle(book.title);
  const author = (book.authors || [])[0] || '';
  const last = surname(author);
  const full = String(book.title || '').trim();
  const queries = new Map();
  queries.set(`${title} ${last}`.trim(), []);
  queries.set(title, []);
  if (author) queries.set(`${title} ${author}`, [3030]);
  const series = book.series?.[0];
  if (series?.title && series.sequence) queries.set(`${cleanTitle(series.title)} ${series.sequence}`, []);
  if (full !== title && full.length < 80) queries.set(full.replace(/[()[\]:]/g, ' ').replace(/\s+/g, ' ').trim(), []);
  const lists = await Promise.all([...queries].filter(([q]) => q.length > 1).map(([q, c]) => rawSearch(q, c)));
  return mergeShape(lists, book);
}

// Free text search (the "Search indexers" button). No category filter, junk removed.
export async function search(query, book) {
  if (book && !query) return findForBook(book);
  const lists = await Promise.all([rawSearch(query, []), rawSearch(query, settings().prowlarrCategories || [3030])]);
  return mergeShape(lists, book);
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

// For tests: judge one release name against a book.
export const _judge = (title, book, extra = {}) => shape({ title, seeders: 20, protocol: 'torrent', categories: [], ...extra }, book);
