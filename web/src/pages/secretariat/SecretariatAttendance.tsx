import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Search, Printer, UserPlus, Users, MapPin } from 'lucide-react';
import {
  secretariatApi, SecAttStatus, SecOpAttendance, SecPerson, SecPersonRow, SecRollCall, SecRollEntry, SecRollKind, SecRollSummary,
} from '../../services/api';
import {
  Badge, Btn, Card, DayInput, Empty, ErrorBox, Field, Good, Modal, Muted, Page, PaperSheet, PersonPicker, ReasonDialog, Spinner,
  errMsg, inputCls, plainDate, printPaper, textareaCls, useLoad, useSecNav, watTime, watWhen,
} from './ui';
import OperationSelect from './OperationSelect';

// Attendance: the Secretary (and the Admin) sees the people, the attendance of every operation (read from the phones'
// check-ins) and takes roll calls for operations, meetings and other gatherings. A meeting is never called an operation.

const KIND_WORD: Record<string, string> = { operation: 'Operation', meeting: 'Meeting', other: 'Other gathering' };
const kindTone = (k: string) => (k === 'operation' ? 'indigo' : k === 'meeting' ? 'blue' : 'amber');
const STATUS_WORD: Record<string, string> = { present: 'Present', late: 'Late', absent: 'Absent', excused: 'Excused', unmarked: 'Not marked' };
const STATUSES: SecAttStatus[] = ['present', 'late', 'absent', 'excused'];
const ON: Record<string, string> = { present: 'bg-emerald-600 text-white border-emerald-600', late: 'bg-amber-500 text-white border-amber-500', absent: 'bg-red-600 text-white border-red-600', excused: 'bg-blue-600 text-white border-blue-600' };
const OFF: Record<string, string> = { present: 'text-emerald-800 border-emerald-300', late: 'text-amber-800 border-amber-300', absent: 'text-red-800 border-red-300', excused: 'text-blue-800 border-blue-300' };
const statusTone = (s: string) => (s === 'present' ? 'green' : s === 'late' ? 'amber' : s === 'absent' ? 'red' : s === 'excused' ? 'blue' : 'gray');

const roleWord = (r: string) => r.replace(/_/g, ' ');

// ---------------------------------------------------------------- counts bar
const CountsBar: React.FC<{ c: { present: number; late: number; absent: number; excused: number; unmarked: number } }> = ({ c }) => (
  <div className="grid grid-cols-5 gap-1.5 text-center">
    {([['present', c.present, 'bg-emerald-100 text-emerald-900'], ['late', c.late, 'bg-amber-100 text-amber-900'], ['absent', c.absent, 'bg-red-100 text-red-900'], ['excused', c.excused, 'bg-blue-100 text-blue-900'], ['unmarked', c.unmarked, 'bg-gray-100 text-gray-800']] as const).map(([k, n, cls]) => (
      <div key={k} className={`rounded-xl py-2 ${cls}`}><div className="text-xl font-extrabold leading-none">{n}</div><div className="text-[11px] font-bold mt-1">{STATUS_WORD[k]}</div></div>
    ))}
  </div>
);

