import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { API_BASE_URL } from '../../services/api';

// The page a person opens from the link the Steward sent them ("payee confirms by link").
// It is PUBLIC: no sign-in, no redirect. It talks to the server with plain fetch calls that carry NO Authorization
// header, NO acting-role header and NO device id, so it works the same for a stranger as for a signed-in member.
// It shows only what the server sends for this one link: the facts of one payment. Nothing is stored in the browser.

interface Facts {
  heading: string; kind: string; kind_title: string; number: string; date: string; party_label: string; paid_to: string;
  purpose: string; amount_ngn: string; amount_words: string; from: string; status: 'open' | 'confirmed' | 'disputed';
}

type View =
  | { step: 'loading' }
  | { step: 'invalid'; message: string }
  | { step: 'ready'; facts: Facts }
  | { step: 'answered'; facts: Facts; message: string }
  | { step: 'thanks'; facts: Facts; message: string; result: 'confirmed' | 'disputed' };

const INVALID = 'This link is not valid any more. Ask the Steward for a new one.';
const OFFLINE = 'Cannot reach the server. Please check your internet and try again.';
const ANSWERED = 'You have already answered this. Thank you.';

const plainDay = (ymd: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd || '');
  if (!m) return ymd || '';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
};

/** One call to the public address. Never sends a token, a role or a device id; never keeps anything. */
async function publicCall(token: string, method: 'GET' | 'POST', body?: unknown): Promise<{ status: number; message: string; data: any }> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/public/finance-confirm/${encodeURIComponent(token)}`, {
      method,
      headers: method === 'POST' ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });
  } catch {
    return { status: 0, message: OFFLINE, data: null };
  }
  let json: any = null;
  try { json = await res.json(); } catch { json = null; }
  return { status: res.status, message: (json && typeof json.message === 'string' && json.message) || '', data: json ? json.data : null };
}

const Shell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="min-h-screen bg-gray-100 text-gray-900 flex flex-col items-center px-4 py-6 sm:py-10">
    <div className="w-full max-w-md space-y-4">
      <div className="flex items-center gap-3">
        <img src="/logoksf.png" alt="" className="w-14 h-14 object-contain shrink-0" />
        <div className="min-w-0">
          <h1 className="text-lg font-extrabold leading-tight text-gray-900">Koinonia Special Forces</h1>
          <p className="text-sm font-semibold text-gray-700">Payment confirmation</p>
        </div>
      </div>
      {children}
      <p className="text-xs text-gray-500 text-center pt-2">A department of Koinonia Global</p>
    </div>
  </div>
);

const Row: React.FC<{ k: string; v?: string }> = ({ k, v }) => (v ? (
  <div className="flex justify-between gap-4 py-2 border-b border-gray-100 last:border-0">
    <span className="text-sm text-gray-600 shrink-0">{k}</span>
    <span className="text-sm font-bold text-gray-900 text-right break-words min-w-0">{v}</span>
  </div>
) : null);

const FactsCard: React.FC<{ f: Facts }> = ({ f }) => (
  <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm">
    <div className="flex items-baseline justify-between gap-3 pb-2">
      <span className="text-base font-extrabold text-gray-900">{f.kind_title}</span>
      <span className="text-base font-extrabold text-gray-900 tabular-nums">{f.number}</span>
    </div>
    <Row k="Date" v={plainDay(f.date)} />
    <Row k={f.party_label} v={f.paid_to} />
    <Row k="For" v={f.purpose} />
    <div className="mt-3 rounded-xl bg-gray-50 border border-gray-200 p-3 text-center">
      <div className="text-xs font-bold text-gray-600 tracking-wide">AMOUNT</div>
      <div className="text-2xl font-extrabold text-gray-900 tabular-nums">{f.amount_ngn}</div>
      <div className="text-sm italic text-gray-700">{f.amount_words}</div>
    </div>
  </div>
);

const ConfirmPayment: React.FC = () => {
  const { token = '' } = useParams<{ token: string }>();
  const [view, setView] = useState<View>({ step: 'loading' });
  const [name, setName] = useState('');
  const [disputing, setDisputing] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Keep this address out of search engines and out of any "referrer".
  useEffect(() => {
    const metas: HTMLMetaElement[] = [];
    const add = (n: string, c: string) => { const m = document.createElement('meta'); m.name = n; m.content = c; document.head.appendChild(m); metas.push(m); };
    add('robots', 'noindex, nofollow');
    add('referrer', 'no-referrer');
    return () => metas.forEach((m) => m.remove());
  }, []);

  useEffect(() => {
    let alive = true;
    setView({ step: 'loading' });
    publicCall(token, 'GET').then((r) => {
      if (!alive) return;
      if (r.status === 200 && r.data) {
        const facts = r.data as Facts;
        setView(facts.status === 'open' ? { step: 'ready', facts } : { step: 'answered', facts, message: ANSWERED });
      } else if (r.status === 0 || r.status === 429 || r.status >= 500) {
        setView({ step: 'invalid', message: r.message || OFFLINE });
      } else {
        setView({ step: 'invalid', message: INVALID });
      }
    });
    return () => { alive = false; };
  }, [token]);

  const send = async (action: 'confirm' | 'dispute') => {
    if (busy || view.step !== 'ready') return;
    const facts = view.facts;
    setBusy(true); setError('');
    const r = await publicCall(token, 'POST', { action, name: name.trim(), note: note.trim() });
    setBusy(false);
    if (r.status === 201 || r.status === 200) {
      setView({ step: 'thanks', facts, result: action === 'confirm' ? 'confirmed' : 'disputed', message: 'Thank you.' });
    } else if (r.status === 409) {
      setView({ step: 'answered', facts, message: r.message || ANSWERED });
    } else if (r.status === 404) {
      setView({ step: 'invalid', message: INVALID });
    } else {
      setError(r.message || 'That did not work. Please try again.');
    }
  };

  if (view.step === 'loading') {
    return <Shell><div className="bg-white rounded-2xl border border-gray-200 p-6 text-center text-gray-700" role="status">Loading...</div></Shell>;
  }
  if (view.step === 'invalid') {
    return (
      <Shell>
        <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-2" role="alert">
          <p className="text-base font-extrabold text-gray-900">{view.message}</p>
          <p className="text-sm text-gray-700">Nothing was changed.</p>
        </div>
      </Shell>
    );
  }
  if (view.step === 'answered') {
    return (
      <Shell>
        <FactsCard f={view.facts} />
        <div className="bg-white rounded-2xl border border-gray-200 p-5" role="status"><p className="text-base font-extrabold text-gray-900">{view.message}</p></div>
      </Shell>
    );
  }
  if (view.step === 'thanks') {
    const good = view.result === 'confirmed';
    return (
      <Shell>
        <FactsCard f={view.facts} />
        <div className={`rounded-2xl border p-5 space-y-1 ${good ? 'bg-emerald-50 border-emerald-300' : 'bg-amber-50 border-amber-300'}`} role="status">
          <p className="text-lg font-extrabold text-gray-900">{good ? 'Thank you.' : 'Thank you for telling us.'}</p>
          <p className="text-sm text-gray-800">{good ? 'Your answer has been recorded. You can close this page.' : 'The Steward has been told that this is not right. You can close this page.'}</p>
        </div>
      </Shell>
    );
  }

  const nameOk = name.trim().length >= 2;
  return (
    <Shell>
      <FactsCard f={view.facts} />
      <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-3 shadow-sm">
        <label className="block space-y-1">
          <span className="block text-sm font-bold text-gray-800">Your full name</span>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name"
            className="w-full h-12 rounded-xl border border-gray-300 px-3 text-base text-gray-900 bg-white" placeholder="Type your full name" />
        </label>
        {!disputing ? (
          <>
            <button type="button" disabled={!nameOk || busy} onClick={() => send('confirm')}
              className="w-full min-h-[56px] rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-lg font-extrabold">
              {busy ? 'Sending...' : 'Yes, I received it'}
            </button>
            {!nameOk && <p className="text-xs text-gray-600 text-center">Type your name first, then tap the green button.</p>}
            <button type="button" disabled={busy} onClick={() => { setDisputing(true); setError(''); }}
              className="w-full min-h-[44px] rounded-xl border border-gray-300 bg-white text-gray-800 text-sm font-bold hover:bg-gray-50">
              This is not right
            </button>
          </>
        ) : (
          <div className="space-y-3">
            <label className="block space-y-1">
              <span className="block text-sm font-bold text-gray-800">What is not right? (you can leave this empty)</span>
              <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} rows={3}
                className="w-full rounded-xl border border-gray-300 px-3 py-2 text-base text-gray-900 bg-white" placeholder="For example: I was given a different amount" />
            </label>
            <button type="button" disabled={busy || (name.trim().length > 0 && !nameOk)} onClick={() => send('dispute')}
              className="w-full min-h-[48px] rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-base font-extrabold">
              {busy ? 'Sending...' : 'Tell the Steward this is not right'}
            </button>
            <button type="button" disabled={busy} onClick={() => { setDisputing(false); setError(''); }}
              className="w-full min-h-[44px] rounded-xl border border-gray-300 bg-white text-gray-800 text-sm font-bold hover:bg-gray-50">
              Go back
            </button>
          </div>
        )}
        {error && <p className="text-sm font-semibold text-red-700" role="alert">{error}</p>}
      </div>
      <p className="text-xs text-gray-600 text-center">Only tap Yes if you really received this payment. The Steward will see your answer.</p>
    </Shell>
  );
};

export default ConfirmPayment;
