import React, { useState } from 'react';
import { Plus, History as HistoryIcon } from 'lucide-react';
import { financeApi, FinAllocation, FinBudget } from '../../services/financeApi';
import { Async, Badge, Btn, Card, ConfirmDialog, Empty, ErrorBox, errMsg, Field, Good, inputCls, Modal, Money, MoneyField, Muted, Page, plainDate, readAmount, Select, textareaCls, thisMonthWat, todayWat, useLoad, useLookups, useOnce, monthLabel, recentMonths, watWhen } from './ui';
import { clampPercent, formatKobo } from './money';

// Budgets (per category or project: budget, spent, left) and the church's releases (allocations).

const Bar: React.FC<{ percent: number }> = ({ percent }) => {
  const w = clampPercent(percent);
  const color = percent > 100 ? 'bg-red-600' : percent >= 80 ? 'bg-amber-500' : 'bg-emerald-600';
  return (
    <div className="h-3 rounded-full bg-gray-200 overflow-hidden" role="progressbar" aria-valuenow={w} aria-valuemin={0} aria-valuemax={100} aria-label={`${percent} percent used`}>
      <div className={`h-full ${color}`} style={{ width: `${w}%` }} />
    </div>
  );
};

const BUDGET_CHIPS = ['The church released more', 'The church released less', 'Plans changed', 'Entered wrongly before'];

