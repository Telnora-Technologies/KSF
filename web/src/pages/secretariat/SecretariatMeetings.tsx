import React, { useState } from 'react';
import { Plus, MapPin, Users, Clock, AlertTriangle } from 'lucide-react';
import { secretariatApi, SecClashError, SecMeeting, SecMeetingEdit, SecMeetingEditResult, SecMeetingIn, SecClashResult, SecPerson } from '../../services/api';
import {
  Badge, Btn, Card, Empty, ErrorBox, Field, Good, Modal, Muted, Page, PersonPicker, ReasonDialog, Spinner,
  dayWat, errMsg, inputCls, textareaCls, todayWat, useLoad, useSecNav, watDay, watTime, watWhen,
} from './ui';

const DURATIONS: [number, string][] = [[30, '30 minutes'], [60, '1 hour'], [90, '1 hour 30 minutes'], [120, '2 hours'], [180, '3 hours'], [240, '4 hours']];

const replyTone = (r: string) => (r === 'coming' ? 'green' : r === 'cannot' ? 'red' : 'gray');
const replyWord = (r: string) => (r === 'coming' ? 'Coming' : r === 'cannot' ? 'Cannot come' : 'Not answered yet');

// ---------------------------------------------------------------- plan a meeting
const PlanMeeting: React.FC<{ onClose: () => void; onDone: (m: SecMeeting) => void }> = ({ onClose, onDone }) => {
  const [title, setTitle] = useState('');
  const [venue, setVenue] = useState('');
  const [agenda, setAgenda] = useState('');
  const [date, setDate] = useState(todayWat());
  const [time, setTime] = useState('10:00');
  const [duration, setDuration] = useState(60);
  const [people, setPeople] = useState<SecPerson[]>([]);
  const [guestText, setGuestText] = useState('');
  const [recurrence, setRecurrence] = useState('');
  const [confidentiality, setConfidentiality] = useState('normal');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [clash, setClash] = useState<SecClashResult | null>(null);

  const payload = (startsAt: string, force: boolean): SecMeetingIn => ({
    title: title.trim(), venue: venue.trim(), agenda: agenda.trim(), starts_at: startsAt, duration_minutes: duration,
    people_ids: people.map((p) => p.id), guests: guestText.split(/[,;\n]/).map((g) => g.trim()).filter(Boolean),
    recurrence, confidentiality, force,
  });

  const create = async (startsAt: string, force: boolean) => {
    const r = await secretariatApi.createMeeting(payload(startsAt, force));
    if (!r.success) throw new Error(r.message || 'The meeting could not be planned.');
    onDone(r.data.meeting);
  };

  const submit = async () => {
    if (!title.trim()) { setError('Please give the meeting a title.'); return; }
    if (!date || !time) { setError('Please choose the day and the time.'); return; }
    setBusy(true); setError(''); setClash(null);
    try {
      const startsAt = `${date} ${time}`;
      if (people.length > 0) {
        const c = await secretariatApi.checkClash(payload(startsAt, false));
        const list = c.data?.clashes ?? [];
        if (c.success && list.length > 0) { setClash({ clashes: list, suggestion: c.data.suggestion }); setBusy(false); return; }
      }
      await create(startsAt, false);
    } catch (e) { setError(errMsg(e)); setBusy(false); }
  };

  const useSuggestion = async () => {
    if (!clash?.suggestion) return;
    const [d, t] = clash.suggestion.split(' ');
    setDate(d); setTime(t); setClash(null);
    setBusy(true); setError('');
    try { await create(clash.suggestion, false); } catch (e) { setError(errMsg(e)); setBusy(false); }
  };
  const goAhead = async () => {
    setBusy(true); setError('');
    try { await create(`${date} ${time}`, true); } catch (e) { setError(errMsg(e)); setBusy(false); }
  };

  return (
    <Modal title="Plan a meeting" onClose={onClose} wide>
      <Field label="Title"><input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} placeholder="For example: Weekly briefing" /></Field>
      <Field label="Where"><input value={venue} onChange={(e) => setVenue(e.target.value)} className={inputCls} placeholder="Venue" /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Day"><input type="date" value={date} onChange={(e) => { setDate(e.target.value); setClash(null); }} className={inputCls} /></Field>
        <Field label="Time (Nigerian time)"><input type="time" value={time} onChange={(e) => { setTime(e.target.value); setClash(null); }} className={inputCls} /></Field>
      </div>
      <Field label="How long">
        <select value={duration} onChange={(e) => { setDuration(Number(e.target.value)); setClash(null); }} className={inputCls}>
          {DURATIONS.map(([m, l]) => <option key={m} value={m}>{l}</option>)}
        </select>
      </Field>
      <Field label="Who should come" hint="Type a name and tap the person. They are told in the app straight away.">
        <PersonPicker selected={people} onChange={(p) => { setPeople(p); setClash(null); }} placeholder="Type a name" />
      </Field>
      <Field label="Guests with no account" hint="Type their names, with a comma between them. They are recorded in the minutes only.">
        <input value={guestText} onChange={(e) => setGuestText(e.target.value)} className={inputCls} placeholder="For example: Mr Bello, Mrs Eze" />
      </Field>
      <Field label="Does it repeat?">
        <select value={recurrence} onChange={(e) => setRecurrence(e.target.value)} className={inputCls}>
          <option value="">No, just once</option>
          <option value="weekly">Every week</option>
          <option value="monthly">Every month</option>
        </select>
      </Field>
      <Field label="Who may see what is written about it">
        <select value={confidentiality} onChange={(e) => setConfidentiality(e.target.value)} className={inputCls}>
          <option value="normal">Normal</option>
          <option value="restricted">Only the people invited</option>
          <option value="admin">Admin only</option>
        </select>
      </Field>
      <Field label="What will be talked about (optional)"><textarea value={agenda} onChange={(e) => setAgenda(e.target.value)} rows={3} className={textareaCls} /></Field>

      {clash && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2 text-gray-900">
          <div className="flex items-center gap-2 font-extrabold"><AlertTriangle className="w-5 h-5 text-amber-700" /> Some people are busy at that time</div>
          <ul className="text-sm space-y-1">
            {(clash.clashes ?? []).map((c, i) => <li key={i}>• <b>{c.person}</b>: {c.why}</li>)}
          </ul>
          {clash.suggestion
            ? <div className="text-sm">A time when everybody is free: <b>{watWhen(new Date(`${clash.suggestion.replace(' ', 'T')}:00+01:00`).toISOString())}</b></div>
            : <div className="text-sm">I could not find a free time in the next two weeks.</div>}
          <div className="flex flex-col sm:flex-row gap-2">
            {clash.suggestion && <Btn kind="green" busy={busy} onClick={useSuggestion} className="flex-1">Use the suggested time</Btn>}
            <Btn kind="plain" busy={busy} onClick={goAhead} className="flex-1">Go ahead anyway</Btn>
          </div>
        </div>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
      {!clash && (
        <div className="flex gap-2">
          <Btn data-tour="sec.plan_meeting_confirm" busy={busy} onClick={submit} className="flex-1">Plan it and invite the people</Btn>
          <Btn kind="plain" onClick={onClose}>Not now</Btn>
        </div>
      )}
    </Modal>
  );
};

