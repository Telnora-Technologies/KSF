import React, { useState } from 'react';
import { ArrowLeftRight, Plus } from 'lucide-react';
import { financeApi, FinAccount, FinAccountType } from '../../services/financeApi';
import { ACCOUNT_TYPES, Async, Badge, Btn, Card, ConfirmDialog, Empty, ErrorBox, Field, Good, inputCls, Modal, Money, MoneyField, Muted, Page, readAmount, Select, textareaCls, todayWat, useLoad, useOnce, errMsg } from './ui';
import { formatKobo } from './money';

// Accounts: where the money sits. Add, rename, switch off (never delete), and move money between accounts.

const typeWord = (t: string) => ACCOUNT_TYPES.find(([k]) => k === t)?.[1] ?? t;

const CreateAccount: React.FC<{ onClose: () => void; onDone: (m: string) => void }> = ({ onClose, onDone }) => {
  const [name, setName] = useState('');
  const [type, setType] = useState<FinAccountType>('cash');
  const [opening, setOpening] = useState('');
  const [openingDate, setOpeningDate] = useState(todayWat());
  const [error, setError] = useState('');
  const { busy, run } = useOnce();
  const save = () => run(async () => {
    setError('');
    if (name.trim().length < 2) { setError('Give the account a name of at least 2 letters.'); return; }
    let plain: string | undefined;
    if (opening.trim()) {
      try { plain = readAmount(opening, { allowZero: true }).plain; } catch (e) { setError(errMsg(e)); return; }
      if (plain === '0') plain = undefined; // zero means "starts empty": no opening line is needed
    }
    try {
      await financeApi.createAccount({ name: name.trim(), type, opening_balance: plain, opening_date: plain ? openingDate : undefined });
      onDone(`The account "${name.trim()}" was added.`);
    } catch (e) { setError(errMsg(e)); }
  });
  return (
    <Modal title="Add an account" onClose={busy ? () => undefined : onClose}>
      <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={inputCls} placeholder="e.g. Cash on hand, Bank (GTB), Welfare fund" /></Field>
      <Field label="What kind of account?">
        <Select value={type} onChange={(e) => setType(e.target.value as FinAccountType)}>
          {ACCOUNT_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
      </Field>
      <MoneyField label="Money already in it (optional)" value={opening} onChange={setOpening} hint="This is saved as the opening balance. Leave empty if the account starts at zero." />
      {opening.trim() && (
        <Field label="As at which date?"><input type="date" max={todayWat()} value={openingDate} onChange={(e) => setOpeningDate(e.target.value)} className={inputCls} /></Field>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
      <Btn full busy={busy} onClick={save}>Add the account</Btn>
    </Modal>
  );
};

const RenameAccount: React.FC<{ account: FinAccount; onClose: () => void; onDone: (m: string) => void }> = ({ account, onClose, onDone }) => {
  const [name, setName] = useState(account.name);
  const [error, setError] = useState('');
  const { busy, run } = useOnce();
  const save = () => run(async () => {
    setError('');
    try { await financeApi.updateAccount(account.id, { name: name.trim() }); onDone('The name was changed.'); } catch (e) { setError(errMsg(e)); }
  });
  return (
    <Modal title="Rename the account" onClose={busy ? () => undefined : onClose}>
      <Field label="New name"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={inputCls} /></Field>
      {error && <ErrorBox>{error}</ErrorBox>}
      <Btn full busy={busy} onClick={save}>Save the name</Btn>
    </Modal>
  );
};

const Transfer: React.FC<{ accounts: FinAccount[]; onClose: () => void; onDone: (m: string) => void }> = ({ accounts, onClose, onDone }) => {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayWat());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<null | { kobo: number; plain: string }>(null);
  const fromName = accounts.find((a) => String(a.id) === from)?.name || '';
  const toName = accounts.find((a) => String(a.id) === to)?.name || '';
  const review = () => {
    setError('');
    if (!from || !to) { setError('Choose the account the money leaves and the account it goes into.'); return; }
    if (from === to) { setError('Choose two different accounts.'); return; }
    try { setConfirm(readAmount(amount)); } catch (e) { setError(errMsg(e)); }
  };
  return (
    <Modal title="Move money between accounts" onClose={onClose}>
      <Field label="From"><Select value={from} onChange={(e) => setFrom(e.target.value)}><option value="">Choose an account</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.balance})</option>)}</Select></Field>
      <Field label="To"><Select value={to} onChange={(e) => setTo(e.target.value)}><option value="">Choose an account</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.balance})</option>)}</Select></Field>
      <MoneyField label="Amount" value={amount} onChange={setAmount} />
      <Field label="Date"><input type="date" max={todayWat()} value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} /></Field>
      <Field label="Note (optional)"><textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={255} rows={2} className={textareaCls} /></Field>
      {error && <ErrorBox>{error}</ErrorBox>}
      <Btn full onClick={review}>Review</Btn>
      {confirm && (
        <ConfirmDialog title="Move this money?" text={`Move ${formatKobo(confirm.kobo)} from ${fromName} to ${toName}?`}
          detail="Both sides are written together or not at all. A transfer is not income or spending."
          confirm="Yes, move it" onClose={() => setConfirm(null)}
          onConfirm={async () => {
            await financeApi.transfer({ from_account_id: Number(from), to_account_id: Number(to), amount: confirm.plain, date, note: note.trim() || undefined });
            onDone(`Moved ${formatKobo(confirm.kobo)} from ${fromName} to ${toName}.`);
          }} />
      )}
    </Modal>
  );
};

