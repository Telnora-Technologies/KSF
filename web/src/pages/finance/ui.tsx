import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, X, Camera, Image as ImageIcon } from 'lucide-react';
import { shrinkPhoto } from '../secretariat/photo';
import { parseNairaToKobo, formatKobo, koboToPlain, AMOUNT_HELP } from './money';
import { financeApi, FinAccount, FinCategory, FinProject } from '../../services/financeApi';

// Small building blocks shared by every Finance screen: white panels with dark text, big tap targets, plain words.
// Money is always shown through money.ts (formatKobo) and typed through MoneyField (parseNairaToKobo).

export const inputCls = 'w-full h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-500';
export const textareaCls = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-500';

// ---- Nigerian time
const TZ = 'Africa/Lagos';
/** Today's date in Nigeria as YYYY-MM-DD. */
export const todayWat = (): string => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
/** This month in Nigeria as YYYY-MM. */
export const thisMonthWat = (): string => todayWat().slice(0, 7);
export const plainDate = (ymd?: string): string => {
  if (!ymd) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  if (!m) return ymd;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
};
export const watWhen = (iso?: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return `${d.toLocaleDateString('en-GB', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' })}, ${d.toLocaleTimeString('en-GB', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true })}`;
};
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "2026-10" -> "October 2026" */
export const monthLabel = (ym?: string): string => {
  const m = /^(\d{4})-(\d{2})$/.exec(ym || '');
  if (!m) return ym || '';
  return `${MONTH_NAMES[Number(m[2]) - 1] || m[2]} ${m[1]}`;
};
/** The last twelve months, newest first, as YYYY-MM. */
export const recentMonths = (n = 12): string[] => {
  const [y, mo] = thisMonthWat().split('-').map(Number);
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const t = y * 12 + (mo - 1) - i;
    out.push(`${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`);
  }
  return out;
};
/** First and last day of a YYYY-MM month. */
export const monthRange = (ym: string): { from: string; to: string } => {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}` };
};

export const errMsg = (e: unknown, fallback = 'That did not work. Please try again.'): string =>
  e instanceof Error && e.message ? e.message : fallback;

// ---- loading a thing from the server
export function useLoad<T>(fn: () => Promise<T>, deps: React.DependencyList) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const seq = useRef(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(() => {
    const mine = ++seq.current;
    setLoading(true); setError('');
    fn()
      .then((d) => { if (mine === seq.current) setData(d); })
      .catch((e) => { if (mine === seq.current) setError(errMsg(e, 'Could not load this. Please try again.')); })
      .finally(() => { if (mine === seq.current) setLoading(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { reload(); }, [reload]);
  return { data, loading, error, reload };
}

/** Accounts, categories and projects for the forms and filters. */
export function useLookups(includeInactive = false) {
  const { data, loading, error, reload } = useLoad(async () => {
    const [accounts, categories, projects] = await Promise.all([
      financeApi.accounts(includeInactive), financeApi.categories(undefined, includeInactive), financeApi.projects(includeInactive),
    ]);
    return { accounts, categories, projects };
  }, [includeInactive]);
  const accounts: FinAccount[] = data?.accounts ?? [];
  const categories: FinCategory[] = data?.categories ?? [];
  const projects: FinProject[] = data?.projects ?? [];
  return {
    accounts: includeInactive ? accounts : accounts.filter((a) => a.active),
    incomeCategories: categories.filter((c) => c.kind === 'income' && (includeInactive || c.active)),
    expenseCategories: categories.filter((c) => c.kind === 'expense' && (includeInactive || c.active)),
    allCategories: categories,
    projects: includeInactive ? projects : projects.filter((p) => p.active),
    loading, error, reload,
  };
}

/** Stops a button being pressed twice: while one action runs, a second press is ignored. */
export function useOnce() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn: () => Promise<void>) => {
    if (running.current) return;
    running.current = true; setBusy(true);
    try { await fn(); } finally { running.current = false; setBusy(false); }
  }, []);
  return { busy, run };
}

// ---- layout pieces
export const Page: React.FC<{ title: string; subtitle?: string; right?: React.ReactNode; back?: { label: string; onClick: () => void }; children: React.ReactNode }> = ({ title, subtitle, right, back, children }) => (
  <div className="h-full overflow-y-auto">
    <div className="p-4 sm:p-6 pb-24 space-y-5 max-w-4xl">
      {back && <button onClick={back.onClick} className="text-sm font-bold text-indigo-700 hover:underline min-h-[44px] -my-2">&larr; {back.label}</button>}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
          {subtitle && <p className="text-sm text-gray-600">{subtitle}</p>}
        </div>
        {right}
      </div>
      {children}
    </div>
  </div>
);

export const Card: React.FC<{ title?: string; tone?: 'plain' | 'amber' | 'red' | 'green'; children: React.ReactNode; className?: string; right?: React.ReactNode }> = ({ title, tone = 'plain', children, className = '', right }) => {
  const border = tone === 'amber' ? 'border-amber-300' : tone === 'red' ? 'border-red-300' : tone === 'green' ? 'border-emerald-300' : 'border-gray-200';
  return (
    <section className={`bg-white rounded-2xl border ${border} p-4 sm:p-5 space-y-3 shadow-sm text-gray-900 ${className}`}>
      {(title || right) && (
        <div className="flex items-center justify-between gap-2 flex-wrap">
          {title && <h2 className="text-lg font-extrabold text-gray-900">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
};

export const Muted: React.FC<{ children: React.ReactNode }> = ({ children }) => <div className="text-sm text-gray-600">{children}</div>;
export const Empty: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="text-center text-sm text-gray-600 py-8 bg-white rounded-lg border border-gray-200">{children}</div>
);
export const Spinner: React.FC = () => <div className="flex justify-center py-10"><Loader2 className="w-7 h-7 animate-spin text-indigo-600" /></div>;

export const ErrorBox: React.FC<{ children: React.ReactNode; onRetry?: () => void }> = ({ children, onRetry }) => (
  <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-800 flex items-center justify-between gap-3" role="alert">
    <span>{children}</span>
    {onRetry && <button onClick={onRetry} className="shrink-0 h-11 px-4 rounded-lg bg-red-600 text-white font-extrabold">Try again</button>}
  </div>
);
export const Good: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900" role="status">{children}</div>
);
export const Warn: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm font-semibold text-amber-900" role="status">{children}</div>
);

/** Shows the loading, error or empty state, or the content. */
export function Async<T>({ state, empty, children }: { state: { data: T | null; loading: boolean; error: string; reload: () => void }; empty?: (d: T) => boolean; children: (d: T) => React.ReactNode }) {
  if (state.loading && !state.data) return <Spinner />;
  if (state.error && !state.data) return <ErrorBox onRetry={state.reload}>{state.error}</ErrorBox>;
  if (!state.data) return null;
  if (empty && empty(state.data)) return null;
  return <>{children(state.data)}</>;
}

type Tone = 'indigo' | 'green' | 'red' | 'amber' | 'gray' | 'blue';
const TONES: Record<Tone, string> = {
  indigo: 'bg-indigo-100 text-indigo-800', green: 'bg-emerald-100 text-emerald-800', red: 'bg-red-100 text-red-800',
  amber: 'bg-amber-100 text-amber-900', gray: 'bg-gray-100 text-gray-700', blue: 'bg-blue-100 text-blue-800',
};
export const Badge: React.FC<{ tone?: Tone; children: React.ReactNode }> = ({ tone = 'gray', children }) => (
  <span className={`text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full whitespace-nowrap ${TONES[tone]}`}>{children}</span>
);

export const Btn: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'green' | 'red' | 'plain'; busy?: boolean; full?: boolean; small?: boolean }> = ({ kind = 'primary', busy, full, small, className = '', children, disabled, ...rest }) => {
  const look = kind === 'primary' ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
    : kind === 'green' ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
    : kind === 'red' ? 'bg-red-600 hover:bg-red-700 text-white'
    : 'bg-white border border-gray-300 text-gray-800 hover:bg-gray-50';
  return (
    <button type="button" {...rest} disabled={disabled || busy}
      className={`${small ? 'h-11 px-3' : 'h-11 px-4'} rounded-lg text-sm font-extrabold disabled:opacity-50 inline-flex items-center justify-center gap-2 ${look} ${full ? 'w-full' : ''} ${className}`}>
      {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null}{children}
    </button>
  );
};

export const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({ label, hint, children }) => (
  <label className="block space-y-1">
    <span className="block text-sm font-bold text-gray-800">{label}</span>
    {children}
    {hint && <span className="block text-xs text-gray-600">{hint}</span>}
  </label>
);

export const Modal: React.FC<{ title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }> = ({ title, onClose, children, wide }) => (
  <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
    <div className={`bg-white text-gray-900 w-full ${wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'} max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-4 sm:p-5 space-y-4 pb-[calc(1rem+env(safe-area-inset-bottom))]`} onClick={(e) => e.stopPropagation()}>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-xl font-extrabold text-gray-900">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 w-11 h-11 -m-2 flex items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100"><X className="w-5 h-5" /></button>
      </div>
      {children}
    </div>
  </div>
);

