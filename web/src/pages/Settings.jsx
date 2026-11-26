import { useEffect, useState } from 'react';
import { Server, HardDrive, Zap, Globe, Save, PlugZap, FolderOpen, Users, UserRound, LogOut } from 'lucide-react';
import People, { Avatar } from '../components/People';
import { useAuth, useUser, useIsAdmin } from '../store/auth';
import { api, bustCache } from '../api';
import { Button, Field, PageHeader, Spinner, Toggle, inputCls, toast } from '../components/ui';
import { useSystem } from '../components/Layout';

const REGION_NAMES = { us: 'United States', uk: 'United Kingdom', ca: 'Canada', au: 'Australia', de: 'Germany', fr: 'France', it: 'Italy', es: 'Spain', in: 'India', jp: 'Japan' };

function Card({ icon: Icon, title, desc, children }) {
  return (
    <section className="fade-in rounded-lg bg-ink-800 p-5 md:p-7">
      <div className="mb-6 flex items-start gap-4">
        <div className="grid size-10 shrink-0 place-items-center rounded-full bg-ink-700">
          <Icon className="size-5 text-ink-100" />
        </div>
        <div>
          <h2 className="text-lg font-bold">{title}</h2>
          {desc && <p className="mt-0.5 text-sm text-ink-400">{desc}</p>}
        </div>
      </div>
      <div className="space-y-5">{children}</div>
    </section>
  );
}

function AccountCard() {
  const user = useUser();
  const logout = useAuth((s) => s.logout);
  const [cur, setCur] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const change = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.put('/api/me/password', { current: cur, password: pw });
      toast.ok('Password changed. Your other devices are signed out.');
      setCur('');
      setPw('');
    } catch (e) {
      toast.err(e.message);
    } finally {
      setBusy(false);
    }
  };
  if (!user) return null;
  return (
    <Card icon={UserRound} title="Your account">
      <div className="flex items-center gap-4">
        <Avatar name={user.username} className="size-14 text-xl" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-lg font-bold">{user.username}</div>
          <div className="text-sm text-ink-400">{user.role === 'admin' ? 'Admin' : 'Member'}</div>
        </div>
        <Button variant="outline" size="sm" onClick={logout}>
          <LogOut className="size-3.5" /> Sign out
        </Button>
      </div>
      <form onSubmit={change} className="space-y-4 border-t border-white/[0.06] pt-5">
        <div className="text-sm font-bold">Change password</div>
        <div className="grid gap-4 sm:grid-cols-2">
          <input type="password" className={inputCls} placeholder="Current password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" />
          <input type="password" className={inputCls} placeholder="New password (8+ characters)" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" />
        </div>
        <Button variant="light" size="sm" loading={busy} disabled={!cur || pw.length < 8}>
          Change password
        </Button>
      </form>
    </Card>
  );
}

export default function Settings() {
  const isAdmin = useIsAdmin();
  if (isAdmin) return <ServerSettings />;
  return (
    <div className="mx-auto max-w-3xl px-6 pt-2 md:px-8">
      <PageHeader title="Account" subtitle="Your profile and password." />
      <div className="space-y-5 pb-10">
        <AccountCard />
        <p className="px-1 text-[13px] text-ink-500">Server settings and people are managed by the admin.</p>
      </div>
    </div>
  );
}

