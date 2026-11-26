import { create } from 'zustand';
import { useEffect } from 'react';
import { X, CircleCheck, CircleAlert, LoaderCircle } from 'lucide-react';

// ---------- toasts ----------
export const useToasts = create((set) => ({
  items: [],
  push: (t) => {
    const id = Math.random().toString(36).slice(2);
    set((s) => ({ items: [...s.items, { id, ...t }] }));
    setTimeout(() => set((s) => ({ items: s.items.filter((i) => i.id !== id) })), t.ms || 3800);
  },
}));
export const toast = {
  ok: (msg) => useToasts.getState().push({ kind: 'ok', msg }),
  err: (msg) => useToasts.getState().push({ kind: 'err', msg, ms: 6500 }),
};

export function Toasts() {
  const items = useToasts((s) => s.items);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-28 z-[100] flex flex-col items-center gap-2 px-4 md:bottom-24">
      {items.map((t) => (
        <div key={t.id} className="fade-in pointer-events-auto flex max-w-md items-center gap-2.5 rounded-lg bg-ink-100 px-4 py-3 text-sm font-medium text-black shadow-2xl">
          {t.kind === 'err' ? <CircleAlert className="size-4 shrink-0 text-red-600" /> : <CircleCheck className="size-4 shrink-0 text-accent-500" />}
          <span>{t.msg}</span>
        </div>
      ))}
    </div>
  );
}

// ---------- buttons ----------
const VARIANTS = {
  primary: 'bg-accent-400 text-black font-bold hover:bg-accent-300 hover:scale-[1.03]',
  light: 'bg-ink-100 text-black font-bold hover:scale-[1.03]',
  outline: 'border border-ink-500 text-ink-100 font-bold hover:border-ink-100 hover:scale-[1.03]',
  ghost: 'bg-ink-800 text-ink-100 font-semibold hover:bg-ink-700',
  bare: 'text-ink-400 font-semibold hover:text-ink-100',
  danger: 'bg-red-500 text-white font-bold hover:bg-red-400',
};
const SIZES = {
  sm: 'h-8 px-3.5 text-[13px] gap-1.5',
  md: 'h-10 px-5 text-sm gap-2',
  lg: 'h-12 px-7 text-[15px] gap-2',
};

export function Button({ variant = 'ghost', size = 'md', className = '', loading, children, ...props }) {
  return (
    <button
      className={`inline-flex shrink-0 items-center justify-center rounded-full whitespace-nowrap transition duration-150 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      disabled={loading || props.disabled}
      {...props}
    >
      {loading && <LoaderCircle className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

export function IconButton({ label, active, className = '', size = 'md', children, ...props }) {
  const s = { sm: 'size-8', md: 'size-9', lg: 'size-11' }[size];
  return (
    <button
      aria-label={label}
      title={label}
      className={`relative inline-grid shrink-0 place-items-center rounded-full transition duration-150 active:scale-90 disabled:opacity-30 ${s} ${active ? 'text-accent-400' : 'text-ink-400 hover:text-ink-100'} ${className}`}
      {...props}
    >
      {children}
      {active && <span className="absolute bottom-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-accent-400" />}
    </button>
  );
}

export function Spinner({ className = '' }) {
  return <LoaderCircle className={`size-5 animate-spin text-ink-400 ${className}`} />;
}

export function Empty({ icon: Icon, title, children, action }) {
  return (
    <div className="fade-in flex flex-col items-center justify-center px-6 py-20 text-center">
      {Icon && <Icon className="mb-5 size-12 text-ink-100" strokeWidth={1.4} />}
      <h3 className="text-2xl font-bold">{title}</h3>
      {children && <p className="mt-2 max-w-sm text-[15px] text-ink-400">{children}</p>}
      {action && <div className="mt-7">{action}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide }) {
  useEffect(() => {
    if (!open) return;
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fade-in fixed inset-0 z-[70] flex items-end justify-center bg-black/70 sm:items-center sm:p-6" onClick={onClose}>
      <div className={`sheet-up flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-xl bg-ink-850 shadow-2xl sm:rounded-xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-md'}`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-4 px-6 pt-5 pb-3">
          <h2 className="min-w-0 truncate text-xl font-bold">{title}</h2>
          <IconButton label="Close" onClick={onClose}>
            <X className="size-5" />
          </IconButton>
        </div>
        <div className="overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-2 block text-[13px] font-semibold text-ink-100">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-ink-400">{hint}</span>}
    </label>
  );
}

export const inputCls =
  'h-10 w-full rounded-md border border-transparent bg-ink-800 px-3 text-sm text-ink-100 outline-none transition placeholder:text-ink-500 hover:border-ink-600 focus:border-ink-400 focus:bg-ink-700';

export function Toggle({ checked, onChange, label, hint }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex w-full items-center justify-between gap-6 text-left">
      <span>
        <span className="block text-sm font-semibold text-ink-100">{label}</span>
        {hint && <span className="mt-0.5 block text-[13px] text-ink-400">{hint}</span>}
      </span>
      <span className={`relative h-[22px] w-10 shrink-0 rounded-full transition ${checked ? 'bg-accent-400' : 'bg-ink-600'}`}>
        <span className={`absolute top-[3px] size-4 rounded-full bg-white transition-all ${checked ? 'left-[21px]' : 'left-[3px]'}`} />
      </span>
    </button>
  );
}

// Spotify-style filter pills.
export function Chips({ value, onChange, options, className = '' }) {
  return (
    <div className={`no-scrollbar flex gap-2 overflow-x-auto ${className}`}>
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`h-8 shrink-0 rounded-full px-3.5 text-[13px] font-medium transition ${value === o.value ? 'bg-ink-100 text-black' : 'bg-ink-800 text-ink-100 hover:bg-ink-700'}`}
        >
          {o.label}
          {o.count != null && <span className={`ml-1.5 ${value === o.value ? 'text-black/50' : 'text-ink-500'}`}>{o.count}</span>}
        </button>
      ))}
    </div>
  );
}
export const Segmented = Chips;

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[32px] leading-tight font-bold tracking-[-0.03em]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-400">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

// Animated "playing" bars.
export function Eq({ playing = true, className = 'h-3.5' }) {
  return (
    <span className={`eq inline-flex items-end gap-[2px] ${playing ? '' : 'paused'} ${className}`}>
      <span />
      <span />
      <span />
    </span>
  );
}
