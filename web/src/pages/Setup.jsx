import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Check, Minus, CircleCheck, CircleAlert, PlugZap, ArrowRight, ArrowLeft, Terminal, Eye, EyeOff, Server, HardDrive, Library, Users, Sparkles, Lock } from 'lucide-react';
import { api } from '../api';
import { Button, Field, Spinner, Toggle, inputCls, toast } from '../components/ui';
import Logo, { LogoMark } from '../components/Logo';
import AsciiBackground from '../components/AsciiBackground';
import People from '../components/People';
import { useAuth } from '../store/auth';

const REGION_NAMES = { us: 'United States', uk: 'United Kingdom', ca: 'Canada', au: 'Australia', de: 'Germany', fr: 'France', it: 'Italy', es: 'Spain', in: 'India', jp: 'Japan' };

// ---------- shared shell ----------
function Shell({ children, wide }) {
  return (
    <div className="relative min-h-full overflow-y-auto bg-ink-950">
      <AsciiBackground />
      {/* Darken the middle so the form is easy to read; the art stays bright at the edges. */}
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_60%_70%_at_50%_50%,rgba(0,0,0,0.85)_0%,rgba(0,0,0,0.35)_60%,rgba(0,0,0,0)_100%)]" />
      <div className="relative mx-auto flex min-h-full max-w-6xl flex-col px-4 py-6 md:px-10 md:py-8">
        <Logo />
        <div className={`mx-auto flex w-full flex-1 flex-col justify-center py-8 md:py-10 ${wide ? 'max-w-5xl' : 'max-w-[460px]'}`}>
          <div className="rounded-2xl bg-black/75 p-6 shadow-[0_30px_80px_rgba(0,0,0,0.6)] ring-1 ring-white/[0.07] backdrop-blur-md sm:p-9 md:p-10">{children}</div>
        </div>
      </div>
    </div>
  );
}

function PasswordInput({ value, onChange, placeholder = 'Password', autoComplete = 'current-password', autoFocus }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input type={show ? 'text' : 'password'} className={`${inputCls} h-12 pr-11 text-[15px]`} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete} autoFocus={autoFocus} />
      <button type="button" onClick={() => setShow(!show)} className="absolute top-1/2 right-3 -translate-y-1/2 text-ink-400 hover:text-ink-100" aria-label={show ? 'Hide password' : 'Show password'} tabIndex={-1}>
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

const bigInput = `${inputCls} h-12 text-[15px]`;

// Name + password form, used for the admin account and for invites.
function AccountForm({ title, subtitle, cta, onSubmit, footer }) {
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const short = pw.length > 0 && pw.length < 8;
  const mismatch = pw2.length > 0 && pw !== pw2;
  const submit = async (e) => {
    e.preventDefault();
    if (pw.length < 8) return setErr('The password must have at least 8 characters.');
    if (pw !== pw2) return setErr('The passwords are not the same.');
    setBusy(true);
    setErr(null);
    try {
      await onSubmit(name.trim(), pw);
    } catch (e) {
      setErr(e.message);
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="fade-in">
      <h1 className="text-[32px] leading-tight font-bold tracking-[-0.03em]">{title}</h1>
      {subtitle && <p className="mt-2 text-[15px] text-ink-400">{subtitle}</p>}
      <div className="mt-8 space-y-4">
        <Field label="Name">
          <input className={bigInput} value={name} onChange={(e) => setName(e.target.value)} autoFocus autoComplete="username" placeholder="What should we call you?" />
        </Field>
        <Field label="Password" hint={short ? 'Use at least 8 characters.' : null}>
          <PasswordInput value={pw} onChange={setPw} autoComplete="new-password" placeholder="At least 8 characters" />
        </Field>
        <Field label="Type the password again" hint={mismatch ? 'The passwords are not the same.' : null}>
          <PasswordInput value={pw2} onChange={setPw2} autoComplete="new-password" placeholder="Same password" />
        </Field>
      </div>
      {err && (
        <p className="mt-4 flex items-start gap-2 text-sm text-red-300">
          <CircleAlert className="mt-0.5 size-4 shrink-0" /> {err}
        </p>
      )}
      <Button variant="primary" size="lg" className="mt-7 w-full" loading={busy} disabled={!name.trim() || !pw || !pw2}>
        {cta}
      </Button>
      {footer}
    </form>
  );
}

// ---------- sign in ----------
export function Login() {
  const setUser = useAuth((s) => s.setUser);
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await api.post('/api/auth/login', { username: name, password: pw });
      setUser(r.user);
    } catch (e) {
      setErr(e.message);
      setBusy(false);
    }
  };
  return (
    <Shell>
      <form onSubmit={submit} className="fade-in">
        <LogoMark className="mb-6 size-12" />
        <h1 className="text-[32px] leading-tight font-bold tracking-[-0.03em]">Sign in to bookreaderr</h1>
        <div className="mt-8 space-y-4">
          <Field label="Name">
            <input className={bigInput} value={name} onChange={(e) => setName(e.target.value)} autoFocus autoComplete="username" />
          </Field>
          <Field label="Password">
            <PasswordInput value={pw} onChange={setPw} />
          </Field>
        </div>
        {err && (
          <p className="mt-4 flex items-center gap-2 text-sm text-red-300">
            <CircleAlert className="size-4 shrink-0" /> {err}
          </p>
        )}
        <Button variant="primary" size="lg" className="mt-7 w-full" loading={busy} disabled={!name || !pw}>
          Sign in
        </Button>
        <p className="mt-6 text-center text-[13px] text-ink-500">Forgot your password? Ask the admin of this server to set a new one.</p>
      </form>
    </Shell>
  );
}