function ServerSettings() {
  const [s, setS] = useState(null);
  const [meta, setMeta] = useState(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(null);
  const refreshSys = useSystem((x) => x.refresh);

  useEffect(() => {
    api.get('/api/settings').then((r) => {
      setS(r.settings);
      setMeta(r);
    });
  }, []);

  if (!s)
    return (
      <div className="grid h-[60vh] place-items-center">
        <Spinner className="size-7" />
      </div>
    );

  const set = (k) => (e) => setS({ ...s, [k]: e?.target ? (e.target.type === 'number' ? Number(e.target.value) : e.target.value) : e });

  const save = async () => {
    setSaving(true);
    try {
      await api.put('/api/settings', s);
      bustCache('/api/discover');
      refreshSys();
      toast.ok('Settings saved');
    } catch (e) {
      toast.err(e.message);
    } finally {
      setSaving(false);
    }
  };

  const testProwlarr = async () => {
    setTesting('prowlarr');
    try {
      const r = await api.post('/api/settings/test/prowlarr', { url: s.prowlarrUrl, apiKey: s.prowlarrApiKey });
      toast.ok(`Connected to Prowlarr ${r.version} · ${r.indexers} indexers enabled`);
    } catch (e) {
      toast.err(e.message);
    } finally {
      setTesting(null);
    }
  };

  const testQbit = async () => {
    setTesting('qbit');
    try {
      const r = await api.post('/api/settings/test/qbit', { url: s.qbitUrl, username: s.qbitUsername, password: s.qbitPassword });
      toast.ok(`Connected to qBittorrent ${r.version}`);
    } catch (e) {
      toast.err(e.message);
    } finally {
      setTesting(null);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-6 pt-2 md:px-8">
      <PageHeader title="Settings" subtitle="Your account, the people on this server, and how books get found and downloaded.">
        <Button variant="primary" onClick={save} loading={saving}>
          {!saving && <Save className="size-4" />} Save
        </Button>
      </PageHeader>

      <div className="space-y-5 pb-10">
        <AccountCard />

        <Card icon={Users} title="People" desc="Everyone gets their own library, progress and bookmarks. Books are stored once.">
          <People />
        </Card>

        <Card icon={Server} title="Prowlarr" desc="Searches all your torrent indexers at once.">
          <Field label="Prowlarr URL" hint="Example: http://prowlarr:9696 or http://192.168.1.10:9696">
            <input className={inputCls} value={s.prowlarrUrl} onChange={set('prowlarrUrl')} placeholder="http://localhost:9696" />
          </Field>
          <Field label="API key" hint="In Prowlarr: Settings → General → Security → API Key">
            <input className={inputCls} value={s.prowlarrApiKey} onChange={set('prowlarrApiKey')} placeholder="32 character key" autoComplete="off" />
          </Field>
          <Field label="Categories" hint="Newznab category IDs. 3030 = Audio/Audiobook. Separate with commas.">
            <input
              className={inputCls}
              value={(s.prowlarrCategories || []).join(', ')}
              onChange={(e) => setS({ ...s, prowlarrCategories: e.target.value.split(',').map((x) => Number(x.trim())).filter(Boolean) })}
            />
          </Field>
          <Button onClick={testProwlarr} loading={testing === 'prowlarr'} disabled={!s.prowlarrUrl}>
            {testing !== 'prowlarr' && <PlugZap className="size-4" />} Test connection
          </Button>
        </Card>

        <Card icon={HardDrive} title="Download client" desc="Use the built-in torrent engine, or send to qBittorrent.">
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { v: 'builtin', t: 'Built-in', d: 'Zero setup. Downloads right inside Bookreaderr.' },
              { v: 'qbittorrent', t: 'qBittorrent', d: 'Use the qBit you already run with your *arr apps.' },
            ].map((o) => (
              <button
                key={o.v}
                onClick={() => setS({ ...s, downloadClient: o.v })}
                className={`rounded-lg border p-4 text-left transition ${s.downloadClient === o.v ? 'border-ink-100 bg-ink-700' : 'border-ink-600 hover:border-ink-400'}`}
              >
                <div className="text-sm font-semibold">{o.t}</div>
                <div className="mt-1 text-xs text-ink-400">{o.d}</div>
              </button>
            ))}
          </div>

          {s.downloadClient === 'builtin' ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Max download (KB/s)" hint="0 = unlimited">
                <input type="number" min={0} className={inputCls} value={s.maxDownloadKbps} onChange={set('maxDownloadKbps')} />
              </Field>
              <Field label="Max upload (KB/s)" hint="0 = unlimited">
                <input type="number" min={0} className={inputCls} value={s.maxUploadKbps} onChange={set('maxUploadKbps')} />
              </Field>
            </div>
          ) : (
            <>
              <Field label="qBittorrent URL">
                <input className={inputCls} value={s.qbitUrl} onChange={set('qbitUrl')} placeholder="http://qbittorrent:8080" />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Username">
                  <input className={inputCls} value={s.qbitUsername} onChange={set('qbitUsername')} autoComplete="off" />
                </Field>
                <Field label="Password">
                  <input type="password" className={inputCls} value={s.qbitPassword} onChange={set('qbitPassword')} autoComplete="new-password" />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Category">
                  <input className={inputCls} value={s.qbitCategory} onChange={set('qbitCategory')} />
                </Field>
                <Field label="Save path (as qBit sees it)" hint="Optional. Empty = qBit default.">
                  <input className={inputCls} value={s.qbitSavePath} onChange={set('qbitSavePath')} placeholder="/downloads/audiobooks" />
                </Field>
              </div>
              <div className="rounded-lg bg-ink-900 p-4">
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
                  <FolderOpen className="size-4 text-accent-400" /> Remote path mapping
                </div>
                <p className="mb-4 text-xs text-ink-400">Only needed if qBittorrent and Bookreaderr see the same folder under different paths (common with Docker).</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Path in qBittorrent">
                    <input className={inputCls} value={s.qbitPathRemote} onChange={set('qbitPathRemote')} placeholder="/downloads" />
                  </Field>
                  <Field label="Same path in Bookreaderr">
                    <input className={inputCls} value={s.qbitPathLocal} onChange={set('qbitPathLocal')} placeholder="/downloads" />
                  </Field>
                </div>
              </div>
              <Button onClick={testQbit} loading={testing === 'qbit'} disabled={!s.qbitUrl}>
                {testing !== 'qbit' && <PlugZap className="size-4" />} Test connection
              </Button>
            </>
          )}

          <div className="space-y-4 border-t border-white/[0.06] pt-5">
            <Toggle checked={s.seedAfterDownload} onChange={set('seedAfterDownload')} label="Keep seeding after download" hint="Be a good peer. Needed for most private trackers." />
            {s.seedAfterDownload && (
              <Field label="Stop seeding at ratio" hint="0 = seed forever">
                <input type="number" min={0} step={0.1} className={`${inputCls} max-w-40`} value={s.seedRatioLimit} onChange={set('seedRatioLimit')} />
              </Field>
            )}
          </div>
        </Card>

        <Card icon={Zap} title="Automation" desc="Like Sonarr: keep looking for books on your Wanted list.">
          <Toggle checked={s.autoSearchWanted} onChange={set('autoSearchWanted')} label="Auto-search Wanted books" hint="Grabs the best release when one appears." />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Search every (hours)">
              <input type="number" min={1} className={inputCls} value={s.autoSearchIntervalHours} onChange={set('autoSearchIntervalHours')} />
            </Field>
            <Field label="Minimum seeders">
              <input type="number" min={0} className={inputCls} value={s.minSeeders} onChange={set('minSeeders')} />
            </Field>
          </div>
          <Field label="Preferred formats (best first)" hint="Used to rank releases. Example: m4b, mp3, flac">
            <input
              className={inputCls}
              value={(s.preferredFormats || []).join(', ')}
              onChange={(e) => setS({ ...s, preferredFormats: e.target.value.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean) })}
            />
          </Field>
        </Card>

        <Card icon={Globe} title="Discovery" desc="Where book info, covers and charts come from.">
          <Field label="Audible store region">
            <select className={inputCls} value={s.audibleRegion} onChange={set('audibleRegion')}>
              {(meta?.regions || []).map((r) => (
                <option key={r} value={r}>
                  {REGION_NAMES[r] || r}
                </option>
              ))}
            </select>
          </Field>
        </Card>

        {meta?.paths && (
          <div className="rounded-lg bg-ink-800 p-5 text-xs text-ink-400">
            <div className="mb-2 font-semibold text-ink-200">Folders on the server</div>
            <div className="space-y-1 font-mono break-all">
              <div>library: {meta.paths.library}</div>
              <div>downloads: {meta.paths.downloads}</div>
              <div>config: {meta.paths.config}</div>
            </div>
          </div>
        )}

        <div className="flex justify-end">
          <Button variant="primary" size="lg" onClick={save} loading={saving}>
            {!saving && <Save className="size-4" />} Save settings
          </Button>
        </div>
      </div>
    </div>
  );
}