/** One sentence to read and a yes/no. Used before every payment, transfer and month close. The action is guarded against double presses. */
export const ConfirmDialog: React.FC<{
  title: string; text: string; detail?: string; confirm: string; kind?: 'primary' | 'green' | 'red';
  onClose: () => void; onConfirm: () => Promise<void>;
}> = ({ title, text, detail, confirm, kind = 'primary', onClose, onConfirm }) => {
  const { busy, run } = useOnce();
  const [error, setError] = useState('');
  const go = () => run(async () => {
    setError('');
    try { await onConfirm(); } catch (e) { setError(errMsg(e)); }
  });
  return (
    <Modal title={title} onClose={busy ? () => undefined : onClose}>
      <p className="text-base font-semibold text-gray-900">{text}</p>
      {detail && <p className="text-sm text-gray-700">{detail}</p>}
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="flex gap-2">
        <Btn kind={kind} busy={busy} onClick={go} className="flex-1">{confirm}</Btn>
        <Btn kind="plain" disabled={busy} onClick={onClose}>Not now</Btn>
      </div>
    </Modal>
  );
};

/** Asks for a reason before doing something. Nothing is ever deleted: a matching line with the reason is added. */
export const ReasonDialog: React.FC<{
  title: string; label: string; confirm: string; sentence?: string; chips?: string[]; min?: number; max?: number; kind?: 'primary' | 'red' | 'green';
  onClose: () => void; onSubmit: (text: string) => Promise<void>;
}> = ({ title, label, confirm, sentence, chips, min = 3, max = 200, kind = 'red', onClose, onSubmit }) => {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const { busy, run } = useOnce();
  const submit = () => run(async () => {
    const t = text.trim();
    if (t.length < min) { setError(`Please write a reason of at least ${min} letters.`); return; }
    if (t.length > max) { setError(`Please keep the reason to ${max} letters or fewer.`); return; }
    setError('');
    try { await onSubmit(t); onClose(); } catch (e) { setError(errMsg(e)); }
  });
  return (
    <Modal title={title} onClose={busy ? () => undefined : onClose}>
      {sentence && <p className="text-sm font-semibold text-gray-800">{sentence}</p>}
      {chips && (
        <div className="flex flex-wrap gap-2">
          {chips.map((c) => (
            <button key={c} type="button" onClick={() => setText(c)} className="min-h-[44px] px-3 rounded-full border border-gray-300 bg-white text-sm font-bold text-gray-800 hover:bg-gray-50">{c}</button>
          ))}
        </div>
      )}
      <Field label={label} hint={`${text.trim().length}/${max}`}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={max} className={textareaCls} />
      </Field>
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="flex gap-2">
        <Btn kind={kind} busy={busy} onClick={submit} className="flex-1">{confirm}</Btn>
        <Btn kind="plain" disabled={busy} onClick={onClose}>Not now</Btn>
      </div>
    </Modal>
  );
};

