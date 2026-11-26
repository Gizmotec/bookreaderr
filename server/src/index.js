import express from 'express';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'node:path';
import { PORT, WEB_DIST, LIBRARY_DIR, DOWNLOADS_DIR, DATA_DIR } from './paths.js';
import * as store from './store.js';
import * as audible from './audible.js';
import * as prowlarr from './prowlarr.js';
import * as finder from './finder.js';
import * as library from './library.js';
import * as downloads from './downloads.js';
import * as qbit from './clients/qbittorrent.js';
import * as builtin from './clients/builtin.js';
import * as auth from './auth.js';

store.load();
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());
app.use(auth.attach);
auth.routes(app);
app.use(auth.guard);
const admin = auth.adminOnly;

const wrap = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((e) => {
    console.error(`[api] ${req.method} ${req.path}:`, e.message);
    if (!res.headersSent) res.status(e.status || 500).json({ error: e.message });
  });

// ---------- helpers ----------
const db = () => store.get();
const isAdmin = (req) => req.user?.role === 'admin';
const mine = (req) => auth.userData(req.user.id);

// Book ids and ASINs that at least one person has in their library.
function claimed() {
  const ids = new Set();
  const asins = new Set();
  for (const u of Object.values(auth.users())) {
    for (const id of u.books || []) ids.add(id);
    for (const a of u.asins || []) asins.add(a);
  }
  return { ids, asins };
}
// A book is in my library if I asked for it, added it, or listened to it.
// Books nobody claimed (for example files you copied in by hand) show up for admins.
function isMine(req, b, c) {
  const u = req.user;
  if ((u.books || []).includes(b.id) || (b.asin && (u.asins || []).includes(b.asin)) || mine(req).progress[b.id]) return true;
  if (u.role !== 'admin' || (u.hidden || []).includes(b.id)) return false;
  c ||= claimed();
  return !c.ids.has(b.id) && !(b.asin && c.asins.has(b.asin));
}
function publicBook(b, req, c) {
  if (!b) return null;
  const { coverPath, ...rest } = b;
  let v = 0;
  try {
    v = Math.round(fs.statSync(coverPath).mtimeMs);
  } catch {}
  return { ...rest, cover: coverPath ? `/api/library/${b.id}/cover?v=${v}` : null, progress: mine(req).progress[b.id] || null, mine: isMine(req, b, c) };
}
function claimAsin(req, asin) {
  if (!asin) return;
  const u = req.user;
  u.asins ||= [];
  if (!u.asins.includes(asin)) u.asins.push(asin);
}
const canTouch = (req, d) => isAdmin(req) || (d.requestedBy || []).includes(req.user.id);
function activeDownloadFor(asin) {
  return asin ? downloads.list().find((d) => d.book?.asin === asin && d.state !== 'failed' && d.state !== 'completed') || null : null;
}
function decorate(items) {
  return items.map((b) => {
    const lib = library.byAsin(b.asin);
    return { ...b, inLibrary: lib ? lib.id : null, wanted: !!db().wanted[b.asin], downloading: !!activeDownloadFor(b.asin) };
  });
}

// ---------- discover ----------
const HOME_SHELVES = [
  { key: 'scifi', match: /science fiction|sci-fi/i, title: 'Sci‑Fi & Fantasy' },
  { key: 'mystery', match: /mystery|thriller/i, title: 'Mystery & Thrillers' },
  { key: 'lit', match: /literature/i, title: 'Literature & Fiction' },
  { key: 'bio', match: /biograph/i, title: 'Biographies & Memoirs' },
  { key: 'self', match: /personal development|self/i, title: 'Self Development' },
  { key: 'history', match: /^history/i, title: 'History' },
  { key: 'romance', match: /romance/i, title: 'Romance' },
  { key: 'business', match: /business/i, title: 'Business & Careers' },
  { key: 'comedy', match: /comedy/i, title: 'Comedy & Humor' },
  { key: 'health', match: /health/i, title: 'Health & Wellness' },
  { key: 'science', match: /science & engineering/i, title: 'Science' },
  { key: 'politics', match: /politics/i, title: 'Politics & Society' },
  { key: 'teen', match: /teen/i, title: 'Teen & Young Adult' },
  { key: 'kids', match: /children/i, title: "Children's" },
];

