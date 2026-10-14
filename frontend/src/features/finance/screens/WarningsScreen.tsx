import { TourTarget } from '../../tutor/TourTarget'
import React, { useState } from 'react'
import { Text, View } from 'react-native'
import { financeApi, FinCanAfford, FinForecast, FinSeverity, FinWarning, FinWarningSetting } from '../financeApi'
import { CheckRow } from '../advanceParts'
import { formatKobo, koboToPlain, parseNairaToKobo } from '../money'
import { Async, Banner, Btn, Card, Empty, Err, errText, Field, FinPage, Muted, MoneyInput, OptionPicker, Pill, ReasonSheet, readAmount, useFin, useLoad, useLookups, useOnce, whenLabel } from '../ui'

// The Steward's private warnings: things the books suggest looking at, each with the plain reason and the exact numbers.
// Only the Finance holders can see this screen. The checks are rule-based and never block anything.

const SEVERITY: Record<FinSeverity, { word: string; tone: 'red' | 'amber' | 'blue' }> = {
  serious: { word: 'Serious', tone: 'red' }, warning: { word: 'Look at this', tone: 'amber' }, info: { word: 'For your information', tone: 'blue' },
}
const UNDERSTOOD_CHIPS = ['The church approved this', 'This was planned', 'I checked and it is fine']

const WarningCard: React.FC<{ w: FinWarning; onUnderstood: () => void }> = ({ w, onUnderstood }) => {
  const { s } = useFin()
  const [dlg, setDlg] = useState(false)
  const sev = SEVERITY[w.severity] || SEVERITY.info
  return (
    <View style={[s.card, w.severity === 'serious' && { borderColor: '#DC2626' }, w.severity === 'warning' && { borderColor: '#F59E0B' }]}>
      <View style={s.chipRow}>
        <Pill text={sev.word} tone={sev.tone} />
        {w.status === 'understood' ? <Pill text="Understood" /> : null}
        {w.status === 'resolved' ? <Pill text="Cleared" tone="green" /> : null}
      </View>
      <Text style={s.meta}>{w.check_label}</Text>
      <Text style={s.cardTitle}>{w.title}</Text>
      <Text style={s.line}>{w.why}</Text>
      {w.understood_note ? <Text style={s.line}>Your note: {w.understood_note}</Text> : null}
      {w.last_seen ? <Text style={s.meta}>Last checked {whenLabel(w.last_seen)}</Text> : null}
      {w.status === 'open' ? <TourTarget id="fin.warning_understood"><Btn label="Understood" tone="plain" small onPress={() => setDlg(true)} /></TourTarget> : null}
      {dlg ? (
        <ReasonSheet title="Mark as understood" label="Why is this fine?" confirm="Mark as understood" tone="primary"
          sentence="Write a short note. The warning stays on record, and comes back only if it gets more serious."
          chips={UNDERSTOOD_CHIPS} onClose={() => setDlg(false)}
          onSubmit={async (t) => { await financeApi.understood(w.id, t); onUnderstood() }} />
      ) : null}
    </View>
  )
}

const STATUSES: { value: string; label: string }[] = [
  { value: 'open', label: 'Open' }, { value: 'understood', label: 'Understood' }, { value: 'resolved', label: 'Cleared' }, { value: 'all', label: 'All' },
]

const WarningList: React.FC = () => {
  const { s } = useFin()
  const [status, setStatus] = useState('open')
  const list = useLoad(() => financeApi.warnings(status as 'open'), [status])
  const summary = useLoad(() => financeApi.summary(), [])
  const [msg, setMsg] = useState<{ text: string; tone: 'good' | 'warn' } | null>(null)
  const { busy, run } = useOnce()
  const runNow = () => run(async () => {
    setMsg(null)
    try {
      const r = await financeApi.runChecks()
      setMsg({ text: `The checks ran. ${r.open} thing${r.open === 1 ? ' is' : 's are'} open (${r.created} new, ${r.resolved} cleared).`, tone: 'good' })
      list.reload(); summary.reload()
    } catch (e) { setMsg({ text: errText(e), tone: 'warn' }) }
  })
  return (
    <View style={{ gap: 12 }}>
      <Async state={summary}>{(sm) => (
        <Card tone={sm.things_to_look_at > 0 ? 'amber' : 'green'}>
          <Text style={s.cardTitle}>{sm.morning_line}</Text>
          <View style={s.chipRow}>
            <Pill text={`${sm.warnings.serious} serious`} tone="red" />
            <Pill text={`${sm.warnings.warning} to look at`} tone="amber" />
            <Pill text={`${sm.warnings.info} for information`} tone="blue" />
            {sm.advance_reports_waiting > 0 ? <Pill text={`${sm.advance_reports_waiting} advance report${sm.advance_reports_waiting === 1 ? '' : 's'} waiting`} tone="amber" /> : null}
          </View>
        </Card>
      )}</Async>
      <OptionPicker label="Show" value={status} onChange={setStatus} options={STATUSES} />
      <Btn label="Run the checks now" busy={busy} onPress={runNow} />
      {msg ? <Banner tone={msg.tone} text={msg.text} onClose={() => setMsg(null)} /> : null}
      <Async state={list}>{(rows) => rows.length === 0 ? <Empty text={status === 'open' ? 'Nothing to look at right now. The checks run by themselves every half hour.' : 'Nothing here.'} /> : (
        <TourTarget id="fin.warnings_list"><View style={{ gap: 10 }}>{rows.map((w) => <WarningCard key={w.id} w={w} onUnderstood={() => { list.reload(); summary.reload() }} />)}</View></TourTarget>
      )}</Async>
    </View>
  )
}

