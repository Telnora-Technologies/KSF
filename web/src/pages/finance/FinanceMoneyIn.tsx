import React, { useState } from 'react';
import { Printer, Plus } from 'lucide-react';
import { financeApi, FinEntry, FinMethod } from '../../services/financeApi';
import { Async, Btn, Card, ConfirmDialog, Empty, ErrorBox, Field, Good, inputCls, METHODS, Modal, MoneyField, Muted, Page, readAmount, Select, textareaCls, todayWat, useLoad, useLookups, Warn } from './ui';
import { formatKobo } from './money';
import EntryRow from './EntryRow';
import Pager from './Pager';
import { printIncomeReceipt } from './receiptPrint';
import { useFinNav } from './nav';

// Money in: record money received (a receipt number is made), and see the list of money that came in.

const IncomeForm: React.FC<{ onDone: (e: FinEntry) => void; onClose: () => void }> = ({ onDone, onClose }) => {
  const lk = useLookups();
  const [source, setSource] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayWat());
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [restrictedCat, setRestrictedCat] = useState('');
  const [restrictedProj, setRestrictedProj] = useState('');
  const [method, setMethod] = useState<FinMethod>('cash');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<null | { kobo: number; plain: string }>(null);

  const review = () => {
    setError('');
    if (source.trim().length < 2) { setError('Write who the money came from (at least 2 letters).'); return; }
    if (!accountId) { setError('Choose the account the money goes into.'); return; }
    if (!categoryId) { setError('Choose what kind of income it is.'); return; }
    if (!date) { setError('Choose the date the money was received.'); return; }
    try { setConfirm(readAmount(amount)); } catch (e) { setError(e instanceof Error ? e.message : 'Check the amount.'); }
  };

  const accountName = lk.accounts.find((a) => String(a.id) === accountId)?.name || 'the account';

  const send = async () => {
    if (!confirm) return;
    const saved = await financeApi.addIncome({
      source: source.trim(), amount: confirm.plain, date, account_id: Number(accountId), category_id: Number(categoryId), method,
      reference: reference.trim() || undefined, note: note.trim() || undefined,
      restricted_category_id: restrictedCat ? Number(restrictedCat) : undefined, restricted_project_id: restrictedProj ? Number(restrictedProj) : undefined,
    });
    setConfirm(null);
    onDone(saved);
  };

  return (
    <Modal title="Add money in" onClose={onClose} wide>
      {lk.loading && !lk.accounts.length ? <Muted>Loading...</Muted> : lk.error ? <ErrorBox onRetry={lk.reload}>{lk.error}</ErrorBox> : lk.accounts.length === 0 ? (
        <Warn>There is no account to put the money into yet. Add one in Accounts first.</Warn>
      ) : (
        <div className="space-y-3">
          <Field label="Who gave the money?"><input value={source} onChange={(e) => setSource(e.target.value)} maxLength={120} className={inputCls} placeholder="e.g. Mrs Ade, or Koinonia Global" /></Field>
          <MoneyField label="Amount" value={amount} onChange={setAmount} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Date received"><input type="date" value={date} max={todayWat()} onChange={(e) => setDate(e.target.value)} className={inputCls} /></Field>
            <Field label="Put it into which account?">
              <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                <option value="">Choose an account</option>
                {lk.accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.balance})</option>)}
              </Select>
            </Field>
          </div>
          <Field label="What kind of income is it?">
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Choose a kind</option>
              {lk.incomeCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <div className="rounded-xl border border-gray-200 p-3 space-y-3 bg-gray-50">
            <div className="text-sm font-bold text-gray-800">Was it given only for something? (optional)</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Only for this kind of spending">
                <Select value={restrictedCat} onChange={(e) => setRestrictedCat(e.target.value)}>
                  <option value="">Not restricted</option>
                  {lk.expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
              <Field label="Only for this project">
                <Select value={restrictedProj} onChange={(e) => setRestrictedProj(e.target.value)}>
                  <option value="">Not restricted</option>
                  {lk.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
              </Field>
            </div>
            <Muted>You will get a warning if a payment later uses money that was kept aside like this.</Muted>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="How was it given?">
              <Select value={method} onChange={(e) => setMethod(e.target.value as FinMethod)}>
                {METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            </Field>
            <Field label="Reference (optional)"><input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} className={inputCls} /></Field>
          </div>
          <Field label="Note (optional)"><textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} rows={2} className={textareaCls} /></Field>
          {error && <ErrorBox>{error}</ErrorBox>}
          <Btn kind="green" full onClick={review}>Review and save</Btn>
        </div>
      )}
      {confirm && (
        <ConfirmDialog
          title="Record this money?"
          text={`Record ${formatKobo(confirm.kobo)} received from ${source.trim()} into ${accountName}?`}
          detail="A receipt number will be made. Nothing can be deleted later; a mistake is fixed with a reversal."
          confirm="Yes, record it" kind="green"
          onClose={() => setConfirm(null)} onConfirm={send}
        />
      )}
    </Modal>
  );
};

const FinanceMoneyIn: React.FC = () => {
  const { param } = useFinNav();
  const [showForm, setShowForm] = useState(param('new') === '1');
  const [done, setDone] = useState<FinEntry | null>(null);
  const [page, setPage] = useState(1);
  const [popupBlocked, setPopupBlocked] = useState(false);
  const list = useLoad(() => financeApi.ledger({ kind: 'income', page, limit: 25 }), [page]);

  const print = (e: FinEntry) => setPopupBlocked(!printIncomeReceipt(e));

  return (
    <Page title="Money in" subtitle="Money that has come in, each with its own receipt number."
      right={<Btn kind="green" onClick={() => { setDone(null); setShowForm(true); }}><Plus className="w-4 h-4" />Add money in</Btn>}>
      {done && (
        <Card tone="green">
          <Good>Saved. Give this receipt number to the person who gave the money.</Good>
          <div className="text-center py-3">
            <div className="text-sm font-bold text-gray-600">Receipt number</div>
            <div className="text-4xl sm:text-5xl font-extrabold tracking-wider text-gray-900 break-all">{done.receipt_number}</div>
            <div className="mt-1 text-gray-700">{done.amount} from {done.counterparty}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn onClick={() => print(done)}><Printer className="w-4 h-4" />Print receipt</Btn>
            <Btn kind="plain" onClick={() => { setDone(null); setShowForm(true); }}>Add more money in</Btn>
            <Btn kind="plain" onClick={() => setDone(null)}>Close</Btn>
          </div>
          {popupBlocked && <Warn>Your browser did not open the receipt. Please allow pop-ups for this site and press Print receipt again.</Warn>}
        </Card>
      )}

      <Async state={list}>{(p) => (
        p.items.length === 0 ? <Empty>No money has been recorded as coming in yet. Press "Add money in" when some arrives.</Empty> : (
          <div className="space-y-2">
            {p.items.map((e) => (
              <EntryRow key={e.id} e={e} actions={e.receipt_number && !e.reversed ? <Btn kind="plain" small onClick={() => print(e)}><Printer className="w-4 h-4" />Print receipt</Btn> : undefined} />
            ))}
            <Pager page={p.page} limit={p.limit} total={p.total} onPage={setPage} />
          </div>
        )
      )}</Async>

      {showForm && <IncomeForm onClose={() => setShowForm(false)} onDone={(e) => { setShowForm(false); setDone(e); setPage(1); list.reload(); }} />}
    </Page>
  );
};

export default FinanceMoneyIn;