app.get('/api/discover/home', wrap(async (req, res) => {
  const cats = await audible.categories().catch(() => []);
  const shelves = await Promise.all(
    HOME_SHELVES.map(async (s) => {
      const cat = cats.find((c) => s.match.test(c.name));
      if (!cat) return null;
      const items = await audible.shelf({ categoryId: cat.id, sort: 'BestSellers', num: 50 }).catch(() => []);
      return { key: s.key, title: s.title, categoryId: cat.id, items: decorate(items) };
    })
  );
  const newRel = cats.find((c) => /literature/i.test(c.name));
  const fresh = newRel ? await audible.shelf({ categoryId: newRel.id, sort: '-ReleaseDate', num: 40 }).catch(() => []) : [];
  const out = shelves.filter((s) => s && s.items.length);
  const today = new Date().toISOString().slice(0, 10);
  const released = fresh.filter((b) => !b.releaseDate || b.releaseDate <= today).slice(0, 20);
  if (released.length) out.splice(1, 0, { key: 'new', title: 'New Releases', items: decorate(released) });
  res.json({ shelves: out, categories: cats });
}));

// One cover per genre for the "Browse genres" tiles. Each genre gets a different book.
let genreArt = null;
app.get('/api/discover/genre-art', wrap(async (req, res) => {
  if (genreArt && Date.now() - genreArt.at < 6 * 3600 * 1000) return res.json(genreArt.map);
  const cats = await audible.categories().catch(() => []);
  const lists = await Promise.all(cats.map((c) => audible.shelf({ categoryId: c.id, num: 10 }).catch(() => [])));
  const used = new Set();
  const map = {};
  cats.forEach((c, i) => {
    const pick = lists[i].find((b) => b.cover && !used.has(b.cover)) || lists[i].find((b) => b.cover);
    if (pick) {
      used.add(pick.cover);
      map[c.id] = pick.cover;
    }
  });
  if (Object.keys(map).length) genreArt = { at: Date.now(), map };
  res.json(map);
}));

app.get('/api/discover/categories', wrap(async (req, res) => res.json(await audible.categories())));

// ?page=0,1,2... gives 50 books per page. Audible has thousands per genre.
app.get('/api/discover/category/:id', wrap(async (req, res) => {
  const sort = req.query.sort === 'new' ? '-ReleaseDate' : req.query.sort === 'rating' ? 'AvgRating' : 'BestSellers';
  const page = Math.min(Math.max(Number(req.query.page) || 0, 0), 40);
  let items = await audible.shelf({ categoryId: req.params.id, sort, num: 50, page });
  if (sort === '-ReleaseDate') {
    const today = new Date().toISOString().slice(0, 10);
    items = items.filter((b) => !b.releaseDate || b.releaseDate <= today);
  }
  res.json(decorate(items));
}));

app.get('/api/discover/category/:id/subs', wrap(async (req, res) => res.json(await audible.subcategories(req.params.id).catch(() => []))));

// "Because you have X": books that people who got X also got. Uses this user's own library.
app.get('/api/discover/for-you', wrap(async (req, res) => {
  const c = claimed();
  const mine = library
    .all()
    .filter((b) => b.asin && isMine(req, b, c))
    .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))
    .slice(0, 4);
  const have = new Set(library.all().map((b) => b.asin).filter(Boolean));
  const seen = new Set();
  const shelves = (
    await Promise.all(
      mine.map(async (b) => {
        const [also, author] = await Promise.all([audible.similar(b.asin, 'RawSimilarities', 30), audible.similar(b.asin, 'ByTheSameAuthor', 20)]);
        const items = [...also, ...author].filter((x) => !have.has(x.asin) && !seen.has(x.asin) && seen.add(x.asin));
        return items.length >= 4 ? { key: `because-${b.asin}`, title: `Because you have ${b.title}`, items: decorate(items) } : null;
      })
    )
  ).filter(Boolean);
  res.json({ shelves });
}));

app.get('/api/discover/search', wrap(async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json({ total: 0, items: [] });
  const r = await audible.search(q, Number(req.query.page) || 0);
  res.json({ total: r.total, items: decorate(r.items) });
}));

app.get('/api/book/:asin', wrap(async (req, res) => {
  const book = await audible.product(req.params.asin);
  if (!book) return res.status(404).json({ error: 'Not found' });
  const [series, author] = await Promise.all([
    book.series.length ? audible.similar(book.asin, 'InTheSameSeries') : [],
    audible.similar(book.asin, 'ByTheSameAuthor'),
  ]);
  const [decorated] = decorate([book]);
  res.json({
    ...decorated,
    download: activeDownloadFor(book.asin),
    seriesBooks: decorate(series),
    authorBooks: decorate(author.filter((b) => b.asin !== book.asin)),
  });
}));

