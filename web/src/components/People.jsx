import { useEffect, useState } from 'react';
import { Link2, Copy, Check, UserPlus, Trash2, KeyRound, X } from 'lucide-react';
import { api } from '../api';
import { Button, Field, Modal, inputCls, toast } from './ui';
import { useUser } from '../store/auth';
import { ago } from '../lib/format';

export function Avatar({ name = '?', className = 'size-9 text-sm' }) {
  // Grey circle with the first letter. One fixed grey per name keeps people apart without colour noise.
  const shades = ['bg-ink-600', 'bg-ink-700', 'bg-[#4a4a4a]', 'bg-[#333]'];
  const i = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % shades.length;
  return <span className={`grid shrink-0 place-items-center rounded-full font-bold text-ink-100 uppercase ${shades[i]} ${className}`}>{name.trim()[0] || '?'}</span>;
}

export const inviteUrl = (code) => `${window.location.origin}/invite/${code}`;

function CopyField({ value }) {
  const [done, setDone] = useState(false);
  const copy = async (e) => {
    const input = e.currentTarget.parentElement.querySelector('input');
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      input.select();
      document.execCommand?.('copy');
    }
    setDone(true);
    setTimeout(() => setDone(false), 1600);
  };
  return (
    <div className="flex items-center gap-2 rounded-md bg-ink-950 p-1.5 pl-3">
      <input readOnly value={value} onFocus={(e) => e.target.select()} className="tabular min-w-0 flex-1 bg-transparent font-mono text-xs text-ink-300 outline-none" />
      <Button size="sm" variant={done ? 'primary' : 'light'} onClick={copy}>
        {done ? <Check className="size-3.5" strokeWidth={3} /> : <Copy className="size-3.5" />} {done ? 'Copied' : 'Copy'}
      </Button>
    </div>
  );
}

function RoleSelect({ value, onChange, className = '' }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`${inputCls} ${className}`}>
      <option value="user">Member: listen and request books</option>
      <option value="admin">Admin: also settings and people</option>
    </select>
  );
}

// Users + invites. Used in the setup wizard and in Settings.
export default function People({ compact = false }) {
  const me = useUser();
  const [data, setData] = useState(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ username: '', password: '', role: 'user' });
  const [busy, setBusy] = useState(null);
  const [resetFor, setResetFor] = useState(null);
  const [newPw, setNewPw] = useState('');

  const load = () => api.get('/api/users').then(setData).catch((e) => toast.err(e.message));
  useEffect(() => {
    load();
  }, []);

  const invite = async () => {
    setBusy('invite');
    try {
      await api.post('/api/invites', { role: 'user' });
      await load();
    } catch (e) {
      toast.err(e.message);
    } finally {
      setBusy(null);
    }
  };

  const add = async (e) => {
    e.preventDefault();
    setBusy('add');
    try {
      await api.post('/api/users', form);
      toast.ok(`${form.username} can now sign in`);
      setForm({ username: '', password: '', role: 'user' });
      setAdding(false);
      load();
    } catch (e) {
      toast.err(e.message);
    } finally {
      setBusy(null);
    }
  };

  const update = async (u, patch) => {
    try {
      await api.put(`/api/users/${u.id}`, patch);
      load();
      return true;
    } catch (e) {
      toast.err(e.message);
      return false;
    }
  };

  const remove = async (u) => {
    if (!window.confirm(`Remove ${u.username}? Their progress and bookmarks will be deleted. Their books stay on the server.`)) return;
    try {
      await api.del(`/api/users/${u.id}`);
      load();
    } catch (e) {
      toast.err(e.message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Invite link */}
      <div className="rounded-lg bg-ink-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-bold">Invite with a link</div>
            <div className="text-[13px] text-ink-400">They open it and pick their own name and password. Each link works once, for 7 days.</div>
          </div>
          <Button variant="light" size="sm" onClick={invite} loading={busy === 'invite'}>
            {busy !== 'invite' && <Link2 className="size-3.5" />} New invite link
          </Button>
        </div>
        {data?.invites?.length > 0 && (
          <div className="mt-4 space-y-2">
            {data.invites.map((i) => (
              <div key={i.code} className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <CopyField value={inviteUrl(i.code)} />
                </div>
                <button
                  onClick={async () => {
                    await api.del(`/api/invites/${i.code}`);
                    load();
                  }}
                  className="grid size-8 place-items-center rounded-full text-ink-500 hover:bg-white/[0.06] hover:text-ink-100"
                  aria-label="Cancel invite"
                  title="Cancel invite"
                >
                  <X className="size-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* People list */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <div className="text-sm font-bold">{data ? `${data.users.length} ${data.users.length === 1 ? 'person' : 'people'}` : 'People'}</div>
          {!adding && (
            <Button variant="bare" size="sm" onClick={() => setAdding(true)}>
              <UserPlus className="size-3.5" /> Add someone yourself
            </Button>
          )}
        </div>

        {adding && (
          <form onSubmit={add} className="fade-in mb-3 space-y-3 rounded-lg bg-ink-900 p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <input className={inputCls} placeholder="Name" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} autoFocus autoComplete="off" />
              <input className={inputCls} type="password" placeholder="Password (8+ characters)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" />
            </div>
            <RoleSelect value={form.role} onChange={(role) => setForm({ ...form, role })} />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="bare" size="sm" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" loading={busy === 'add'}>
                Add person
              </Button>
            </div>
          </form>
        )}

        <div className="-mx-2">
          {(data?.users || []).map((u) => (
            <div key={u.id} className="group flex items-center gap-3 rounded-md px-2 py-2.5 hover:bg-white/[0.04]">
              <Avatar name={u.username} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold">
                  {u.username}
                  {u.id === me?.id && <span className="ml-2 text-xs font-medium text-ink-400">You</span>}
                </div>
                <div className="text-[13px] text-ink-400">
                  {u.role === 'admin' ? 'Admin' : 'Member'}
                  {!compact && (u.lastSeenAt ? ` · active ${ago(u.lastSeenAt)}` : ' · not signed in yet')}
                </div>
              </div>
              {u.id !== me?.id && (
                <div className="flex items-center gap-1">
                  <select
                    value={u.role}
                    onChange={(e) => update(u, { role: e.target.value })}
                    className="h-8 rounded-full bg-ink-700 px-3 text-xs font-semibold text-ink-100 outline-none hover:bg-ink-600"
                    aria-label="Role"
                  >
                    <option value="user">Member</option>
                    <option value="admin">Admin</option>
                  </select>
                  <button onClick={() => setResetFor(u)} className="grid size-8 place-items-center rounded-full text-ink-400 hover:bg-white/[0.06] hover:text-ink-100" title="Set a new password" aria-label="Set a new password">
                    <KeyRound className="size-4" />
                  </button>
                  <button onClick={() => remove(u)} className="grid size-8 place-items-center rounded-full text-ink-400 hover:bg-white/[0.06] hover:text-red-400" title="Remove" aria-label="Remove">
                    <Trash2 className="size-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <Modal open={!!resetFor} onClose={() => setResetFor(null)} title={`New password for ${resetFor?.username || ''}`}>
        <form
          className="space-y-4 px-6 pb-6"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await update(resetFor, { password: newPw })) {
              toast.ok('Password changed. They are signed out on all devices.');
              setResetFor(null);
              setNewPw('');
            }
          }}
        >
          <Field label="New password" hint="At least 8 characters. Tell them the new password yourself.">
            <input type="password" autoFocus className={inputCls} value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="bare" onClick={() => setResetFor(null)}>
              Cancel
            </Button>
            <Button variant="primary">Save password</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