const FinanceAccounts: React.FC = () => {
  const list = useLoad(() => financeApi.accounts(true), []);
  const [modal, setModal] = useState<null | { kind: 'create' } | { kind: 'transfer' } | { kind: 'rename'; a: FinAccount } | { kind: 'toggle'; a: FinAccount }>(null);
  const [notice, setNotice] = useState('');
  const done = (m: string) => { setModal(null); setNotice(m); list.reload(); };

  return (
    <Page title="Accounts" subtitle="Where the department's money sits. Accounts are switched off, never deleted."
      right={<div className="flex gap-2 flex-wrap"><Btn kind="plain" onClick={() => setModal({ kind: 'transfer' })}><ArrowLeftRight className="w-4 h-4" />Move money</Btn><Btn onClick={() => setModal({ kind: 'create' })}><Plus className="w-4 h-4" />Add an account</Btn></div>}>
      {notice && <Good>{notice}</Good>}
      <Async state={list}>{(accounts) => (
        accounts.length === 0 ? <Empty>No accounts yet. Add your first one (for example "Cash on hand") and say how much is already in it.</Empty> : (
          <div data-tour="fin.accounts_list" className="space-y-3">
            {accounts.map((a) => (
              <Card key={a.id} className={a.active ? '' : 'opacity-75'}>
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div>
                    <div className="text-lg font-extrabold">{a.name}</div>
                    <div className="flex gap-2 mt-1"><Badge tone="indigo">{typeWord(a.type)}</Badge>{!a.active && <Badge tone="gray">Switched off</Badge>}</div>
                  </div>
                  <div className="text-2xl font-extrabold"><Money kobo={a.balance_kobo} text={a.balance} /></div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Btn kind="plain" small onClick={() => setModal({ kind: 'rename', a })}>Rename</Btn>
                  <Btn kind="plain" small onClick={() => setModal({ kind: 'toggle', a })}>{a.active ? 'Switch off' : 'Switch on'}</Btn>
                </div>
              </Card>
            ))}
            <Muted>An account that still holds money cannot be switched off. Move the money to another account first.</Muted>
          </div>
        )
      )}</Async>

      {modal?.kind === 'create' && <CreateAccount onClose={() => setModal(null)} onDone={done} />}
      {modal?.kind === 'rename' && <RenameAccount account={modal.a} onClose={() => setModal(null)} onDone={done} />}
      {modal?.kind === 'transfer' && <Transfer accounts={(list.data ?? []).filter((a) => a.active)} onClose={() => setModal(null)} onDone={done} />}
      {modal?.kind === 'toggle' && (
        <ConfirmDialog
          title={modal.a.active ? 'Switch off this account?' : 'Switch on this account?'}
          text={modal.a.active ? `Switch off ${modal.a.name}? It will refuse new money in and payments.` : `Switch ${modal.a.name} on again?`}
          detail="Nothing is deleted. Its history stays."
          confirm={modal.a.active ? 'Yes, switch it off' : 'Yes, switch it on'} onClose={() => setModal(null)}
          onConfirm={async () => { await financeApi.updateAccount(modal.a.id, { active: !modal.a.active }); done(modal.a.active ? `${modal.a.name} was switched off.` : `${modal.a.name} was switched on.`); }} />
      )}
    </Page>
  );
};

export default FinanceAccounts;