// ---------------------------------------------------------------- start a roll call
const StartRoll: React.FC<{ onClose: () => void; onDone: (id: number) => void }> = ({ onClose, onDone }) => {
  const [kind, setKind] = useState<SecRollKind>('meeting');
  const [opId, setOpId] = useState(0);
  const [meetingId, setMeetingId] = useState(0);
  const [title, setTitle] = useState('');
  const [day, setDay] = useState('today');
  const [note, setNote] = useState('');
  const [people, setPeople] = useState<SecPerson[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { data: meetings } = useLoad(async () => {
    const r = await secretariatApi.meetings('all');
    return r.success && Array.isArray(r.data) ? r.data.filter((m) => m.status !== 'cancelled') : [];
  }, []);

  const submit = async () => {
    if (kind === 'operation' && !opId) { setError('Please choose the operation.'); return; }
    if (kind === 'meeting' && !meetingId && !title.trim()) { setError('Choose a meeting, or type a title for it.'); return; }
    if (kind === 'other' && !title.trim()) { setError('Say what it is for, for example Sunday service.'); return; }
    setBusy(true); setError('');
    try {
      const r = await secretariatApi.startRollCall({
        kind, title: title.trim(), operation_id: kind === 'operation' ? opId : undefined, meeting_id: kind === 'meeting' ? meetingId || undefined : undefined,
        day: day.trim() || 'today', note: note.trim(), people_ids: kind === 'other' ? people.map((p) => p.id) : undefined,
      });
      if (!r.success) throw new Error(r.message || 'Could not start the roll call.');
      onDone(r.data.id);
    } catch (e) { setError(errMsg(e)); setBusy(false); }
  };

  return (
    <Modal title="Start a roll call" onClose={onClose} wide>
      <Field label="What is it for?">
        <div className="grid grid-cols-3 gap-2">
          {(['operation', 'meeting', 'other'] as const).map((k) => (
            <button key={k} type="button" onClick={() => setKind(k)} className={`min-h-[44px] rounded-lg text-sm font-extrabold px-2 ${kind === k ? 'bg-indigo-600 text-white' : 'bg-white border border-gray-300 text-gray-800'}`}>{KIND_WORD[k]}</button>
          ))}
        </div>
      </Field>
      {kind === 'operation' && <Field label="Operation"><OperationSelect value={opId} onChange={setOpId} /></Field>}
      {kind === 'meeting' && (
        <>
          <Field label="Which meeting?" hint="Pick a planned or recent meeting, or leave this and type a title below.">
            <select value={meetingId} onChange={(e) => setMeetingId(Number(e.target.value))} className={inputCls}>
              <option value={0}>A meeting that was not planned here</option>
              {(meetings ?? []).map((m) => <option key={m.id} value={m.id}>{m.title} · {watWhen(m.starts_at)}</option>)}
            </select>
          </Field>
          {!meetingId && <Field label="Title of the meeting"><input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} placeholder="For example: Leaders meeting" /></Field>}
        </>
      )}
      {kind === 'other' && (
        <>
          <Field label="What is it?" hint="For example a service, a parade or a training."><input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} placeholder="Sunday service" /></Field>
          <Field label="Who should be on the list?" hint="You can add more people later."><PersonPicker selected={people} onChange={setPeople} placeholder="Type a name to add" /></Field>
        </>
      )}
      <Field label="Day" hint="Type today, yesterday or a day name, or pick from the calendar."><DayInput value={day} onChange={setDay} placeholder="today" /></Field>
      <Field label="Note (not needed)"><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={textareaCls} /></Field>
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="flex gap-2">
        <Btn busy={busy} onClick={submit} className="flex-1">Start</Btn>
        <Btn kind="plain" onClick={onClose}>Not now</Btn>
      </div>
    </Modal>
  );
};