// ---------- releases / grab ----------
app.get('/api/releases', wrap(async (req, res) => {
  const book = req.query.asin ? await audible.product(String(req.query.asin)).catch(() => null) : null;
  const q = String(req.query.q || '').trim();
  // deep=1 runs the whole fallback ladder (author, series, other stores...).
  if (book && !q && req.query.deep === '1') {
    const w = db().wanted[book.asin];
    const h = await finder.hunt({ ...book, ...(w ? { requestedBy: w.requestedBy } : {}) });
    const list = h.results || [];
    return res.json(h.outcome === 'found' ? list : [...list.filter((r) => r.pack), ...list.filter((r) => !r.pack)]);
  }
  if (book && !q) return res.json(await prowlarr.findForBook(book));
  if (!q) return res.json([]);
  res.json(await prowlarr.search(q, book));
}));

app.post('/api/grab', wrap(async (req, res) => {
  const { release, book, magnet } = req.body || {};
  if (!release && !magnet) return res.status(400).json({ error: 'Nothing to download' });
  if (magnet && !/^(magnet:\?|https?:\/\/)/i.test(magnet)) return res.status(400).json({ error: 'Paste a magnet link or a .torrent URL' });
  claimAsin(req, book?.asin);
  const w = book?.asin && db().wanted[book.asin];
  if (w && !(w.requestedBy ||= []).includes(req.user.id)) w.requestedBy.push(req.user.id);
  res.json(await downloads.grab({ release, book, magnet, requestedBy: [req.user.id] }));
}));

// ---------- downloads ----------
const userName = (id) => auth.users()[id]?.username;
app.get('/api/downloads', (req, res) =>
  res.json(downloads.list().filter((d) => canTouch(req, d)).map((d) => ({ ...d, requestedByNames: (d.requestedBy || []).map(userName).filter(Boolean) })))
);
const ownDownload = (req, res, next) => {
  const d = db().downloads[req.params.id];
  if (!d) return res.status(404).json({ error: 'Not found' });
  if (!canTouch(req, d)) return res.status(403).json({ error: 'This is not your download.' });
  next();
};
app.post('/api/downloads/:id/pause', ownDownload, wrap(async (req, res) => { await downloads.pause(req.params.id); res.json({ ok: true }); }));
app.post('/api/downloads/:id/resume', ownDownload, wrap(async (req, res) => { await downloads.resume(req.params.id); res.json({ ok: true }); }));
app.post('/api/downloads/:id/retry', ownDownload, wrap(async (req, res) => { await downloads.retryImport(req.params.id); res.json({ ok: true }); }));
app.delete('/api/downloads/:id', ownDownload, wrap(async (req, res) => {
  const d = db().downloads[req.params.id];
  // A member who shares a download with others only leaves it.
  if (!isAdmin(req) && (d.requestedBy || []).length > 1) {
    d.requestedBy = d.requestedBy.filter((u) => u !== req.user.id);
    store.save();
    return res.json({ ok: true });
  }
  await downloads.remove(req.params.id, req.query.deleteData === '1');
  res.json({ ok: true });
}));

// ---------- wanted ----------
const seesWanted = (req, w) => isAdmin(req) || (w.requestedBy || []).includes(req.user.id);
app.get('/api/wanted', (req, res) =>
  res.json(
    Object.values(db().wanted)
      .filter((w) => seesWanted(req, w))
      .map((w) => ({ ...w, requestedByNames: (w.requestedBy || []).map(userName).filter(Boolean) }))
      .sort((a, b) => b.addedAt - a.addedAt)
  )
);
app.post('/api/wanted', wrap(async (req, res) => {
  const b = req.body?.book;
  if (!b?.asin) return res.status(400).json({ error: 'Missing book' });
  const prev = db().wanted[b.asin];
  if (prev) {
    if (!(prev.requestedBy ||= []).includes(req.user.id)) prev.requestedBy.push(req.user.id);
  } else {
    db().wanted[b.asin] = { ...b, addedAt: Date.now(), status: 'wanted', lastSearchedAt: null, requestedBy: [req.user.id] };
  }
  claimAsin(req, b.asin);
  store.save();
  res.json(db().wanted[b.asin]);
}));
app.delete('/api/wanted/:asin', (req, res) => {
  const w = db().wanted[req.params.asin];
  if (w) {
    w.requestedBy = (w.requestedBy || []).filter((u) => u !== req.user.id);
    if (isAdmin(req) || !w.requestedBy.length) delete db().wanted[req.params.asin];
  }
  const u = req.user;
  u.asins = (u.asins || []).filter((a) => a !== req.params.asin || library.byAsin(a));
  store.save();
  res.json({ ok: true });
});
app.post('/api/wanted/:asin/search', wrap(async (req, res) => {
  const w = db().wanted[req.params.asin];
  if (!w || !seesWanted(req, w)) return res.status(404).json({ error: 'Not in wanted list' });
  if (w.searching) return res.json({ grabbed: false, searching: true });
  // Try the quick steps now. If they take longer than ~25 s, keep going in the background.
  const { rec, hunt } = await downloads.autoGrab(w, { budgetMs: 25000 });
  if (!hunt.done) {
    downloads.continueHunt(w.asin, hunt.nextStep);
    return res.json({ grabbed: false, searching: true });
  }
  res.json({ grabbed: !!rec, download: rec?.id ? rec : null, outcome: w.outcome || hunt.outcome, note: w.note || null, candidates: w.candidates || 0, step: hunt.step || null });
}));

