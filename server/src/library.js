// Library scanner: turns folders of audio files into "books".
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parseFile } from 'music-metadata';
import { LIBRARY_DIR, DATA_DIR } from './paths.js';
import { get, save } from './store.js';

const exec = promisify(execFile);
export const AUDIO_EXT = new Set(['.m4b', '.m4a', '.mp3', '.flac', '.ogg', '.opus', '.aac', '.wav', '.wma', '.mp4']);
const IMG_NAMES = ['cover.jpg', 'cover.jpeg', 'cover.png', 'folder.jpg', 'folder.png', 'front.jpg', 'poster.jpg'];
const COVER_DIR = path.join(DATA_DIR, 'covers');
const DISC_RE = /^(cd|disc|disk|part|pt|teil|volume|vol)[\s._-]*\d+/i;

let books = new Map();
let scanning = null;
let lastScan = null;
let hasFfprobe = null;

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export const idFor = (rel) => crypto.createHash('sha1').update(rel).digest('hex').slice(0, 12);

async function ffprobeOk() {
  if (hasFfprobe !== null) return hasFfprobe;
  try { await exec('ffprobe', ['-version']); hasFfprobe = true; } catch { hasFfprobe = false; }
  return hasFfprobe;
}

async function probe(file) {
  const out = { duration: 0, chapters: [], tags: {} };
  if (await ffprobeOk()) {
    try {
      const { stdout } = await exec('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_format', '-show_chapters', file], { maxBuffer: 20 * 1024 * 1024 });
      const j = JSON.parse(stdout);
      out.duration = Number(j.format?.duration) || 0;
      const tags = {};
      for (const [k, v] of Object.entries(j.format?.tags || {})) tags[k.toLowerCase()] = v;
      out.tags = { title: tags.album || tags.title, track: tags.title, author: tags.album_artist || tags.artist, narrator: tags.composer || tags.narrator, description: tags.comment || tags.description, series: tags.series || tags['mvnm'], year: tags.date || tags.year, asin: tags.asin || tags.audible_asin };
      out.chapters = (j.chapters || []).map((c, i) => ({ title: c.tags?.title || `Chapter ${i + 1}`, start: Number(c.start_time), end: Number(c.end_time) }));
      return out;
    } catch { /* fall through */ }
  }
  try {
    const m = await parseFile(file, { duration: false, skipCovers: true, includeChapters: true });
    out.duration = m.format.duration || 0;
    const c = m.common;
    out.tags = { title: c.album || c.title, track: c.title, author: c.albumartist || c.artist, narrator: (c.composer || [])[0], description: (c.comment || [])[0]?.text || (c.comment || [])[0], year: c.year };
    out.chapters = (m.format.chapters || []).map((ch, i, arr) => {
      const sr = m.format.sampleRate || 44100;
      const start = ch.sampleOffset / sr;
      const next = arr[i + 1];
      return { title: ch.title || `Chapter ${i + 1}`, start, end: next ? next.sampleOffset / sr : out.duration };
    });
  } catch (e) {
    console.warn('[library] cannot read', file, e.message);
  }
  return out;
}

async function extractCover(file, id) {
  const dest = path.join(COVER_DIR, `${id}.jpg`);
  if (fs.existsSync(dest)) return dest;
  try {
    const m = await parseFile(file, { duration: false });
    const pic = m.common.picture?.[0];
    if (pic) {
      await fsp.mkdir(COVER_DIR, { recursive: true });
      await fsp.writeFile(dest, pic.data);
      return dest;
    }
  } catch {}
  return null;
}

async function walkAudio(dir) {
  const out = [];
  let entries = [];
  try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walkAudio(p)));
    else if (AUDIO_EXT.has(path.extname(e.name).toLowerCase())) out.push(p);
  }
  return out;
}

// Find book roots. A book root is: a folder with bookreaderr.json, or a folder with audio files,
// or a folder whose subfolders are all "CD1 / Disc 2 / Part 3" style.
async function findBookDirs(dir, acc = []) {
  let entries = [];
  try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return acc; }
  const names = entries.map((e) => e.name);
  const subdirs = entries.filter((e) => e.isDirectory() && !e.name.startsWith('.'));
  const hasAudio = entries.some((e) => e.isFile() && AUDIO_EXT.has(path.extname(e.name).toLowerCase()));
  const isMarked = names.includes('bookreaderr.json') || names.includes('audiarr.json'); // audiarr.json = old name
  const discOnly = subdirs.length > 0 && subdirs.every((d) => DISC_RE.test(d.name));
  if (dir !== LIBRARY_DIR && (isMarked || hasAudio || discOnly)) {
    acc.push(dir);
    if (isMarked || discOnly || hasAudio) return acc;
  }
  for (const d of subdirs) await findBookDirs(path.join(dir, d.name), acc);
  return acc;
}

function guessFromPath(rel) {
  const parts = rel.split(path.sep);
  const leaf = parts[parts.length - 1];
  const clean = (s) => s.replace(/[._]/g, ' ').replace(/\s*[[(](?:unabridged|m4b|mp3|\d{2,3}\s?kbps|retail)[\])]/gi, '').replace(/\s+/g, ' ').trim();
  const dash = leaf.split(/\s+-\s+/);
  if (dash.length >= 2) return { author: clean(dash[0]), title: clean(dash.slice(1).join(' - ')) };
  if (parts.length >= 2) return { author: clean(parts[0]), title: clean(leaf) };
  return { author: null, title: clean(leaf) };
}