/** A box for an amount in naira. It keeps the typed text; use parseNairaToKobo on it (or readAmount) before sending. */
export const MoneyField: React.FC<{ label: string; value: string; onChange: (v: string) => void; hint?: string; placeholder?: string }> = ({ label, value, onChange, hint, placeholder = 'e.g. 15000 or 15,000.50' }) => {
  const p = value.trim() ? parseNairaToKobo(value) : null;
  return (
    <Field label={label} hint={p && !p.ok ? undefined : hint}>
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-600 font-bold">₦</span>
        <input value={value} onChange={(e) => onChange(e.target.value)} inputMode="decimal" autoComplete="off" placeholder={placeholder} className={`${inputCls} pl-8`} />
      </div>
      {p && !p.ok && <span className="block text-xs font-semibold text-red-700">{p.message}</span>}
      {p && p.ok && <span className="block text-xs font-semibold text-emerald-800">{formatKobo(p.kobo)}</span>}
    </Field>
  );
};

/** Reads an amount for sending: the plain naira text built from whole kobo. Throws the plain refusal sentence. */
export function readAmount(text: string, opts: { allowZero?: boolean } = {}): { kobo: number; plain: string } {
  const p = parseNairaToKobo(text, opts);
  if (!p.ok) throw new Error(p.message || AMOUNT_HELP);
  return { kobo: p.kobo, plain: koboToPlain(p.kobo) };
}

/** A coloured box with a big figure (smaller type than the dashboard StatBox so long amounts fit on a phone). */
export const MoneyStat: React.FC<{ value: string | number; label: string; color: string }> = ({ value, label, color }) => (
  <div className="rounded-xl text-white p-3 sm:p-4 text-center shadow-sm h-full flex flex-col justify-center" style={{ backgroundColor: color }}>
    <div className="text-xl sm:text-2xl font-extrabold break-words tabular-nums">{value}</div>
    <div className="text-xs sm:text-sm font-bold mt-1">{label}</div>
  </div>
);

