import React, { useEffect, useRef, useState } from 'react';
import { Plus, Trash2, Search } from 'lucide-react';
import { financeApi, FinPerson, FinAccount, FinAdvance, FinAdvanceStatus, FinReportBody, FinRetirement } from '../../services/financeApi';
import { formatKobo, koboToPlain, parseNairaToKobo } from './money';
import { Badge, Btn, ConfirmDialog, ErrorBox, Field, inputCls, Modal, MoneyField, plainDate, ReceiptLink, ReceiptPhotoField, Select, textareaCls } from './ui';

// Pieces shared by the Steward's Advances page and the "My advances" card that every signed-in person sees:
// the person picker, the report form (what was spent, with receipt photos), the status words and the report view.

export const ADV_STATUS: Record<FinAdvanceStatus, { word: string; tone: 'amber' | 'blue' | 'green' | 'gray' | 'red' }> = {
  waiting_confirm: { word: 'Waiting for them to confirm', tone: 'amber' },
  open: { word: 'Open: the person holds the money', tone: 'blue' },
  retirement_pending: { word: 'Report sent, waiting for you', tone: 'amber' },
  retired: { word: 'Settled', tone: 'green' },
  cancelled: { word: 'Cancelled', tone: 'gray' },
};
export const AdvanceStatusBadge: React.FC<{ status: FinAdvanceStatus }> = ({ status }) => (
  <Badge tone={ADV_STATUS[status]?.tone || 'gray'}>{ADV_STATUS[status]?.word || status}</Badge>
);

