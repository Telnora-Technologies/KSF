import React, { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { financeApi, FinBankCheck, FinBankLine, FinCount } from '../../services/financeApi';
import { formatKobo, koboToPlain, parseNairaToKobo } from './money';
import { Async, Badge, Btn, Card, ConfirmDialog, Empty, ErrorBox, errMsg, Field, Good, inputCls, MoneyField, Muted, Page, plainDate, Select, textareaCls, todayWat, useLoad, useLookups, watWhen } from './ui';

// Reconciliation: counting the cash in the tin against the books, and checking a bank statement against the books.
// Neither one ever edits the ledger. A cash count that finds a difference writes ONE adjustment line with the reason.

const COUNT_REASONS = ['Small change lost', 'A payment was not written down', 'Counted wrongly before', 'Cash given out and not recorded'];

const CountCash: React.FC = () => {
  const lk = useLookups();
  const [accountId, setAccountId] = useState('');
  const [counted, setCounted] = useState('');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [dry, setDry] = useState<FinCount | null>(null);
  const [dryError, setDryError] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState<FinCount | null>(null);
  const [filter, setFilter] = useState('');
  const history = useLoad(() => financeApi.counts(filter ? Number(filter) : undefined), [filter]);
  const seq = useRef(0);

  const parsed = counted.trim() ? parseNairaToKobo(counted, { allowZero: true }) : null;
  const kobo = parsed && parsed.ok ? parsed.kobo : null;
  const account = lk.accounts.find((a) => String(a.id) === accountId);

  // As the amount is typed, ask the server what the books expect (nothing is saved by this).
  useEffect(() => {
    setDry(null); setDryError('');
    if (!accountId || kobo === null) return;
    const mine = ++seq.current;
    const t = setTimeout(() => {
      financeApi.countCash({ account_id: Number(accountId), counted: koboToPlain(kobo), dry_run: true })
        .then((r) => { if (mine === seq.current) setDry(r); })
        .catch((e) => { if (mine === seq.current) setDryError(errMsg(e)); });
    }, 400);
    return () => clearTimeout(t);
  }, [accountId, kobo]);

  const differs = !!dry && dry.diff_kobo !== 0;

  const review = () => {
    setError('');
    if (!accountId) { setError('Choose the account you counted.'); return; }
    if (kobo === null) { setError(parsed && !parsed.ok ? parsed.message : 'Enter the amount you counted.'); return; }
    if (!dry) { setError('Wait a moment for the books to answer, then try again.'); return; }
    if (differs && reason.trim().length < 3) { setError('The count is different from the books. Write the reason (at least 3 letters).'); return; }
    setConfirm(true);
  };

  const save = async () => {
    if (kobo === null) return;
    const r = await financeApi.countCash({ account_id: Number(accountId), counted: koboToPlain(kobo), reason: differs ? reason.trim() : undefined, note: note.trim() || undefined });
    setConfirm(false); setDone(r); setCounted(''); setReason(''); setNote(''); setDry(null);
    history.reload(); lk.reload();
  };

  return (
    <div className="space-y-4">
      <Muted>Count the money you really have in hand, then type it here. The books say what it should be. If there is a difference, you write why, and the difference is recorded as one adjustment line. Nothing is edited or deleted.</Muted>
      {done && (
        <Good>{done.diff_kobo === 0 ? `Counted ${done.counted} in ${done.account_name}. It matches the books.` : `Counted ${done.counted} in ${done.account_name}. The books expected ${done.expected}, so the difference of ${done.difference} was recorded with your reason.`}</Good>
      )}
      <Card title="Count the cash">
        <Field label="Which account?">
          <Select value={accountId} onChange={(e) => { setAccountId(e.target.value); setDone(null); }}>
            <option value="">Choose an account</option>
            {lk.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
        <MoneyField label="How much did you count?" value={counted} onChange={(v) => { setCounted(v); setDone(null); }} placeholder="0" />
        {dryError && <ErrorBox>{dryError}</ErrorBox>}
        {dry && (
          <div className={`rounded-xl border p-3 text-sm space-y-1 ${differs ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-emerald-300 bg-emerald-50 text-emerald-900'}`} role="status">
            <div>The books expect: <b>{dry.expected}</b></div>
            <div>You counted: <b>{dry.counted}</b></div>
            <div className="font-extrabold">{differs ? `Difference: ${dry.difference} (${dry.diff_kobo < 0 ? 'less' : 'more'} cash than the books say)` : 'It matches the books.'}</div>
          </div>
        )}
        {differs && (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              {COUNT_REASONS.map((c) => <button key={c} type="button" onClick={() => setReason(c)} className="min-h-[44px] px-3 rounded-full border border-gray-300 bg-white text-sm font-bold text-gray-800 hover:bg-gray-50">{c}</button>)}
            </div>
            <Field label="Why is it different? (required)" hint={`${reason.trim().length}/200`}><textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={200} className={textareaCls} /></Field>
          </div>
        )}
        <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} className={inputCls} /></Field>
        {error && <ErrorBox>{error}</ErrorBox>}
        <Btn onClick={review}>Review and record the count</Btn>
      </Card>

      {confirm && dry && (
        <ConfirmDialog title="Record this count?"
          text={differs ? `Record that you counted ${dry.counted} in ${account?.name || 'the account'}? The books expected ${dry.expected}, so ${dry.difference} will be written as an adjustment for: ${reason.trim()}.` : `Record that you counted ${dry.counted} in ${account?.name || 'the account'}? It matches the books.`}
          confirm="Yes, record it" onClose={() => setConfirm(false)} onConfirm={save} />
      )}

      <div className="flex items-end justify-between gap-3 flex-wrap">
        <h2 className="text-lg font-extrabold text-gray-900">Earlier counts</h2>
        <div className="w-56"><Select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Show counts for"><option value="">All accounts</option>{lk.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></div>
      </div>
      <Async state={history}>{(rows) => rows.length === 0 ? <Empty>No counts yet.</Empty> : (
        <div className="space-y-2">{rows.map((c, i) => (
          <div key={c.id ?? i} className="rounded-xl border border-gray-200 bg-white p-3 text-gray-900 space-y-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="font-extrabold">{c.account_name} &middot; {plainDate(c.counted_on)}</div>
              <Badge tone={c.diff_kobo === 0 ? 'green' : 'amber'}>{c.diff_kobo === 0 ? 'Matched' : `Difference ${c.difference}`}</Badge>
            </div>
            <div className="text-sm text-gray-700">Books expected {c.expected}, counted {c.counted}.{c.reason ? ` Reason: ${c.reason}` : ''}</div>
            <div className="text-xs text-gray-600">{c.created_by_name ? `By ${c.created_by_name}` : ''}{c.created_at ? ` · ${watWhen(c.created_at)}` : ''}</div>
          </div>
        ))}</div>
      )}</Async>
    </div>
  );
};

// ---------------------------------------------------------------- bank check
export const BankCheckResult: React.FC<{ c: FinBankCheck }> = ({ c }) => (
  <div className="rounded-xl border border-gray-200 bg-white p-3 sm:p-4 text-gray-900 space-y-3">
    <div className="flex items-center justify-between gap-2 flex-wrap">
      <div className="font-extrabold">{c.account_name} &middot; statement of {plainDate(c.statement_date)}</div>
      <Badge tone={c.diff_kobo === 0 ? 'green' : 'amber'}>{c.diff_kobo === 0 ? 'Matches the books' : `Difference ${c.difference}`}</Badge>
    </div>
    <div className="grid grid-cols-3 gap-2 text-center">
      <div className="rounded-lg bg-gray-50 p-2"><div className="text-xs text-gray-600">Statement</div><div className="font-extrabold tabular-nums">{c.statement}</div></div>
      <div className="rounded-lg bg-gray-50 p-2"><div className="text-xs text-gray-600">Books</div><div className="font-extrabold tabular-nums">{c.ledger}</div></div>
      <div className="rounded-lg bg-gray-50 p-2"><div className="text-xs text-gray-600">Difference</div><div className={`font-extrabold tabular-nums ${c.diff_kobo !== 0 ? 'text-amber-800' : ''}`}>{c.difference}</div></div>
    </div>
    <div className="text-sm text-gray-800">{c.summary}</div>
    {c.lines_given > 0 && (
      <div className="text-sm">
        {c.lines_given} statement line{c.lines_given === 1 ? '' : 's'} given, {c.matched.length} matched with the books.
        {c.unexplained_kobo !== undefined && (c.unexplained_kobo === 0
          ? <b className="text-emerald-800"> The unmatched lines explain the whole difference.</b>
          : <b className="text-red-700"> {formatKobo(Math.abs(c.unexplained_kobo))} of the difference is still unexplained.</b>)}
      </div>
    )}
    {c.unmatched_statement.length > 0 && (
      <div className="space-y-1">
        <div className="text-sm font-extrabold">On the statement but not in the books</div>
        <ul className="divide-y divide-gray-100 border border-gray-100 rounded-lg">{c.unmatched_statement.map((l, i) => (
          <li key={i} className="p-2 flex justify-between gap-3 text-sm"><span>{plainDate(l.date)} &middot; {l.description || 'No description'}</span><b className="tabular-nums">{l.direction === 'in' ? '+' : '-'}{l.amount}</b></li>
        ))}</ul>
      </div>
    )}
    {c.unmatched_ledger.length > 0 && (
      <div className="space-y-1">
        <div className="text-sm font-extrabold">In the books but not on the statement</div>
        <ul className="divide-y divide-gray-100 border border-gray-100 rounded-lg">{c.unmatched_ledger.map((l) => (
          <li key={l.id} className="p-2 flex justify-between gap-3 text-sm"><span>{plainDate(l.date)} &middot; {l.counterparty || l.kind}</span><b className="tabular-nums">{l.direction === 'in' ? '+' : '-'}{l.amount}</b></li>
        ))}</ul>
      </div>
    )}
    {c.matched.length > 0 && c.unmatched_statement.length === 0 && c.unmatched_ledger.length === 0 && <Muted>Every line matched.</Muted>}
    <Muted>Nothing was changed in the books by this check.</Muted>
  </div>
);

type Row = { key: number; date: string; description: string; amount: string; direction: 'in' | 'out' };

const BankCheck: React.FC = () => {
  const lk = useLookups();
  const nextKey = useRef(1);
  const [accountId, setAccountId] = useState('');
  const [date, setDate] = useState(todayWat());
  const [balance, setBalance] = useState('');
  const [overdrawn, setOverdrawn] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState<FinBankCheck | null>(null);
  const [open, setOpen] = useState<FinBankCheck | null>(null);
  const history = useLoad(() => financeApi.bankChecks(), []);
  const account = lk.accounts.find((a) => String(a.id) === accountId);
  const bankFirst = [...lk.accounts].sort((a, b) => (a.type === 'bank' ? 0 : 1) - (b.type === 'bank' ? 0 : 1));

  const setRow = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const review = () => {
    setError('');
    if (!accountId) { setError('Choose the bank account.'); return; }
    if (!date) { setError('Choose the date of the statement.'); return; }
    const p = parseNairaToKobo(balance, { allowZero: true });
    if (!p.ok) { setError(p.message); return; }
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.date) { setError(`Statement line ${i + 1}: choose the date.`); return; }
      const lp = parseNairaToKobo(r.amount);
      if (!lp.ok) { setError(`Statement line ${i + 1}: ${lp.message}`); return; }
    }
    setConfirm(true);
  };

  const send = async () => {
    const p = parseNairaToKobo(balance, { allowZero: true });
    if (!p.ok) return;
    const lines: FinBankLine[] = rows.map((r) => ({ date: r.date, description: r.description.trim(), amount: koboToPlain((parseNairaToKobo(r.amount) as { kobo: number }).kobo), direction: r.direction }));
    const body = overdrawn && p.kobo > 0
      ? { account_id: Number(accountId), statement_date: date, statement_balance_kobo: -p.kobo, lines: lines.length ? lines : undefined }
      : { account_id: Number(accountId), statement_date: date, statement_balance: koboToPlain(p.kobo), lines: lines.length ? lines : undefined };
    const r = await financeApi.bankCheck(body);
    setConfirm(false); setResult(r); setOpen(null);
    history.reload();
  };

  return (
    <div className="space-y-4">
      <Muted>Type the balance printed on the bank statement and the date of the statement. The books are compared with the bank as of that date. You can also list the statement lines to see which ones match. This never changes the books.</Muted>
      <Card title="Check a bank statement">
        <Field label="Which account?">
          <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">Choose an account</option>
            {bankFirst.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
        <Field label="Date of the statement"><input type="date" value={date} max={todayWat()} onChange={(e) => setDate(e.target.value)} className={inputCls} /></Field>
        <MoneyField label="Balance shown on the statement" value={balance} onChange={setBalance} placeholder="0" />
        <label className="flex items-center gap-2 min-h-[44px] text-sm font-bold text-gray-800"><input type="checkbox" className="w-5 h-5" checked={overdrawn} onChange={(e) => setOverdrawn(e.target.checked)} />The statement shows the account below zero (overdrawn)</label>

        <div className="space-y-2">
          <div className="text-sm font-extrabold text-gray-900">Statement lines (optional)</div>
          {rows.map((r, i) => (
            <div key={r.key} className="rounded-xl border border-gray-200 bg-white p-3 space-y-2">
              <div className="flex items-center justify-between"><div className="text-sm font-bold text-gray-900">Line {i + 1}</div>
                <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} className="min-h-[44px] px-2 inline-flex items-center gap-1 text-sm font-bold text-red-700" aria-label={`Remove line ${i + 1}`}><Trash2 className="w-4 h-4" />Remove</button></div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Field label="Date"><input type="date" value={r.date} max={todayWat()} onChange={(e) => setRow(r.key, { date: e.target.value })} className={inputCls} /></Field>
                <Field label="In or out?"><Select value={r.direction} onChange={(e) => setRow(r.key, { direction: e.target.value as 'in' | 'out' })}><option value="in">Money in</option><option value="out">Money out</option></Select></Field>
              </div>
              <Field label="What the bank wrote"><input value={r.description} onChange={(e) => setRow(r.key, { description: e.target.value })} maxLength={120} className={inputCls} /></Field>
              <MoneyField label="Amount" value={r.amount} onChange={(v) => setRow(r.key, { amount: v })} />
            </div>
          ))}
          {rows.length < 500 && <Btn kind="plain" onClick={() => setRows((rs) => [...rs, { key: nextKey.current++, date, description: '', amount: '', direction: 'in' }])}><Plus className="w-4 h-4" />Add a statement line</Btn>}
        </div>
        {error && <ErrorBox>{error}</ErrorBox>}
        <Btn onClick={review}>Compare with the books</Btn>
      </Card>

      {confirm && (
        <ConfirmDialog title="Compare with the books?"
          text={`Compare the statement balance of ${formatKobo((parseNairaToKobo(balance, { allowZero: true }) as { kobo: number }).kobo * (overdrawn ? -1 : 1))} for ${account?.name || 'the account'} on ${plainDate(date)} with the books?`}
          detail="This only compares. Nothing in the books is changed."
          confirm="Yes, compare" onClose={() => setConfirm(false)} onConfirm={send} />
      )}

      {result && <><Good>The comparison is done.</Good><BankCheckResult c={result} /></>}

      <h2 className="text-lg font-extrabold text-gray-900">Earlier bank checks</h2>
      <Async state={history}>{(list) => list.length === 0 ? <Empty>No bank checks yet.</Empty> : (
        <div className="space-y-2">{list.map((c) => (
          <button key={c.id} type="button" onClick={() => { setOpen(open?.id === c.id ? null : c); setResult(null); }} className="w-full text-left rounded-xl border border-gray-200 bg-white p-3 text-gray-900 hover:bg-gray-50 flex items-center justify-between gap-2 flex-wrap">
            <span className="font-extrabold">{c.account_name} &middot; {plainDate(c.statement_date)}</span>
            <Badge tone={c.diff_kobo === 0 ? 'green' : 'amber'}>{c.diff_kobo === 0 ? 'Matched' : `Difference ${c.difference}`}</Badge>
          </button>
        ))}</div>
      )}</Async>
      {open && <BankCheckResult c={open} />}
    </div>
  );
};

const TABS = [['count', 'Count the cash'], ['bank', 'Bank check']] as const;

const FinanceReconcile: React.FC = () => {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('count');
  return (
    <Page title="Reconciliation" subtitle="Check that the books agree with the cash in hand and with the bank.">
      <div className="flex gap-2 flex-wrap" role="tablist">
        {TABS.map(([k, l]) => (
          <button key={k} data-tour={k === 'count' ? 'fin.count_cash' : 'fin.bank_check'} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-[44px] px-4 rounded-lg text-sm font-extrabold ${tab === k ? 'bg-indigo-600 text-white' : 'bg-white border border-gray-300 text-gray-800'}`}>{l}</button>
        ))}
      </div>
      {tab === 'count' && <CountCash />}
      {tab === 'bank' && <BankCheck />}
    </Page>
  );
};

export default FinanceReconcile;
