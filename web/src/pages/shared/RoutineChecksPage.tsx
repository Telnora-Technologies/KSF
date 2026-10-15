import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AlertCircle, CheckCircle2, ChevronDown, ChevronRight, ChevronUp, ClipboardList, Clock, Loader2, Megaphone } from 'lucide-react';
import { attendanceApi, routineCheckApi, ApiRoutineCheck, ApiRoutineCheckAskOption, ApiRoutineCheckRequest } from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import { askerLine, askerName, agoText, sameOperationCount, splitMyRequests, waitingDetail, waitingTitle } from '../../utils/routineRequests';

// Twin of the phone's RoutineCheckScreen: any person on an operation can send a
// short "here is what is going on" report at any time - a status (All OK or
// Issue) and a note; the time is added automatically. An issue alerts the
// operation's Gideon, the sender's team lead and Admin (a Gideon's own report
// goes to Admin and M&E). Team leads, Gideon and Admin can also ask for routine
// checks and see who has answered. Below: today's checks the person may see.
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const dayTimeOf = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? timeOf(iso) : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${timeOf(iso)}`;
};
const ROLE_LABELS: Record<string, string> = {
  gideon: 'Gideon', surveillance: 'Surveillance', access_control: 'Access Control', traffic_unit: 'Traffic Unit',
  crowd_control: 'Crowd Control', quick_response: 'Quick Response', transport_lead: 'Transport Lead',
  transport_dispatcher: 'Transport Dispatcher', transport_coordinator: 'Transport Coordinator', transport_conductor: 'Transport Conductor',
  admin: 'Admin', team_lead: 'Team lead',
};
const roleLabel = (r: string) => ROLE_LABELS[r] || r.replace(/_/g, ' ');

const RoutineChecksPage: React.FC = () => {
  const { user } = useAuth();
  const isGideon = user?.selectedRole === 'gideon';
  const [checks, setChecks] = useState<ApiRoutineCheck[]>([]);
  const [operations, setOperations] = useState<{ id: number; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<'ok' | 'issue'>('ok');
  const [notes, setNotes] = useState('');
  const [chosenOp, setChosenOp] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // The request being answered (clicked in the list, or opened from a notification with ?request=<id>).
  const location = useLocation();
  const [answeringId, setAnsweringId] = useState<number | null>(null);
  const [gone, setGone] = useState(false);
  const [requestsLoaded, setRequestsLoaded] = useState(false);
  const openedFromLink = useRef<string | null>(null);

  // Asking for routine checks (only offered to team leads, Gideon and Admin).
  const [askOptions, setAskOptions] = useState<ApiRoutineCheckAskOption[]>([]);
  const [requests, setRequests] = useState<ApiRoutineCheckRequest[]>([]);
  const [askOpId, setAskOpId] = useState<number | null>(null);
  const [askScope, setAskScope] = useState<'person' | 'team' | 'everyone'>('person');
  const [askPerson, setAskPerson] = useState<number | null>(null);
  const [askMessage, setAskMessage] = useState('');
  const [asking, setAsking] = useState(false);
  const [askResult, setAskResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [openRequest, setOpenRequest] = useState<number | null>(null);

  // Looking back: which day (blank = today), which kind, and which operation
  // (0 = all operations, -1 = checks from people on no operation).
  const todayWat = new Date(Date.now() + 3600 * 1000).toISOString().slice(0, 10); // Nigerian day, like the server
  const [day, setDay] = useState('');
  const [kind, setKind] = useState<'' | 'issue' | 'ok'>('');
  const [opFilter, setOpFilter] = useState(0);

  // Only the newest request may write its answer: a slow earlier one (another
  // day or filter, or an old poll) must not land on top of a newer one.
  const latestLoad = useRef(0);
  const load = useCallback(async () => {
    const myLoad = ++latestLoad.current;
    try {
      const [list, mine, opts, reqs] = await Promise.allSettled([
        routineCheckApi.list({ day: day || undefined, status: kind || undefined }), attendanceApi.getMine(), routineCheckApi.askOptions(), routineCheckApi.requests(),
      ]);
      if (myLoad !== latestLoad.current) return;
      if (list.status === 'fulfilled' && list.value.success) { setChecks(Array.isArray(list.value.data) ? list.value.data : []); setError(null); }
      else setError('Could not load routine checks.');
      if (mine.status === 'fulfilled' && mine.value.success) setOperations(mine.value.data.operations ?? []);
      if (opts.status === 'fulfilled' && opts.value.success) setAskOptions(Array.isArray(opts.value.data) ? opts.value.data : []);
      if (reqs.status === 'fulfilled' && reqs.value.success) { setRequests(Array.isArray(reqs.value.data) ? reqs.value.data : []); setRequestsLoaded(true); }
    } finally {
      setLoading(false);
    }
  }, [day, kind]);
  useEffect(() => {
    load();
    const t = window.setInterval(load, 30000);
    return () => window.clearInterval(t);
  }, [load]);

  const needsChoice = operations.length > 1;

  const askOption = askOptions.find((o) => o.operation_id === (askOpId ?? askOptions[0]?.operation_id));
  const wholeScope = askOption?.scopes.find((s) => s !== 'person');
  const { waiting, recent } = splitMyRequests(requests);
  const answering = waiting.find((r) => r.id === answeringId) ?? null;
  // Answering a request locks the check to that request's operation.
  const opId = answering ? answering.operation_id : needsChoice ? chosenOp ?? undefined : operations[0]?.id;
  const linkedRequest = new URLSearchParams(location.search).get('request');
  // A notification about one check ("answered", "issue reported") opens the day that check was made on and
  // highlights it. The server has no "find this check" call, so the last two weeks are searched, newest first.
  const linkedCheck = new URLSearchParams(location.search).get('check');
  const [highlightId, setHighlightId] = useState<number | null>(null);
  const openedCheck = useRef<string | null>(null);
  useEffect(() => {
    const wanted = Number(linkedCheck) || 0;
    if (!wanted || openedCheck.current === linkedCheck) return;
    openedCheck.current = linkedCheck;
    (async () => {
      for (let back = 0; back <= 14; back += 1) {
        const d = new Date(Date.now() + 3600 * 1000 - back * 86400 * 1000).toISOString().slice(0, 10);
        try {
          const res = await routineCheckApi.list({ day: back === 0 ? undefined : d });
          if (res.success && Array.isArray(res.data) && res.data.some((c) => c.id === wanted)) {
            setKind('');
            setOpFilter(0);
            setDay(back === 0 ? '' : d);
            setHighlightId(wanted);
            return;
          }
        } catch {
          return;
        }
      }
    })();
  }, [linkedCheck]);
  useEffect(() => {
    if (highlightId === null) return;
    document.getElementById(`routine-check-${highlightId}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [highlightId, checks]);
  useEffect(() => {
    const wanted = Number(linkedRequest) || 0;
    if (!wanted || openedFromLink.current === linkedRequest || !requestsLoaded) return;
    openedFromLink.current = linkedRequest;
    if (waiting.some((r) => r.id === wanted)) { setAnsweringId(wanted); setGone(false); } else setGone(true);
  }, [linkedRequest, waiting, requestsLoaded]);
  // The operation buttons come from what was found that day, so they always match.
  const operationChoices = Array.from(new Map(checks.filter((c) => c.operation_id).map((c) => [c.operation_id, c.operation_name])).entries());
  const hasNoOperation = checks.some((c) => !c.operation_id);
  const shownChecks = checks.filter((c) => (opFilter === 0 ? true : opFilter === -1 ? !c.operation_id : c.operation_id === opFilter));

  const send = async () => {
    setMessage(null);
    if (!notes.trim()) { setMessage({ ok: false, text: 'Write a short note about what is going on.' }); return; }
    if (!answering && needsChoice && opId === undefined) { setMessage({ ok: false, text: 'You are on more than one running operation. Choose the one this check is for.' }); return; }
    setSending(true);
    try {
      const res = await routineCheckApi.create({ operation_id: opId, status, notes: notes.trim() });
      if (!res.success) throw new Error(res.message || 'Please try again.');
      const wasAnswering = answering;
      setAnsweringId(null);
      setGone(false);
      setMessage({
        ok: true,
        text: wasAnswering && status !== 'issue'
          ? `Sent. ${askerName(wasAnswering)} has been told.`
          : status === 'issue'
          ? res.data.alerted
            ? 'Routine check sent ✓ - your report is saved and the people responsible have been alerted.'
            : 'Routine check sent ✓ - your report is saved. Nobody could be alerted for this operation, so tell your team lead directly.'
          : 'Routine check sent ✓ - your report is saved.',
      });
      setNotes('');
      setStatus('ok');
      await load();
    } catch (e: any) {
      setMessage({ ok: false, text: e?.message || 'Please try again.' });
    } finally {
      setSending(false);
    }
  };

  const sendRequest = async () => {
    setAskResult(null);
    if (!askOption) return;
    if (askScope === 'person' && !askPerson) { setAskResult({ ok: false, text: 'Choose the person you want a routine check from.' }); return; }
    setAsking(true);
    try {
      const res = await routineCheckApi.ask({
        operation_id: askOption.operation_id,
        scope: askScope,
        user_id: askScope === 'person' ? askPerson ?? undefined : undefined,
        message: askMessage.trim() || undefined,
      });
      if (!res.success) throw new Error(res.message || 'Please try again.');
      setAskResult({ ok: true, text: `Request sent - ${res.data.targets.length} ${res.data.targets.length === 1 ? 'person has' : 'people have'} been asked. You can see who answers below.` });
      setAskMessage('');
      setAskPerson(null);
      await load();
    } catch (e: any) {
      setAskResult({ ok: false, text: e?.message || 'Please try again.' });
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="p-6 space-y-5 max-w-3xl">
      <div className="flex items-center gap-3">
        <span className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center"><ClipboardList className="w-5 h-5 text-gray-700" /></span>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Routine Check</h1>
          <p className="text-sm text-gray-600">What is going on</p>
        </div>
      </div>

      {gone && !answering && (
        <div className="flex items-center gap-3 bg-amber-50 border border-amber-300 rounded-xl p-3 text-sm text-amber-900">
          <Megaphone className="w-5 h-5 shrink-0" />
          <span>That request has already been answered or has expired. You can still send a routine check below.</span>
        </div>
      )}

      {!answering && waiting.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-xs font-extrabold uppercase tracking-wide text-gray-500">Requests waiting for you</h2>
          {waiting.map((r, bi) => {
            const same = sameOperationCount(waiting, r.operation_id);
            return (
              <button key={`ask-${r.id}`} onClick={() => { setAnsweringId(r.id); setMessage(null); setGone(false); }}
                data-tour={bi === 0 ? 'routine.request_banner' : undefined}
                className="w-full text-left flex items-center gap-3 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-xl p-3 text-sm text-amber-900">
                <Megaphone className="w-5 h-5 shrink-0" />
                <span className="flex-1 min-w-0">
                  <span className="block font-extrabold">{waitingTitle(r)}</span>
                  <span className="block text-xs text-amber-800">{waitingDetail(r)}</span>
                  {r.message && <span className="block">"{r.message}"</span>}
                  {same > 1 && <span className="block text-xs text-amber-800">One check answers all {same} requests on {r.operation_name}.</span>}
                  <span className="block font-bold text-indigo-700 mt-1">Click to answer</span>
                </span>
                <ChevronRight className="w-5 h-5 shrink-0" />
              </button>
            );
          })}
        </div>
      )}

      {answering && (
        <div className="flex items-start gap-3 bg-amber-50 border border-amber-300 rounded-xl p-3 text-sm text-amber-900">
          <Megaphone className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <div className="font-extrabold">You are answering {askerName(answering)}'s request</div>
            <div className="text-xs text-amber-800">{askerLine(answering)} asked {agoText(answering.created_at)} - {answering.operation_name}</div>
            {answering.message && <div>"{answering.message}"</div>}
            {sameOperationCount(waiting, answering.operation_id) > 1 && <div className="text-xs text-amber-800">One check answers all {sameOperationCount(waiting, answering.operation_id)} requests on {answering.operation_name}.</div>}
            <button onClick={() => setAnsweringId(null)} className="font-bold text-indigo-700 hover:underline mt-1">Back to the list</button>
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-4 shadow-sm">
        <div>
          <div className="text-[11px] font-extrabold uppercase tracking-wide text-gray-500 mb-2">Status</div>
          <div className="flex gap-3">
            <button onClick={() => setStatus('ok')} className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border font-bold ${status === 'ok' ? 'bg-green-600 border-green-600 text-white' : 'border-gray-300 text-gray-900'}`}>
              <CheckCircle2 className="w-5 h-5" /> {answering ? 'OK' : 'All OK'}
            </button>
            <button onClick={() => setStatus('issue')} className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border font-bold ${status === 'issue' ? 'bg-red-600 border-red-600 text-white' : 'border-gray-300 text-gray-900'}`}>
              <AlertCircle className="w-5 h-5" /> {answering ? 'I have an issue' : 'Issue'}
            </button>
          </div>
          {status === 'issue' && <p className="text-xs text-gray-500 mt-2">{isGideon ? 'An issue alerts Admin and M&E.' : 'An issue alerts your Gideon, your team lead and Admin.'}</p>}
          {status === 'ok' && isGideon && <p className="text-xs text-gray-500 mt-2">Your routine check goes to Admin and M&E.</p>}
        </div>

        {answering ? (
          <p className="text-xs text-gray-500">{answering.operation_name} (set by the request)</p>
        ) : needsChoice ? (
          <div className="flex flex-wrap gap-2">
            {operations.map((o) => (
              <button key={o.id} onClick={() => setChosenOp(o.id)}
                className={`px-3 py-1.5 rounded-full border text-xs font-bold ${opId === o.id ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-300 text-gray-800'}`}>{o.name}</button>
            ))}
          </div>
        ) : operations[0] ? <p className="text-xs text-gray-500">{operations[0].name}</p> : null}

        <div>
          <div className="text-[11px] font-extrabold uppercase tracking-wide text-gray-500 mb-2">Notes</div>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} rows={4} placeholder="What is going on?"
            className="w-full border border-gray-300 rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
        </div>

        {message && <div className={`text-sm rounded-md border p-2 ${message.ok ? 'text-green-700 bg-green-50 border-green-200' : 'text-red-700 bg-red-50 border-red-200'}`}>{message.text}</div>}

        <button onClick={send} disabled={sending} data-tour="routine.send_button" className="w-full h-12 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-60">
          {sending ? 'Sending...' : answering ? 'Send my answer' : 'Send Routine Check'}
        </button>
      </div>

      {askOptions.length > 0 && askOption && (
        <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-3 shadow-sm">
          <div className="text-[11px] font-extrabold uppercase tracking-wide text-gray-500">Ask for a routine check</div>
          {askOptions.length > 1 ? (
            <div className="flex flex-wrap gap-2">
              {askOptions.map((o) => (
                <button key={o.operation_id} onClick={() => { setAskOpId(o.operation_id); setAskPerson(null); setAskScope('person'); }}
                  className={`px-3 py-1.5 rounded-full border text-xs font-bold ${askOption.operation_id === o.operation_id ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-300 text-gray-800'}`}>{o.operation_name}</button>
              ))}
            </div>
          ) : <p className="text-xs text-gray-500">{askOption.operation_name}</p>}

          <div className="flex gap-3">
            <button onClick={() => setAskScope('person')} className={`flex-1 py-2.5 rounded-xl border font-bold text-sm ${askScope === 'person' ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-300 text-gray-900'}`}>One person</button>
            {wholeScope && (
              <button onClick={() => setAskScope(wholeScope)} className={`flex-1 py-2.5 rounded-xl border font-bold text-sm ${askScope === wholeScope ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-300 text-gray-900'}`}>
                {wholeScope === 'team' ? 'Whole team' : 'Everybody'}
              </button>
            )}
          </div>

          {askScope === 'person' ? (
            <div className="max-h-56 overflow-y-auto border border-gray-200 rounded-xl divide-y divide-gray-100">
              {askOption.people.map((p) => (
                <label key={p.user_id} className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-gray-50">
                  <input type="radio" name="askPerson" checked={askPerson === p.user_id} onChange={() => setAskPerson(p.user_id)} />
                  <span className="flex-1 text-sm font-bold text-gray-900">{p.name}</span>
                  <span className="text-xs text-gray-500">{roleLabel(p.role)}</span>
                </label>
              ))}
            </div>
          ) : (
            <p className="text-xs text-gray-500">
              {askScope === 'team' ? `All ${askOption.people.length} members of your team will be asked.` : `All ${askOption.people.length} people on this operation will be asked.`}
            </p>
          )}

          <textarea value={askMessage} onChange={(e) => setAskMessage(e.target.value)} maxLength={300} rows={2}
            placeholder="Optional note, for example: please confirm the gate is clear"
            className="w-full border border-gray-300 rounded-xl p-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500" />
          {askResult && <div className={`text-sm rounded-md border p-2 ${askResult.ok ? 'text-green-700 bg-green-50 border-green-200' : 'text-red-700 bg-red-50 border-red-200'}`}>{askResult.text}</div>}
          <button onClick={sendRequest} disabled={asking} data-tour="routine.ask_button" className="w-full h-11 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-60">
            {asking ? 'Sending...' : 'Send Request'}
          </button>
        </div>
      )}

      {recent.length > 0 && (
        <>
          <h2 className="text-xs font-extrabold uppercase tracking-wide text-gray-500 pt-2">Recent requests asked of you</h2>
          <div className="space-y-2">
            {recent.map((r) => (
              <div key={`recent-${r.id}`} className="bg-white rounded-xl border border-gray-200 p-3 opacity-60 text-sm">
                <div className="font-bold text-gray-900">{askerLine(r)} asked for a routine check</div>
                <div className="text-xs text-gray-500">{r.operation_name} - {agoText(r.created_at)}</div>
                <div className="text-xs text-gray-500">{r.my_answered_at ? `Answered ${timeOf(r.my_answered_at)}` : 'Expired'}</div>
              </div>
            ))}
          </div>
        </>
      )}

      {requests.length > 0 && (
        <>
          <h2 className="text-xs font-extrabold uppercase tracking-wide text-gray-500 pt-2">Requests</h2>
          <div className="space-y-2">
            {requests.map((r, ri) => {
              const open = openRequest === r.id;
              return (
                <div key={`req-${r.id}`} data-tour={ri === 0 ? 'routine.requests_list' : undefined} className="bg-white rounded-xl border border-gray-200 p-4 space-y-1.5">
                  <button onClick={() => setOpenRequest(open ? null : r.id)} className="w-full text-left space-y-1">
                    <div className="flex items-center gap-2">
                      <Megaphone className="w-4 h-4 text-indigo-600 shrink-0" />
                      <span className="flex-1 font-extrabold text-gray-900">{r.requester_name || roleLabel(r.requester_role)} <span className="text-xs font-normal text-gray-500">({roleLabel(r.requester_role)})</span></span>
                      <span className="text-xs text-gray-500">{dayTimeOf(r.created_at)}</span>
                    </div>
                    <div className="text-xs font-bold text-gray-500">{r.operation_name} · {r.scope === 'person' ? 'one person' : r.scope === 'team' ? 'whole team' : 'everybody'}</div>
                    {r.message && <p className="text-sm text-gray-800">{r.message}</p>}
                    <div className="flex items-center gap-1 text-sm font-bold text-gray-800">{r.answered} of {r.targets.length} answered {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}</div>
                  </button>
                  {open && (
                    <div className="divide-y divide-gray-100 border-t border-gray-100">
                      {r.targets.map((t) => (
                        <div key={t.user_id} className="flex items-start gap-3 py-2">
                          {t.answered_at
                            ? (t.status === 'issue' ? <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" /> : <CheckCircle2 className="w-4 h-4 text-green-600 mt-0.5 shrink-0" />)
                            : <Clock className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />}
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-bold text-gray-900">{t.name} <span className="text-xs font-normal text-gray-500">{roleLabel(t.role)}</span></div>
                            <div className="text-xs text-gray-500">{t.answered_at ? `Sent at ${timeOf(t.answered_at)}${t.notes ? ` · ${t.notes}` : ''}` : 'Waiting'}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      <h2 className="text-xs font-extrabold uppercase tracking-wide text-gray-500 pt-2">Routine checks · {!day || day === todayWat ? 'Today' : day}</h2>

      <div data-tour="me.routine_filters" className="flex flex-wrap items-center gap-2">
        <input type="date" value={day || todayWat} max={todayWat}
          onChange={(e) => { setDay(e.target.value === todayWat ? '' : e.target.value); setOpFilter(0); }}
          className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm font-bold text-gray-900" />
        {(day && day !== todayWat) && (
          <button onClick={() => { setDay(''); setOpFilter(0); }} className="text-xs font-bold text-indigo-600 hover:underline">Back to today</button>
        )}
        {([['', 'All'], ['issue', 'Issues only'], ['ok', 'All OK only']] as const).map(([k, label]) => (
          <button key={k || 'all'} onClick={() => { setKind(k); setOpFilter(0); }}
            className={`px-3 py-1.5 rounded-full border text-xs font-bold ${kind === k ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-300 text-gray-800'}`}>{label}</button>
        ))}
      </div>

      {(operationChoices.length > 1 || (operationChoices.length > 0 && hasNoOperation)) && (
        <div className="flex flex-wrap gap-2">
          {([[0, 'All operations'], ...operationChoices.map(([id, name]) => [id, name || `Operation ${id}`]), ...(hasNoOperation ? [[-1, 'No operation']] : [])] as [number, string][]).map(([id, label]) => (
            <button key={id} onClick={() => setOpFilter(id)}
              className={`px-3 py-1.5 rounded-full border text-xs font-bold ${opFilter === id ? 'bg-indigo-600 border-indigo-600 text-white' : 'border-gray-300 text-gray-800'}`}>{label}</button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-6"><Loader2 className="w-6 h-6 animate-spin text-indigo-600" /></div>
      ) : error ? (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      ) : shownChecks.length === 0 ? (
        <div className="text-center text-sm text-gray-500 py-10 bg-white rounded-lg border border-gray-200">{!day || day === todayWat ? 'No routine checks yet today.' : 'No routine checks on this day.'}</div>
      ) : (
        <div className="space-y-2">
          {shownChecks.map((c) => (
            <div key={c.id} id={`routine-check-${c.id}`} className={`bg-white rounded-xl border p-4 space-y-1.5 ${c.id === highlightId ? 'border-indigo-500 ring-2 ring-indigo-300' : 'border-gray-200'}`}>
              <div className="flex items-center gap-2">
                {c.status === 'issue' ? <AlertCircle className="w-4 h-4 text-red-600 shrink-0" /> : <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />}
                <span className="flex-1 font-extrabold text-gray-900">{`${c.firstname} ${c.lastname}`.trim() || `User #${c.user_id}`}</span>
                <span className="text-xs text-gray-500">{timeOf(c.created_at)}</span>
              </div>
              <div className="text-xs font-bold text-gray-500">{c.operation_name || 'No operation'}</div>
              <p className="text-sm text-gray-800 whitespace-pre-wrap">{c.notes}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default RoutineChecksPage;
