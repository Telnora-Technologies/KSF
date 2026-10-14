import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { financeApi, FinAdvance, FinPerson, FinRetirement } from '../../services/financeApi';
import { formatKobo } from './money';
import { Async, Badge, Btn, Card, ConfirmDialog, Empty, ErrorBox, errMsg, Field, Good, inputCls, Modal, MoneyField, Muted, Page, plainDate, ReasonDialog, readAmount, Select, textareaCls, todayWat, useLoad, useLookups, useOnce, Warn } from './ui';
import { AdvanceStatusBadge, AdvanceTimeline, PersonPicker, ReportForm, RetirementCard } from './advanceParts';
import { useFinNav } from './nav';
import { DocumentButton } from './documents';

// Advances: cash given to a person to spend for the work, and the report they send back.
// Steward only. Nothing is deleted: cancelling an advance adds a reversal line with the reason.

const addDays = (ymd: string, n: number): string => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

// ---------------------------------------------------------------- give an advance
const GiveForm: React.FC<{ onDone: (a: FinAdvance) => void; onClose: () => void }> = ({ onDone, onClose }) => {
  const lk = useLookups();
  const [person, setPerson] = useState<FinPerson | null>(null);
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState('');
  const [purpose, setPurpose] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [due, setDue] = useState(addDays(todayWat(), 7));
  const [inPerson, setInPerson] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<null | { kobo: number; plain: string }>(null);
  const account = lk.accounts.find((a) => String(a.id) === accountId);

  const review = () => {
    setError('');
    if (!person) { setError('Choose the person the advance is for.'); return; }
    if (!accountId) { setError('Choose the account the cash comes out of.'); return; }
    if (purpose.trim().length < 3) { setError('Say what the advance is for (at least 3 letters).'); return; }
    if (!categoryId) { setError('Choose what kind of cost it is.'); return; }
    if (!due) { setError('Give the date the advance must be accounted for.'); return; }
    if (due < todayWat()) { setError('The due date cannot be in the past.'); return; }
    try { setConfirm(readAmount(amount)); } catch (e) { setError(errMsg(e, 'Check the amount.')); }
  };

  const send = async () => {
    if (!confirm || !person) return;
    const saved = await financeApi.giveAdvance({
      person_id: person.id, amount: confirm.plain, account_id: Number(accountId), purpose: purpose.trim(), category_id: Number(categoryId),
      project_id: projectId ? Number(projectId) : undefined, due_on: due, collected_in_person: inPerson || undefined, note: note.trim() || undefined,
    });
    setConfirm(null);
    onDone(saved);
  };

  return (
    <Modal title="Give an advance" onClose={onClose} wide>
      {lk.loading && !lk.accounts.length ? <Muted>Loading...</Muted> : lk.error ? <ErrorBox onRetry={lk.reload}>{lk.error}</ErrorBox> : lk.accounts.length === 0 ? (
        <Warn>There is no account to give from yet. Add one in Accounts first.</Warn>
      ) : (
        <div className="space-y-3">
          <PersonPicker value={person} onChange={setPerson} />
          <MoneyField label="Amount" value={amount} onChange={setAmount} />
          <Field label="Give it from which account?">
            <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              <option value="">Choose an account</option>
              {lk.accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.balance})</option>)}
            </Select>
          </Field>
          <Field label="What is it for?"><input value={purpose} onChange={(e) => setPurpose(e.target.value)} maxLength={200} className={inputCls} placeholder="e.g. fuel for the outreach" /></Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="What kind of cost?">
              <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                <option value="">Choose a kind</option>
                {lk.expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Project (optional)">
              <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">No project</option>
                {lk.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="The person must report on it by" hint="Pick the date from the calendar. They get reminders from this day.">
            <input type="date" value={due} min={todayWat()} onChange={(e) => setDue(e.target.value)} className={inputCls} />
          </Field>
          <label className="flex items-start gap-3 min-h-[44px] rounded-lg border border-gray-200 bg-white p-3 text-gray-900">
            <input type="checkbox" className="w-5 h-5 mt-0.5" checked={inPerson} onChange={(e) => setInPerson(e.target.checked)} />
            <span className="text-sm">
              <b>I handed the cash over in person, just now.</b><br />
              <span className="text-gray-700">The advance then counts as received straight away and the person is not asked to confirm in the app. Leave this empty to send them a request to confirm with their fingerprint or phone PIN.</span>
            </span>
          </label>
          <Field label="Note (optional)"><textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} rows={2} className={textareaCls} /></Field>
          {error && <ErrorBox>{error}</ErrorBox>}
          <Btn full onClick={review}>Review and give</Btn>
        </div>
      )}
      {confirm && person && (
        <ConfirmDialog
          title="Give this advance?"
          text={`Give ${person.name} ${formatKobo(confirm.kobo)} from ${account?.name || 'the account'} as an advance for ${purpose.trim()}?`}
          detail={inPerson ? 'It will count as received at once.' : 'They will be told to open the app and confirm they received it. The amount is never written in the notice.'}
          confirm="Yes, give it" onClose={() => setConfirm(null)} onConfirm={send} />
      )}
    </Modal>
  );
};

