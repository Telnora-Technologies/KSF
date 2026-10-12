import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, X, Search } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { secretariatApi, SecPerson } from '../../services/api';

// Small building blocks shared by every Secretariat screen. Same look as the Inventory pages: white panels with
// dark text, big tap targets, plain words. Everything is readable at phone width.

export const inputCls = 'w-full h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-500';
export const textareaCls = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-500';

// ---- Nigerian time (the only time the user ever sees)
const TZ = 'Africa/Lagos';
export const watDay = (iso?: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
};
export const watTime = (iso?: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('en-GB', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true });
};
export const watWhen = (iso?: string): string => (iso ? `${watDay(iso)}, ${watTime(iso)}` : '');
/** A plain YYYY-MM-DD date (a due date, the date on a letter) written for people. */
export const plainDate = (ymd?: string): string => {
  if (!ymd) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  if (!m) return ymd;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
};
/** Today's date in Nigeria as YYYY-MM-DD. */
export const todayWat = (): string => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
/** The date part (YYYY-MM-DD) of a moment, in Nigerian time. */
export const dayWat = (iso: string): string => new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ });

export const errMsg = (e: unknown, fallback = 'That did not work. Please try again.'): string =>
  e instanceof Error && e.message ? e.message : fallback;

// ---- where am I (the Secretary's own section, or inside the Admin section)
export function useSecNav() {
  const loc = useLocation();
  const navigate = useNavigate();
  const inAdmin = loc.pathname.startsWith('/admin');
  const base = inAdmin ? '/admin' : '/secretariat';
  const prefix = inAdmin ? 'sec-' : '';
  const params = new URLSearchParams(loc.search);
  const go = useCallback((page: string, extra?: Record<string, string | number | undefined>) => {
    const q = new URLSearchParams();
    q.set('page', `${prefix}${page}`);
    Object.entries(extra ?? {}).forEach(([k, v]) => { if (v !== undefined && v !== '') q.set(k, String(v)); });
    navigate(`${base}?${q.toString()}`);
  }, [navigate, base, prefix]);
  return { inAdmin, go, param: (k: string) => params.get(k) ?? '', id: Number(params.get('id')) || 0 };
}

// ---- layout pieces
export const Page: React.FC<{ title: string; subtitle?: string; right?: React.ReactNode; back?: { label: string; onClick: () => void }; children: React.ReactNode }> = ({ title, subtitle, right, back, children }) => (
  <div className="h-full overflow-y-auto">
    <div className="p-4 sm:p-6 pb-24 space-y-5 max-w-3xl">
      {back && (
        <button onClick={back.onClick} className="text-sm font-bold text-indigo-700 hover:underline min-h-[44px] -my-2">&larr; {back.label}</button>
      )}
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

export const Card: React.FC<{ title?: string; tone?: 'plain' | 'amber' | 'red' | 'green'; children: React.ReactNode; className?: string }> = ({ title, tone = 'plain', children, className = '' }) => {
  const border = tone === 'amber' ? 'border-amber-300' : tone === 'red' ? 'border-red-300' : tone === 'green' ? 'border-emerald-300' : 'border-gray-200';
  return (
    <section className={`bg-white rounded-2xl border ${border} p-4 sm:p-5 space-y-3 shadow-sm text-gray-900 ${className}`}>
      {title && <h2 className="text-lg font-extrabold text-gray-900">{title}</h2>}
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
  <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-800 flex items-center justify-between gap-3">
    <span>{children}</span>
    {onRetry && <button onClick={onRetry} className="shrink-0 h-10 px-4 rounded-lg bg-red-600 text-white font-extrabold">Try again</button>}
  </div>
);

export const Good: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">{children}</div>
);

type Tone = 'indigo' | 'green' | 'red' | 'amber' | 'gray' | 'blue';
const TONES: Record<Tone, string> = {
  indigo: 'bg-indigo-100 text-indigo-800', green: 'bg-emerald-100 text-emerald-800', red: 'bg-red-100 text-red-800',
  amber: 'bg-amber-100 text-amber-900', gray: 'bg-gray-100 text-gray-700', blue: 'bg-blue-100 text-blue-800',
};
export const Badge: React.FC<{ tone?: Tone; children: React.ReactNode }> = ({ tone = 'gray', children }) => (
  <span className={`text-[11px] font-extrabold uppercase px-2.5 py-1 rounded-full whitespace-nowrap ${TONES[tone]}`}>{children}</span>
);

export const Btn: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'green' | 'red' | 'plain'; busy?: boolean; full?: boolean }> = ({ kind = 'primary', busy, full, className = '', children, disabled, ...rest }) => {
  const look = kind === 'primary' ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
    : kind === 'green' ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
    : kind === 'red' ? 'bg-red-600 hover:bg-red-700 text-white'
    : 'bg-white border border-gray-300 text-gray-800 hover:bg-gray-50';
  return (
    <button {...rest} disabled={disabled || busy}
      className={`h-11 px-4 rounded-lg text-sm font-extrabold disabled:opacity-50 inline-flex items-center justify-center gap-2 ${look} ${full ? 'w-full' : ''} ${className}`}>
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
        <button onClick={onClose} aria-label="Close" className="shrink-0 w-11 h-11 -m-2 flex items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100"><X className="w-5 h-5" /></button>
      </div>
      {children}
    </div>
  </div>
);

/** Asks for a reason (or a note) before doing something. Nothing is ever deleted: this is "withdraw with a reason". */
export const ReasonDialog: React.FC<{
  title: string; label: string; confirm: string; required?: boolean; hint?: string; kind?: 'primary' | 'red' | 'green';
  onClose: () => void; onSubmit: (text: string) => Promise<void>;
}> = ({ title, label, confirm, required = true, hint, kind = 'red', onClose, onSubmit }) => {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (required && !text.trim()) { setError('Please write a few words first.'); return; }
    setBusy(true); setError('');
    try { await onSubmit(text.trim()); onClose(); } catch (e) { setError(errMsg(e)); setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose}>
      <Field label={label} hint={hint}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} className={textareaCls} autoFocus />
      </Field>
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="flex gap-2">
        <Btn kind={kind} busy={busy} onClick={submit} className="flex-1">{confirm}</Btn>
        <Btn kind="plain" onClick={onClose}>Not now</Btn>
      </div>
    </Modal>
  );
};