/** Search active people through the Finance-only list (name and roles only) and pick one. Typing waits a moment before it asks. */
export const PersonPicker: React.FC<{ value: FinPerson | null; onChange: (p: FinPerson | null) => void }> = ({ value, onChange }) => {
  const [people, setPeople] = useState<FinPerson[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [q, setQ] = useState('');
  const [asked, setAsked] = useState('');
  useEffect(() => {
    const t = window.setTimeout(() => setAsked(q.trim()), 300);
    return () => window.clearTimeout(t);
  }, [q]);
  useEffect(() => {
    if (value) return undefined;
    let live = true;
    setLoading(true); setLoadError(false);
    financeApi.people(asked, 20)
      .then((r) => { if (live) { setPeople(r); setLoading(false); } })
      .catch(() => { if (live) { setLoadError(true); setLoading(false); } });
    return () => { live = false; };
  }, [asked, value]);
  if (value) {
    return (
      <div className="space-y-1">
        <div className="text-sm font-bold text-gray-800">Who is it for?</div>
        <div className="flex items-center justify-between gap-2 rounded-lg border border-gray-300 bg-white p-3 text-gray-900">
          <span><span className="font-extrabold">{value.name}</span>{value.role_labels.length > 0 && <span className="block text-xs text-gray-600">{value.role_labels.join(', ')}</span>}</span>
          <Btn kind="plain" small onClick={() => onChange(null)}>Change person</Btn>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <Field label="Who is it for?" hint="Type a name. Anyone with an active account can be given an advance.">
        <div className="relative">
          <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} className={`${inputCls} pl-9`} placeholder="Search by name" aria-label="Search for a person" />
        </div>
      </Field>
      {loadError && <ErrorBox>The list of people could not be loaded. Change the search or close this and try again.</ErrorBox>}
      {loading && !loadError && <div className="text-sm text-gray-600" role="status">Looking for people...</div>}
      {!loadError && people.map((p) => (
        <button key={p.id} type="button" onClick={() => onChange(p)} className="w-full text-left min-h-[44px] rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-bold text-gray-900 hover:bg-gray-50">
          {p.name}{p.role_labels.length > 0 && <span className="font-normal text-gray-600"> ({p.role_labels.join(', ')})</span>}
        </button>
      ))}
      {!loading && !loadError && people.length === 0 && <div className="text-sm text-gray-600">{asked ? 'Nobody matches that name.' : 'There are no active people to show.'}</div>}
      {!loading && !loadError && people.length >= 20 && <div className="text-xs text-gray-600">Showing the first 20. Type more of the name to narrow it down.</div>}
    </div>
  );
};

type Line = { key: number; description: string; amount: string; categoryId: string; receipt: string };

/**
 * The report on an advance: what was spent (a line each, with an optional receipt photo) and what is handed back.
 * Used by the person (no account choice) and by the Steward writing it for someone without the app.
 * It shows at once whether the figures add up to the advance; the server checks again.
 */
export const ReportForm: React.FC<{
  title: string; categories: { id: number; name: string }[]; advanceKobo?: number; accounts?: FinAccount[]; defaultAccountId?: number;
  confirmTitle: string; confirmSentence: (spent: string, returned: string) => string; submitLabel: string;
  onSubmit: (b: FinReportBody) => Promise<void>; onClose: () => void;
}> = ({ title, categories, advanceKobo, accounts, defaultAccountId, confirmTitle, confirmSentence, submitLabel, onSubmit, onClose }) => {
  const nextKey = useRef(2);
  const [lines, setLines] = useState<Line[]>([{ key: 1, description: '', amount: '', categoryId: '', receipt: '' }]);
  const [returned, setReturned] = useState('');
  const [accountId, setAccountId] = useState(defaultAccountId ? String(defaultAccountId) : '');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [body, setBody] = useState<null | { b: FinReportBody; spent: number; back: number }>(null);

  const set = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  let spent = 0;
  lines.forEach((l) => { const p = l.amount.trim() ? parseNairaToKobo(l.amount) : null; if (p && p.ok) spent += p.kobo; });
  const rp = returned.trim() ? parseNairaToKobo(returned, { allowZero: true }) : null;
  const back = rp && rp.ok ? rp.kobo : 0;
  const diff = advanceKobo !== undefined ? advanceKobo - spent - back : undefined;

  const review = () => {
    setError('');
    const out: FinReportBody['lines'] = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const empty = !l.description.trim() && !l.amount.trim() && !l.receipt;
      if (empty && lines.length > 1) continue;
      if (l.description.trim().length < 2) { setError(`Line ${i + 1}: write what the money was spent on (at least 2 letters).`); return; }
      const p = parseNairaToKobo(l.amount);
      if (!p.ok) { setError(`Line ${i + 1}: ${p.message}`); return; }
      out.push({ description: l.description.trim(), amount: koboToPlain(p.kobo), category_id: l.categoryId ? Number(l.categoryId) : undefined, receipt: l.receipt || undefined });
    }
    if (rp && !rp.ok) { setError(rp.message); return; }
    if (out.length === 0 && back === 0) { setError('Say what was spent, or how much is handed back.'); return; }
    const b: FinReportBody = { lines: out, note: note.trim() || undefined };
    if (back > 0) {
      b.returned_amount = koboToPlain(back);
      if (accounts && accountId) b.returned_account_id = Number(accountId);
    }
    setBody({ b, spent, back });
  };

  return (
    <Modal title={title} onClose={onClose} wide>
      <div className="space-y-3">
        <p className="text-sm text-gray-700">Add one line for each thing the money was spent on. A photo of the receipt helps, but you can send the report without one.</p>
        {lines.map((l, i) => (
          <div key={l.key} className="rounded-xl border border-gray-200 bg-white p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-extrabold text-gray-900">Spent on #{i + 1}</div>
              {lines.length > 1 && (
                <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="min-h-[44px] px-2 inline-flex items-center gap-1 text-sm font-bold text-red-700" aria-label={`Remove line ${i + 1}`}>
                  <Trash2 className="w-4 h-4" />Remove
                </button>
              )}
            </div>
            <Field label="What was it?"><input value={l.description} onChange={(e) => set(l.key, { description: e.target.value })} maxLength={200} className={inputCls} placeholder="e.g. Fuel for the van" /></Field>
            <MoneyField label="How much?" value={l.amount} onChange={(v) => set(l.key, { amount: v })} />
            {categories.length > 0 && (
              <Field label="What kind of cost? (optional)">
                <Select value={l.categoryId} onChange={(e) => set(l.key, { categoryId: e.target.value })}>
                  <option value="">Not sure</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
            )}
            <ReceiptPhotoField value={l.receipt} onChange={(d) => set(l.key, { receipt: d })} />
          </div>
        ))}
        {lines.length < 20 && (
          <Btn kind="plain" onClick={() => setLines((ls) => [...ls, { key: nextKey.current++, description: '', amount: '', categoryId: '', receipt: '' }])}><Plus className="w-4 h-4" />Add another line</Btn>
        )}
        <MoneyField label="Money handed back (if any)" value={returned} onChange={setReturned} hint="Cash left over that you are giving back. Leave empty if nothing is left." placeholder="0" />
        {accounts && back > 0 && (
          <Field label="Where did the returned cash go?">
            <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Note (optional)"><textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} rows={2} className={textareaCls} /></Field>

        <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm text-gray-900 space-y-1">
          <div>Spent: <b>{formatKobo(spent)}</b> &middot; Handed back: <b>{formatKobo(back)}</b>{advanceKobo !== undefined ? <> &middot; Advance: <b>{formatKobo(advanceKobo)}</b></> : null}</div>
          {diff !== undefined && (diff === 0
            ? <div className="font-bold text-emerald-800">This adds up.</div>
            : diff > 0
              ? <div className="font-bold text-amber-800">It does not add up yet: {formatKobo(diff)} of the advance is not accounted for.</div>
              : <div className="font-bold text-red-700">It does not add up: this is {formatKobo(-diff)} more than was given.</div>)}
        </div>
        {error && <ErrorBox>{error}</ErrorBox>}
        <Btn full onClick={review}>{submitLabel}</Btn>
      </div>
      {body && (
        <ConfirmDialog title={confirmTitle} text={confirmSentence(formatKobo(body.spent), formatKobo(body.back))} confirm="Yes, send it"
          onClose={() => setBody(null)}
          onConfirm={async () => { await onSubmit(body.b); setBody(null); onClose(); }} />
      )}
    </Modal>
  );
};

/** The steps of an advance, in plain words. */
export const AdvanceTimeline: React.FC<{ a: FinAdvance }> = ({ a }) => {
  if (a.status === 'cancelled') return <div className="text-sm font-bold text-gray-700">This advance was cancelled. The money was put back by a reversal line.</div>;
  const confirmed = !!a.confirmed_at || a.collected_in_person || a.status !== 'waiting_confirm';
  const reported = a.status === 'retirement_pending' || a.status === 'retired';
  const steps: [string, boolean, string][] = [
    ['Given', true, plainDate(a.given_on)],
    [a.collected_in_person ? 'Collected in person' : 'Confirmed by the person', confirmed, a.collected_in_person ? '' : a.confirm_method ? `with ${a.confirm_method === 'biometric' ? 'fingerprint' : a.confirm_method === 'pin' ? 'phone PIN' : a.confirm_method}` : ''],
    ['Report sent', reported, a.send_back_note && !reported ? 'sent back once' : ''],
    ['Report accepted', a.status === 'retired', a.retired_at ? plainDate(a.retired_at.slice(0, 10)) : ''],
  ];
  return (
    <ol className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {steps.map(([label, done, extra], i) => (
        <li key={label} className={`rounded-lg border p-2 text-xs ${done ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-gray-200 bg-white text-gray-600'}`}>
          <div className="font-extrabold">{i + 1}. {label}</div>
          <div>{done ? (extra || 'Done') : 'Not yet'}</div>
        </li>
      ))}
    </ol>
  );
};

/** One report on an advance: figures, whether it adds up, and every line with its receipt photo. */
export const RetirementCard: React.FC<{ r: FinRetirement }> = ({ r }) => (
  <div className="rounded-xl border border-gray-200 bg-white p-3 sm:p-4 space-y-2 text-gray-900">
    <div className="flex items-center justify-between gap-2 flex-wrap">
      <div className="font-extrabold">Report from {r.submitted_by_name || 'the person'}{r.on_behalf ? ' (written by Finance for them)' : ''}</div>
      <Badge tone={r.status === 'accepted' ? 'green' : r.status === 'sent_back' ? 'amber' : 'blue'}>{r.status === 'accepted' ? 'Accepted' : r.status === 'sent_back' ? 'Sent back' : 'Waiting'}</Badge>
    </div>
    <div className="text-sm">
      Spent <b>{r.spent}</b> &middot; Handed back <b>{r.returned}</b>{r.returned_account_name ? ` into ${r.returned_account_name}` : ''}
    </div>
    <div>
      {r.adds_up
        ? <Badge tone="green">Adds up</Badge>
        : r.diff_kobo > 0
          ? <Badge tone="red">{`Does not add up by ${formatKobo(r.diff_kobo)}`}</Badge>
          : <Badge tone="red">{`Claims ${formatKobo(-r.diff_kobo)} more than was given`}</Badge>}
    </div>
    {!r.adds_up && r.problem && <div className="text-sm font-semibold text-red-800">{r.problem}</div>}
    {r.lines.length > 0 && (
      <ul className="divide-y divide-gray-100 border-t border-gray-100">
        {r.lines.map((l) => (
          <li key={l.id} className="py-2 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-bold">{l.description}</div>
              <div className="text-xs text-gray-600">{l.category_name || 'No kind chosen'}{l.unaccounted ? ' · Unaccounted' : ''}</div>
              {l.receipt_url ? <ReceiptLink url={l.receipt_url} /> : <div className="text-xs font-semibold text-amber-800">{l.no_receipt || !l.has_receipt ? 'No receipt photo' : ''}</div>}
            </div>
            <div className="font-extrabold tabular-nums shrink-0">{l.amount}</div>
          </li>
        ))}
      </ul>
    )}
    {r.note && <div className="text-sm text-gray-700">Note: {r.note}</div>}
    {r.accept_reason && <div className="text-sm text-gray-700">Reason it was accepted: {r.accept_reason}</div>}
    {r.send_back_note && <div className="text-sm text-gray-700">Sent back with: {r.send_back_note}</div>}
  </div>
);