// ---------------------------------------------------------------- change a planned meeting
const clock = (iso: string): string =>
  new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit', hour12: false }).replace(/^24:/, '00:');

const EditMeeting: React.FC<{ m: SecMeeting; onClose: () => void; onDone: (r: SecMeetingEditResult) => void }> = ({ m, onClose, onDone }) => {
  const origDate = dayWat(m.starts_at);
  const origTime = clock(m.starts_at);
  const origMinutes = m.ends_at ? Math.max(0, Math.round((new Date(m.ends_at).getTime() - new Date(m.starts_at).getTime()) / 60000)) : 60;
  const durations: [number, string][] = DURATIONS.some(([x]) => x === origMinutes) || !origMinutes
    ? DURATIONS
    : [...DURATIONS, [origMinutes, `${origMinutes} minutes`] as [number, string]].sort((a, b) => a[0] - b[0]);
  const invited = m.people ?? [];

  const [title, setTitle] = useState(m.title);
  const [venue, setVenue] = useState(m.venue ?? '');
  const [agenda, setAgenda] = useState(m.agenda ?? '');
  const [date, setDate] = useState(origDate);
  const [time, setTime] = useState(origTime);
  const [duration, setDuration] = useState(origMinutes || 60);
  const [recurrence, setRecurrence] = useState(m.recurrence ?? '');
  const [removed, setRemoved] = useState<number[]>([]); // ids of invitation lines to take off
  const [added, setAdded] = useState<SecPerson[]>([]);
  const [guestText, setGuestText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [clash, setClash] = useState<SecClashResult | null>(null);

  // only what really changed is sent
  const build = (startsAt: string, force: boolean): SecMeetingEdit => {
    const b: SecMeetingEdit = {};
    if (title.trim() !== m.title) b.title = title.trim();
    if (venue.trim() !== (m.venue ?? '')) b.venue = venue.trim();
    if (agenda.trim() !== (m.agenda ?? '').trim()) b.agenda = agenda.trim();
    if (startsAt !== `${origDate} ${origTime}`) b.starts_at = startsAt;
    if (duration !== origMinutes) b.duration_minutes = duration;
    if (recurrence !== (m.recurrence ?? '')) b.recurrence = recurrence;
    const addG = guestText.split(/[,;\n]/).map((g) => g.trim()).filter(Boolean);
    const gone = invited.filter((p) => removed.includes(p.id));
    if (added.length) b.add_people_ids = added.map((p) => p.id);
    if (addG.length) b.add_guests = addG;
    const rp = gone.filter((p) => p.user_id !== 0).map((p) => p.user_id);
    const rg = gone.filter((p) => p.user_id === 0).map((p) => p.guest_name || p.name);
    if (rp.length) b.remove_people_ids = rp;
    if (rg.length) b.remove_guests = rg;
    if (force) b.force = true;
    return b;
  };

  const send = async (startsAt: string, force: boolean) => {
    if (busy) return;
    const body = build(startsAt, force);
    if (Object.keys(body).filter((k) => k !== 'force').length === 0) { setError('You have not changed anything yet.'); return; }
    if (!title.trim()) { setError('Please give the meeting a title.'); return; }
    if (!date || !time) { setError('Please choose the day and the time.'); return; }
    setBusy(true); setError(''); setClash(null);
    try {
      const r = await secretariatApi.editMeeting(m.id, body);
      if (!r.success) throw new Error(r.message || 'The meeting could not be changed.');
      onDone(r.data);
    } catch (e) {
      if (e instanceof SecClashError) setClash(e.clash); else setError(errMsg(e));
      setBusy(false);
    }
  };

  const useSuggestion = () => {
    if (!clash?.suggestion) return;
    const [d, t] = clash.suggestion.split(' ');
    setDate(d); setTime(t);
    send(clash.suggestion, false);
  };

  return (
    <Modal title="Change this meeting" onClose={onClose} wide>
      <Field label="Title"><input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} /></Field>
      <Field label="Where"><input value={venue} onChange={(e) => setVenue(e.target.value)} className={inputCls} placeholder="Venue" /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Day"><input type="date" value={date} onChange={(e) => { setDate(e.target.value); setClash(null); }} className={inputCls} /></Field>
        <Field label="Time (Nigerian time)"><input type="time" value={time} onChange={(e) => { setTime(e.target.value); setClash(null); }} className={inputCls} /></Field>
      </div>
      <Field label="How long">
        <select value={duration} onChange={(e) => { setDuration(Number(e.target.value)); setClash(null); }} className={inputCls}>
          {durations.map(([x, l]) => <option key={x} value={x}>{l}</option>)}
        </select>
      </Field>
      <Field label="Does it repeat?">
        <select value={recurrence} onChange={(e) => setRecurrence(e.target.value)} className={inputCls}>
          <option value="">No, just once</option>
          <option value="weekly">Every week</option>
          <option value="monthly">Every month</option>
        </select>
      </Field>
      <Field label="What will be talked about"><textarea value={agenda} onChange={(e) => setAgenda(e.target.value)} rows={3} className={textareaCls} /></Field>

      <div data-tour="sec.meeting_edit_people" className="space-y-2">
        <div className="text-sm font-bold text-gray-800">People invited</div>
        {invited.length === 0 && <Muted>Nobody was invited.</Muted>}
        {invited.map((p) => {
          const off = removed.includes(p.id);
          return (
            <div key={p.id} className="flex items-center justify-between gap-2 border-b border-gray-100 min-h-[44px]">
              <span className={`text-sm text-gray-900 ${off ? 'line-through opacity-60' : ''}`}><b>{p.name}</b>{p.user_id === 0 ? ' (guest)' : ''}</span>
              <button type="button" onClick={() => { setRemoved(off ? removed.filter((x) => x !== p.id) : [...removed, p.id]); setClash(null); }}
                className="min-h-[44px] px-3 text-sm font-extrabold text-indigo-700">{off ? 'Keep them' : 'Take off'}</button>
            </div>
          );
        })}
        {removed.length > 0 && <Muted>The people you take off are told they are no longer invited. Only their invitation is removed.</Muted>}
      </div>
      <Field label="Invite more people" hint="Type a name and tap the person. They are told in the app straight away.">
        <PersonPicker selected={added} onChange={(p) => { setAdded(p); setClash(null); }} placeholder="Type a name" />
      </Field>
      <Field label="More guests with no account" hint="Type their names, with a comma between them.">
        <input value={guestText} onChange={(e) => setGuestText(e.target.value)} className={inputCls} placeholder="For example: Mr Bello, Mrs Eze" />
      </Field>

      {clash && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2 text-gray-900">
          <div className="flex items-center gap-2 font-extrabold"><AlertTriangle className="w-5 h-5 text-amber-700" /> Some people are busy at that time</div>
          <ul className="text-sm space-y-1">
            {(clash.clashes ?? []).map((c, i) => <li key={i}>• <b>{c.person}</b>: {c.why}</li>)}
          </ul>
          {clash.suggestion
            ? <div className="text-sm">A time when everybody is free: <b>{watWhen(new Date(`${clash.suggestion.replace(' ', 'T')}:00+01:00`).toISOString())}</b></div>
            : <div className="text-sm">I could not find a free time in the next two weeks.</div>}
          <div className="flex flex-col sm:flex-row gap-2">
            {clash.suggestion && <Btn kind="green" busy={busy} onClick={useSuggestion} className="flex-1">Use the suggested time</Btn>}
            <Btn kind="plain" busy={busy} onClick={() => send(`${date} ${time}`, true)} className="flex-1">Keep my time anyway</Btn>
            <Btn kind="plain" disabled={busy} onClick={onClose}>Cancel</Btn>
          </div>
        </div>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
      {!clash && (
        <div className="flex gap-2">
          <Btn data-tour="sec.meeting_edit_save" busy={busy} onClick={() => send(`${date} ${time}`, false)} className="flex-1">Save the changes</Btn>
          <Btn kind="plain" disabled={busy} onClick={onClose}>Not now</Btn>
        </div>
      )}
    </Modal>
  );
};

// ---------------------------------------------------------------- one meeting
const MeetingDetail: React.FC<{ id: number }> = ({ id }) => {
  const nav = useSecNav();
  const { data: m, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.meeting(id);
    if (!r.success) throw new Error(r.message || 'Could not load the meeting.');
    return r.data;
  }, [id]);
  const [held, setHeld] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editNote, setEditNote] = useState<string[]>([]);
  const [brief, setBrief] = useState<string[] | null>(null);
  const [present, setPresent] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const people = m?.people ?? [];
  const group = (r: string) => people.filter((p) => p.reply === r);

  const openHeld = () => {
    setPresent(people.filter((p) => p.user_id !== 0 && p.reply !== 'cannot').map((p) => p.user_id));
    setHeld(true);
  };
  const openBrief = async () => {
    setBusy(true); setErr('');
    try { const r = await secretariatApi.meetingBrief(id); if (!r.success) throw new Error(r.message || 'Could not build the brief.'); setBrief(r.data.lines); }
    catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };
  const remindPending = async () => {
    setBusy(true); setErr('');
    try { const r = await secretariatApi.remindPending(id); setMsg(r.message || 'Reminded.'); setBrief(null); reload(); }
    catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };
  const takeAttendance = async () => {
    setBusy(true); setErr('');
    try {
      const r = await secretariatApi.startRollCall({ kind: 'meeting', meeting_id: id });
      if (!r.success) throw new Error(r.message || 'Could not start the roll call.');
      nav.go('attendance', { roll: r.data.id });
    } catch (e) { setErr(errMsg(e)); setBusy(false); }
  };
  const markHeld = async () => {
    setBusy(true); setErr('');
    try { const r = await secretariatApi.markHeld(id, present); setMsg(r.message || 'Marked as held.'); setHeld(false); reload(); }
    catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <Page title={m?.title ?? 'Meeting'} subtitle={m ? watWhen(m.starts_at) : undefined} back={{ label: 'All meetings', onClick: () => nav.go('meetings') }}>
      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {msg && <Good>{msg}</Good>}
      {editNote.length > 0 && <Good>{editNote.map((l, i) => <div key={i}>{l}</div>)}</Good>}
      {err && !brief && !held && <ErrorBox>{err}</ErrorBox>}
      {m && (
        <>
          <Card>
            <div className="flex flex-wrap gap-2 items-center">
              <Badge tone={m.status === 'planned' ? 'indigo' : m.status === 'held' ? 'green' : 'red'}>{m.status === 'planned' ? 'Planned' : m.status === 'held' ? 'Held' : 'Cancelled'}</Badge>
              {m.recurrence && <Badge tone="blue">{m.recurrence === 'weekly' ? 'Every week' : 'Every month'}</Badge>}
              {m.confidentiality !== 'normal' && <Badge tone="amber">{m.confidentiality === 'admin' ? 'Admin only' : 'Restricted'}</Badge>}
            </div>
            {m.venue && <div className="flex items-center gap-2 text-sm text-gray-800"><MapPin className="w-4 h-4 text-gray-500" />{m.venue}</div>}
            <div className="flex items-center gap-2 text-sm text-gray-800"><Clock className="w-4 h-4 text-gray-500" />{watDay(m.starts_at)}, {watTime(m.starts_at)}{m.ends_at ? ` to ${watTime(m.ends_at)}` : ''}</div>
            {m.agenda && <div className="text-sm text-gray-800 whitespace-pre-wrap">{m.agenda}</div>}
            {m.cancel_reason && <div className="text-sm font-bold text-red-700">Cancelled because: {m.cancel_reason}</div>}
          </Card>

          <Card title="Who is coming">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-emerald-100 text-emerald-900 p-2"><div className="text-2xl font-extrabold">{m.coming}</div><div className="text-xs font-bold">Coming</div></div>
              <div className="rounded-xl bg-red-100 text-red-900 p-2"><div className="text-2xl font-extrabold">{m.cannot}</div><div className="text-xs font-bold">Cannot come</div></div>
              <div className="rounded-xl bg-gray-100 text-gray-800 p-2"><div className="text-2xl font-extrabold">{m.pending}</div><div className="text-xs font-bold">Not answered</div></div>
            </div>
            {people.length === 0 && <Muted>Nobody was invited.</Muted>}
            {(['coming', 'cannot', 'pending'] as const).map((r) => group(r).length > 0 && (
              <div key={r} className="space-y-1">
                <div className="text-xs font-extrabold uppercase tracking-wide text-gray-500">{replyWord(r)}</div>
                {group(r).map((p) => (
                  <div key={p.id} className="flex items-start justify-between gap-2 text-sm text-gray-900 border-b border-gray-100 py-1.5">
                    <span><b>{p.name}</b>{p.user_id === 0 ? ' (guest)' : ''}{p.reason ? <span className="text-gray-600"> · “{p.reason}”</span> : null}</span>
                    {m.status === 'held' ? <Badge tone={p.present ? 'green' : 'gray'}>{p.present ? 'Was there' : 'Was not there'}</Badge> : <Badge tone={replyTone(p.reply)}>{replyWord(p.reply)}</Badge>}
                  </div>
                ))}
              </div>
            ))}
          </Card>

          <div className="space-y-2">
            {m.status === 'planned' && <Btn full kind="green" busy={busy} onClick={openBrief} data-tour="sec.meeting_brief_button">Prepare me for this meeting</Btn>}
            {m.status !== 'cancelled' && <Btn full kind="plain" busy={busy} onClick={takeAttendance}>Take attendance</Btn>}
            {m.status !== 'cancelled' && <Btn full onClick={() => nav.go('minutes', { new: 1, meeting: m.id })}>Write the minutes</Btn>}
            {m.status === 'planned' && <Btn kind="plain" full data-tour="sec.meeting_change_button" onClick={() => setEditing(true)}>Change this meeting</Btn>}
            {m.status === 'planned' && <Btn kind="green" full onClick={openHeld}>Mark as held</Btn>}
            {m.status === 'planned' && <Btn kind="plain" full onClick={() => setCancel(true)}>Cancel the meeting (with a reason)</Btn>}
            {m.has_minutes && <Btn kind="plain" full onClick={() => nav.go('minutes')}>See the filed minutes</Btn>}
          </div>
        </>
      )}

      {brief && m && (
        <Modal title="Meeting brief" onClose={() => setBrief(null)}>
          <div className="space-y-1 text-sm text-gray-900">
            {brief.map((l, i) => (
              <p key={i} className={/^(Last time|Invited|Related letters|Open actions|Operation|To prepare)/.test(l) ? 'font-extrabold pt-2' : ''}>{l}</p>
            ))}
          </div>
          {err && <ErrorBox>{err}</ErrorBox>}
          <div className="flex gap-2">
            {m.pending > 0 && <Btn kind="green" busy={busy} onClick={remindPending} className="flex-1">Remind the ones who have not answered</Btn>}
            <Btn kind="plain" onClick={() => setBrief(null)}>Close</Btn>
          </div>
        </Modal>
      )}
      {held && m && (
        <Modal title="Who was there?" onClose={() => setHeld(false)}>
          <Muted>Tick the people who came. This is written into the record.</Muted>
          <div className="space-y-1">
            {people.filter((p) => p.user_id !== 0).map((p) => (
              <label key={p.id} className="flex items-center gap-3 min-h-[44px] text-sm text-gray-900">
                <input type="checkbox" className="w-5 h-5" checked={present.includes(p.user_id)}
                  onChange={(e) => setPresent(e.target.checked ? [...present, p.user_id] : present.filter((x) => x !== p.user_id))} />
                <span className="font-bold">{p.name}</span>
                <span className="text-gray-500">{replyWord(p.reply)}</span>
              </label>
            ))}
          </div>
          {err && <ErrorBox>{err}</ErrorBox>}
          <div className="flex gap-2">
            <Btn kind="green" busy={busy} onClick={markHeld} className="flex-1">Mark as held</Btn>
            <Btn kind="plain" onClick={() => setHeld(false)}>Not now</Btn>
          </div>
        </Modal>
      )}
      {editing && m && (
        <EditMeeting m={m} onClose={() => setEditing(false)}
          onDone={(r) => {
            const lines: string[] = ['Saved.'];
            (r.changes ?? []).forEach((c) => lines.push(`• ${c}`));
            if (r.moved) lines.push(r.notified > 0 ? `${r.notified} ${r.notified === 1 ? 'person has' : 'people have'} been told the meeting moved and must answer again.` : 'The meeting moved. Nobody with an account is invited, so nobody needed telling.');
            const busyList = r.clash?.clashes ?? [];
            if (busyList.length > 0) lines.push(`Kept at your time although ${busyList.map((c) => c.person).join(', ')} ${busyList.length === 1 ? 'is' : 'are'} busy then.`);
            setEditNote(lines); setMsg(''); setEditing(false); reload();
          }} />
      )}
      {cancel && m && (
        <ReasonDialog title="Cancel the meeting" label="Why is it cancelled?" confirm="Cancel the meeting"
          hint="The people invited will be told, with this reason."
          onClose={() => setCancel(false)}
          onSubmit={async (reason) => { await secretariatApi.cancelMeeting(m.id, reason); setMsg('Meeting cancelled and the people were told.'); reload(); }} />
      )}
    </Page>
  );
};