/** Type a few letters of a name, tap the person. Used wherever somebody must be chosen. */
export const PersonPicker: React.FC<{
  selected: SecPerson[]; onChange: (p: SecPerson[]) => void; single?: boolean; placeholder?: string;
}> = ({ selected, onChange, single, placeholder = 'Type a name' }) => {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<SecPerson[]>([]);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const text = q.trim();
    if (!text) { setFound([]); return; }
    const mine = ++seq.current;
    setBusy(true);
    const t = setTimeout(() => {
      secretariatApi.people(text)
        .then((r) => { if (mine === seq.current) setFound(r.success && Array.isArray(r.data) ? r.data : []); })
        .catch(() => { if (mine === seq.current) setFound([]); })
        .finally(() => { if (mine === seq.current) setBusy(false); });
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const pick = (p: SecPerson) => {
    onChange(single ? [p] : selected.some((s) => s.id === p.id) ? selected : [...selected, p]);
    setQ(''); setFound([]);
  };
  const showBox = !(single && selected.length > 0);

  return (
    <div className="space-y-2">
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selected.map((p) => (
            <span key={p.id} className="inline-flex items-center gap-1 pl-3 pr-1 min-h-[36px] rounded-full bg-indigo-100 text-indigo-900 text-sm font-bold">
              {p.name}
              <button type="button" onClick={() => onChange(selected.filter((s) => s.id !== p.id))} aria-label={`Remove ${p.name}`} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-indigo-200"><X className="w-4 h-4" /></button>
            </span>
          ))}
        </div>
      )}
      {showBox && (
        <div className="relative">
          <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} className={`${inputCls} pl-9`} />
          {(found.length > 0 || (busy && q.trim())) && (
            <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-56 overflow-y-auto">
              {busy && found.length === 0 && <div className="px-3 py-2 text-sm text-gray-600">Looking...</div>}
              {found.map((p) => (
                <button type="button" key={p.id} onClick={() => pick(p)} className="w-full text-left px-3 min-h-[44px] text-sm text-gray-900 hover:bg-indigo-50 border-b border-gray-100 last:border-0">
                  <span className="font-bold">{p.name}</span> <span className="text-gray-500">{p.user_name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/** Loads something once and keeps loading / error / reload tidy. */
export function useLoad<T>(fn: () => Promise<T>, deps: React.DependencyList) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const run = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await fn()); } catch (e) { setError(errMsg(e, 'Could not load this. Please try again.')); } finally { setLoading(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { run(); }, [run]);
  return { data, loading, error, reload: run, setData };
}

// ---- paper (letters, minutes, the Operation File): inline styles so the same markup prints in its own window.
export interface PaperProps {
  letterhead?: boolean; refCode?: string; dateText?: string; to?: string; subject?: string; title?: string;
  body?: string; footer?: string; children?: React.ReactNode;
}

export const PaperSheet: React.FC<PaperProps> = ({ letterhead, refCode, dateText, to, subject, title, body, footer, children }) => (
  <div style={{ background: '#fff', color: '#111', fontFamily: 'Georgia, "Times New Roman", serif', fontSize: 15, lineHeight: 1.55, padding: '28px 30px', maxWidth: 760, margin: '0 auto', boxSizing: 'border-box' }}>
    {letterhead && (
      <div style={{ textAlign: 'center', borderBottom: '2px solid #111', paddingBottom: 12, marginBottom: 18 }}>
        <img src="/logoksf.png" alt="" style={{ height: 70, width: 'auto', display: 'inline-block' }} />
        <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: 2, marginTop: 6 }}>KOINONIA SPECIAL FORCES</div>
      </div>
    )}
    {(refCode || dateText) && (
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13, marginBottom: 14 }}>
        <span>{refCode ? `Ref: ${refCode}` : ''}</span><span>{dateText}</span>
      </div>
    )}
    {to && <div style={{ marginBottom: 12, whiteSpace: 'pre-wrap' }}>{to}</div>}
    {title && <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 6 }}>{title}</div>}
    {subject && <div style={{ fontWeight: 700, textDecoration: 'underline', marginBottom: 12 }}>{subject}</div>}
    {body && <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{body}</div>}
    {children}
    {footer && <div style={{ marginTop: 28, paddingTop: 10, borderTop: '1px solid #999', fontSize: 12, color: '#333' }}>{footer}</div>}
  </div>
);