// ---------- invite ----------
export function InviteAccept() {
  const { code } = useParams();
  const nav = useNavigate();
  const setUser = useAuth((s) => s.setUser);
  const [inv, setInv] = useState(null);
  useEffect(() => {
    api.get(`/api/invites/${code}`).then(setInv).catch((e) => setInv({ error: e.message }));
  }, [code]);
  return (
    <Shell>
      {!inv ? (
        <Spinner className="mx-auto size-7" />
      ) : inv.error ? (
        <div className="fade-in">
          <h1 className="text-[32px] leading-tight font-bold tracking-[-0.03em]">This link does not work</h1>
          <p className="mt-2 text-[15px] text-ink-400">{inv.error} Ask the person who invited you for a new link.</p>
          <Button variant="light" size="lg" className="mt-8" onClick={() => nav('/')}>
            Go to sign in
          </Button>
        </div>
      ) : (
        <AccountForm
          title={`${inv.invitedBy} invited you`}
          subtitle="Make your account. You get your own library, progress and bookmarks."
          cta="Create account"
          onSubmit={async (username, password) => {
            const r = await api.post(`/api/invites/${code}/accept`, { username, password });
            setUser(r.user);
            nav('/', { replace: true });
          }}
        />
      )}
    </Shell>
  );
}

// ---------- first run: no admin yet ----------
export function SetupStart() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const setUser = useAuth((s) => s.setUser);
  const [ok, setOk] = useState(null);
  useEffect(() => {
    api.get(`/api/setup/status?token=${encodeURIComponent(token)}`).then((r) => setOk(r.tokenOk)).catch(() => setOk(false));
  }, [token]);

  if (ok === null)
    return (
      <Shell>
        <Spinner className="mx-auto size-7" />
      </Shell>
    );

  if (!ok)
    return (
      <Shell>
        <div className="fade-in">
          <div className="mb-6 grid size-12 place-items-center rounded-full bg-ink-800">
            <Lock className="size-5" />
          </div>
          <h1 className="text-[32px] leading-tight font-bold tracking-[-0.03em]">Welcome to bookreaderr</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-ink-400">
            {token ? 'This setup link is old or not correct. ' : ''}To keep strangers out, only the person with the setup link can create the admin account. The server printed the link in its log when it started.
          </p>
          <div className="mt-7 rounded-lg bg-ink-900 p-4">
            <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-ink-300">
              <Terminal className="size-4" /> Docker
            </div>
            <code className="block font-mono text-[13px] text-ink-100">docker logs bookreaderr</code>
            <div className="mt-4 mb-2 text-[13px] font-semibold text-ink-300">Without Docker</div>
            <p className="text-[13px] text-ink-400">Look in the terminal where you started the server.</p>
          </div>
          <p className="mt-5 text-[13px] text-ink-500">A restart makes a new link. The old one stops working.</p>
        </div>
      </Shell>
    );

  return (
    <Shell>
      <AccountForm
        title="Create the admin account"
        subtitle="You are the first person here, so you become the admin. Admins manage settings and people."
        cta={
          <>
            Create account <ArrowRight className="size-4" />
          </>
        }
        onSubmit={async (username, password) => {
          const r = await api.post('/api/setup/admin', { token, username, password });
          window.history.replaceState(null, '', '/');
          setUser(r.user);
        }}
      />
    </Shell>
  );
}