const CreateBudget: React.FC<{ period: string; onClose: () => void; onDone: (m: string) => void }> = ({ period, onClose, onDone }) => {
  const lk = useLookups();
  const [scope, setScope] = useState<'category' | 'project'>('category');
  const [per, setPer] = useState(period);
  const [categoryId, setCategoryId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const { busy, run } = useOnce();
  const save = () => run(async () => {
    setError('');
    if (scope === 'category' && !categoryId) { setError('Choose the category this budget is for.'); return; }
    if (scope === 'project' && !projectId) { setError('Choose the project this budget is for.'); return; }
    let plain = '';
    try { plain = readAmount(amount).plain; } catch (e) { setError(errMsg(e)); return; }
    try {
      await financeApi.createBudget(scope === 'category'
        ? { scope, period: per, amount: plain, category_id: Number(categoryId) }
        : { scope, amount: plain, project_id: Number(projectId) });
      onDone('The budget was added.');
    } catch (e) { setError(errMsg(e)); }
  });
  return (
    <Modal title="Add a budget" onClose={busy ? () => undefined : onClose}>
      <Field label="Budget for">
        <Select value={scope} onChange={(e) => setScope(e.target.value as 'category' | 'project')}>
          <option value="category">A kind of spending, for one month</option>
          <option value="project">A project (all of it)</option>
        </Select>
      </Field>
      {scope === 'category' ? (
        <>
          <Field label="Month"><Select value={per} onChange={(e) => setPer(e.target.value)}>{recentMonths(6).concat([nextMonth()]).sort().reverse().map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</Select></Field>
          <Field label="Kind of spending"><Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}><option value="">Choose a kind</option>{lk.expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        </>
      ) : (
        <Field label="Project"><Select value={projectId} onChange={(e) => setProjectId(e.target.value)}><option value="">Choose a project</option>{lk.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
      )}
      <MoneyField label="Budget amount" value={amount} onChange={setAmount} />
      {error && <ErrorBox>{error}</ErrorBox>}
      <Btn full busy={busy} onClick={save}>Add the budget</Btn>
    </Modal>
  );
};

function nextMonth(): string {
  const [y, m] = thisMonthWat().split('-').map(Number);
  const t = y * 12 + m; // zero-based month index + 1
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

const ChangeBudget: React.FC<{ b: FinBudget; onClose: () => void; onDone: (m: string) => void }> = ({ b, onClose, onDone }) => {
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const { busy, run } = useOnce();
  const save = () => run(async () => {
    setError('');
    let plain = '';
    try { plain = readAmount(amount).plain; } catch (e) { setError(errMsg(e)); return; }
    if (reason.trim().length < 3) { setError('Write why you are changing the budget (at least 3 letters).'); return; }
    try { await financeApi.changeBudget(b.id, { amount: plain, reason: reason.trim() }); onDone('The budget was changed and the reason was kept.'); } catch (e) { setError(errMsg(e)); }
  });
  return (
    <Modal title={`Change the budget: ${b.category_name || b.project_name}`} onClose={busy ? () => undefined : onClose}>
      <Muted>Now: {b.amount}. Every change is kept in the history with its reason.</Muted>
      <MoneyField label="New budget amount" value={amount} onChange={setAmount} />
      <div className="flex flex-wrap gap-2">{BUDGET_CHIPS.map((c) => <button key={c} type="button" onClick={() => setReason(c)} className="min-h-[44px] px-3 rounded-full border border-gray-300 bg-white text-sm font-bold text-gray-800">{c}</button>)}</div>
      <Field label="Why is it changing? (required)"><textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={200} className={textareaCls} /></Field>
      {error && <ErrorBox>{error}</ErrorBox>}
      <Btn full busy={busy} onClick={save}>Save the change</Btn>
    </Modal>
  );
};

const BudgetHistory: React.FC<{ b: FinBudget; onClose: () => void }> = ({ b, onClose }) => {
  const h = useLoad(() => financeApi.budgetChanges(b.id), [b.id]);
  return (
    <Modal title={`Changes: ${b.category_name || b.project_name}`} onClose={onClose}>
      <Async state={h}>{(rows) => rows.length === 0 ? <Empty>This budget has not been changed since it was made.</Empty> : (
        <div className="space-y-2">{rows.map((r) => (
          <div key={r.id} className="rounded-xl border border-gray-200 p-3 text-sm">
            <div className="font-extrabold">{formatKobo(r.old_kobo)} to {formatKobo(r.new_kobo)}</div>
            <div className="text-gray-800">{r.reason}</div>
            <div className="text-xs text-gray-500">{r.by_name} &middot; {watWhen(r.created_at)}</div>
          </div>
        ))}</div>
      )}</Async>
    </Modal>
  );
};

const BudgetsTab: React.FC = () => {
  const [period, setPeriod] = useState(thisMonthWat());
  const list = useLoad(() => financeApi.budgets(period), [period]);
  const [modal, setModal] = useState<null | { k: 'create' } | { k: 'change'; b: FinBudget } | { k: 'history'; b: FinBudget }>(null);
  const [notice, setNotice] = useState('');
  const done = (m: string) => { setModal(null); setNotice(m); list.reload(); };
  const months = Array.from(new Set([nextMonth(), ...recentMonths(12)]));
  return (
    <div className="space-y-4">
      {notice && <Good>{notice}</Good>}
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <Field label="Month"><Select value={period} onChange={(e) => setPeriod(e.target.value)}>{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</Select></Field>
        <Btn onClick={() => setModal({ k: 'create' })}><Plus className="w-4 h-4" />Add a budget</Btn>
      </div>
      <Async state={list}>{(rows) => rows.length === 0 ? <Empty>No budgets for {monthLabel(period)} yet. Add one to see how much is spent and how much is left.</Empty> : (
        <div data-tour="fin.budget_bars" className="space-y-3">{rows.map((b) => (
          <Card key={b.id}>
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div>
                <div className="text-lg font-extrabold">{b.category_name || b.project_name}</div>
                <Badge tone={b.scope === 'project' ? 'blue' : 'indigo'}>{b.scope === 'project' ? 'Project' : monthLabel(b.period)}</Badge>
              </div>
              <div className="text-right font-extrabold text-lg">{b.percent}% used</div>
            </div>
            <Bar percent={b.percent} />
            <div className="grid grid-cols-3 gap-2 text-center text-sm">
              <div><div className="text-gray-600 font-semibold">Budget</div><div className="font-extrabold">{b.amount}</div></div>
              <div><div className="text-gray-600 font-semibold">Spent</div><div className="font-extrabold">{b.spent}</div></div>
              <div><div className="text-gray-600 font-semibold">Left</div><div className="font-extrabold"><Money kobo={b.left_kobo} text={b.left} /></div></div>
            </div>
            {b.left_kobo < 0 && <div className="text-sm font-semibold text-red-700">This budget has been overspent.</div>}
            <div className="flex flex-wrap gap-2">
              <Btn kind="plain" small onClick={() => setModal({ k: 'change', b })}>Change the budget</Btn>
              <Btn kind="plain" small onClick={() => setModal({ k: 'history', b })}><HistoryIcon className="w-4 h-4" />Change history</Btn>
            </div>
          </Card>
        ))}</div>
      )}</Async>
      {modal?.k === 'create' && <CreateBudget period={period} onClose={() => setModal(null)} onDone={done} />}
      {modal?.k === 'change' && <ChangeBudget b={modal.b} onClose={() => setModal(null)} onDone={done} />}
      {modal?.k === 'history' && <BudgetHistory b={modal.b} onClose={() => setModal(null)} />}
    </div>
  );
};

// ---- Church releases (allocations)
const periodWord = (p: string): string => {
  if (/^\d{4}-\d{2}$/.test(p)) return monthLabel(p);
  const q = /^(\d{4})-Q([1-4])$/.exec(p);
  if (q) return `Quarter ${q[2]} of ${q[1]}`;
  return /^\d{4}$/.test(p) ? `The year ${p}` : p;
};

const CreateAllocation: React.FC<{ onClose: () => void; onDone: (m: string) => void }> = ({ onClose, onDone }) => {
  const lk = useLookups();
  const year = Number(todayWat().slice(0, 4));
  const [kind, setKind] = useState<'quarter' | 'month' | 'year'>('quarter');
  const [y, setY] = useState(String(year));
  const [q, setQ] = useState(String(Math.floor((Number(todayWat().slice(5, 7)) - 1) / 3) + 1));
  const [m, setM] = useState(thisMonthWat());
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [received, setReceived] = useState(false);
  const [accountId, setAccountId] = useState('');
  const [date, setDate] = useState(todayWat());
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<null | { kobo: number; plain: string }>(null);
  const period = kind === 'quarter' ? `${y}-Q${q}` : kind === 'month' ? m : y;
  const review = () => {
    setError('');
    if (received && !accountId) { setError('Choose the account the money was paid into.'); return; }
    try { setConfirm(readAmount(amount)); } catch (e) { setError(errMsg(e)); }
  };
  const accountName = lk.accounts.find((a) => String(a.id) === accountId)?.name || '';
  return (
    <Modal title="Record a church release" onClose={onClose}>
      <Field label="Which period is it for?"><Select value={kind} onChange={(e) => setKind(e.target.value as 'quarter' | 'month' | 'year')}><option value="quarter">A quarter</option><option value="month">A month</option><option value="year">The whole year</option></Select></Field>
      {kind === 'month' ? (
        <Field label="Month"><Select value={m} onChange={(e) => setM(e.target.value)}>{recentMonths(12).map((x) => <option key={x} value={x}>{monthLabel(x)}</option>)}</Select></Field>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Year"><Select value={y} onChange={(e) => setY(e.target.value)}>{[year + 1, year, year - 1, year - 2].map((v) => <option key={v} value={v}>{v}</option>)}</Select></Field>
          {kind === 'quarter' && <Field label="Quarter"><Select value={q} onChange={(e) => setQ(e.target.value)}><option value="1">1 (Jan - Mar)</option><option value="2">2 (Apr - Jun)</option><option value="3">3 (Jul - Sep)</option><option value="4">4 (Oct - Dec)</option></Select></Field>}
        </div>
      )}
      <MoneyField label="Amount the church released" value={amount} onChange={setAmount} />
      <Field label="Note (optional)"><textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} rows={2} className={textareaCls} /></Field>
      <label className="flex items-center gap-2 min-h-[44px] text-sm font-bold text-gray-800"><input type="checkbox" className="w-5 h-5" checked={received} onChange={(e) => setReceived(e.target.checked)} />The money has already arrived</label>
      {received && (
        <div className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
          <Muted>It will also be recorded as money in (Church allocation, from Koinonia Global) with a receipt number.</Muted>
          <Field label="Paid into which account?"><Select value={accountId} onChange={(e) => setAccountId(e.target.value)}><option value="">Choose an account</option>{lk.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
          <Field label="Date it arrived"><input type="date" max={todayWat()} value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} /></Field>
        </div>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
      <Btn full onClick={review}>Review</Btn>
      {confirm && (
        <ConfirmDialog title="Save this release?"
          text={received ? `Record ${formatKobo(confirm.kobo)} from Koinonia Global for ${periodWord(period)} as received into ${accountName}?` : `Note that Koinonia Global has promised ${formatKobo(confirm.kobo)} for ${periodWord(period)}?`}
          confirm="Yes, save it" kind="green" onClose={() => setConfirm(null)}
          onConfirm={async () => {
            await financeApi.createAllocation({ period, amount: confirm.plain, note: note.trim() || undefined, received, account_id: received ? Number(accountId) : undefined, date: received ? date : undefined });
            onDone('The church release was saved.');
          }} />
      )}
    </Modal>
  );
};

const MarkReceived: React.FC<{ a: FinAllocation; onClose: () => void; onDone: (m: string) => void }> = ({ a, onClose, onDone }) => {
  const lk = useLookups();
  const [accountId, setAccountId] = useState('');
  const [date, setDate] = useState(todayWat());
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const accountName = lk.accounts.find((x) => String(x.id) === accountId)?.name || '';
  return (
    <Modal title="The money arrived" onClose={onClose}>
      <Muted>{periodWord(a.period)}: {a.amount}. It will be recorded as money in with a receipt number.</Muted>
      <Field label="Paid into which account?"><Select value={accountId} onChange={(e) => setAccountId(e.target.value)}><option value="">Choose an account</option>{lk.accounts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
      <Field label="Date it arrived"><input type="date" max={todayWat()} value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} /></Field>
      {error && <ErrorBox>{error}</ErrorBox>}
      <Btn full kind="green" onClick={() => { if (!accountId) setError('Choose the account the money was paid into.'); else { setError(''); setConfirm(true); } }}>Review</Btn>
      {confirm && (
        <ConfirmDialog title="Record this money?" text={`Record ${a.amount} from Koinonia Global as received into ${accountName}?`} confirm="Yes, record it" kind="green"
          onClose={() => setConfirm(false)}
          onConfirm={async () => { await financeApi.allocationReceived(a.id, { account_id: Number(accountId), date }); onDone('Recorded as money in.'); }} />
      )}
    </Modal>
  );
};

const AllocationsTab: React.FC = () => {
  const [year, setYear] = useState(Number(todayWat().slice(0, 4)));
  const sum = useLoad(() => financeApi.allocationSummary(year), [year]);
  const [modal, setModal] = useState<null | { k: 'create' } | { k: 'received'; a: FinAllocation }>(null);
  const [notice, setNotice] = useState('');
  const done = (m: string) => { setModal(null); setNotice(m); sum.reload(); };
  const years = [year + 0, Number(todayWat().slice(0, 4)) + 1, Number(todayWat().slice(0, 4)), Number(todayWat().slice(0, 4)) - 1, Number(todayWat().slice(0, 4)) - 2];
  return (
    <div className="space-y-4">
      {notice && <Good>{notice}</Good>}
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <Field label="Year"><Select value={String(year)} onChange={(e) => setYear(Number(e.target.value))}>{Array.from(new Set(years)).sort().reverse().map((y) => <option key={y} value={y}>{y}</option>)}</Select></Field>
        <Btn onClick={() => setModal({ k: 'create' })}><Plus className="w-4 h-4" />Record a church release</Btn>
      </div>
      <Async state={sum}>{(s) => (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-white border border-gray-200 p-3"><div className="text-xs font-bold text-gray-600">Promised</div><div className="font-extrabold break-words">{formatKobo(s.promised_kobo)}</div></div>
            <div className="rounded-xl bg-white border border-gray-200 p-3"><div className="text-xs font-bold text-gray-600">Received</div><div className="font-extrabold break-words">{formatKobo(s.received_kobo)}</div></div>
            <div className="rounded-xl bg-white border border-gray-200 p-3"><div className="text-xs font-bold text-gray-600">Used</div><div className="font-extrabold break-words">{formatKobo(s.used_kobo)}</div></div>
          </div>
          <Muted>{s.received_kobo > 0 ? `You have used ${s.used_percent_of_received}% of the money received in ${s.year}.` : `Nothing has been received from the church for ${s.year} yet.`}</Muted>
          {s.allocations.length === 0 ? <Empty>No church releases have been recorded for {s.year}.</Empty> : (
            <div className="space-y-3">{s.allocations.map((a) => (
              <Card key={a.id}>
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div>
                    <div className="text-lg font-extrabold">{periodWord(a.period)}</div>
                    <Badge tone={a.received ? 'green' : 'amber'}>{a.received ? `Received ${plainDate(a.received_on)}` : 'Not received yet'}</Badge>
                  </div>
                  <div className="text-xl font-extrabold">{a.amount}</div>
                </div>
                <div className="text-sm text-gray-700">Used in this period: <b>{a.used}</b></div>
                {a.note && <div className="text-sm text-gray-700">{a.note}</div>}
                {!a.received && <Btn kind="green" small onClick={() => setModal({ k: 'received', a })}>The money arrived</Btn>}
              </Card>
            ))}</div>
          )}
        </>
      )}</Async>
      {modal?.k === 'create' && <CreateAllocation onClose={() => setModal(null)} onDone={done} />}
      {modal?.k === 'received' && <MarkReceived a={modal.a} onClose={() => setModal(null)} onDone={done} />}
    </div>
  );
};

const FinanceBudgets: React.FC = () => {
  const [tab, setTab] = useState<'budgets' | 'church'>('budgets');
  return (
    <Page title="Budgets" subtitle="What was planned, what is spent, what is left. Money released by the church is below.">
      <div className="flex gap-2" role="tablist">
        {([['budgets', 'Budgets'], ['church', 'Church releases']] as const).map(([k, l]) => (
          <button key={k} data-tour={k === 'church' ? 'fin.church_releases_tab' : undefined} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-[44px] px-4 rounded-lg text-sm font-extrabold ${tab === k ? 'bg-indigo-600 text-white' : 'bg-white border border-gray-300 text-gray-800'}`}>{l}</button>
        ))}
      </div>
      {tab === 'budgets' ? <BudgetsTab /> : <AllocationsTab />}
    </Page>
  );
};

export default FinanceBudgets;
