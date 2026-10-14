import React, { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { financeApi, FinSeverity, FinWarning, FinWarningSetting, FinCanAfford, FinForecast } from '../../services/financeApi';
import { Async, Badge, Btn, Card, Empty, ErrorBox, errMsg, Field, Good, Muted, MoneyField, Page, ReasonDialog, readAmount, Select, useLoad, useLookups, useOnce, Warn, watWhen } from './ui';
import { formatKobo, koboToPlain, parseNairaToKobo } from './money';

// The Steward's private warnings: things the books suggest looking at, each with the plain reason and the exact numbers.
// Only the Finance holders can see this page. The checks are rule-based and never block anything.

export const SEVERITY: Record<FinSeverity, { word: string; tone: 'red' | 'amber' | 'blue' }> = {
  serious: { word: 'Serious', tone: 'red' }, warning: { word: 'Look at this', tone: 'amber' }, info: { word: 'For your information', tone: 'blue' },
};

const UNDERSTOOD_CHIPS = ['The church approved this', 'This was planned', 'I checked and it is fine'];

const WarningCard: React.FC<{ w: FinWarning; onUnderstood: () => void }> = ({ w, onUnderstood }) => {
  const [dlg, setDlg] = useState(false);
  const sev = SEVERITY[w.severity] || SEVERITY.info;
  return (
    <div className={`rounded-xl border bg-white p-3 sm:p-4 space-y-2 text-gray-900 ${w.severity === 'serious' ? 'border-red-300' : w.severity === 'warning' ? 'border-amber-300' : 'border-gray-200'}`}>
      <div className="flex items-center gap-2 flex-wrap">
        <Badge tone={sev.tone}>{sev.word}</Badge>
        <span className="text-xs font-bold text-gray-600">{w.check_label}</span>
        {w.status === 'understood' && <Badge tone="gray">Understood</Badge>}
        {w.status === 'resolved' && <Badge tone="green">Cleared</Badge>}
      </div>
      <div className="font-extrabold text-base">{w.title}</div>
      <div className="text-sm text-gray-800">{w.why}</div>
      {w.understood_note && <div className="text-sm text-gray-700">Your note: {w.understood_note}</div>}
      <div className="text-xs text-gray-600">{w.last_seen ? `Last checked ${watWhen(w.last_seen)}` : ''}</div>
      {w.status === 'open' && <Btn data-tour="fin.warning_understood" kind="plain" small onClick={() => setDlg(true)}>Understood</Btn>}
      {dlg && (
        <ReasonDialog title="Mark as understood" label="Why is this fine?" confirm="Mark as understood" kind="primary"
          sentence="Write a short note. The warning stays on record, and comes back only if it gets more serious."
          chips={UNDERSTOOD_CHIPS} onClose={() => setDlg(false)}
          onSubmit={async (t) => { await financeApi.understood(w.id, t); onUnderstood(); }} />
      )}
    </div>
  );
};

const WarningList: React.FC = () => {
  const [status, setStatus] = useState<'open' | 'understood' | 'resolved' | 'all'>('open');
  const list = useLoad(() => financeApi.warnings(status), [status]);
  const summary = useLoad(() => financeApi.summary(), []);
  const [msg, setMsg] = useState<{ text: string; warn: boolean } | null>(null);
  const { busy, run } = useOnce();
  const runNow = () => run(async () => {
    setMsg(null);
    try {
      const r = await financeApi.runChecks();
      setMsg({ text: `The checks ran. ${r.open} thing${r.open === 1 ? ' is' : 's are'} open (${r.created} new, ${r.resolved} cleared).`, warn: false });
      list.reload(); summary.reload();
    } catch (e) { setMsg({ text: errMsg(e), warn: true }); }
  });
  return (
    <div className="space-y-4">
      <Async state={summary}>{(s) => (
        <Card tone={s.warnings.serious > 0 ? 'red' : s.things_to_look_at > 0 ? 'amber' : 'green'}>
          <div className="text-base font-extrabold text-gray-900">{s.morning_line}</div>
          <div className="flex flex-wrap gap-2">
            <Badge tone="red">{s.warnings.serious} serious</Badge><Badge tone="amber">{s.warnings.warning} to look at</Badge><Badge tone="blue">{s.warnings.info} for information</Badge>
            {s.advance_reports_waiting > 0 && <Badge tone="amber">{s.advance_reports_waiting} advance report{s.advance_reports_waiting === 1 ? '' : 's'} waiting</Badge>}
          </div>
        </Card>
      )}</Async>
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div className="w-56"><Field label="Show"><Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="open">Open</option><option value="understood">Understood</option><option value="resolved">Cleared</option><option value="all">All</option>
        </Select></Field></div>
        <Btn busy={busy} onClick={runNow}><RefreshCw className="w-4 h-4" />Run the checks now</Btn>
      </div>
      {msg && (msg.warn ? <Warn>{msg.text}</Warn> : <Good>{msg.text}</Good>)}
      <Async state={list}>{(rows) => rows.length === 0 ? <Empty>{status === 'open' ? 'Nothing to look at right now. The checks run by themselves every half hour.' : 'Nothing here.'}</Empty> : (
        <div data-tour="fin.warnings_list" className="space-y-3">{rows.map((w) => <WarningCard key={w.id} w={w} onUnderstood={() => { list.reload(); summary.reload(); }} />)}</div>
      )}</Async>
    </div>
  );
};

// ---------------------------------------------------------------- tools
const Tools: React.FC = () => {
  const lk = useLookups();
  // can we afford this
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [result, setResult] = useState<FinCanAfford | null>(null);
  const [error, setError] = useState('');
  const a = useOnce();
  const ask = () => a.run(async () => {
    setError(''); setResult(null);
    if (!categoryId) { setError('Choose what it would be for.'); return; }
    if (!accountId) { setError('Choose the account it would be paid from.'); return; }
    try {
      const amt = readAmount(amount);
      setResult(await financeApi.canAfford({ amount: amt.plain, category_id: Number(categoryId), account_id: Number(accountId), project_id: projectId ? Number(projectId) : undefined }));
    } catch (e) { setError(errMsg(e)); }
  });
  // forecast
  const [fcCat, setFcCat] = useState('');
  const [fc, setFc] = useState<FinForecast | null>(null);
  const [fcError, setFcError] = useState('');
  const f = useOnce();
  const forecast = () => f.run(async () => {
    setFcError(''); setFc(null);
    if (!fcCat) { setFcError('Choose a kind of cost.'); return; }
    try { setFc(await financeApi.forecast(Number(fcCat))); } catch (e) { setFcError(errMsg(e)); }
  });
  return (
    <div className="space-y-4">
      <Card title="Can we afford this?">
        <Muted>Type a payment you are thinking about. This only gives advice. It does not record anything and it does not block anything.</Muted>
        <MoneyField label="Amount" value={amount} onChange={setAmount} />
        <Field label="What for?"><Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}><option value="">Choose a kind</option>{lk.expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="Paid from which account?"><Select value={accountId} onChange={(e) => setAccountId(e.target.value)}><option value="">Choose an account</option>{lk.accounts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
        <Field label="Project (optional)"><Select value={projectId} onChange={(e) => setProjectId(e.target.value)}><option value="">No project</option>{lk.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        {error && <ErrorBox>{error}</ErrorBox>}
        <Btn busy={a.busy} onClick={ask}>Check</Btn>
        {result && (
          <div className={`rounded-xl border p-3 text-sm space-y-1 ${result.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-amber-300 bg-amber-50 text-amber-900'}`} role="status">
            <div className="font-extrabold">{result.ok ? 'Yes, this looks fine.' : 'Careful: this looks like a problem.'}</div>
            {result.notes.map((n, i) => <div key={i}>&bull; {n}</div>)}
          </div>
        )}
      </Card>
      <Card title="Will a budget last the month?">
        <Field label="Kind of cost"><Select value={fcCat} onChange={(e) => setFcCat(e.target.value)}><option value="">Choose a kind</option>{lk.expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        {fcError && <ErrorBox>{fcError}</ErrorBox>}
        <Btn busy={f.busy} onClick={forecast}>Show the forecast</Btn>
        {fc && (
          <div className={`rounded-xl border p-3 text-sm space-y-1 text-gray-900 ${fc.has_budget && fc.on_track === false ? 'border-amber-300 bg-amber-50' : 'border-gray-200 bg-gray-50'}`}>
            {fc.sentence && <div className="font-bold">{fc.sentence}</div>}
            {fc.has_budget ? (
              <>
                <div>Budget {fc.budget} &middot; spent {fc.spent} &middot; left {fc.left}</div>
                <div>{fc.days_passed} of {fc.days_total} days passed. At this pace the month ends at {fc.projected}.</div>
                {fc.runs_out_on && <div className="font-bold">It runs out around {fc.runs_out_on}{fc.days_early ? `, ${fc.days_early} days before the month ends` : ''}.</div>}
              </>
            ) : <div>There is no budget for {fc.category_name || 'this kind'} yet, so only the pace is shown.</div>}
          </div>
        )}
      </Card>
    </div>
  );
};

// ---------------------------------------------------------------- settings
const SettingCard: React.FC<{ s: FinWarningSetting; onSaved: () => void }> = ({ s, onSaved }) => {
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(s.params.map((p) => [p.name, p.value_text ?? String(p.value)])));
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const { busy, run } = useOnce();
  const toggle = (enabled: boolean) => run(async () => {
    setError(''); setSaved(false);
    try { await financeApi.saveWarningSetting(s.check_key, { enabled }); onSaved(); } catch (e) { setError(errMsg(e)); }
  });
  const saveLimits = () => run(async () => {
    setError(''); setSaved(false);
    const params: Record<string, string | number> = {};
    for (const p of s.params) {
      const t = (vals[p.name] ?? '').trim();
      if (p.unit === 'naira') {
        const m = parseNairaToKobo(t, { allowZero: true });
        if (!m.ok) { setError(`${p.label}: ${m.message}`); return; }
        if (m.kobo < p.min || m.kobo > p.max) { setError(`${p.label} must be between ${formatKobo(p.min)} and ${formatKobo(p.max)}.`); return; }
        params[p.name] = koboToPlain(m.kobo);
        continue;
      }
      if (!/^\d+$/.test(t)) { setError(`${p.label}: write a whole number.`); return; }
      const n = Number(t);
      if (n < p.min || n > p.max) { setError(`${p.label} must be between ${p.min} and ${p.max}.`); return; }
      params[p.name] = n;
    }
    try { await financeApi.saveWarningSetting(s.check_key, { params }); setSaved(true); onSaved(); } catch (e) { setError(errMsg(e)); }
  });
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3 sm:p-4 space-y-2 text-gray-900">
      <label className="flex items-start gap-3 min-h-[44px]">
        <input type="checkbox" className="w-5 h-5 mt-0.5" checked={s.enabled} disabled={busy} onChange={(e) => toggle(e.target.checked)} />
        <span><span className="font-extrabold">{s.label}</span>{s.description && <span className="block text-sm text-gray-700">{s.description}</span>}</span>
      </label>
      {s.params.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {s.params.map((p) => (
            p.unit === 'naira' ? (
              <MoneyField key={p.name} label={p.label} value={vals[p.name] ?? ''} onChange={(v) => { setVals({ ...vals, [p.name]: v }); setSaved(false); }}
                hint={`${p.help ? `${p.help} ` : ''}Between ${formatKobo(p.min)} and ${formatKobo(p.max)}. Usual: ${formatKobo(p.default)}.`} />
            ) : (
            <Field key={p.name} label={p.label} hint={`${p.help ? `${p.help} ` : ''}Between ${p.min} and ${p.max}${p.unit === 'percent' ? ' percent' : p.unit === 'days' ? ' days' : ''}. Usual: ${p.default}.`}>
              <input value={vals[p.name] ?? ''} onChange={(e) => { setVals({ ...vals, [p.name]: e.target.value }); setSaved(false); }} inputMode="numeric" className="w-full h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900" />
            </Field>
            )
          ))}
        </div>
      )}
      {error && <ErrorBox>{error}</ErrorBox>}
      {saved && <Good>Saved. The checks ran again with the new limits.</Good>}
      {s.params.length > 0 && <Btn kind="plain" small busy={busy} onClick={saveLimits}>Save these limits</Btn>}
    </div>
  );
};

const WarningSettings: React.FC = () => {
  const list = useLoad(() => financeApi.warningSettings(), []);
  return (
    <div className="space-y-3">
      <Muted>Switch each check on or off and change when it speaks up. Nothing is deleted when you switch a check off: its open warnings simply clear.</Muted>
      <Async state={list}>{(rows) => <div className="space-y-3">{rows.map((s) => <SettingCard key={s.check_key} s={s} onSaved={list.reload} />)}</div>}</Async>
    </div>
  );
};

const TABS = [['list', 'Warnings'], ['tools', 'Can we afford this?'], ['settings', 'Settings']] as const;

const FinanceWarnings: React.FC = () => {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('list');
  return (
    <Page title="Warnings" subtitle="Private to Finance. Things in the books that are worth a look, with the reason and the numbers.">
      <div className="flex gap-2 flex-wrap" role="tablist">
        {TABS.map(([k, l]) => (
          <button key={k} data-tour={k === 'tools' ? 'fin.afford_tool' : undefined} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-[44px] px-4 rounded-lg text-sm font-extrabold ${tab === k ? 'bg-indigo-600 text-white' : 'bg-white border border-gray-300 text-gray-800'}`}>{l}</button>
        ))}
      </div>
      {tab === 'list' && <WarningList />}
      {tab === 'tools' && <Tools />}
      {tab === 'settings' && <WarningSettings />}
    </Page>
  );
};

export default FinanceWarnings;
