import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, ClipboardList, Loader2 } from 'lucide-react';
import { attendanceApi, routineCheckApi, ApiRoutineCheck } from '../../services/api';

// Twin of the phone's RoutineCheckScreen: any person on an operation can send a
// short "here is what is going on" report at any time - a status (All OK or
// Issue) and a note; the time is added automatically. An issue alerts the
// operation's Gideon. Below the form: today's checks the person may see.
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

const RoutineChecksPage: React.FC = () => {
  const [checks, setChecks] = useState<ApiRoutineCheck[]>([]);
  const [operations, setOperations] = useState<{ id: number; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<'ok' | 'issue'>('ok');
  const [notes, setNotes] = useState('');
  const [chosenOp, setChosenOp] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, mine] = await Promise.allSettled([routineCheckApi.list(), attendanceApi.getMine()]);
      if (list.status === 'fulfilled' && list.value.success) setChecks(Array.isArray(list.value.data) ? list.value.data : []);
      else setError('Could not load routine checks.');
      if (mine.status === 'fulfilled' && mine.value.success) setOperations(mine.value.data.operations ?? []);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const needsChoice = operations.length > 1;
  const opId = needsChoice ? chosenOp ?? undefined : operations[0]?.id;

  const send = async () => {
    setMessage(null);
    if (!notes.trim()) { setMessage({ ok: false, text: 'Write a short note about what is going on.' }); return; }
    if (needsChoice && opId === undefined) { setMessage({ ok: false, text: 'You are on more than one running operation. Choose the one this check is for.' }); return; }
    setSending(true);
    try {
      const res = await routineCheckApi.create({ operation_id: opId, status, notes: notes.trim() });
      if (!res.success) throw new Error(res.message || 'Please try again.');
      setMessage({
        ok: true,
        text: status === 'issue'
          ? res.data.alerted
            ? 'Routine check sent ✓ - your report is saved and the Gideon on your operation has been alerted.'
            : 'Routine check sent ✓ - your report is saved. No Gideon could be alerted for this operation, so tell your team lead directly.'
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

  return (
    <div className="p-6 space-y-5 max-w-3xl">
      <div className="flex items-center gap-3">
        <span className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center"><ClipboardList className="w-5 h-5 text-gray-700" /></span>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Routine Check</h1>
          <p className="text-sm text-gray-600">What is going on</p>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-200 p-5 space-y-4 shadow-sm">
        <div>
          <div className="text-[11px] font-extrabold uppercase tracking-wide text-gray-500 mb-2">Status</div>
          <div className="flex gap-3">
            <button onClick={() => setStatus('ok')} className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border font-bold ${status === 'ok' ? 'bg-green-600 border-green-600 text-white' : 'border-gray-300 text-gray-900'}`}>
              <CheckCircle2 className="w-5 h-5" /> All OK
            </button>
            <button onClick={() => setStatus('issue')} className={`flex-1 flex items-center justify-center gap-2 py-3 rounded-xl border font-bold ${status === 'issue' ? 'bg-red-600 border-red-600 text-white' : 'border-gray-300 text-gray-900'}`}>
              <AlertCircle className="w-5 h-5" /> Issue
            </button>
          </div>
          {status === 'issue' && <p className="text-xs text-gray-500 mt-2">An issue alerts the Gideon on your operation.</p>}
        </div>

        {needsChoice ? (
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

        <button onClick={send} disabled={sending} className="w-full h-12 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold disabled:opacity-60">
          {sending ? 'Sending...' : 'Send Routine Check'}
        </button>
      </div>

      <h2 className="text-xs font-extrabold uppercase tracking-wide text-gray-500 pt-2">Today</h2>
      {loading ? (
        <div className="flex justify-center py-6"><Loader2 className="w-6 h-6 animate-spin text-indigo-600" /></div>
      ) : error ? (
        <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
      ) : checks.length === 0 ? (
        <div className="text-center text-sm text-gray-500 py-10 bg-white rounded-lg border border-gray-200">No routine checks yet today.</div>
      ) : (
        <div className="space-y-2">
          {checks.map((c) => (
            <div key={c.id} className="bg-white rounded-xl border border-gray-200 p-4 space-y-1.5">
              <div className="flex items-center gap-2">
                {c.status === 'issue' ? <AlertCircle className="w-4 h-4 text-red-600 shrink-0" /> : <CheckCircle2 className="w-4 h-4 text-green-600 shrink-0" />}
                <span className="flex-1 font-extrabold text-gray-900">{`${c.firstname} ${c.lastname}`.trim() || `User #${c.user_id}`}</span>
                <span className="text-xs text-gray-500">{timeOf(c.created_at)}</span>
              </div>
              {c.operation_name && <div className="text-xs font-bold text-gray-500">{c.operation_name}</div>}
              <p className="text-sm text-gray-800 whitespace-pre-wrap">{c.notes}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default RoutineChecksPage;