// ---------------------------------------------------------------- the list
const STATUS_FILTERS: [string, string][] = [
  ['active', 'Not settled yet'], ['', 'All'], ['waiting_confirm', 'Waiting for them to confirm'], ['open', 'Open'],
  ['retirement_pending', 'Report waiting for me'], ['retired', 'Settled'], ['cancelled', 'Cancelled'],
];

const AdvanceList: React.FC<{ onOpen: (id: number) => void; startNew: boolean }> = ({ onOpen, startNew }) => {
  const [status, setStatus] = useState('active');
  const [person, setPerson] = useState('');
  const [overdue, setOverdue] = useState(false);
  const [showForm, setShowForm] = useState(startNew);
  const [given, setGiven] = useState<FinAdvance | null>(null);
  const holdings = useLoad(() => financeApi.holdings(), []);
  const list = useLoad(() => financeApi.advances({ status: status || undefined, person: person ? Number(person) : undefined, overdue }), [status, person, overdue]);

  return (
    <Page title="Advances" subtitle="Cash given to a person to spend for the work. They report back what they spent."
      right={<Btn data-tour="fin.give_advance_button" onClick={() => { setGiven(null); setShowForm(true); }}><Plus className="w-4 h-4" />Give an advance</Btn>}>
      {given && (
        <Card tone="green">
          <Good>{given.status === 'open' ? `Done. ${given.person_name} holds ${given.amount} for ${given.purpose}.` : `Done. ${given.person_name} has been asked to confirm they received ${given.amount}.`}</Good>
          <div className="flex gap-2 flex-wrap"><Btn kind="plain" onClick={() => onOpen(given.id)}>See the advance</Btn><Btn kind="plain" onClick={() => setGiven(null)}>Close</Btn></div>
        </Card>
      )}

      <Async state={holdings}>{(rows) => rows.length === 0 ? null : (
        <Card title="Who is holding money">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {rows.map((h) => (
              <button key={h.person_id} type="button" onClick={() => { setPerson(String(h.person_id)); setStatus('active'); }}
                className="text-left rounded-xl border border-gray-200 bg-white p-3 hover:bg-gray-50 min-h-[44px]" aria-label={`${h.person_name} holds ${h.holding}`}>
                <div className="font-extrabold text-gray-900">{h.person_name}</div>
                <div className="text-lg font-extrabold tabular-nums text-gray-900">{h.holding}</div>
                <div className="flex flex-wrap gap-1 mt-1">
                  <Badge tone="gray">{h.count} advance{h.count === 1 ? '' : 's'}</Badge>
                  {h.overdue_count > 0 && <Badge tone="red">{h.overdue_count} overdue</Badge>}
                  {h.retirements_waiting > 0 && <Badge tone="amber">{h.retirements_waiting} report{h.retirements_waiting === 1 ? '' : 's'} waiting</Badge>}
                </div>
              </button>
            ))}
          </div>
        </Card>
      )}</Async>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
        <Field label="Show"><Select value={status} onChange={(e) => setStatus(e.target.value)}>{STATUS_FILTERS.map(([k, l]) => <option key={k || 'all'} value={k}>{l}</option>)}</Select></Field>
        <Field label="Person">
          <Select value={person} onChange={(e) => setPerson(e.target.value)}>
            <option value="">Everyone</option>
            {(holdings.data ?? []).map((h) => <option key={h.person_id} value={h.person_id}>{h.person_name}</option>)}
          </Select>
        </Field>
        <label className="flex items-center gap-2 min-h-[44px] text-sm font-bold text-gray-800">
          <input type="checkbox" className="w-5 h-5" checked={overdue} onChange={(e) => setOverdue(e.target.checked)} />Only the overdue ones
        </label>
      </div>

      <Async state={list}>{(rows) => rows.length === 0 ? <Empty>No advances match. Press "Give an advance" when you give cash to someone for the work.</Empty> : (
        <div data-tour="fin.advances_list" className="space-y-2">
          {rows.map((a) => (
            <button key={a.id} type="button" onClick={() => onOpen(a.id)} className="w-full text-left rounded-xl border border-gray-200 bg-white p-3 sm:p-4 hover:bg-gray-50 text-gray-900" aria-label={`${a.person_name}, ${a.amount}, ${a.purpose}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="font-extrabold">{a.person_name}</div>
                  <div className="text-sm text-gray-700">{a.purpose}</div>
                  <div className="flex flex-wrap gap-2 items-center">
                    <AdvanceStatusBadge status={a.status} />
                    {a.overdue && <Badge tone="red">{a.days_overdue ? `${a.days_overdue} day${a.days_overdue === 1 ? '' : 's'} late` : 'Overdue'}</Badge>}
                  </div>
                  <div className="text-xs text-gray-600">Given {plainDate(a.given_on)} &middot; Due {plainDate(a.due_on)}</div>
                </div>
                <div className="font-extrabold text-lg tabular-nums shrink-0">{a.amount}</div>
              </div>
            </button>
          ))}
        </div>
      )}</Async>
      {showForm && <GiveForm onClose={() => setShowForm(false)} onDone={(a) => { setShowForm(false); setGiven(a); list.reload(); holdings.reload(); }} />}
    </Page>
  );
};

// ---------------------------------------------------------------- accept the report
const SHORTFALL_REASONS = ['Spent, but no receipt', 'Small change not returned', 'Agreed with the person'];

const AcceptDialog: React.FC<{ a: FinAdvance; r: FinRetirement; onClose: () => void; onDone: () => void }> = ({ a, r, onClose, onDone }) => {
  const lk = useLookups();
  const [accountId, setAccountId] = useState(String(r.returned_account_id || a.account_id));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const { busy, run } = useOnce();
  const short = r.diff_kobo > 0;
  const over = r.diff_kobo < 0;
  const accName = lk.accounts.find((x) => String(x.id) === accountId)?.name || r.returned_account_name || a.account_name || 'the account';

  const accept = () => run(async () => {
    setError('');
    if (short && reason.trim().length < 3) { setError('Write a reason of at least 3 letters to accept a report that does not add up.'); return; }
    try {
      await financeApi.acceptReport(a.id, { reason: short ? reason.trim() : undefined, returned_account_id: r.returned_kobo > 0 ? Number(accountId) : undefined });
      onDone();
    } catch (e) { setError(errMsg(e)); }
  });

  return (
    <Modal title="Accept the report" onClose={busy ? () => undefined : onClose}>
      <p className="text-base font-semibold text-gray-900">{a.person_name} spent {r.spent} and handed back {r.returned} of the {a.amount} advance.</p>
      {over ? (
        <ErrorBox>This report adds up to {formatKobo(-r.diff_kobo)} more than was given, so it cannot be accepted. Send it back to the person with a note.</ErrorBox>
      ) : (
        <>
          {r.returned_kobo > 0 && (
            <Field label="Where did the returned cash go?">
              <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                {lk.accounts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </Select>
            </Field>
          )}
          {short && (
            <div className="space-y-2">
              <Warn>{formatKobo(r.diff_kobo)} is not accounted for. Give the reason you are accepting it anyway.</Warn>
              <div className="flex flex-wrap gap-2">
                {SHORTFALL_REASONS.map((c) => <button key={c} type="button" onClick={() => setReason(c)} className="min-h-[44px] px-3 rounded-full border border-gray-300 bg-white text-sm font-bold text-gray-800 hover:bg-gray-50">{c}</button>)}
              </div>
              <Field label="Your reason" hint={`${reason.trim().length}/200`}><textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={200} className={textareaCls} /></Field>
            </div>
          )}
          <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm text-gray-900 space-y-1">
            <div className="font-extrabold">If you accept, this is what will be written:</div>
            <div>&bull; {r.lines.length} payment line{r.lines.length === 1 ? '' : 's'} totalling {r.spent} (spending, by kind).</div>
            {r.returned_kobo > 0 && <div>&bull; {r.returned} put back into {accName}.</div>}
            {short && <div>&bull; {formatKobo(r.diff_kobo)} booked as spending called "Unaccounted", with your reason.</div>}
            <div>Nothing is deleted; the advance becomes settled.</div>
          </div>
        </>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="flex gap-2">
        {!over && <Btn kind="green" busy={busy} onClick={accept} className="flex-1">Accept the report</Btn>}
        <Btn kind="plain" disabled={busy} onClick={onClose}>Not now</Btn>
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------- one advance
const AdvanceDetail: React.FC<{ id: number; back: () => void }> = ({ id, back }) => {
  const state = useLoad(() => financeApi.advance(id), [id]);
  const lk = useLookups();
  const [dlg, setDlg] = useState<'' | 'report' | 'accept' | 'sendback' | 'cancel'>('');
  const [notice, setNotice] = useState('');

  return (
    <Page title="Advance" subtitle="What was given, what came back, and the report." back={{ label: 'All advances', onClick: back }}>
      {notice && <Good>{notice}</Good>}
      <Async state={state}>{(a) => {
        const waiting = (a.retirements || []).find((r) => r.status === 'pending');
        const done = (msg: string) => { setDlg(''); setNotice(msg); state.reload(); };
        return (
          <>
            <Card title={`${a.person_name} - ${a.amount}`} right={<AdvanceStatusBadge status={a.status} />}>
              <div className="text-base font-semibold text-gray-900">{a.purpose}</div>
              <div className="text-sm text-gray-700">
                From {a.account_name || 'the account'}{a.category_name ? ` · ${a.category_name}` : ''}{a.project_name ? ` · ${a.project_name}` : ''}<br />
                Given {plainDate(a.given_on)} &middot; Report due {plainDate(a.due_on)}
              </div>
              {a.overdue && <Warn>This is {a.days_overdue ? `${a.days_overdue} day${a.days_overdue === 1 ? '' : 's'}` : ''} late. The person has not reported yet.</Warn>}
              {a.note && <div className="text-sm text-gray-700">Note: {a.note}</div>}
              {a.send_back_note && a.status === 'open' && <Warn>You sent the last report back with: {a.send_back_note}</Warn>}
              <AdvanceTimeline a={a} />
              <div className="flex flex-wrap gap-2 pt-1">
                <DocumentButton kind="advance" id={a.id} label="Advance slip" primary />
                {a.status === 'open' && <Btn onClick={() => setDlg('report')}>Record their report for them</Btn>}
                {a.status === 'retirement_pending' && <Btn data-tour="fin.accept_report" kind="green" onClick={() => setDlg('accept')}>Accept the report</Btn>}
                {a.status === 'retirement_pending' && <Btn kind="plain" onClick={() => setDlg('sendback')}>Send back with a note</Btn>}
                {(a.status === 'waiting_confirm' || a.status === 'open') && <Btn kind="red" onClick={() => setDlg('cancel')}>Cancel this advance</Btn>}
              </div>
              {a.status === 'open' && <Muted>"Record their report for them" is for a person without the app: you write down what they tell you and add their receipt photos.</Muted>}
            </Card>

            {(a.retirements || []).length === 0
              ? (a.status === 'open' || a.status === 'waiting_confirm') && <Empty>No report yet.</Empty>
              : <div className="space-y-3">{(a.retirements || []).map((r) => <RetirementCard key={r.id} r={r} />)}</div>}

            {dlg === 'report' && (
              <ReportForm title="Record their report" categories={lk.expenseCategories} advanceKobo={a.amount_kobo} accounts={lk.accounts} defaultAccountId={a.account_id}
                confirmTitle="Send this report?" submitLabel="Review the report"
                confirmSentence={(spent, back) => `Record that ${a.person_name} spent ${spent} and handed back ${back} of the ${a.amount} advance?`}
                onSubmit={async (b) => { await financeApi.retireForPerson(a.id, b); setNotice('The report is recorded. Now check it and accept it, or send it back.'); state.reload(); }}
                onClose={() => setDlg('')} />
            )}
            {dlg === 'accept' && waiting && <AcceptDialog a={a} r={waiting} onClose={() => setDlg('')} onDone={() => done('The report is accepted and the advance is settled.')} />}
            {dlg === 'sendback' && (
              <ReasonDialog title="Send the report back" label="What should they check?" confirm="Send it back" kind="primary" max={255}
                sentence={`${a.person_name} will be told that Finance has a question about the report. Your note is kept with the report.`}
                chips={['Please check the total', 'A receipt photo is missing', 'The amounts do not add up']}
                onClose={() => setDlg('')} onSubmit={async (t) => { await financeApi.sendBack(a.id, t); done('The report was sent back.'); }} />
            )}
            {dlg === 'cancel' && (
              <ReasonDialog title="Cancel this advance" label="Why is it being cancelled?" confirm="Cancel the advance" kind="red"
                sentence={`Cancel the ${a.amount} advance to ${a.person_name}? The cash goes back into ${a.account_name || 'the account'} by a reversal line with your reason. Nothing is deleted.`}
                chips={['Given by mistake', 'Wrong amount', 'The plan changed']}
                onClose={() => setDlg('')}
                onSubmit={async (t) => {
                  if (!a.ledger_id) throw new Error('The ledger line for this advance was not found.');
                  await financeApi.reverse(a.ledger_id, t); done('The advance is cancelled.');
                }} />
            )}
          </>
        );
      }}</Async>
    </Page>
  );
};

const FinanceAdvances: React.FC = () => {
  const { go, param } = useFinNav();
  const id = Number(param('id')) || 0;
  if (id > 0) return <AdvanceDetail id={id} back={() => go('advances')} />;
  return <AdvanceList onOpen={(i) => go('advances', { id: String(i) })} startNew={param('new') === '1'} />;
};

export default FinanceAdvances;