// ---------- library ----------
app.get('/api/library', (req, res) => {
  const c = claimed();
  res.json({ ...library.status(), books: library.all().map((b) => publicBook(b, req, c)) });
});
app.post('/api/library/scan', admin, wrap(async (req, res) => { await library.scan(); res.json(library.status()); }));
app.get('/api/library/:id', (req, res) => {
  const b = library.byId(req.params.id);
  if (!b) return res.status(404).json({ error: 'Not found' });
  res.json({ ...publicBook(b, req), bookmarks: mine(req).bookmarks[b.id] || [] });
});
// Add a book that is already on the server to my library, or take it out (files stay).
app.post('/api/library/:id/mine', (req, res) => {
  const b = library.byId(req.params.id);
  if (!b) return res.status(404).json({ error: 'Not found' });
  const u = req.user;
  u.books ||= [];
  if (!u.books.includes(b.id)) u.books.push(b.id);
  u.hidden = (u.hidden || []).filter((id) => id !== b.id);
  store.save();
  res.json({ ok: true });
});
app.delete('/api/library/:id/mine', (req, res) => {
  const b = library.byId(req.params.id);
  const u = req.user;
  u.books = (u.books || []).filter((id) => id !== req.params.id);
  if (b?.asin) u.asins = (u.asins || []).filter((a) => a !== b.asin);
  delete mine(req).progress[req.params.id];
  delete mine(req).bookmarks[req.params.id];
  // Keep admins from seeing it again as an "unclaimed" book.
  if (isAdmin(req)) (u.hidden ||= []).includes(req.params.id) || u.hidden.push(req.params.id);
  store.save();
  res.json({ ok: true });
});
app.delete('/api/library/:id', admin, wrap(async (req, res) => {
  await library.removeBook(req.params.id, req.query.deleteFiles === '1');
  for (const d of Object.values(db().userData || {})) {
    delete d.progress[req.params.id];
    delete d.bookmarks[req.params.id];
  }
  for (const u of Object.values(auth.users())) u.books = (u.books || []).filter((id) => id !== req.params.id);
  store.save();
  res.json({ ok: true });
}));
app.get('/api/library/:id/cover', (req, res) => {
  const b = library.byId(req.params.id);
  if (!b?.coverPath || !fs.existsSync(b.coverPath)) return res.status(404).end();
  res.set('Cache-Control', 'public, max-age=86400');
  res.sendFile(b.coverPath);
});
app.get('/api/library/:id/file/:index', (req, res) => {
  const b = library.byId(req.params.id);
  const f = b && library.filePath(b, Number(req.params.index));
  if (!f || !fs.existsSync(f)) return res.status(404).end();
  const ext = path.extname(f).toLowerCase();
  const types = { '.m4b': 'audio/mp4', '.m4a': 'audio/mp4', '.mp4': 'audio/mp4', '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.aac': 'audio/aac', '.wav': 'audio/wav' };
  res.sendFile(f, { headers: { 'Content-Type': types[ext] || 'application/octet-stream' }, acceptRanges: true });
});

