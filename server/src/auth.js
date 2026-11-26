// Local user accounts, sessions, invites and the first-run setup link.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR, PORT } from './paths.js';
import { get, save } from './store.js';

const COOKIE = 'bookreaderr_session';
const YEAR = 365 * 24 * 3600 * 1000;

function secret() {
  const f = path.join(DATA_DIR, 'secret');
  try {
    return fs.readFileSync(f, 'utf8');
  } catch {
    const s = crypto.randomBytes(32).toString('hex');
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(f, s, { mode: 0o600 });
    return s;
  }
}
const SECRET = secret();
const sign = (s) => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
const safeEq = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// ---------- passwords ----------
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}
function checkPassword(pw, stored) {
  const [, salt, hash] = String(stored || '').split('$');
  if (!salt || !hash) return false;
  const got = crypto.scryptSync(String(pw), Buffer.from(salt, 'base64'), 64);
  const want = Buffer.from(hash, 'base64');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

// ---------- users ----------
export const users = () => (get().users ||= {});
export const userData = (uid) => {
  const all = (get().userData ||= {});
  return (all[uid] ||= { progress: {}, bookmarks: {} });
};
const byName = (name) => Object.values(users()).find((u) => u.username.toLowerCase() === String(name).trim().toLowerCase());
export const hasUsers = () => Object.keys(users()).length > 0;
export const setupDone = () => !!get().setupDone;

export function publicUser(u) {
  if (!u) return null;
  return { id: u.id, username: u.username, role: u.role, createdAt: u.createdAt, lastSeenAt: u.lastSeenAt || null };
}

function validName(n) {
  const name = String(n || '').trim();
  if (!/^[\p{L}\p{N} ._-]{2,32}$/u.test(name)) throw httpError(400, 'Use 2 to 32 letters, numbers, spaces, dots, dashes or underscores for the name.');
  return name;
}
function validPassword(p) {
  if (String(p || '').length < 8) throw httpError(400, 'The password must have at least 8 characters.');
  return String(p);
}
function httpError(status, msg) {
  const e = new Error(msg);
  e.status = status;
  return e;
}

export function createUser({ username, password, role = 'user' }) {
  const name = validName(username);
  if (byName(name)) throw httpError(409, 'This name is already in use.');
  const u = {
    id: crypto.randomUUID().slice(0, 12),
    username: name,
    role: role === 'admin' ? 'admin' : 'user',
    pass: hashPassword(validPassword(password)),
    sv: 1,
    createdAt: Date.now(),
    books: [],
    asins: [],
  };
  users()[u.id] = u;
  userData(u.id);
  save();
  return u;
}

// Old single-user installs kept progress and bookmarks at the top level. Give them to the first admin.
function migrateLegacy(uid) {
  const db = get();
  const d = userData(uid);
  if (db.progress && Object.keys(db.progress).length) Object.assign(d.progress, db.progress);
  if (db.bookmarks && Object.keys(db.bookmarks).length) Object.assign(d.bookmarks, db.bookmarks);
  delete db.progress;
  delete db.bookmarks;
  save();
}

// ---------- sessions ----------
function setSession(res, u) {
  const body = `${u.id}.${u.sv}`;
  res.cookie(COOKIE, `${body}.${sign(body)}`, { httpOnly: true, sameSite: 'lax', maxAge: YEAR });
}
function userFrom(req) {
  const raw = req.cookies?.[COOKIE];
  if (!raw) return null;
  const [id, sv, sig] = String(raw).split('.');
  if (!id || !sv || !sig || !safeEq(sig, sign(`${id}.${sv}`))) return null;
  const u = users()[id];
  if (!u || String(u.sv) !== sv) return null;
  return u;
}

// ---------- first-run setup link ----------
let setupToken = null;
export function announceSetup() {
  if (hasUsers()) return;
  setupToken = crypto.randomBytes(18).toString('base64url');
  const url = `http://localhost:${PORT}/setup?token=${setupToken}`;
  const line = '─'.repeat(Math.max(60, url.length + 4));
  console.log(`\n${line}\n  Welcome to Bookreaderr. Open this link to create the admin account:\n\n  ${url}\n\n  (Use your server's address instead of localhost if you open it from another device.)\n${line}\n`);
}

// ---------- invites ----------
const invites = () => (get().invites ||= {});
function liveInvite(code) {
  const inv = invites()[code];
  if (!inv) return null;
  if (inv.expiresAt < Date.now()) {
    delete invites()[code];
    save();
    return null;
  }
  return inv;
}

// ---------- middleware ----------
const OPEN = [/^\/api\/auth\//, /^\/api\/setup\/(status|admin)$/, /^\/api\/invites\/[^/]+(\/accept)?$/];

export function attach(req, res, next) {
  req.user = userFrom(req);
  if (req.user && (!req.user.lastSeenAt || Date.now() - req.user.lastSeenAt > 60_000)) {
    req.user.lastSeenAt = Date.now();
    save();
  }
  next();
}

export function guard(req, res, next) {
  if (!req.path.startsWith('/api/')) return next();
  if (OPEN.some((r) => r.test(req.path))) return next();
  if (req.user) return next();
  res.status(401).json({ error: hasUsers() ? 'Not signed in' : 'Setup needed' });
}

export function adminOnly(req, res, next) {
  if (req.user?.role === 'admin') return next();
  res.status(403).json({ error: 'Only an admin can do this.' });
}

const slow = (res, status, msg) => setTimeout(() => res.status(status).json({ error: msg }), 600);

// ---------- routes ----------
export function routes(app) {
  app.get('/api/auth/status', (req, res) => {
    res.json({
      setupNeeded: !hasUsers(),
      setupDone: setupDone(),
      user: publicUser(req.user),
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const u = byName(req.body?.username || '');
    if (!u || !checkPassword(req.body?.password || '', u.pass)) return slow(res, 401, 'Wrong name or password.');
    setSession(res, u);
    res.json({ user: publicUser(u) });
  });

  app.post('/api/auth/logout', (req, res) => {
    res.clearCookie(COOKIE);
    res.json({ ok: true });
  });

  // First-run: create the admin. Needs the one-time token from the server log.
  app.get('/api/setup/status', (req, res) => {
    res.json({ needsAccount: !hasUsers(), tokenOk: !hasUsers() && !!setupToken && safeEq(req.query.token || '', setupToken) });
  });
  app.post('/api/setup/admin', (req, res) => {
    if (hasUsers()) return res.status(409).json({ error: 'Setup is already done. Sign in instead.' });
    const okToken = setupToken && safeEq(req.body?.token || '', setupToken);
    if (!okToken) return slow(res, 403, 'This setup link is not valid. Use the link from the server log.');
    try {
      const u = createUser({ username: req.body?.username, password: req.body?.password, role: 'admin' });
      migrateLegacy(u.id);
      setupToken = null;
      setSession(res, u);
      res.json({ user: publicUser(u) });
    } catch (e) {
      res.status(e.status || 400).json({ error: e.message });
    }
  });
  app.post('/api/setup/finish', adminOnly, (req, res) => {
    get().setupDone = true;
    save();
    res.json({ ok: true });
  });

  // Me
  app.put('/api/me/password', (req, res) => {
    const u = req.user;
    if (!checkPassword(req.body?.current || '', u.pass)) return slow(res, 400, 'Your current password is not correct.');
    try {
      u.pass = hashPassword(validPassword(req.body?.password));
      u.sv += 1; // signs out other devices
      save();
      setSession(res, u);
      res.json({ ok: true });
    } catch (e) {
      res.status(e.status || 400).json({ error: e.message });
    }
  });

  // Users (admin)
  app.get('/api/users', adminOnly, (req, res) => {
    res.json({
      users: Object.values(users()).map(publicUser).sort((a, b) => a.createdAt - b.createdAt),
      invites: Object.values(invites()).filter((i) => i.expiresAt > Date.now()).sort((a, b) => b.createdAt - a.createdAt),
    });
  });
  app.post('/api/users', adminOnly, (req, res) => {
    try {
      res.json(publicUser(createUser(req.body || {})));
    } catch (e) {
      res.status(e.status || 400).json({ error: e.message });
    }
  });
  app.put('/api/users/:id', adminOnly, (req, res) => {
    const u = users()[req.params.id];
    if (!u) return res.status(404).json({ error: 'User not found' });
    try {
      const { role, password, username } = req.body || {};
      if (role && role !== u.role) {
        if (u.role === 'admin' && Object.values(users()).filter((x) => x.role === 'admin').length === 1) throw httpError(400, 'You need at least one admin.');
        u.role = role === 'admin' ? 'admin' : 'user';
      }
      if (username && username !== u.username) {
        const n = validName(username);
        const other = byName(n);
        if (other && other.id !== u.id) throw httpError(409, 'This name is already in use.');
        u.username = n;
      }
      if (password) {
        u.pass = hashPassword(validPassword(password));
        u.sv += 1;
      }
      save();
      res.json(publicUser(u));
    } catch (e) {
      res.status(e.status || 400).json({ error: e.message });
    }
  });
  app.delete('/api/users/:id', adminOnly, (req, res) => {
    const u = users()[req.params.id];
    if (!u) return res.status(404).json({ error: 'User not found' });
    if (u.id === req.user.id) return res.status(400).json({ error: 'You cannot remove yourself.' });
    delete users()[u.id];
    delete get().userData?.[u.id];
    save();
    res.json({ ok: true });
  });

  // Invites
  app.post('/api/invites', adminOnly, (req, res) => {
    const code = crypto.randomBytes(12).toString('base64url');
    const days = Math.min(30, Math.max(1, Number(req.body?.days) || 7));
    const inv = { code, role: req.body?.role === 'admin' ? 'admin' : 'user', createdBy: req.user.id, createdAt: Date.now(), expiresAt: Date.now() + days * 86400000 };
    invites()[code] = inv;
    save();
    res.json(inv);
  });
  app.delete('/api/invites/:code', adminOnly, (req, res) => {
    delete invites()[req.params.code];
    save();
    res.json({ ok: true });
  });
  app.get('/api/invites/:code', (req, res) => {
    const inv = liveInvite(req.params.code);
    if (!inv) return res.status(404).json({ error: 'This invite link is not valid or it has expired.' });
    const by = users()[inv.createdBy];
    res.json({ invitedBy: by?.username || 'The admin', role: inv.role, expiresAt: inv.expiresAt });
  });
  app.post('/api/invites/:code/accept', (req, res) => {
    const inv = liveInvite(req.params.code);
    if (!inv) return slow(res, 404, 'This invite link is not valid or it has expired.');
    try {
      const u = createUser({ username: req.body?.username, password: req.body?.password, role: inv.role });
      delete invites()[inv.code];
      save();
      setSession(res, u);
      res.json({ user: publicUser(u) });
    } catch (e) {
      res.status(e.status || 400).json({ error: e.message });
    }
  });
}