async function signature(files) {
  let sig = '';
  for (const f of files) {
    const st = await fsp.stat(f).catch(() => null);
    if (st) sig += `${f}:${st.size}:${st.mtimeMs};`;
  }
  return crypto.createHash('sha1').update(sig).digest('hex');
}

async function buildBook(dir) {
  const rel = path.relative(LIBRARY_DIR, dir);
  const id = idFor(rel);
  const files = (await walkAudio(dir)).sort((a, b) => collator.compare(path.relative(dir, a), path.relative(dir, b)));
  if (!files.length) return null;
  let meta = {};
  let metaFile = path.join(dir, 'bookreaderr.json');
  if (!fs.existsSync(metaFile) && fs.existsSync(path.join(dir, 'audiarr.json'))) metaFile = path.join(dir, 'audiarr.json'); // folders made before the rename
  try { meta = JSON.parse(await fsp.readFile(metaFile, 'utf8')); } catch {}
  const sig = await signature([...files, metaFile]);
  const cache = get().libraryCache;
  if (cache[rel]?.sig === sig) return cache[rel].book;

  const trackList = [];
  let offset = 0;
  let firstTags = {};
  let embeddedChapters = [];
  for (const [i, f] of files.entries()) {
    const p = await probe(f);
    if (i === 0) firstTags = p.tags;
    trackList.push({ index: i, name: path.basename(f), rel: path.relative(LIBRARY_DIR, f), duration: p.duration, start: offset, title: p.tags.track || path.parse(f).name });
    for (const c of p.chapters) embeddedChapters.push({ title: c.title, start: offset + c.start, end: offset + c.end });
    offset += p.duration;
  }
  const chapters = embeddedChapters.length > 1
    ? embeddedChapters
    : trackList.map((t, i) => ({ title: files.length === 1 ? 'Full book' : (t.title || `Part ${i + 1}`), start: t.start, end: t.start + t.duration }));

  const guess = guessFromPath(rel);
  let cover = null;
  for (const n of IMG_NAMES) if (fs.existsSync(path.join(dir, n))) { cover = path.join(dir, n); break; }
  if (!cover) {
    const anyImg = (await fsp.readdir(dir)).find((n) => /\.(jpe?g|png|webp)$/i.test(n));
    if (anyImg) cover = path.join(dir, anyImg);
  }
  if (!cover) cover = await extractCover(files[0], id);

  const stat = await fsp.stat(dir);
  const size = (await Promise.all(files.map((f) => fsp.stat(f).then((s) => s.size).catch(() => 0)))).reduce((a, b) => a + b, 0);
  const book = {
    id,
    rel,
    title: meta.title || (files.length > 1 || firstTags.title ? firstTags.title : null) || guess.title,
    subtitle: meta.subtitle || null,
    authors: meta.authors || (firstTags.author ? String(firstTags.author).split(/[;,&]/).map((s) => s.trim()).filter(Boolean) : guess.author ? [guess.author] : []),
    narrators: meta.narrators || (firstTags.narrator ? String(firstTags.narrator).split(/[;,&]/).map((s) => s.trim()).filter(Boolean) : []),
    series: meta.series || [],
    description: meta.description || firstTags.description || null,
    genres: meta.genres || [],
    asin: meta.asin || firstTags.asin || null,
    releaseDate: meta.releaseDate || firstTags.year || null,
    rating: meta.rating || null,
    coverPath: cover,
    duration: offset,
    size,
    files: trackList,
    chapters,
    addedAt: meta.importedAt || stat.birthtimeMs || stat.mtimeMs,
  };
  cache[rel] = { sig, book };
  return book;
}

export async function scan() {
  if (scanning) return scanning;
  scanning = (async () => {
    const t0 = Date.now();
    await fsp.mkdir(LIBRARY_DIR, { recursive: true });
    const dirs = await findBookDirs(LIBRARY_DIR);
    const next = new Map();
    for (const d of dirs) {
      try {
        const b = await buildBook(d);
        if (b) next.set(b.id, b);
      } catch (e) {
        console.warn('[library] failed', d, e.message);
      }
    }
    // Drop cache entries for folders that are gone.
    const cache = get().libraryCache;
    const keep = new Set([...next.values()].map((b) => b.rel));
    for (const k of Object.keys(cache)) if (!keep.has(k)) delete cache[k];
    books = next;
    lastScan = Date.now();
    save();
    console.log(`[library] scanned ${books.size} books in ${Date.now() - t0}ms`);
    return books;
  })().finally(() => { scanning = null; });
  return scanning;
}

export function all() {
  return [...books.values()];
}
export function byId(id) {
  return books.get(id) || null;
}
export function byAsin(asin) {
  return asin ? all().find((b) => b.asin === asin) || null : null;
}
export function status() {
  return { scanning: !!scanning, lastScan, count: books.size };
}

export function filePath(book, index) {
  const f = book.files[index];
  if (!f) return null;
  const abs = path.resolve(LIBRARY_DIR, f.rel);
  if (!abs.startsWith(LIBRARY_DIR + path.sep)) return null;
  return abs;
}

export async function removeBook(id, deleteFiles) {
  const b = byId(id);
  if (!b) return false;
  if (deleteFiles) {
    const abs = path.resolve(LIBRARY_DIR, b.rel);
    if (abs.startsWith(LIBRARY_DIR + path.sep)) await fsp.rm(abs, { recursive: true, force: true });
  }
  books.delete(id);
  delete get().libraryCache[b.rel];
  save();
  return true;
}
