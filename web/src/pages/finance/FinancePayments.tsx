import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { financeApi, FinEntry, FinMethod } from '../../services/financeApi';
import { AddReceiptButton, Async, Btn, Card, ConfirmDialog, Empty, ErrorBox, Field, Good, inputCls, METHODS, Modal, MoneyField, Muted, Page, plainDate, readAmount, ReceiptPhotoField, Select, textareaCls, todayWat, useLoad, useLookups, Warn } from './ui';
import { formatKobo } from './money';
import EntryRow from './EntryRow';
import { DocumentButton } from './documents';
import Pager from './Pager';
import { useFinNav } from './nav';

// Payments: record money paid out (with an optional receipt photo), and see the payments with "receipt missing" badges.

const PaymentForm: React.FC<{ onDone: (e: FinEntry) => void; onClose: () => void }> = ({ onDone, onClose }) => {
  const lk = useLookups();
  const [payee, setPayee] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayWat());
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [method, setMethod] = useState<FinMethod>('cash');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [receipt, setReceipt] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<null | { kobo: number; plain: string }>(null);

  const review = () => {
    setError('');
    if (payee.trim().length < 2) { setError('Write who is being paid (at least 2 letters).'); return; }
    if (!accountId) { setError('Choose the account the money comes out of.'); return; }
    if (!categoryId) { setError('Choose what the payment is for.'); return; }
    if (!date) { setError('Choose the date of the payment.'); return; }
    try { setConfirm(readAmount(amount)); } catch (e) { setError(e instanceof Error ? e.message : 'Check the amount.'); }
  };

  const account = lk.accounts.find((a) => String(a.id) === accountId);

  const send = async () => {
    if (!confirm) return;
    const saved = await financeApi.addPayment({
      payee: payee.trim(), amount: confirm.plain, date, account_id: Number(accountId), category_id: Number(categoryId),
      project_id: projectId ? Number(projectId) : undefined, method,
      reference: reference.trim() || undefined, note: note.trim() || undefined, receipt: receipt || undefined,
    });
    setConfirm(null);
    onDone(saved);
  };

  return (
    <Modal title="Record a payment" onClose={onClose} wide>
      {lk.loading && !lk.accounts.length ? <Muted>Loading...</Muted> : lk.error ? <ErrorBox onRetry={lk.reload}>{lk.error}</ErrorBox> : lk.accounts.length === 0 ? (
        <Warn>There is no account to pay from yet. Add one in Accounts first.</Warn>
      ) : (
        <div className="space-y-3">
          <Field label="Who is being paid?"><input value={payee} onChange={(e) => setPayee(e.target.value)} maxLength={120} className={inputCls} placeholder="e.g. Musa Fuel" /></Field>
          <MoneyField label="Amount" value={amount} onChange={setAmount} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Date of payment"><input type="date" value={date} max={todayWat()} onChange={(e) => setDate(e.target.value)} className={inputCls} /></Field>
            <Field label="Pay from which account?">
              <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                <option value="">Choose an account</option>
                {lk.accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.balance})</option>)}
              </Select>
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="What is it for?">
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="How was it paid?">
              <Select value={method} onChange={(e) => setMethod(e.target.value as FinMethod)}>
                {METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </Select>
            </Field>
            <Field label="Reference (optional)"><input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} className={inputCls} placeholder="e.g. transfer number" /></Field>
          </div>
          <Field label="Note (optional)"><textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} rows={2} className={textareaCls} /></Field>
          <div data-tour="fin.payment_receipt_photo"><ReceiptPhotoField value={receipt} onChange={setReceipt} /></div>
          {error && <ErrorBox>{error}</ErrorBox>}
          <Btn data-tour="fin.payment_save" full onClick={review}>Review and save</Btn>
        </div>
      )}
      {confirm && (
        <ConfirmDialog
          title="Record this payment?"
          text={`Record a payment of ${formatKobo(confirm.kobo)} to ${payee.trim()} from ${account?.name || 'the account'}?`}
          detail="Nothing can be deleted later; a mistake is fixed with a reversal that keeps a reason."
          confirm="Yes, record it"
          onClose={() => setConfirm(null)} onConfirm={send}
        />
      )}
    </Modal>
  );
};

const FinancePayments: React.FC = () => {
  const { param } = useFinNav();
  const [showForm, setShowForm] = useState(param('new') === '1');
  const [done, setDone] = useState<FinEntry | null>(null);
  const [page, setPage] = useState(1);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const list = useLoad(() => financeApi.ledger({ kind: 'expense', page, limit: 25 }), [page]);

  const addReceipt = (id: number) => async (dataUrl: string) => { await financeApi.addReceipt(id, dataUrl); list.reload(); };

  return (
    <Page title="Payments" subtitle="Money paid out. A payment with no receipt photo is marked so you can chase it."
      right={<Btn data-tour="fin.record_payment_button" onClick={() => { setDone(null); setShowForm(true); }}><Plus className="w-4 h-4" />Record a payment</Btn>}>
      {done && (
        <Card tone="green">
          <Good>Saved: {done.amount} paid to {done.counterparty} from {done.account_name}.</Good>
          {done.warnings && done.warnings.length > 0 && done.warnings.map((w, i) => <Warn key={i}>{w}</Warn>)}
          {done.receipt_missing && <Warn>There is no receipt photo yet. Please add one by {done.receipt_due_on ? plainDate(done.receipt_due_on) : 'the due date'} (press "Add receipt" on the payment below).</Warn>}
          <div className="flex flex-wrap gap-2">
            <DocumentButton kind="voucher" id={done.id} label="Payment voucher" primary />
            <Btn kind="plain" onClick={() => { setDone(null); setShowForm(true); }}>Record another payment</Btn>
            <Btn kind="plain" onClick={() => setDone(null)}>Close</Btn>
          </div>
        </Card>
      )}

      <label className="flex items-center gap-2 min-h-[44px] text-sm font-bold text-gray-800">
        <input type="checkbox" className="w-5 h-5" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} />
        Show only payments with the receipt missing
      </label>

      <Async state={list}>{(p) => {
        const items = onlyMissing ? p.items.filter((e) => e.receipt_missing) : p.items;
        return items.length === 0 ? <Empty>{onlyMissing ? 'No payment on this page is missing a receipt.' : 'No payments have been recorded yet. Press "Record a payment" when you pay someone.'}</Empty> : (
          <div className="space-y-2">
            {items.map((e) => (
              <EntryRow key={e.id} e={e} showReceipt
                actions={e.kind === 'expense' ? <>{!e.reversed && <AddReceiptButton has={e.has_receipt} onSend={addReceipt(e.id)} />}<DocumentButton kind="voucher" id={e.id} label="Payment voucher" primary /></> : undefined} />
            ))}
            <Pager page={p.page} limit={p.limit} total={p.total} onPage={setPage} />
          </div>
        );
      }}</Async>

      {showForm && <PaymentForm onClose={() => setShowForm(false)} onDone={(e) => { setShowForm(false); setDone(e); setPage(1); list.reload(); }} />}
    </Page>
  );
};

export default FinancePayments;
