import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, CloudOff, RefreshCw, Save, RotateCcw, CheckCircle2, Mail, Eye, Send } from 'lucide-react';
import { findingsApi, ApiCheckState, ApiDigestState } from '../../services/findingsApi';

const errMsg = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong. Please try again.');

const unitWord = (unit: string, n: number) => {
  if (unit === 'count') return n === 1 ? 'time' : 'times';
  return unit;
};

/** A real switch: role="switch", with the words On / Off beside it. */
const Switch: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }> = ({ checked, onChange, label, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className="min-h-[44px] inline-flex items-center gap-2 disabled:opacity-60"
  >
    <span className={`relative inline-block w-12 h-7 rounded-full border transition-colors ${checked ? 'bg-emerald-600 border-emerald-700' : 'bg-gray-300 border-gray-400'}`} aria-hidden="true">
      <span className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all ${checked ? 'left-5' : 'left-0.5'}`} />
    </span>
    <span className="text-sm font-extrabold text-gray-900 w-8 text-left">{checked ? 'On' : 'Off'}</span>
  </button>
);

const CheckCard: React.FC<{ c: ApiCheckState; onUpdated: (c: ApiCheckState) => void }> = ({ c, onUpdated }) => {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [saved, setSaved] = useState('');
  const [confirm, setConfirm] = useState<'off' | 'reset' | null>(null);

  // When the server sends a new state, show its values.
  useEffect(() => {
    const d: Record<string, string> = {};
    c.params.forEach((p) => { d[p.key] = String(c.values[p.key] ?? p.default); });
    setDraft(d);
  }, [c]);

  const changed: Record<string, number> = {};
  c.params.forEach((p) => {
    const raw = draft[p.key];
    if (raw !== undefined && raw !== String(c.values[p.key] ?? p.default)) {
      const n = Number(raw);
      changed[p.key] = raw.trim() === '' || !Number.isFinite(n) ? NaN : n;
    }
  });
  const dirty = Object.keys(changed).length > 0;
  const invalid = Object.values(changed).some((n) => Number.isNaN(n));

  const run = async (fn: () => ReturnType<typeof findingsApi.setCheck>, okMsg: string) => {
    setBusy(true); setProblem(''); setSaved('');
    try {
      const r = await fn();
      if (!r.success || !r.data) throw new Error(r.message || 'That did not work.');
      onUpdated(r.data);
      setSaved(r.message || okMsg);
    } catch (e) {
      setProblem(errMsg(e));
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  };

  const saveLimits = () => {
    if (invalid) { setProblem('Please type a whole number in every box.'); return; }
    run(() => findingsApi.setCheck(c.kind, { params: changed }), 'Saved.');
  };

  const toggle = (v: boolean) => {
    if (!v) { setConfirm('off'); return; }
    run(() => findingsApi.setCheck(c.kind, { enabled: true }), 'Switched on.');
  };

  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <h3 className="text-lg font-extrabold text-gray-900 leading-snug">{c.title}</h3>
          <div className="flex flex-wrap gap-2">
            {c.customised && (
              <span className="text-xs font-bold text-indigo-800 bg-indigo-100 border border-indigo-300 rounded-full px-2.5 py-1">Changed from standard</span>
            )}
            {c.open_count > 0 && (
              <span className="text-xs font-bold text-amber-900 bg-amber-100 border border-amber-300 rounded-full px-2.5 py-1">
                {c.open_count} problem{c.open_count === 1 ? '' : 's'} open from this check
              </span>
            )}
          </div>
        </div>
        <Switch checked={c.enabled} onChange={toggle} label={`${c.title}: ${c.enabled ? 'on' : 'off'}`} disabled={busy} />
      </div>

      <p className="text-sm text-gray-800">{c.description}</p>
      {!c.enabled && <p className="text-sm font-semibold text-gray-700 bg-gray-100 border border-gray-300 rounded-lg px-3 py-2">This check is switched off. It is not looking for anything.</p>}

      {c.params.length > 0 ? (
        <div className="space-y-3">
          {c.params.map((p) => {
            const id = `chk-${c.kind}-${p.key}`;
            const n = Number(draft[p.key]);
            return (
              <div key={p.key} className="space-y-1">
                <label htmlFor={id} className="block text-sm font-semibold text-gray-900">{p.label}</label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id={id}
                    type="number"
                    inputMode="numeric"
                    min={p.min}
                    max={p.max}
                    step={1}
                    value={draft[p.key] ?? ''}
                    onChange={(e) => { setDraft((d) => ({ ...d, [p.key]: e.target.value })); setSaved(''); setProblem(''); }}
                    disabled={busy}
                    className="bg-white text-gray-900 min-h-[44px] w-28 rounded-lg border border-gray-300 px-3 text-base"
                  />
                  <span className="text-sm text-gray-800">{unitWord(p.unit, n)}</span>
                  <span className="text-xs text-gray-600">{p.min} to {p.max} {p.unit === 'count' ? 'times' : p.unit}. Standard: {p.default}.</span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-sm text-gray-600">This check has no limits to change. You can only switch it on or off.</p>
      )}

      <div className="flex flex-wrap gap-2">
        {c.params.length > 0 && (
          <button
            onClick={saveLimits}
            disabled={busy || !dirty}
            className="min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
          </button>
        )}
        {c.customised && (
          <button
            onClick={() => setConfirm('reset')}
            disabled={busy}
            className="min-h-[44px] px-4 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-900 text-sm font-bold flex items-center gap-2 border border-gray-300 disabled:opacity-60"
          >
            <RotateCcw className="w-4 h-4" /> Put back to standard
          </button>
        )}
      </div>

      {problem && <p role="alert" className="text-sm font-semibold text-red-700">{problem}</p>}
      {saved && !problem && (
        <p role="status" className="text-sm font-semibold text-emerald-800 flex items-start gap-1.5"><CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> {saved}</p>
      )}

      {confirm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" role="presentation" onClick={() => !busy && setConfirm(null)}>
          <div role="dialog" aria-modal="true" aria-label={confirm === 'off' ? 'Switch this check off?' : 'Put back to standard?'} onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl p-5 max-w-md w-full shadow-xl space-y-3">
            <h4 className="text-lg font-extrabold text-gray-900">{confirm === 'off' ? 'Switch this check off?' : 'Put back to standard?'}</h4>
            <p className="text-sm text-gray-800">
              {confirm === 'off'
                ? `The system will stop looking for "${c.title}". ${c.open_count > 0 ? `The ${c.open_count} problem${c.open_count === 1 ? '' : 's'} open from this check will close by themselves.` : 'Any problem still open from this check will close by itself.'} You can switch it on again at any time.`
                : `"${c.title}" goes back to its standard limits, and it is also switched on if it was off.`}
            </p>
            <div className="flex gap-2 justify-end">
              <button disabled={busy} onClick={() => setConfirm(null)} className="min-h-[44px] px-4 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-sm font-bold">
                {confirm === 'off' ? 'Keep it on' : 'Cancel'}
              </button>
              <button
                disabled={busy}
                onClick={() => (confirm === 'off'
                  ? run(() => findingsApi.setCheck(c.kind, { enabled: false }), 'Switched off.')
                  : run(() => findingsApi.resetCheck(c.kind), 'Put back to standard.'))}
                className="min-h-[44px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-60"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />} {confirm === 'off' ? 'Yes, switch it off' : 'Yes, put it back'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const HOURS = [4, 5, 6, 7, 8, 9, 10, 11, 12];
const hourLabel = (h: number) => (h === 12 ? '12:00 noon' : `${h}:00 am`);

const DigestCard: React.FC = () => {
  const [state, setState] = useState<ApiDigestState | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [hour, setHour] = useState(7);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [saved, setSaved] = useState('');
  const [testing, setTesting] = useState(false);
  const [testNote, setTestNote] = useState('');
  const [testProblem, setTestProblem] = useState('');

  const apply = (d: ApiDigestState) => { setState(d); setEnabled(d.enabled); setHour(d.hour); };

  const load = useCallback(async () => {
    setLoading(true); setFailed('');
    try {
      const r = await findingsApi.digest();
      if (!r.success || !r.data) throw new Error(r.message || 'I could not load this setting.');
      apply(r.data);
    } catch (e) {
      setFailed(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const dirty = !!state && (enabled !== state.enabled || hour !== state.hour);

  const save = async () => {
    if (!state) return;
    const body: { enabled?: boolean; hour?: number } = {};
    if (enabled !== state.enabled) body.enabled = enabled;
    if (hour !== state.hour) body.hour = hour;
    setBusy(true); setProblem(''); setSaved('');
    try {
      const r = await findingsApi.setDigest(body);
      if (!r.success || !r.data) throw new Error(r.message || 'That did not work.');
      apply(r.data);
      setSaved(r.message || 'Saved.');
    } catch (e) {
      setProblem(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const sendTest = async () => {
    setTesting(true); setTestNote(''); setTestProblem('');
    try {
      const r = await findingsApi.sendDigestTest();
      if (!r.success) throw new Error(r.message || 'That did not work.');
      setTestNote('Sent. Look at your notifications.');
    } catch (e) {
      setTestProblem(errMsg(e));
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-lg font-extrabold text-gray-900 flex items-center gap-2"><Mail className="w-5 h-5" aria-hidden="true" /> Daily morning summary</h3>
        {state && <Switch checked={enabled} onChange={(v) => { setEnabled(v); setSaved(''); setProblem(''); }} label={`Daily morning summary: ${enabled ? 'on' : 'off'}`} disabled={busy} />}
      </div>
      <p className="text-sm text-gray-800">Every day, each Admin gets one notification that says what needs attention today. It is the same as the Today section at the top.</p>

      {loading ? (
        <div className="flex items-center gap-2 py-2 text-gray-600"><Loader2 className="w-5 h-5 animate-spin" /> Loading...</div>
      ) : failed ? (
        <div className="space-y-2">
          <p role="alert" className="text-sm font-semibold text-red-700 flex items-center gap-2"><CloudOff className="w-4 h-4" /> {failed}</p>
          <button onClick={load} className="min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold inline-flex items-center gap-2"><RefreshCw className="w-4 h-4" /> Try again</button>
        </div>
      ) : state && (
        <>
          <div className="space-y-1">
            <label htmlFor="digest-hour" className="block text-sm font-semibold text-gray-900">Send it from this time (Nigerian time)</label>
            <select
              id="digest-hour"
              value={hour}
              onChange={(e) => { setHour(Number(e.target.value)); setSaved(''); setProblem(''); }}
              disabled={busy}
              className="bg-white text-gray-900 min-h-[44px] rounded-lg border border-gray-300 px-3 text-base"
            >
              {HOURS.map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </div>
          <p className="text-sm font-semibold text-gray-800 flex items-center gap-1.5">
            <Eye className="w-4 h-4" aria-hidden="true" /> {state.sent_today ? 'Sent today' : 'Not sent yet'}
          </p>
          <button
            onClick={save}
            disabled={busy || !dirty}
            className="min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
          </button>
          {problem && <p role="alert" className="text-sm font-semibold text-red-700">{problem}</p>}
          {saved && !problem && <p role="status" className="text-sm font-semibold text-emerald-800 flex items-start gap-1.5"><CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> {saved}</p>}
          <div className="border-t border-gray-200 pt-3 space-y-2">
            <p className="text-sm text-gray-800">Want to see what it looks like? I will send you one now. It goes only to you, and today's real one is not used up.</p>
            <button
              onClick={sendTest}
              disabled={testing}
              className="min-h-[44px] px-4 rounded-xl bg-white hover:bg-gray-50 border border-indigo-600 text-indigo-700 text-sm font-bold flex items-center gap-2 disabled:opacity-50"
            >
              {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Send me a test now
            </button>
            {testProblem && <p role="alert" className="text-sm font-semibold text-red-700">{testProblem}</p>}
            {testNote && !testProblem && <p role="status" className="text-sm font-semibold text-emerald-800 flex items-start gap-1.5"><CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" /> {testNote}</p>}
          </div>
        </>
      )}
    </div>
  );
};

const ProblemsSettings: React.FC = () => {
  const [checks, setChecks] = useState<ApiCheckState[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setFailed('');
    try {
      const r = await findingsApi.checks();
      if (!r.success) throw new Error(r.message || 'I could not load the checks.');
      setChecks(r.data?.checks ?? []);
    } catch (e) {
      setFailed(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const replace = (c: ApiCheckState) => setChecks((list) => list.map((x) => (x.kind === c.kind ? c : x)));

  return (
    <section className="space-y-4" aria-labelledby="watch-heading">
      <div>
        <h2 id="watch-heading" className="text-xl font-extrabold text-gray-900">What I watch for</h2>
        <p className="text-sm text-gray-600">Switch a check off, or change when it speaks up. A change applies from the next round (within 5 minutes), or at once if you press "Check now".</p>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-gray-600"><Loader2 className="w-5 h-5 animate-spin" /> Loading...</div>
      ) : failed ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-6 text-center space-y-3">
          <CloudOff className="w-8 h-8 mx-auto text-gray-500" />
          <p role="alert" className="text-gray-900 font-semibold">{failed}</p>
          <button onClick={load} className="min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold inline-flex items-center gap-2">
            <RefreshCw className="w-4 h-4" /> Try again
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {checks.map((c) => <CheckCard key={c.kind} c={c} onUpdated={replace} />)}
        </div>
      )}

      <DigestCard />
    </section>
  );
};

export default ProblemsSettings;