// ---------------------------------------------------------------- the roll-call screen
const PrintRoll: React.FC<{ rc: SecRollCall }> = ({ rc }) => (
  <PaperSheet letterhead title={`Roll call: ${rc.title}`} dateText={plainDate(rc.day)}
    footer={`${KIND_WORD[rc.kind]} · taken by ${rc.taken_by_name || 'the Secretary'}${rc.closed_at ? ` · closed ${watWhen(rc.closed_at)}` : ''}${rc.note ? ` · ${rc.note}` : ''}`}>
    <div style={{ fontSize: 13, margin: '6px 0 10px' }}>
      Present {rc.counts.present} · Late {rc.counts.late} · Absent {rc.counts.absent} · Excused {rc.counts.excused} · Not marked {rc.counts.unmarked}
    </div>
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
      <thead><tr><th style={{ textAlign: 'left', borderBottom: '1px solid #111', padding: 4 }}>Name</th><th style={{ textAlign: 'left', borderBottom: '1px solid #111', padding: 4 }}>Status</th><th style={{ textAlign: 'left', borderBottom: '1px solid #111', padding: 4 }}>Note</th></tr></thead>
      <tbody>
        {rc.entries.map((e) => (
          <tr key={e.id}>
            <td style={{ padding: 4, borderBottom: '1px solid #ddd' }}>{e.name}{e.user_id === 0 ? ' (guest)' : ''}</td>
            <td style={{ padding: 4, borderBottom: '1px solid #ddd' }}>{STATUS_WORD[e.status] ?? e.status}{e.arrived_at && (e.status === 'present' || e.status === 'late') ? ` (${watTime(e.arrived_at)})` : ''}</td>
            <td style={{ padding: 4, borderBottom: '1px solid #ddd' }}>{e.note ?? ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </PaperSheet>
);

const EntryRow: React.FC<{ e: SecRollEntry; open: boolean; busy: boolean; onMark: (s: SecAttStatus) => void; onRemove: () => void }> = ({ e, open, busy, onMark, onRemove }) => {
  const bits = [
    e.label ? roleWord(e.label) : '',
    e.source === 'checkin' && e.arrived_at ? `Checked in on phone at ${watTime(e.arrived_at)}` : '',
    e.note ?? '',
  ].filter(Boolean);
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-extrabold text-gray-900 break-words">{e.name || 'Unknown'}{e.user_id === 0 && <span className="text-xs font-bold text-gray-500"> (guest)</span>}</div>
          {bits.length > 0 && <div className="text-xs text-gray-600">{bits.join(' · ')}</div>}
        </div>
        {!open ? (
          <Badge tone={statusTone(e.status)}>{STATUS_WORD[e.status]}</Badge>
        ) : e.source !== 'checkin' ? (
          <button data-tour="sec.rollcall_take_off" onClick={onRemove} disabled={busy} className="shrink-0 min-h-[36px] px-2 text-xs font-bold text-gray-600 hover:text-red-700">Take off the list</button>
        ) : null}
      </div>
      {open && (
        <div className="grid grid-cols-4 gap-1.5">
          {STATUSES.map((s) => (
            <button key={s} disabled={busy} onClick={() => onMark(s)} aria-pressed={e.status === s}
              className={`min-h-[48px] rounded-lg border-2 text-sm font-extrabold disabled:opacity-60 ${e.status === s ? ON[s] : `bg-white ${OFF[s]}`}`}>{STATUS_WORD[s]}</button>
          ))}
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------- take someone off the list (a withdrawal with a reason)
const REMOVE_CHIPS = ['Added by mistake', 'Not part of this meeting', 'Wrong name', 'Left before it began'];
const TakeOff: React.FC<{ name: string; onClose: () => void; onSubmit: (reason: string) => Promise<void> }> = ({ name, onClose, onSubmit }) => {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async () => {
    const r = reason.trim();
    if (!r) { setError('Please give a short reason, or tap one of the choices.'); return; }
    if (busy) return;
    setBusy(true); setError('');
    try { await onSubmit(r); onClose(); } catch (e) { setError(errMsg(e)); setBusy(false); }
  };
  return (
    <Modal title="Take off the list" onClose={onClose}>
      <p className="text-sm text-gray-900">Take <b>{name || 'this person'}</b> off this list?</p>
      <div className="flex flex-wrap gap-2">
        {REMOVE_CHIPS.map((c) => (
          <button key={c} type="button" onClick={() => setReason(c)} aria-pressed={reason === c}
            className={`min-h-[44px] px-4 rounded-full text-sm font-extrabold ${reason === c ? 'bg-indigo-600 text-white' : 'bg-white border border-gray-300 text-gray-800'}`}>{c}</button>
        ))}
      </div>
      <Field label="The reason (needed)" hint={`${reason.length} of 200 letters`}>
        <textarea value={reason} onChange={(e) => setReason(e.target.value.slice(0, 200))} rows={2} maxLength={200} className={textareaCls} placeholder="Write a few words" />
      </Field>
      <p className="text-sm text-gray-700">This does not delete anything: the name stays in the record as withdrawn, with your reason.</p>
      {error && <ErrorBox>{error}</ErrorBox>}
      <div className="flex gap-2">
        <Btn data-tour="sec.rollcall_take_off_confirm" kind="red" busy={busy} onClick={go} className="flex-1">Take off the list</Btn>
        <Btn kind="plain" onClick={onClose}>Not now</Btn>
      </div>
    </Modal>
  );
};

const RollScreen: React.FC<{ id: number }> = ({ id }) => {
  const nav = useSecNav();
  const { data: loaded, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.rollCall(id);
    if (!r.success) throw new Error(r.message || 'Could not load the roll call.');
    return r.data;
  }, [id]);
  const [rc, setRc] = useState<SecRollCall | null>(null);
  useEffect(() => { if (loaded) setRc(loaded); }, [loaded]);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [adding, setAdding] = useState(false);
  const [guesting, setGuesting] = useState(false);
  const [closing, setClosing] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [takeOff, setTakeOff] = useState<SecRollEntry | null>(null);
  const [added, setAdded] = useState<SecPerson[]>([]);

  const run = async (fn: () => Promise<{ success: boolean; data: SecRollCall; message?: string }>, done?: string) => {
    setBusy(true); setErr(''); setMsg('');
    try {
      const r = await fn();
      if (!r.success) throw new Error(r.message || 'That did not work.');
      setRc(r.data); if (done) setMsg(done);
      return true;
    } catch (e) { setErr(errMsg(e)); return false; } finally { setBusy(false); }
  };

  const open = rc?.status === 'open';
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rc?.entries ?? []).filter((e) => !q || (e.name || '').toLowerCase().includes(q));
  }, [rc, search]);

  const addPeople = async () => {
    if (added.length === 0) return;
    const ok = await run(() => secretariatApi.markRoll(id, added.map((p) => p.id), 'unmarked'), `${added.length === 1 ? added[0].name : `${added.length} people`} added to the list.`);
    if (ok) { setAdded([]); setAdding(false); }
  };
  const addGuest = async () => {
    if (!guestName.trim()) return;
    const ok = await run(() => secretariatApi.markRollGuest(id, guestName.trim(), 'unmarked'), `${guestName.trim()} added as a guest.`);
    if (ok) { setGuestName(''); setGuesting(false); }
  };

  return (
    <Page title={rc?.title ?? 'Roll call'} subtitle={rc ? `${plainDate(rc.day)} · ${KIND_WORD[rc.kind]}${rc.taken_by_name ? ` · taken by ${rc.taken_by_name}` : ''}` : undefined}
      back={{ label: 'All roll calls', onClick: () => nav.go('attendance', { tab: 'rolls' }) }}
      right={rc ? <Badge tone={open ? 'green' : 'gray'}>{open ? 'Open' : 'Closed'}</Badge> : undefined}>
      {loading && !rc && <Spinner />}
      {error && !rc && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {msg && <Good>{msg}</Good>}
      {err && <ErrorBox>{err}</ErrorBox>}
      {rc && (
        <>
          {rc.note && <Muted>{rc.note}</Muted>}
          <CountsBar c={rc.counts} />
          <div className="relative">
            <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search for a name" className={`${inputCls} pl-9`} />
          </div>

          {open && (
            <div className="space-y-2">
              <Btn kind="green" full busy={busy} onClick={() => run(() => secretariatApi.markRollAll(id, 'present', false), 'Everyone is marked present.')}>Mark everyone present</Btn>
              <Btn kind="plain" full busy={busy} disabled={rc.counts.unmarked === 0} onClick={() => run(() => secretariatApi.markRollAll(id, 'present', true), 'The ones not yet marked are now present.')}>Mark the ones not yet marked as present</Btn>
              <div className="grid grid-cols-2 gap-2">
                <Btn kind="plain" onClick={() => setAdding(true)}><UserPlus className="w-4 h-4" />Add a person</Btn>
                <Btn kind="plain" onClick={() => setGuesting(true)}><Plus className="w-4 h-4" />Add a guest</Btn>
              </div>
            </div>
          )}

          {rc.entries.length === 0 && <Empty>Nobody is on this list yet. Use "Add a person" to begin.</Empty>}
          {rc.entries.length > 0 && shown.length === 0 && <Empty>Nobody matches that name.</Empty>}
          <div className="space-y-2">
            {shown.map((e) => (
              <EntryRow key={e.id} e={e} open={!!open} busy={busy}
                onMark={(s) => run(() => (e.user_id === 0 ? secretariatApi.markRollGuest(id, e.guest_name || e.name, s) : secretariatApi.markRoll(id, [e.user_id], s)))}
                onRemove={() => setTakeOff(e)} />
            ))}
          </div>

          {(rc.removed ?? []).length > 0 && (
            <details data-tour="sec.rollcall_withdrawn" className="rounded-xl border border-gray-200 bg-white p-3 text-gray-900">
              <summary className="cursor-pointer min-h-[44px] flex items-center text-sm font-extrabold text-gray-700">Withdrawn from this list ({(rc.removed ?? []).length})</summary>
              <div className="space-y-2 pt-1">
                {(rc.removed ?? []).map((r) => (
                  <div key={r.entry_id} className="border-t border-gray-100 pt-2 text-sm space-y-0.5">
                    <div className="font-bold">{r.name || 'Unknown'}{r.user_id === 0 ? ' (guest)' : ''}</div>
                    <div className="text-gray-800">Reason: {r.reason}</div>
                    <div className="text-xs text-gray-600">Taken off by {r.withdrawn_by || 'the Secretary'}{r.removed_at ? ` on ${watWhen(r.removed_at)}` : ''}</div>
                  </div>
                ))}
                <Muted>They are not counted above. Nothing was deleted.</Muted>
              </div>
            </details>
          )}

          <div className="space-y-2 pt-2">
            {open && <Btn full kind="red" data-tour="sec.rollcall_close" onClick={() => setClosing(true)}>Close the roll call</Btn>}
            {!open && <Btn full kind="plain" onClick={() => setReopening(true)}>Reopen (with a reason)</Btn>}
            <Btn full kind="plain" onClick={() => printPaper(`Roll call ${rc.title}`, <PrintRoll rc={rc} />)}><Printer className="w-4 h-4" />Print</Btn>
            {rc.kind === 'operation' && rc.operation_id ? <Btn full kind="plain" onClick={() => nav.go('attendance', { tab: 'ops', op: rc.operation_id })}>See the phone check-ins for this operation</Btn> : null}
            {!open && <Muted>Nothing is ever deleted. A closed roll call can be reopened if it must be corrected.</Muted>}
          </div>
        </>
      )}

      {takeOff && (
        <TakeOff name={takeOff.name} onClose={() => setTakeOff(null)}
          onSubmit={async (reason) => {
            const r = await secretariatApi.removeRollEntry(id, takeOff.id, reason);
            if (!r.success) throw new Error(r.message || 'Could not take this person off the list.');
            setRc(r.data); setErr(''); setMsg('Taken off the list. The name stays in the record as withdrawn, with your reason.');
          }} />
      )}
      {adding && (
        <Modal title="Add a person" onClose={() => { setAdding(false); setAdded([]); }}>
          <Muted>Type a few letters of the name and tap the person. They are added as "not marked".</Muted>
          <PersonPicker selected={added} onChange={setAdded} placeholder="Type a name" />
          <div className="flex gap-2">
            <Btn busy={busy} disabled={added.length === 0} onClick={addPeople} className="flex-1">Add to the list</Btn>
            <Btn kind="plain" onClick={() => { setAdding(false); setAdded([]); }}>Not now</Btn>
          </div>
        </Modal>
      )}
      {guesting && (
        <Modal title="Add a guest" onClose={() => setGuesting(false)}>
          <Field label="Guest's name"><input value={guestName} onChange={(e) => setGuestName(e.target.value)} className={inputCls} autoFocus /></Field>
          <div className="flex gap-2">
            <Btn busy={busy} disabled={!guestName.trim()} onClick={addGuest} className="flex-1">Add the guest</Btn>
            <Btn kind="plain" onClick={() => setGuesting(false)}>Not now</Btn>
          </div>
        </Modal>
      )}
      {closing && rc && (
        <Modal title="Close the roll call?" onClose={() => setClosing(false)}>
          <p className="text-sm text-gray-900">
            {rc.counts.unmarked > 0
              ? <><b>{rc.counts.unmarked}</b> {rc.counts.unmarked === 1 ? 'person is' : 'people are'} not marked. They will be recorded as <b>ABSENT</b>.</>
              : 'Everyone is marked.'}
            {' '}You can still reopen it later with a reason.
          </p>
          <div className="flex gap-2">
            <Btn kind="red" busy={busy} onClick={async () => { const ok = await run(() => secretariatApi.closeRollCall(id), 'The roll call is closed.'); if (ok) setClosing(false); }} className="flex-1">Close it</Btn>
            <Btn kind="plain" onClick={() => setClosing(false)}>Keep it open</Btn>
          </div>
        </Modal>
      )}
      {reopening && (
        <ReasonDialog title="Reopen the roll call" label="Why is it reopened?" confirm="Reopen" kind="primary"
          hint="The reason is kept in the record."
          onClose={() => setReopening(false)}
          onSubmit={async (reason) => { const r = await secretariatApi.reopenRollCall(id, reason); if (!r.success) throw new Error(r.message || 'Could not reopen it.'); setRc(r.data); setMsg('The roll call is open again.'); }} />
      )}
    </Page>
  );
};

// ---------------------------------------------------------------- tab 1: people
const PersonRecord: React.FC<{ p: SecPersonRow; onClose: () => void }> = ({ p, onClose }) => {
  const { data, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.personAttendance(p.id);
    if (!r.success) throw new Error(r.message || 'Could not load this record.');
    return r.data;
  }, [p.id]);
  return (
    <Modal title={p.name} onClose={onClose}>
      <Muted>{[p.rank, p.user_name].filter(Boolean).join(' · ')}</Muted>
      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {data && (
        <>
          <div className="space-y-1"><div className="text-xs font-extrabold uppercase text-gray-500">Roll calls (last 6 months)</div><CountsBar c={data.roll_calls} /></div>
          <div className="space-y-1"><div className="text-xs font-extrabold uppercase text-gray-500">Meetings only</div><CountsBar c={data.meetings} /></div>
          <div className="text-sm text-gray-900"><b>{data.operation_check_ins}</b> operation check-ins on the phone</div>
          <div className="space-y-1">
            <div className="text-xs font-extrabold uppercase text-gray-500">Recent</div>
            {data.recent.length === 0 && <Muted>No closed roll call includes this person yet.</Muted>}
            {data.recent.map((r, i) => (
              <div key={i} className="flex items-center justify-between gap-2 text-sm text-gray-900 border-b border-gray-100 py-1.5">
                <span><b>{r.title}</b> <span className="text-gray-600">· {KIND_WORD[r.kind] ?? r.kind} · {plainDate(r.day)}</span></span>
                <Badge tone={statusTone(r.status)}>{STATUS_WORD[r.status] ?? r.status}</Badge>
              </div>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
};

const PeopleTab: React.FC = () => {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const [pick, setPick] = useState<SecPersonRow | null>(null);
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 300); return () => clearTimeout(t); }, [q]);
  const { data, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.allPeople(term);
    if (!r.success) throw new Error(r.message || 'Could not load the people.');
    return r.data;
  }, [term]);
  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or username" className={`${inputCls} pl-9`} />
      </div>
      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {data && <Muted>{data.total} {data.total === 1 ? 'person' : 'people'}{data.people.length < data.total ? `, showing the first ${data.people.length}. Type a name to find the rest.` : ''}</Muted>}
      {data && data.people.length === 0 && <Empty>Nobody matches that.</Empty>}
      {data && data.people.map((p) => (
        <button key={p.id} onClick={() => setPick(p)} className="w-full text-left bg-white rounded-xl border border-gray-200 p-3 hover:shadow-md transition min-h-[60px] space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="font-extrabold text-gray-900">{p.name}</div>
            {p.status && p.status !== 'active' && <Badge tone="gray">{p.status}</Badge>}
          </div>
          <div className="text-xs text-gray-600">{[p.rank, p.user_name].filter(Boolean).join(' · ')}</div>
          {(p.roles.length > 0 || p.teams.length > 0) && (
            <div className="flex flex-wrap gap-1">
              {p.roles.map((r) => <Badge key={r} tone="indigo">{roleWord(r)}</Badge>)}
              {p.teams.map((t) => <Badge key={t} tone="amber">{roleWord(t)}</Badge>)}
            </div>
          )}
        </button>
      ))}
      {pick && <PersonRecord p={pick} onClose={() => setPick(null)} />}
    </div>
  );
};

// ---------------------------------------------------------------- tab 2: operations
const OperationDetail: React.FC<{ id: number }> = ({ id }) => {
  const nav = useSecNav();
  const { data, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.opAttendance(id);
    if (!r.success) throw new Error(r.message || 'Could not load this operation.');
    return r.data;
  }, [id]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const start = async (d: SecOpAttendance) => {
    setBusy(true); setErr('');
    try {
      const r = await secretariatApi.startRollCall({ kind: 'operation', operation_id: d.id });
      if (!r.success) throw new Error(r.message || 'Could not start the roll call.');
      nav.go('attendance', { roll: r.data.id });
    } catch (e) { setErr(errMsg(e)); setBusy(false); }
  };
  const checked = (data?.rows ?? []).filter((r) => r.checked_in_at);
  const notIn = data?.not_checked_in ?? [];
  return (
    <Page title={data?.name ?? 'Operation'} subtitle={data ? `${data.dates} · ${data.status}` : undefined} back={{ label: 'All operations', onClick: () => nav.go('attendance', { tab: 'ops' }) }}>
      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {err && <ErrorBox>{err}</ErrorBox>}
      {data && (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-gray-100 p-2"><div className="text-2xl font-extrabold text-gray-900">{data.roster}</div><div className="text-xs font-bold text-gray-700">On the roster</div></div>
            <div className="rounded-xl bg-emerald-100 p-2"><div className="text-2xl font-extrabold text-emerald-900">{data.checked_in}</div><div className="text-xs font-bold text-emerald-900">Checked in</div></div>
            <div className="rounded-xl bg-blue-100 p-2"><div className="text-2xl font-extrabold text-blue-900">{data.still_in}</div><div className="text-xs font-bold text-blue-900">Still on duty</div></div>
          </div>
          <Btn full busy={busy} onClick={() => start(data)}>Take attendance for this operation</Btn>

          <Card title="Checked in">
            {checked.length === 0 && <Muted>Nobody has checked in yet.</Muted>}
            {checked.map((r) => (
              <div key={r.user_id} className="border-b border-gray-100 py-2 space-y-0.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-bold text-gray-900">{r.name}</div>
                  <div className="flex flex-wrap gap-1 justify-end">
                    {!r.on_roster && <Badge tone="amber">Not on the roster</Badge>}
                    {r.outside_venue && <Badge tone="red">Outside the venue</Badge>}
                    {!r.checked_out_at && <Badge tone="green">On duty</Badge>}
                  </div>
                </div>
                <div className="text-xs text-gray-600">
                  {r.on_roster ? `${roleWord(r.role)} · ` : ''}In {watTime(r.checked_in_at)}
                  {r.checked_out_at ? ` · Out ${watTime(r.checked_out_at)}` : ''}
                  {r.hours ? ` · ${r.hours.toFixed(1)} hours` : ''}
                </div>
              </div>
            ))}
          </Card>

          <Card title="Not checked in" tone={notIn.length > 0 ? 'amber' : 'green'}>
            {notIn.length === 0 ? <Muted>Everyone on the roster has checked in.</Muted> : (
              <ul className="space-y-1">{notIn.map((n, i) => <li key={i} className="text-sm font-bold text-gray-900 border-b border-gray-100 py-1.5">{n}</li>)}</ul>
            )}
          </Card>
          <Muted>These times come from the check-ins made on the phones. Taking attendance here never changes them.</Muted>
        </>
      )}
    </Page>
  );
};

const OperationsTab: React.FC = () => {
  const nav = useSecNav();
  const [scope, setScope] = useState<'running' | 'all'>('running');
  const { data, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.opsAttendance(scope);
    if (!r.success) throw new Error(r.message || 'Could not load the operations.');
    return r.data;
  }, [scope]);
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {(['running', 'all'] as const).map((s) => (
          <button key={s} onClick={() => setScope(s)} className={`h-11 px-5 rounded-full text-sm font-extrabold ${scope === s ? 'bg-indigo-600 text-white' : 'bg-white border border-gray-300 text-gray-800'}`}>{s === 'running' ? 'Running now' : 'All'}</button>
        ))}
      </div>
      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {data && data.length === 0 && <Empty>{scope === 'running' ? 'No operation is running now.' : 'No operations found.'}</Empty>}
      {data && data.map((o) => (
        <button key={o.id} onClick={() => nav.go('attendance', { tab: 'ops', op: o.id })} className="w-full text-left bg-white rounded-xl border border-gray-200 p-4 hover:shadow-md transition space-y-1 min-h-[72px]">
          <div className="flex items-center justify-between gap-2">
            <div className="font-extrabold text-gray-900">{o.name}</div>
            <Badge tone={o.status === 'active' ? 'green' : o.status === 'scheduled' ? 'indigo' : 'gray'}>{o.status}</Badge>
          </div>
          <div className="text-sm text-gray-700 flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{o.dates}</div>
          <div className="text-xs text-gray-700 flex items-center gap-1"><Users className="w-3.5 h-3.5" />{o.roster} on the roster · {o.checked_in} checked in · {o.still_in} still on duty</div>
        </button>
      ))}
    </div>
  );
};

// ---------------------------------------------------------------- tab 3: roll calls
const RollRow: React.FC<{ r: SecRollSummary; onClick: () => void }> = ({ r, onClick }) => (
  <button onClick={onClick} className="w-full text-left bg-white rounded-xl border border-gray-200 p-4 hover:shadow-md transition space-y-1.5 min-h-[72px]">
    <div className="flex items-start justify-between gap-2">
      <div className="font-extrabold text-gray-900 break-words">{r.title}</div>
      <div className="flex gap-1 shrink-0"><Badge tone={kindTone(r.kind)}>{KIND_WORD[r.kind]}</Badge><Badge tone={r.status === 'open' ? 'green' : 'gray'}>{r.status === 'open' ? 'Open' : 'Closed'}</Badge></div>
    </div>
    <div className="text-sm text-gray-700">{plainDate(r.day)}</div>
    <div className="text-xs text-gray-700">Present {r.counts.present} · Late {r.counts.late} · Absent {r.counts.absent} · Excused {r.counts.excused} · Not marked {r.counts.unmarked}</div>
  </button>
);

const RollsTab: React.FC = () => {
  const nav = useSecNav();
  const [kind, setKind] = useState('');
  const [start, setStart] = useState(false);
  const { data, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.rollCalls(kind);
    if (!r.success) throw new Error(r.message || 'Could not load the roll calls.');
    return [...r.data].sort((a, b) => (a.status === b.status ? 0 : a.status === 'open' ? -1 : 1));
  }, [kind]);
  return (
    <div className="space-y-3">
      <Btn full data-tour="sec.rollcall_start" onClick={() => setStart(true)}><Plus className="w-4 h-4" />Start a roll call</Btn>
      <div className="flex gap-2 flex-wrap">
        {([['', 'All'], ['operation', 'Operation'], ['meeting', 'Meeting'], ['other', 'Other gathering']] as const).map(([k, l]) => (
          <button key={k} onClick={() => setKind(k)} className={`h-11 px-4 rounded-full text-sm font-extrabold ${kind === k ? 'bg-indigo-600 text-white' : 'bg-white border border-gray-300 text-gray-800'}`}>{l}</button>
        ))}
      </div>
      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {data && data.length === 0 && <Empty>No roll call yet. Tap "Start a roll call" to take attendance.</Empty>}
      {data && data.map((r) => <RollRow key={r.id} r={r} onClick={() => nav.go('attendance', { roll: r.id })} />)}
      {start && <StartRoll onClose={() => setStart(false)} onDone={(id) => nav.go('attendance', { roll: id })} />}
    </div>
  );
};

// ---------------------------------------------------------------- the page
const SecretariatAttendance: React.FC = () => {
  const nav = useSecNav();
  const roll = Number(nav.param('roll')) || 0;
  const op = Number(nav.param('op')) || 0;
  const tab = nav.param('tab') || 'people';
  if (roll) return <RollScreen id={roll} />;
  if (op) return <OperationDetail id={op} />;
  return (
    <Page title="Attendance" subtitle="The people, every operation, and roll calls for meetings and other gatherings">
      <div className="grid grid-cols-3 gap-2" data-tour="sec.attendance_tabs">
        {([['people', 'People'], ['ops', 'Operations'], ['rolls', 'Roll calls']] as const).map(([k, l]) => (
          <button key={k} onClick={() => nav.go('attendance', { tab: k })} className={`min-h-[44px] rounded-lg text-sm font-extrabold ${tab === k ? 'bg-indigo-600 text-white' : 'bg-white border border-gray-300 text-gray-800'}`}>{l}</button>
        ))}
      </div>
      {tab === 'people' && <PeopleTab />}
      {tab === 'ops' && <OperationsTab />}
      {tab === 'rolls' && <RollsTab />}
    </Page>
  );
};

export default SecretariatAttendance;
