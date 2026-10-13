import React, { useState } from 'react';
import { Search } from 'lucide-react';
import { secretariatApi, SecPerson, SecRegisterEntry } from '../../services/api';
import {
  Badge, Btn, Card, DayInput, Empty, ErrorBox, Field, Good, Modal, Muted, Page, PersonPicker, ReasonDialog, Spinner,
  errMsg, inputCls, plainDate, textareaCls, useLoad,
} from './ui';
import { AddPhotoButton, LetterPhotoField, PhotoThumb } from './photo';

const STATUS: [SecRegisterEntry['status'], string][] = [['received', 'Received'], ['with', 'With someone'], ['answered', 'Answered'], ['closed', 'Closed']];
const statusWord = (s: string) => STATUS.find(([k]) => k === s)?.[1] ?? s;
const statusTone = (s: string) => (s === 'answered' ? 'green' : s === 'closed' ? 'gray' : s === 'with' ? 'blue' : 'amber');

type Filter = 'all' | 'in' | 'out' | 'waiting';

// ---------------------------------------------------------------- pass it to someone
const PassTo: React.FC<{ e: SecRegisterEntry; onClose: () => void; onDone: () => void }> = ({ e, onClose, onDone }) => {
  const [who, setWho] = useState<SecPerson[]>([]);
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    if (!who[0] && !due.trim()) { setError('Choose a person, or a day to reply by.'); return; }
    setBusy(true); setError('');
    try {
      const r = await secretariatApi.updateRegister(e.id, { with_user_id: who[0]?.id, reply_due: due.trim() || undefined });
      if (!r.success) throw new Error(r.message || 'Could not save.');
      onDone(); onClose();
    } catch (x) { setError(errMsg(x)); setBusy(false); }
  };
  return (
    <Modal title="Pass it to someone" onClose={onClose}>
      <div className="text-sm font-bold text-gray-900">{e.ref_code}: {e.subject}</div>
      <Field label="Who should deal with it" hint="They are told in the app."><PersonPicker single selected={who} onChange={setWho} /></Field>
      <Field label="Reply by (optional)"><DayInput value={due} onChange={setDue} /></Field>
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="flex gap-2">
        <Btn busy={busy} onClick={save} className="flex-1">Save</Btn>
        <Btn kind="plain" onClick={onClose}>Not now</Btn>
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------- the book
const SecretariatRegister: React.FC = () => {
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [applied, setApplied] = useState('');
  const [msg, setMsg] = useState('');
  const [pass, setPass] = useState<SecRegisterEntry | null>(null);
  const [withdraw, setWithdraw] = useState<SecRegisterEntry | null>(null);

  // the one-line log
  const [from, setFrom] = useState('');
  const [subject, setSubject] = useState('');
  const [dateOn, setDateOn] = useState('');
  const [replyBy, setReplyBy] = useState('');
  const [who, setWho] = useState<SecPerson[]>([]);
  const [notes, setNotes] = useState('');
  const [photo, setPhoto] = useState('');
  const [logging, setLogging] = useState(false);
  const [logErr, setLogErr] = useState('');

  const { data, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.register({ direction: filter === 'in' || filter === 'out' ? filter : undefined, waiting: filter === 'waiting', search: applied || undefined });
    return r.success && Array.isArray(r.data) ? r.data : [];
  }, [filter, applied]);

  const log = async () => {
    if (!from.trim() || !subject.trim()) { setLogErr('Please write who it is from and what it is about.'); return; }
    setLogging(true); setLogErr(''); setMsg('');
    try {
      const r = await secretariatApi.logIncoming({ party: from.trim(), subject: subject.trim(), date_on: dateOn.trim() || undefined, reply_due: replyBy.trim() || undefined, with_user_id: who[0]?.id, notes: notes.trim() || undefined, photo: photo || undefined });
      if (!r.success) throw new Error(r.message || 'Could not enter it.');
      setMsg(r.message || `Entered as ${r.data.ref_code}`);
      setFrom(''); setSubject(''); setDateOn(''); setReplyBy(''); setWho([]); setNotes(''); setPhoto('');
      reload();
    } catch (e) { setLogErr(errMsg(e)); } finally { setLogging(false); }
  };

  const setStatus = async (e: SecRegisterEntry, status: string) => {
    setMsg('');
    try { await secretariatApi.updateRegister(e.id, { status }); reload(); } catch (x) { setMsg(errMsg(x)); }
  };
  const addPhoto = async (e: SecRegisterEntry, dataUrl: string) => {
    setMsg('');
    const r = await secretariatApi.setRegisterPhoto(e.id, dataUrl);
    if (!r.success) throw new Error(r.message || 'The photo could not be saved.');
    setMsg(`The photo is saved with ${e.ref_code}.`);
    reload();
  };
  const remind = async (e: SecRegisterEntry) => {
    try { await secretariatApi.remindRegister(e.id); setMsg(`Reminder sent to ${e.with_name || 'the person'}.`); } catch (x) { setMsg(errMsg(x)); }
  };

  const chip = (on: boolean, label: string, click: () => void) => (
    <button onClick={click} className={`h-11 px-4 rounded-full text-sm font-extrabold ${on ? 'bg-indigo-600 text-white' : 'bg-white border border-gray-300 text-gray-800'}`}>{label}</button>
  );

  return (
    <Page title="Register" subtitle="Every letter in and out, in one book">
      <Card title="Log a letter that came in">
        <Field label="From"><input value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} placeholder="Who sent it" /></Field>
        <Field label="About"><input value={subject} onChange={(e) => setSubject(e.target.value)} className={inputCls} placeholder="What it is about" /></Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Date on the letter" hint="Empty means today."><DayInput value={dateOn} onChange={setDateOn} placeholder="today" /></Field>
          <Field label="Reply by (optional)"><DayInput value={replyBy} onChange={setReplyBy} /></Field>
        </div>
        <Field label="Pass it to someone (optional)"><PersonPicker single selected={who} onChange={setWho} /></Field>
        <Field label="A note (optional)"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={textareaCls} /></Field>
        <LetterPhotoField value={photo} onChange={setPhoto} />
        {logErr && <ErrorBox>{logErr}</ErrorBox>}
        <Btn data-tour="sec.register_log" kind="green" busy={logging} onClick={log} full>Enter it in the book</Btn>
      </Card>

      {msg && <Good>{msg}</Good>}

      <div className="flex flex-wrap gap-2">
        {chip(filter === 'all', 'All', () => setFilter('all'))}
        {chip(filter === 'in', 'Letters in', () => setFilter('in'))}
        {chip(filter === 'out', 'Letters out', () => setFilter('out'))}
        {chip(filter === 'waiting', 'Waiting for a reply', () => setFilter('waiting'))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); setApplied(q.trim()); }} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input data-tour="sec.register_search" value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setApplied(''); }} placeholder="Search the book" className={`${inputCls} pl-9`} />
        </div>
        <Btn type="submit">Search</Btn>
      </form>

      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {data && data.length === 0 && <Empty>Nothing in the book for this.</Empty>}
      {data && data.map((e) => (
        <div key={e.id} className={`bg-white rounded-xl border p-4 space-y-2 text-gray-900 ${e.reply_late ? 'border-red-300' : 'border-gray-200'}`}>
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-3 min-w-0">
              {e.photo_url ? <PhotoThumb url={e.photo_url} label={e.subject} /> : null}
              <div className="min-w-0">
                <div className="font-extrabold text-gray-900">{e.subject}</div>
                <div className="text-sm text-gray-700">{e.direction === 'in' ? 'From' : 'To'} {e.party} · {plainDate(e.date_on)}</div>
              </div>
            </div>
            <div className="flex flex-col items-end gap-1 shrink-0">
              <Badge tone="indigo">{e.ref_code}</Badge>
              <Badge tone={statusTone(e.status)}>{statusWord(e.status)}</Badge>
            </div>
          </div>
          <div className="text-sm text-gray-800 flex flex-wrap gap-x-4 gap-y-1">
            {e.with_name && <span>With <b>{e.with_name}</b></span>}
            {e.reply_due && <span className={e.reply_late ? 'text-red-700 font-extrabold' : ''}>Reply by {plainDate(e.reply_due)}{e.reply_late ? ' (late)' : ''}</span>}
            {!!e.waiting_days && <span className="text-gray-600">waiting {e.waiting_days} day(s)</span>}
          </div>
          {e.notes && <Muted>{e.notes}</Muted>}
          <div className="flex flex-wrap gap-2">
            <select value={e.status} onChange={(ev) => setStatus(e, ev.target.value)} aria-label="Change the status" className="h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm font-bold text-gray-900">
              {STATUS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <Btn kind="plain" onClick={() => setPass(e)}>Pass to someone</Btn>
            {e.with_user_id ? <Btn kind="plain" onClick={() => remind(e)}>Remind {e.with_name ? e.with_name.split(' ')[0] : 'them'}</Btn> : null}
            <Btn kind="plain" onClick={() => setWithdraw(e)}>Withdraw (with a reason)</Btn>
          </div>
          <AddPhotoButton has={!!e.photo_url} onSend={(d) => addPhoto(e, d)} />
        </div>
      ))}

      {pass && <PassTo e={pass} onClose={() => setPass(null)} onDone={() => { setMsg('Saved. The person was told.'); reload(); }} />}
      {withdraw && (
        <ReasonDialog title="Withdraw this line" label="Why is it withdrawn?" confirm="Withdraw"
          hint="It is not deleted. It stays in the record with your reason."
          onClose={() => setWithdraw(null)}
          onSubmit={async (reason) => { await secretariatApi.withdrawRegister(withdraw.id, reason); setMsg('Withdrawn.'); reload(); }} />
      )}
    </Page>
  );
};

export default SecretariatRegister;
