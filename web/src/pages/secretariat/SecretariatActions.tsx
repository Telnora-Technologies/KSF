import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { secretariatApi, SecAction, SecPerson } from '../../services/api';
import {
  Badge, Btn, Card, DayInput, Empty, ErrorBox, Field, Good, Modal, Muted, Page, PersonPicker, ReasonDialog, Spinner,
  errMsg, plainDate, textareaCls, useLoad,
} from './ui';

type Status = 'open' | 'done' | 'all';

// ---------------------------------------------------------------- add an action
const AddAction: React.FC<{ onClose: () => void; onDone: () => void }> = ({ onClose, onDone }) => {
  const [text, setText] = useState('');
  const [owner, setOwner] = useState<SecPerson[]>([]);
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async () => {
    if (!text.trim()) { setError('Please say what has to be done.'); return; }
    setBusy(true); setError('');
    try {
      const r = await secretariatApi.addAction({ text: text.trim(), owner_id: owner[0]?.id, due: due.trim() || undefined });
      if (!r.success) throw new Error(r.message || 'The action could not be added.');
      onDone(); onClose();
    } catch (e) { setError(errMsg(e)); setBusy(false); }
  };

  return (
    <Modal title="Add an action" onClose={onClose}>
      <Field label="What has to be done"><textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} className={textareaCls} /></Field>
      <Field label="Who will do it" hint="Type a name and tap the person. They are told in the app.">
        <PersonPicker single selected={owner} onChange={setOwner} />
      </Field>
      <Field label="By when" hint="You can write it in words: tomorrow, friday, 20 oct. Or pick a day.">
        <DayInput value={due} onChange={setDue} />
      </Field>
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="flex gap-2">
        <Btn busy={busy} onClick={save} className="flex-1">Add the action</Btn>
        <Btn kind="plain" onClick={onClose}>Not now</Btn>
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------- change the person or the day
const Reassign: React.FC<{ a: SecAction; onClose: () => void; onDone: () => void }> = ({ a, onClose, onDone }) => {
  const [owner, setOwner] = useState<SecPerson[]>([]);
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    if (!owner[0] && a.owner_id === 0) { setError('Please choose who will do it.'); return; }
    setBusy(true); setError('');
    try {
      const r = await secretariatApi.reassign(a.id, owner[0]?.id ?? a.owner_id, due.trim() || undefined);
      if (!r.success) throw new Error(r.message || 'Could not change it.');
      onDone(); onClose();
    } catch (e) { setError(errMsg(e)); setBusy(false); }
  };
  return (
    <Modal title="Change who does it" onClose={onClose}>
      <div className="text-sm font-bold text-gray-900">{a.text}</div>
      <Muted>Now: {a.owner_name}{a.due_date ? `, by ${plainDate(a.due_date)}` : ''}</Muted>
      <Field label="New person (leave empty to keep the same one)"><PersonPicker single selected={owner} onChange={setOwner} /></Field>
      <Field label="New day (optional)" hint="Words are fine: friday, tomorrow, 20 oct."><DayInput value={due} onChange={setDue} /></Field>
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="flex gap-2">
        <Btn busy={busy} onClick={save} className="flex-1">Save</Btn>
        <Btn kind="plain" onClick={onClose}>Not now</Btn>
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------- the tracker
const SecretariatActions: React.FC = () => {
  const [status, setStatus] = useState<Status>('open');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [noOwner, setNoOwner] = useState(false);
  const [person, setPerson] = useState<SecPerson[]>([]);
  const [add, setAdd] = useState(false);
  const [reassign, setReassign] = useState<SecAction | null>(null);
  const [withdraw, setWithdraw] = useState<SecAction | null>(null);
  const [doneFor, setDoneFor] = useState<SecAction | null>(null);
  const [msg, setMsg] = useState('');

  const { data, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.actions({ status, overdue: overdueOnly, no_owner: noOwner, owner_id: person[0]?.id });
    return r.success && Array.isArray(r.data) ? r.data : [];
  }, [status, overdueOnly, noOwner, person[0]?.id]);

  const chip = (on: boolean, label: string, click: () => void) => (
    <button onClick={click} className={`h-11 px-4 rounded-full text-sm font-extrabold ${on ? 'bg-indigo-600 text-white' : 'bg-white border border-gray-300 text-gray-800'}`}>{label}</button>
  );

  return (
    <Page title="Actions" subtitle="Who must do what, and by when" right={<Btn onClick={() => setAdd(true)}><Plus className="w-4 h-4" />Add an action</Btn>}>
      <div className="flex flex-wrap gap-2">
        {chip(status === 'open', 'Still open', () => setStatus('open'))}
        {chip(status === 'done', 'Done', () => setStatus('done'))}
        {chip(status === 'all', 'All', () => setStatus('all'))}
        {chip(overdueOnly, 'Overdue only', () => setOverdueOnly(!overdueOnly))}
        {chip(noOwner, 'Nobody to do it', () => setNoOwner(!noOwner))}
      </div>
      <Field label="Only one person's actions"><PersonPicker single selected={person} onChange={setPerson} placeholder="Type a name" /></Field>

      {msg && <Good>{msg}</Good>}
      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {data && data.length === 0 && <Empty>No actions here.</Empty>}
      {data && data.map((a) => (
        <div key={a.id} className={`bg-white rounded-xl border p-4 space-y-2 text-gray-900 ${a.overdue ? 'border-red-300' : 'border-gray-200'}`}>
          <div className="font-bold text-gray-900">{a.text}</div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-gray-800 font-semibold">{a.owner_name}</span>
            {a.status === 'done' ? <Badge tone="green">Done</Badge>
              : a.overdue ? <span className="text-red-700 font-extrabold">{a.days_overdue ?? 0} day(s) overdue</span>
              : a.due_date ? <span className="text-gray-700">by {plainDate(a.due_date)}</span> : <span className="text-gray-500">no day set</span>}
            {a.owner_id === 0 && a.status === 'open' && <Badge tone="amber">Nobody yet</Badge>}
          </div>
          {(a.meeting_title || a.minute_ref) && <div className="text-xs text-gray-600">From {a.meeting_title || 'minutes'}{a.minute_ref ? ` (${a.minute_ref})` : ''}</div>}
          {a.done_note && <div className="text-xs text-gray-700">Note: {a.done_note}</div>}
          {a.status === 'open' && (
            <div className="flex flex-wrap gap-2">
              <Btn kind="green" onClick={() => setDoneFor(a)}>Done</Btn>
              <Btn kind="plain" onClick={() => setReassign(a)}>Change who or when</Btn>
              <Btn kind="plain" onClick={() => setWithdraw(a)}>Withdraw (with a reason)</Btn>
            </div>
          )}
        </div>
      ))}
      <Card><Muted>Nothing is deleted. A withdrawn action stays in the record with the reason.</Muted></Card>

      {add && <AddAction onClose={() => setAdd(false)} onDone={() => { setMsg('Action added and the person was told.'); reload(); }} />}
      {reassign && <Reassign a={reassign} onClose={() => setReassign(null)} onDone={() => { setMsg('Action updated.'); reload(); }} />}
      {withdraw && (
        <ReasonDialog title="Withdraw this action" label="Why is it withdrawn?" confirm="Withdraw"
          hint="It is not deleted. It stays in the record with your reason."
          onClose={() => setWithdraw(null)}
          onSubmit={async (reason) => { await secretariatApi.withdrawAction(withdraw.id, reason); setMsg('Action withdrawn.'); reload(); }} />
      )}
      {doneFor && (
        <ReasonDialog title="Mark as done" label="A note (optional)" confirm="Done" required={false} kind="green"
          onClose={() => setDoneFor(null)}
          onSubmit={async (note) => { await secretariatApi.done(doneFor.id, note); setMsg('Marked as done.'); reload(); }} />
      )}
    </Page>
  );
};

export default SecretariatActions;