// ---------- wizard after the admin account exists ----------
const STEPS = [
  { key: 'account', title: 'Your account', icon: Check },
  { key: 'prowlarr', title: 'Prowlarr', icon: Server, tag: 'Recommended' },
  { key: 'client', title: 'Download client', icon: HardDrive, tag: 'Required' },
  { key: 'library', title: 'Library & discovery', icon: Library },
  { key: 'people', title: 'People', icon: Users, tag: 'Optional' },
  { key: 'done', title: 'Done', icon: Sparkles },
];

function TestResult({ r }) {
  if (!r) return null;
  return r.ok ? (
    <div className="fade-in flex items-center gap-2 rounded-md bg-accent-400/10 px-3 py-2.5 text-sm font-semibold text-accent-300">
      <CircleCheck className="size-4 shrink-0" /> {r.msg}
    </div>
  ) : (
    <div className="fade-in flex items-start gap-2 rounded-md bg-red-500/10 px-3 py-2.5 text-sm text-red-300">
      <CircleAlert className="mt-0.5 size-4 shrink-0" /> {r.msg}
    </div>
  );
}

function StepHead({ step, title, children }) {
  return (
    <div className="mb-8">
      <div className="text-[13px] font-semibold text-ink-400">
        Step {step} of {STEPS.length - 1}
      </div>
      <h1 className="mt-1 text-[32px] leading-tight font-bold tracking-[-0.03em]">{title}</h1>
      {children && <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-ink-400">{children}</p>}
    </div>
  );
}

export function SetupWizard() {
  const nav = useNavigate();
  const load = useAuth((s) => s.load);
  const user = useAuth((s) => s.status?.user);
  const [i, setI] = useState(1);
  const [s, setS] = useState(null);
  const [meta, setMeta] = useState(null);
  const [tests, setTests] = useState({});
  const [busy, setBusy] = useState(null);
  const [peopleCount, setPeopleCount] = useState(1);
  const [orig, setOrig] = useState(null);
  const [skipped, setSkipped] = useState({});

  useEffect(() => {
    api.get('/api/settings').then((r) => {
      setS(r.settings);
      setOrig(r.settings);
      setMeta(r);
    });
    api.get('/api/system').then((r) => setMeta((m) => ({ ...(m || {}), system: r })));
  }, []);
  useEffect(() => {
    if (STEPS[i].key === 'done') api.get('/api/users').then((r) => setPeopleCount(r.users.length)).catch(() => {});
  }, [i]);

  const set = (k) => (e) => setS((x) => ({ ...x, [k]: e?.target ? (e.target.type === 'number' ? Number(e.target.value) : e.target.value) : e }));
  const step = STEPS[i];

  const save = async (patch) => {
    await api.put('/api/settings', patch);
  };

  const test = async (which) => {
    setBusy(`test-${which}`);
    try {
      if (which === 'prowlarr') {
        const r = await api.post('/api/settings/test/prowlarr', { url: s.prowlarrUrl, apiKey: s.prowlarrApiKey });
        setTests((t) => ({ ...t, prowlarr: { ok: true, msg: `Connected to Prowlarr ${r.version}. ${r.indexers} ${r.indexers === 1 ? 'indexer' : 'indexers'} found.` } }));
      } else {
        const r = await api.post('/api/settings/test/qbit', { url: s.qbitUrl, username: s.qbitUsername, password: s.qbitPassword });
        setTests((t) => ({ ...t, qbit: { ok: true, msg: `Connected to qBittorrent ${r.version}.` } }));
      }
    } catch (e) {
      setTests((t) => ({ ...t, [which === 'prowlarr' ? 'prowlarr' : 'qbit']: { ok: false, msg: e.message } }));
    } finally {
      setBusy(null);
    }
  };

  const next = async (skip = false) => {
    setBusy('next');
    try {
      if (!skip) {
        if (step.key === 'prowlarr') await save({ prowlarrUrl: s.prowlarrUrl, prowlarrApiKey: s.prowlarrApiKey });
        if (step.key === 'client')
          await save({ downloadClient: s.downloadClient, qbitUrl: s.qbitUrl, qbitUsername: s.qbitUsername, qbitPassword: s.qbitPassword, qbitSavePath: s.qbitSavePath, seedAfterDownload: s.seedAfterDownload, seedRatioLimit: s.seedRatioLimit });
        if (step.key === 'library') await save({ audibleRegion: s.audibleRegion, autoSearchWanted: s.autoSearchWanted });
        setSkipped((x) => ({ ...x, [step.key]: false }));
      } else {
        // Throw away what was typed in a skipped step.
        if (step.key === 'prowlarr') setS((x) => ({ ...x, prowlarrUrl: orig.prowlarrUrl, prowlarrApiKey: orig.prowlarrApiKey }));
        setSkipped((x) => ({ ...x, [step.key]: true }));
      }
      setI((x) => Math.min(STEPS.length - 1, x + 1));
    } catch (e) {
      toast.err(e.message);
    } finally {
      setBusy(null);
    }
  };

  const finish = async () => {
    setBusy('finish');
    await api.post('/api/setup/finish').catch(() => {});
    await load();
    nav('/', { replace: true });
  };

  if (!s)
    return (
      <Shell>
        <Spinner className="mx-auto size-7" />
      </Shell>
    );

  const prowlarrReady = s.prowlarrUrl && s.prowlarrApiKey;
  const qbitNeedsUrl = s.downloadClient === 'qbittorrent' && !s.qbitUrl;

  return (
    <Shell wide>
      <div className="grid gap-10 md:grid-cols-[220px_1fr] md:gap-16">
        {/* Steps */}
        <nav className="hidden md:block">
          <ol className="space-y-1">
            {STEPS.map((st, n) => {
              const state = n === i ? 'now' : n < i ? (skipped[st.key] ? 'skipped' : 'past') : 'next';
              return (
                <li key={st.key}>
                  <button
                    disabled={n > i || n === 0}
                    onClick={() => setI(n)}
                    className={`flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm transition ${state === 'now' ? 'bg-ink-800 font-bold text-ink-100' : state === 'past' || state === 'skipped' ? 'font-semibold text-ink-200 hover:bg-white/[0.04]' : 'font-semibold text-ink-500'}`}
                  >
                    <span className={`grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-bold ${state === 'past' ? 'bg-accent-400 text-black' : state === 'now' ? 'bg-ink-100 text-black' : 'bg-ink-800 text-ink-400'}`}>
                      {state === 'past' ? <Check className="size-3.5" strokeWidth={3} /> : state === 'skipped' ? <Minus className="size-3.5" strokeWidth={3} /> : n + 1}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{st.title}</span>
                    {state === 'skipped' && <span className="text-[11px] font-medium text-ink-500">Skipped</span>}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        {/* Mobile progress */}
        <div className="md:hidden">
          <div className="flex gap-1.5">
            {STEPS.map((st, n) => (
              <span key={st.key} className={`h-1 flex-1 rounded-full ${n <= i ? 'bg-accent-400' : 'bg-ink-700'}`} />
            ))}
          </div>
        </div>

        <div key={step.key} className="fade-in min-w-0">
          {step.key === 'prowlarr' && (
            <>
              <StepHead step={1} title="Connect Prowlarr">
                Prowlarr searches all your torrent sites at once. Bookreaderr uses it to find audiobooks. Without it, you can still paste magnet links.
              </StepHead>
              <div className="space-y-5">
                <Field label="Prowlarr address" hint="Example: http://prowlarr:9696 or http://192.168.1.10:9696">
                  <input className={bigInput} value={s.prowlarrUrl} onChange={set('prowlarrUrl')} placeholder="http://localhost:9696" autoFocus />
                </Field>
                <Field label="API key" hint="In Prowlarr, open Settings → General → Security. Copy the API Key.">
                  <input className={`${bigInput} font-mono`} value={s.prowlarrApiKey} onChange={set('prowlarrApiKey')} placeholder="32 characters" autoComplete="off" spellCheck={false} />
                </Field>
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="outline" onClick={() => test('prowlarr')} loading={busy === 'test-prowlarr'} disabled={!prowlarrReady}>
                    {busy !== 'test-prowlarr' && <PlugZap className="size-4" />} Test connection
                  </Button>
                </div>
                <TestResult r={tests.prowlarr} />
              </div>
            </>
          )}

          {step.key === 'client' && (
            <>
              <StepHead step={2} title="Pick a download client">
                This program downloads the torrents. The built-in one needs no setup.
              </StepHead>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  { v: 'builtin', t: 'Built-in', d: 'Downloads inside Bookreaderr. Nothing else to install.', tag: 'Easiest' },
                  { v: 'qbittorrent', t: 'qBittorrent', d: 'Use the qBittorrent you already run with Sonarr or Radarr.' },
                ].map((o) => {
                  const on = s.downloadClient === o.v;
                  return (
                    <button key={o.v} onClick={() => setS({ ...s, downloadClient: o.v })} className={`relative rounded-lg border-2 p-5 text-left transition ${on ? 'border-accent-400 bg-ink-850' : 'border-ink-700 hover:border-ink-500'}`}>
                      <span className={`absolute top-4 right-4 grid size-5 place-items-center rounded-full ${on ? 'bg-accent-400 text-black' : 'border-2 border-ink-600'}`}>{on && <Check className="size-3" strokeWidth={3.5} />}</span>
                      <div className="text-base font-bold">{o.t}</div>
                      <div className="mt-1 pr-6 text-[13px] leading-snug text-ink-400">{o.d}</div>
                      {o.tag && <div className="mt-3 inline-block rounded-full bg-ink-700 px-2 py-0.5 text-[11px] font-bold text-ink-200">{o.tag}</div>}
                    </button>
                  );
                })}
              </div>

              {s.downloadClient === 'qbittorrent' && (
                <div className="fade-in mt-6 space-y-5">
                  <Field label="qBittorrent address">
                    <input className={bigInput} value={s.qbitUrl} onChange={set('qbitUrl')} placeholder="http://qbittorrent:8080" />
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Username">
                      <input className={bigInput} value={s.qbitUsername} onChange={set('qbitUsername')} autoComplete="off" />
                    </Field>
                    <Field label="Password">
                      <input type="password" className={bigInput} value={s.qbitPassword} onChange={set('qbitPassword')} autoComplete="new-password" />
                    </Field>
                  </div>
                  <Field label="Save path, as qBittorrent sees it" hint="Optional. Leave empty to use the qBittorrent default. You can set a path mapping later in Settings.">
                    <input className={bigInput} value={s.qbitSavePath} onChange={set('qbitSavePath')} placeholder="/downloads/audiobooks" />
                  </Field>
                  <Button variant="outline" onClick={() => test('qbit')} loading={busy === 'test-qbit'} disabled={!s.qbitUrl}>
                    {busy !== 'test-qbit' && <PlugZap className="size-4" />} Test connection
                  </Button>
                  <TestResult r={tests.qbit} />
                </div>
              )}

              <div className="mt-8 border-t border-white/[0.06] pt-6">
                <Toggle checked={s.seedAfterDownload} onChange={set('seedAfterDownload')} label="Keep sharing after the download" hint="Good for other people. Most private trackers need it. Stops at ratio 1.0 by default." />
              </div>
            </>
          )}

          {step.key === 'library' && (
            <>
              <StepHead step={3} title="Library & discovery">
                Where your books live, and which store Bookreaderr uses for covers, charts and book info.
              </StepHead>
              <div className="space-y-5">
                <Field label="Store region" hint="Pick the country you buy books in. This changes the charts and prices you see.">
                  <select className={bigInput} value={s.audibleRegion} onChange={set('audibleRegion')}>
                    {(meta?.regions || []).map((r) => (
                      <option key={r} value={r}>
                        {REGION_NAMES[r] || r}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="rounded-lg bg-ink-900 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-sm font-bold">Library folder</div>
                    {meta?.system?.library && (
                      <span className="rounded-full bg-ink-800 px-2.5 py-1 text-xs font-semibold text-ink-300">
                        {meta.system.library.count} {meta.system.library.count === 1 ? 'book' : 'books'} found
                      </span>
                    )}
                  </div>
                  <code className="mt-2 block font-mono text-[13px] break-all text-ink-300">{meta?.paths?.library}</code>
                  <p className="mt-2 text-[13px] text-ink-400">Bookreaderr puts new books here, and finds books you copy here yourself. To change it, set LIBRARY_DIR (or mount a different folder to /audiobooks in Docker).</p>
                </div>
                <Toggle checked={s.autoSearchWanted} onChange={set('autoSearchWanted')} label="Keep looking for wanted books" hint="If a book is not found yet, Bookreaderr tries again every few hours." />
              </div>
            </>
          )}

          {step.key === 'people' && (
            <>
              <StepHead step={4} title="Invite your people">
                Everyone gets their own library, progress and bookmarks. Books are stored only once on the server. You can also do this later in Settings.
              </StepHead>
              <People compact />
            </>
          )}

          {step.key === 'done' && (
            <>
              <div className="mb-6 grid size-14 place-items-center rounded-full bg-accent-400 text-black">
                <Check className="size-7" strokeWidth={3} />
              </div>
              <h1 className="text-[32px] leading-tight font-bold tracking-[-0.03em]">You are all set{user ? `, ${user.username}` : ''}</h1>
              <p className="mt-2 text-[15px] text-ink-400">You can change all of this later in Settings.</p>
              <div className="mt-8 divide-y divide-white/[0.06] rounded-lg bg-ink-900">
                {[
                  ['Prowlarr', prowlarrReady ? (tests.prowlarr?.ok ? 'Connected' : 'Saved') : 'Skipped', prowlarrReady],
                  ['Download client', s.downloadClient === 'qbittorrent' ? 'qBittorrent' : 'Built-in', !qbitNeedsUrl],
                  ['Store region', REGION_NAMES[s.audibleRegion] || s.audibleRegion, true],
                  ['People', `${peopleCount} ${peopleCount === 1 ? 'person' : 'people'}`, true],
                ].map(([k, v, ok]) => (
                  <div key={k} className="flex items-center justify-between gap-4 px-4 py-3.5 text-sm">
                    <span className="text-ink-400">{k}</span>
                    <span className={`flex items-center gap-2 font-semibold ${ok ? 'text-ink-100' : 'text-ink-400'}`}>
                      {ok ? <CircleCheck className="size-4 text-accent-400" /> : <CircleAlert className="size-4" />} {v}
                    </span>
                  </div>
                ))}
              </div>
              <Button variant="primary" size="lg" className="mt-8" onClick={finish} loading={busy === 'finish'}>
                Start listening <ArrowRight className="size-4" />
              </Button>
            </>
          )}

          {step.key !== 'done' && (
            <div className="mt-10 flex items-center gap-3 border-t border-white/[0.06] pt-6">
              {i > 1 && (
                <Button variant="bare" onClick={() => setI(i - 1)}>
                  <ArrowLeft className="size-4" /> Back
                </Button>
              )}
              <div className="flex-1" />
              {step.tag !== 'Required' && step.key !== 'library' && (
                <Button variant="bare" onClick={() => next(true)}>
                  {step.key === 'people' ? 'Do this later' : 'Skip for now'}
                </Button>
              )}
              <Button variant="primary" size="lg" onClick={() => next(false)} loading={busy === 'next'} disabled={(step.key === 'prowlarr' && !prowlarrReady) || (step.key === 'client' && qbitNeedsUrl)}>
                Continue <ArrowRight className="size-4" />
              </Button>
            </div>
          )}
        </div>
      </div>
    </Shell>
  );
}