// ---------- progress & bookmarks ----------
app.get('/api/progress', (req, res) => res.json(mine(req).progress));
app.put('/api/progress/:id', (req, res) => {
  const { position, duration, finished } = req.body || {};
  const P = mine(req).progress;
  const prev = P[req.params.id] || {};
  P[req.params.id] = {
    position: Math.max(0, Number(position) || 0),
    duration: Number(duration) || prev.duration || 0,
    finished: finished ?? (duration ? position / duration > 0.985 : false),
    startedAt: prev.startedAt || Date.now(),
    updatedAt: Date.now(),
  };
  store.save();
  res.json(P[req.params.id]);
});
app.delete('/api/progress/:id', (req, res) => {
  const P = mine(req).progress;
  // Keep the book in my library even after a reset.
  if (P[req.params.id] && !(req.user.books ||= []).includes(req.params.id)) req.user.books.push(req.params.id);
  delete P[req.params.id];
  store.save();
  res.json({ ok: true });
});
app.post('/api/library/:id/bookmarks', (req, res) => {
  const list = (mine(req).bookmarks[req.params.id] ||= []);
  const bm = { id: Date.now().toString(36), position: Number(req.body?.position) || 0, note: String(req.body?.note || '').slice(0, 500), createdAt: Date.now() };
  list.push(bm);
  list.sort((a, b) => a.position - b.position);
  store.save();
  res.json(bm);
});
app.delete('/api/library/:id/bookmarks/:bm', (req, res) => {
  mine(req).bookmarks[req.params.id] = (mine(req).bookmarks[req.params.id] || []).filter((b) => b.id !== req.params.bm);
  store.save();
  res.json({ ok: true });
});

// ---------- settings ----------
const SECRET_KEYS = ['prowlarrApiKey', 'qbitPassword'];
app.get('/api/settings', admin, (req, res) => {
  const s = { ...store.settings() };
  for (const k of SECRET_KEYS) s[k] = s[k] ? '••••••••' : '';
  res.json({ settings: s, regions: audible.REGIONS, paths: { library: LIBRARY_DIR, downloads: DOWNLOADS_DIR, config: DATA_DIR } });
});
app.put('/api/settings', admin, (req, res) => {
  const patch = { ...(req.body || {}) };
  for (const k of SECRET_KEYS) if (patch[k] === '••••••••') delete patch[k];
  store.updateSettings(patch);
  builtin.applyLimits();
  res.json({ ok: true });
});
const real = (k, v) => (v === '••••••••' ? store.settings()[k] : v);
app.post('/api/settings/test/prowlarr', admin, wrap(async (req, res) => {
  res.json(await prowlarr.test(req.body.url, real('prowlarrApiKey', req.body.apiKey)));
}));
app.post('/api/settings/test/qbit', admin, wrap(async (req, res) => {
  res.json(await qbit.test({ qbitUrl: req.body.url, qbitUsername: req.body.username, qbitPassword: real('qbitPassword', req.body.password) }));
}));

app.get('/api/system', (req, res) => {
  const s = store.settings();
  res.json({
    version: '1.0.0',
    prowlarr: !!(s.prowlarrUrl && s.prowlarrApiKey),
    client: s.downloadClient,
    library: library.status(),
    activeDownloads: downloads.list().filter((d) => canTouch(req, d) && ['downloading', 'queued', 'importing', 'paused'].includes(d.state)).length,
    user: auth.publicUser(req.user),
    setupDone: auth.setupDone(),
  });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Unknown endpoint' }));

// ---------- web app ----------
if (fs.existsSync(WEB_DIST)) {
  app.use(express.static(WEB_DIST, { index: false, maxAge: '1h' }));
  app.get('*', (req, res) => res.sendFile(path.join(WEB_DIST, 'index.html')));
} else {
  app.get('/', (req, res) => res.send('Bookreaderr API is running. Build the web app with: cd web && npm run build'));
}

for (const d of [LIBRARY_DIR, DOWNLOADS_DIR, DATA_DIR]) fs.mkdirSync(d, { recursive: true });

app.listen(PORT, () => {
  console.log(`Bookreaderr running on http://localhost:${PORT}`);
  console.log(`  library:   ${LIBRARY_DIR}\n  downloads: ${DOWNLOADS_DIR}\n  config:    ${DATA_DIR}`);
  if (process.env.AUTH_PASSWORD) console.log('  note: AUTH_PASSWORD is no longer used. Bookreaderr now has user accounts.');
  auth.announceSetup();
});

library.scan().catch((e) => console.error('[library]', e));
setInterval(() => library.scan().catch(() => {}), 30 * 60 * 1000);
downloads.start().catch((e) => console.error('[downloads]', e));
