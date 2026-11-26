// Tiny JSON-file database. Good enough for a single-household self-hosted app.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './paths.js';

const DB_FILE = path.join(DATA_DIR, 'db.json');

const DEFAULTS = {
  settings: {
    audibleRegion: 'us',
    prowlarrUrl: '',
    prowlarrApiKey: '',
    prowlarrCategories: [3030],
    downloadClient: 'builtin', // 'builtin' | 'qbittorrent'
    qbitUrl: '',
    qbitUsername: '',
    qbitPassword: '',
    qbitCategory: 'bookreaderr',
    qbitSavePath: '', // path as seen by qBittorrent; empty = qBit default
    qbitPathRemote: '', // remote path mapping: qBit sees files here...
    qbitPathLocal: '', // ...and Bookreaderr sees the same files here
    seedAfterDownload: true,
    seedRatioLimit: 1.0,
    maxDownloadKbps: 0,
    maxUploadKbps: 0,
    autoSearchWanted: true,
    autoSearchIntervalHours: 6,
    preferredFormats: ['m4b', 'mp3', 'flac'],
    minSeeders: 1,
  },
  wanted: {}, // asin -> { asin, title, authors, cover, addedAt, lastSearchedAt, status, requestedBy: [userId] }
  downloads: {}, // id -> download record
  libraryCache: {}, // dir -> { mtime, book }
  users: {}, // id -> { id, username, role, pass, sv, books: [bookId], asins: [asin] }
  userData: {}, // userId -> { progress: { bookId: {...} }, bookmarks: { bookId: [...] } }
  invites: {}, // code -> { code, role, createdBy, expiresAt }
  setupDone: false,
};

let db = null;
let saveTimer = null;

export function load() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  try {
    const raw = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    db = { ...structuredClone(DEFAULTS), ...raw };
    db.settings = { ...DEFAULTS.settings, ...(raw.settings || {}) };
    // Keep old single-user progress until the first admin claims it.
    if (raw.progress) db.progress = raw.progress;
    if (raw.bookmarks) db.bookmarks = raw.bookmarks;
  } catch {
    db = structuredClone(DEFAULTS);
  }
  return db;
}

export function get() {
  if (!db) load();
  return db;
}

export function save(immediate = false) {
  if (immediate) return flush();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 500);
}

function flush() {
  clearTimeout(saveTimer);
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

export function settings() {
  return get().settings;
}

export function updateSettings(patch) {
  const s = get().settings;
  for (const [k, v] of Object.entries(patch)) {
    if (k in DEFAULTS.settings) s[k] = v;
  }
  save();
  return s;
}

process.on('SIGINT', () => { try { flush(); } catch {} process.exit(0); });
process.on('SIGTERM', () => { try { flush(); } catch {} process.exit(0); });