/** Big, plain amount text in the right colour. */
export const Money: React.FC<{ kobo: number; text?: string; className?: string }> = ({ kobo, text, className = '' }) => (
  <span className={`tabular-nums ${kobo < 0 ? 'text-red-700' : ''} ${className}`}>{text ?? formatKobo(kobo)}</span>
);

// ---- receipt photo (resize to 1600px JPEG 0.8, preview, remove)
const PhotoButtons: React.FC<{ onFile: (f: File) => void; disabled?: boolean; label: string }> = ({ onFile, disabled, label }) => {
  const takeRef = useRef<HTMLInputElement>(null);
  const chooseRef = useRef<HTMLInputElement>(null);
  const handle = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) onFile(f);
  };
  return (
    <div className="space-y-2">
      <div className="text-sm font-bold text-gray-800">{label}</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Btn kind="plain" disabled={disabled} onClick={() => takeRef.current?.click()}><Camera className="w-4 h-4" />Take a photo</Btn>
        <Btn kind="plain" disabled={disabled} onClick={() => chooseRef.current?.click()}><ImageIcon className="w-4 h-4" />Choose a picture</Btn>
      </div>
      <input ref={takeRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handle} />
      <input ref={chooseRef} type="file" accept="image/*" className="hidden" onChange={handle} />
    </div>
  );
};

/** In the payment form: pick, preview, remove. `value` is the ready-to-send data URL ('' when none). */
export const ReceiptPhotoField: React.FC<{ value: string; onChange: (dataUrl: string) => void }> = ({ value, onChange }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pick = async (f: File) => {
    setBusy(true); setError('');
    try { onChange(await shrinkPhoto(f)); } catch (e) { setError(errMsg(e, 'That photo did not work.')); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-2">
      {value ? (
        <div className="space-y-2">
          <div className="text-sm font-bold text-gray-800">Photo of the receipt</div>
          <img src={value} alt="The receipt photo you chose" className="max-h-48 rounded-lg border border-gray-300 bg-white" />
          <Btn kind="plain" onClick={() => { onChange(''); setError(''); }}><X className="w-4 h-4" />Remove this photo</Btn>
        </div>
      ) : (
        <PhotoButtons onFile={pick} disabled={busy} label="Photo of the receipt (you can add it later)" />
      )}
      {busy && <div className="text-sm text-gray-600">Getting the photo ready...</div>}
      {error && <ErrorBox>{error}</ErrorBox>}
    </div>
  );
};

/** "Add receipt" for a payment already recorded: choose, it is sent at once. */
export const AddReceiptButton: React.FC<{ has?: boolean; onSend: (dataUrl: string) => Promise<void> }> = ({ has, onSend }) => {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const { busy, run } = useOnce();
  const send = (f: File) => run(async () => {
    setError('');
    try { await onSend(await shrinkPhoto(f)); setOpen(false); } catch (e) { setError(errMsg(e, 'The photo could not be saved.')); }
  });
  return (
    <div className="space-y-2">
      {!open ? (
        <Btn kind="plain" small onClick={() => { setOpen(true); setError(''); }}><Camera className="w-4 h-4" />{has ? 'Change receipt' : 'Add receipt'}</Btn>
      ) : (
        <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-2">
          <PhotoButtons onFile={send} disabled={busy} label={has ? 'Choose the new receipt photo' : 'Add a photo of the receipt'} />
          {busy && <div className="text-sm text-gray-600">Saving the photo, please wait...</div>}
          <Btn kind="plain" small disabled={busy} onClick={() => setOpen(false)}>Not now</Btn>
        </div>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
    </div>
  );
};

/** A small link that opens the receipt photo in a new tab. */
export const ReceiptLink: React.FC<{ url?: string }> = ({ url }) => (
  url ? <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center min-h-[44px] text-sm font-bold text-indigo-700 hover:underline">See receipt photo</a> : null
);

export const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({ className = '', children, ...rest }) => (
  <select {...rest} className={`${inputCls} ${className}`}>{children}</select>
);

/** Kind of ledger line in plain words. */
export const KIND_WORDS: Record<string, string> = {
  opening: 'Opening balance', income: 'Money in', expense: 'Payment', transfer_in: 'Transfer in', transfer_out: 'Transfer out',
  reversal: 'Reversal', advance: 'Advance', advance_return: 'Advance returned',
};
export const kindWord = (k: string): string => KIND_WORDS[k] || k;
export const ACCOUNT_TYPES: [string, string][] = [['cash', 'Cash'], ['bank', 'Bank'], ['petty', 'Petty cash'], ['fund', 'Named fund']];
export const METHODS: [string, string][] = [['cash', 'Cash'], ['transfer', 'Bank transfer'], ['other', 'Other']];