// ---------------------------------------------------------------- tools
const Tools: React.FC = () => {
  const lk = useLookups()
  const { s } = useFin()
  const [amount, setAmount] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [accountId, setAccountId] = useState('')
  const [projectId, setProjectId] = useState('')
  const [result, setResult] = useState<FinCanAfford | null>(null)
  const [error, setError] = useState<string | null>(null)
  const a = useOnce()
  const ask = () => a.run(async () => {
    setError(null); setResult(null)
    if (!categoryId) { setError('Choose what it would be for.'); return }
    if (!accountId) { setError('Choose the account it would be paid from.'); return }
    try {
      const amt = readAmount(amount)
      setResult(await financeApi.canAfford({ amount: amt.plain, category_id: Number(categoryId), account_id: Number(accountId), project_id: projectId ? Number(projectId) : undefined }))
    } catch (e) { setError(errText(e)) }
  })
  const [fcCat, setFcCat] = useState('')
  const [fc, setFc] = useState<FinForecast | null>(null)
  const [fcError, setFcError] = useState<string | null>(null)
  const f = useOnce()
  const forecast = () => f.run(async () => {
    setFcError(null); setFc(null)
    if (!fcCat) { setFcError('Choose a kind of cost.'); return }
    try { setFc(await financeApi.forecast(Number(fcCat))) } catch (e) { setFcError(errText(e)) }
  })
  return (
    <View style={{ gap: 12 }}>
      <Card title="Can we afford this?">
        <Muted text="Type a payment you are thinking about. This only gives advice. It does not record anything and it does not block anything." />
        <MoneyInput label="Amount" value={amount} onChange={setAmount} />
        <OptionPicker label="What for?" value={categoryId} onChange={setCategoryId} placeholder="Choose a kind" options={lk.expenseCategories.map((c) => ({ value: String(c.id), label: c.name }))} />
        <OptionPicker label="Paid from which account?" value={accountId} onChange={setAccountId} placeholder="Choose an account" options={lk.accounts.map((x) => ({ value: String(x.id), label: x.name }))} />
        <OptionPicker label="Project (optional)" value={projectId} onChange={setProjectId} placeholder="No project" options={[{ value: '', label: 'No project' }, ...lk.projects.map((p) => ({ value: String(p.id), label: p.name }))]} />
        <Err text={error} />
        <Btn label="Check" busy={a.busy} onPress={ask} />
        {result ? (
          <View style={[s.card, { borderColor: result.ok ? '#10B981' : '#F59E0B' }]}>
            <Text style={s.cardTitle}>{result.ok ? 'Yes, this looks fine.' : 'Careful: this looks like a problem.'}</Text>
            {result.notes.map((n, i) => <Text key={i} style={s.line}>- {n}</Text>)}
          </View>
        ) : null}
      </Card>
      <Card title="Will a budget last the month?">
        <OptionPicker label="Kind of cost" value={fcCat} onChange={setFcCat} placeholder="Choose a kind" options={lk.expenseCategories.map((c) => ({ value: String(c.id), label: c.name }))} />
        <Err text={fcError} />
        <Btn label="Show the forecast" busy={f.busy} onPress={forecast} />
        {fc ? (
          <View style={[s.card, { borderColor: fc.has_budget && fc.on_track === false ? '#F59E0B' : undefined }]}>
            {fc.sentence ? <Text style={[s.line, { fontWeight: '700' }]}>{fc.sentence}</Text> : null}
            {fc.has_budget ? (
              <>
                <Text style={s.line}>Budget {fc.budget}  ·  spent {fc.spent}  ·  left {fc.left}</Text>
                <Text style={s.line}>{fc.days_passed} of {fc.days_total} days passed. At this pace the month ends at {fc.projected}.</Text>
                {fc.runs_out_on ? <Text style={[s.line, { fontWeight: '700' }]}>It runs out around {fc.runs_out_on}{fc.days_early ? `, ${fc.days_early} days before the month ends` : ''}.</Text> : null}
              </>
            ) : <Text style={s.line}>There is no budget for {fc.category_name || 'this kind'} yet, so only the pace is shown.</Text>}
          </View>
        ) : null}
      </Card>
    </View>
  )
}