/** Opens a clean page with just the paper and the print window (so nothing of the app's menus is printed). */
export function printPaper(title: string, node: React.ReactElement): void {
  const html = renderToStaticMarkup(node);
  const w = window.open('', '_blank', 'width=900,height=1000');
  if (!w) { window.print(); return; }
  w.document.open();
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${title.replace(/[<>&]/g, '')}</title>
<style>@page{margin:16mm}body{margin:0;background:#fff}img{max-width:100%}</style></head><body>${html}</body></html>`);
  w.document.close();
  w.focus();
  const go = () => { try { w.print(); } catch { /* the person can print from the window */ } };
  const imgs = Array.from(w.document.images);
  if (imgs.length === 0) { setTimeout(go, 200); return; }
  let left = imgs.length;
  const one = () => { left -= 1; if (left <= 0) setTimeout(go, 100); };
  imgs.forEach((im) => { if (im.complete) one(); else { im.onload = one; im.onerror = one; } });
}

export const kindWord = (k: string): string =>
  ({ decision: 'Decision', minutes: 'Minutes', action: 'Action', letter: 'Letter', circular: 'Circular', memo: 'Memo', notice: 'Notice', register: 'Register', library: 'Library', meeting: 'Meeting' } as Record<string, string>)[k] ?? k;

export const audienceWords = (a: string): string => {
  if (!a || a === 'all') return 'Everyone';
  if (a.startsWith('role:')) return `Everyone who is ${a.slice(5).replace(/_/g, ' ')}`;
  if (a.startsWith('operation:')) return 'One operation';
  return a;
};

/** A day, typed in words ("friday", "20 oct") or picked from the calendar. */
export const DayInput: React.FC<{ value: string; onChange: (v: string) => void; placeholder?: string }> = ({ value, onChange, placeholder }) => (
  <div className="flex gap-2">
    <input value={value} onChange={(e) => onChange(e.target.value)} className={`${inputCls} flex-1 min-w-0`} placeholder={placeholder ?? 'For example: friday'} />
    <input type="date" value={/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : ''} onChange={(e) => onChange(e.target.value)} className={`${inputCls} w-14 px-1`} aria-label="Pick a day" />
  </div>
);