// ---------------------------------------------------------------- the list
const MeetingRow: React.FC<{ m: SecMeeting; onClick: () => void; tour?: boolean }> = ({ m, onClick, tour }) => (
  <button onClick={onClick} data-tour={tour ? 'sec.meeting_row' : undefined} className="w-full text-left bg-white rounded-xl border border-gray-200 p-4 hover:shadow-md transition space-y-1 min-h-[72px]">
    <div className="flex items-center justify-between gap-2">
      <div className="font-extrabold text-gray-900">{m.title}</div>
      <Badge tone={m.status === 'planned' ? 'indigo' : m.status === 'held' ? 'green' : 'red'}>{m.status === 'planned' ? 'Planned' : m.status === 'held' ? 'Held' : 'Cancelled'}</Badge>
    </div>
    <div className="text-sm text-gray-700">{watDay(m.starts_at)}, {watTime(m.starts_at)}{m.venue ? ` · ${m.venue}` : ''}</div>
    <div className="text-xs text-gray-600 flex items-center gap-1"><Users className="w-3.5 h-3.5" />{m.coming} coming · {m.cannot} cannot · {m.pending} not answered yet</div>
  </button>
);

const SecretariatMeetings: React.FC = () => {
  const nav = useSecNav();
  const [scope, setScope] = useState<'upcoming' | 'past'>('upcoming');
  const [plan, setPlan] = useState(false);
  const { data, loading, error, reload } = useLoad(async () => {
    const r = await secretariatApi.meetings(scope);
    return r.success && Array.isArray(r.data) ? r.data : [];
  }, [scope]);

  if (nav.id) return <MeetingDetail id={nav.id} />;

  return (
    <Page title="Meetings" subtitle="Plan, invite and see who is coming" right={<Btn data-tour="sec.plan_meeting_button" onClick={() => setPlan(true)}><Plus className="w-4 h-4" />Plan a meeting</Btn>}>
      <div className="flex gap-2">
        {(['upcoming', 'past'] as const).map((s) => (
          <button key={s} onClick={() => setScope(s)} className={`h-11 px-5 rounded-full text-sm font-extrabold ${scope === s ? 'bg-indigo-600 text-white' : 'bg-white border border-gray-300 text-gray-800'}`}>
            {s === 'upcoming' ? 'Coming up' : 'Past'}
          </button>
        ))}
      </div>
      {loading && <Spinner />}
      {error && <ErrorBox onRetry={reload}>{error}</ErrorBox>}
      {data && data.length === 0 && <Empty>{scope === 'upcoming' ? 'No meeting is planned yet.' : 'No past meetings.'}</Empty>}
      {data && data.map((m, i) => <MeetingRow key={m.id} m={m} tour={i === 0} onClick={() => nav.go('meetings', { id: m.id })} />)}
      {plan && <PlanMeeting onClose={() => setPlan(false)} onDone={(m) => { setPlan(false); nav.go('meetings', { id: m.id }); }} />}
    </Page>
  );
};

export default SecretariatMeetings;