// ---------------------------------------------------------------- settings
const SettingCard: React.FC<{ st: FinWarningSetting; onSaved: () => void }> = ({ st, onSaved }) => {
  const { s } = useFin()
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(st.params.map((p) => [p.name, p.value_text ?? String(p.value)])))
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const { busy, run } = useOnce()
  const toggle = (enabled: boolean) => run(async () => {
    setError(null); setSaved(false)
    try { await financeApi.saveWarningSetting(st.check_key, { enabled }); onSaved() } catch (e) { setError(errText(e)) }
  })
  const saveLimits = () => run(async () => {
    setError(null); setSaved(false)
    const params: Record<string, string | number> = {}
    for (const p of st.params) {
      const t = (vals[p.name] ?? '').trim()
      if (p.unit === 'naira') {
        const m = parseNairaToKobo(t, { allowZero: true })
        if (!m.ok) { setError(`${p.label}: ${m.message}`); return }
        if (m.kobo < p.min || m.kobo > p.max) { setError(`${p.label} must be between ${formatKobo(p.min)} and ${formatKobo(p.max)}.`); return }
        params[p.name] = koboToPlain(m.kobo)
        continue
      }
      if (!/^\d+$/.test(t)) { setError(`${p.label}: write a whole number.`); return }
      const n = Number(t)
      if (n < p.min || n > p.max) { setError(`${p.label} must be between ${p.min} and ${p.max}.`); return }
      params[p.name] = n
    }
    try { await financeApi.saveWarningSetting(st.check_key, { params }); setSaved(true); onSaved() } catch (e) { setError(errText(e)) }
  })
  return (
    <View style={s.card}>
      <CheckRow checked={st.enabled} onChange={(v) => { if (!busy) toggle(v) }} label={st.label} detail={st.description} />
      {st.params.map((p) => (p.unit === 'naira' ? (
        <MoneyInput key={p.name} label={p.label} value={vals[p.name] ?? ''} onChange={(v) => { setVals({ ...vals, [p.name]: v }); setSaved(false) }} allowZero
          hint={`${p.help ? `${p.help} ` : ''}Between ${formatKobo(p.min)} and ${formatKobo(p.max)}. Usual: ${formatKobo(p.default)}.`} />
      ) : (
        <Field key={p.name} label={p.label} value={vals[p.name] ?? ''} onChangeText={(v) => { setVals({ ...vals, [p.name]: v }); setSaved(false) }} keyboardType="number-pad"
          hint={`${p.help ? `${p.help} ` : ''}Between ${p.min} and ${p.max}${p.unit === 'percent' ? ' percent' : p.unit === 'days' ? ' days' : ''}. Usual: ${p.default}.`} />
      )))}
      <Err text={error} />
      {saved ? <Banner text="Saved. The checks ran again with the new limits." /> : null}
      {st.params.length > 0 ? <Btn label="Save these limits" tone="plain" small busy={busy} onPress={saveLimits} /> : null}
    </View>
  )
}

const WarningSettings: React.FC = () => {
  const list = useLoad(() => financeApi.warningSettings(), [])
  return (
    <View style={{ gap: 12 }}>
      <Muted text="Switch each check on or off and change when it speaks up. Nothing is deleted when you switch a check off: its open warnings simply clear." />
      <Async state={list}>{(rows) => <View style={{ gap: 10 }}>{rows.map((st) => <SettingCard key={st.check_key} st={st} onSaved={list.reload} />)}</View>}</Async>
    </View>
  )
}

const TABS: [string, string][] = [['list', 'Warnings'], ['tools', 'Can we afford this?'], ['settings', 'Settings']]

const WarningsScreen = () => {
  const { s } = useFin()
  const [tab, setTab] = useState('list')
  return (
    <FinPage title="Warnings" subtitle="Private to Finance" icon="shield-checkmark">
      <View style={s.chipRow}>
        {TABS.map(([k, l]) => { const b = <Btn key={k} label={l} tone={tab === k ? 'primary' : 'plain'} small onPress={() => setTab(k)} />; return k === 'tools' ? <TourTarget key={k} id="fin.afford_tool">{b}</TourTarget> : b })}
      </View>
      {tab === 'list' && <WarningList />}
      {tab === 'tools' && <Tools />}
      {tab === 'settings' && <WarningSettings />}
    </FinPage>
  )
}

export default WarningsScreen
