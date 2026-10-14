import { TourTarget } from '../../tutor/TourTarget'
import React, { useState } from 'react'
import { Text, TouchableOpacity, View } from 'react-native'
import DateField from '../../../components/DateField'
import { todayWAT } from '../../../utils/calendarGrid'
import { financeApi, FinAllocation, FinBudget } from '../financeApi'
import { formatKobo } from '../money'
import { Async, Banner, Btn, Card, ConfirmSheet, Empty, Err, Field, FinPage, MoneyInput, Muted, OptionPicker, PercentBar, Pill, Sheet, errText, monthLabel, nextMonth, plainDay, readAmount, recentMonths, thisMonth, useFin, useLoad, useLookups, useOnce, whenLabel } from '../ui'

// Budgets (per category or project: budget, spent, left) and the church's releases (allocations).

const BUDGET_CHIPS = ['The church released more', 'The church released less', 'Plans changed', 'Entered wrongly before']

const CreateBudget: React.FC<{ period: string; onClose: () => void; onDone: (m: string) => void }> = ({ period, onClose, onDone }) => {
  const lk = useLookups()
  const [scope, setScope] = useState<'category' | 'project'>('category')
  const [per, setPer] = useState(period)
  const [categoryId, setCategoryId] = useState('')
  const [projectId, setProjectId] = useState('')
  const [amount, setAmount] = useState('')
  const [error, setError] = useState<string | null>(null)
  const { busy, run } = useOnce()
  const save = () => run(async () => {
    setError(null)
    if (scope === 'category' && !categoryId) { setError('Choose the category this budget is for.'); return }
    if (scope === 'project' && !projectId) { setError('Choose the project this budget is for.'); return }
    let plain = ''
    try { plain = readAmount(amount).plain } catch (e) { setError(errText(e)); return }
    try {
      await financeApi.createBudget(scope === 'category' ? { scope, period: per, amount: plain, category_id: Number(categoryId) } : { scope, amount: plain, project_id: Number(projectId) })
      onDone('The budget was added.')
    } catch (e) { setError(errText(e)) }
  })
  const months = Array.from(new Set([nextMonth(), ...recentMonths(6)]))
  return (
    <Sheet title="Add a budget" onClose={busy ? () => undefined : onClose}>
      <OptionPicker label="Budget for" value={scope} onChange={(v) => setScope(v as 'category' | 'project')} options={[{ value: 'category', label: 'A kind of spending, for one month' }, { value: 'project', label: 'A project (all of it)' }]} />
      {scope === 'category' ? (
        <>
          <OptionPicker label="Month" value={per} onChange={setPer} options={months.map((m) => ({ value: m, label: monthLabel(m) }))} />
          <OptionPicker label="Kind of spending" value={categoryId} onChange={setCategoryId} placeholder="Choose a kind" options={lk.expenseCategories.map((c) => ({ value: String(c.id), label: c.name }))} />
        </>
      ) : (
        <OptionPicker label="Project" value={projectId} onChange={setProjectId} placeholder="Choose a project" options={lk.projects.map((p) => ({ value: String(p.id), label: p.name }))} />
      )}
      <MoneyInput label="Budget amount" value={amount} onChange={setAmount} />
      <Err text={error} />
      <Btn label="Add the budget" busy={busy} onPress={save} />
    </Sheet>
  )
}

const ChangeBudget: React.FC<{ b: FinBudget; onClose: () => void; onDone: (m: string) => void }> = ({ b, onClose, onDone }) => {
  const { s } = useFin()
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const { busy, run } = useOnce()
  const save = () => run(async () => {
    setError(null)
    let plain = ''
    try { plain = readAmount(amount).plain } catch (e) { setError(errText(e)); return }
    if (reason.trim().length < 3) { setError('Write why you are changing the budget (at least 3 letters).'); return }
    try { await financeApi.changeBudget(b.id, { amount: plain, reason: reason.trim() }); onDone('The budget was changed and the reason was kept.') } catch (e) { setError(errText(e)) }
  })
  return (
    <Sheet title={`Change: ${b.category_name || b.project_name}`} onClose={busy ? () => undefined : onClose}>
      <Muted text={`Now: ${b.amount}. Every change is kept in the history with its reason.`} />
      <MoneyInput label="New budget amount" value={amount} onChange={setAmount} />
      <View style={s.chipRow}>{BUDGET_CHIPS.map((c) => (
        <TouchableOpacity key={c} style={s.chip} onPress={() => setReason(c)} accessibilityRole="button" accessibilityLabel={c}><Text style={s.chipText}>{c}</Text></TouchableOpacity>
      ))}</View>
      <Field label="Why is it changing? (required)" value={reason} onChangeText={setReason} multiline maxLength={200} />
      <Err text={error} />
      <Btn label="Save the change" busy={busy} onPress={save} />
    </Sheet>
  )
}

const BudgetHistory: React.FC<{ b: FinBudget; onClose: () => void }> = ({ b, onClose }) => {
  const { s } = useFin()
  const h = useLoad(() => financeApi.budgetChanges(b.id), [b.id])
  return (
    <Sheet title={`Changes: ${b.category_name || b.project_name}`} onClose={onClose}>
      <Async state={h}>{(rows) => rows.length === 0 ? <Empty text="This budget has not been changed since it was made." /> : (
        <View style={{ gap: 8 }}>{rows.map((r) => (
          <View key={r.id} style={s.card}>
            <Text style={s.cardTitle}>{formatKobo(r.old_kobo)} to {formatKobo(r.new_kobo)}</Text>
            <Text style={s.line}>{r.reason}</Text>
            <Text style={s.meta}>{r.by_name} · {whenLabel(r.created_at)}</Text>
          </View>
        ))}</View>
      )}</Async>
    </Sheet>
  )
}

const BudgetsTab: React.FC = () => {
  const { s, theme } = useFin()
  const [period, setPeriod] = useState(thisMonth())
  const list = useLoad(() => financeApi.budgets(period), [period])
  const [modal, setModal] = useState<null | { k: 'create' } | { k: 'change'; b: FinBudget } | { k: 'history'; b: FinBudget }>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const done = (m: string) => { setModal(null); setNotice(m); list.reload() }
  const months = Array.from(new Set([nextMonth(), ...recentMonths(12)]))
  return (
    <View style={{ gap: 12 }}>
      {notice ? <Banner text={notice} onClose={() => setNotice(null)} /> : null}
      <OptionPicker label="Month" value={period} onChange={setPeriod} options={months.map((m) => ({ value: m, label: monthLabel(m) }))} />
      <Btn label="Add a budget" onPress={() => setModal({ k: 'create' })} />
      <Async state={list}>{(rows) => rows.length === 0 ? <Empty text={`No budgets for ${monthLabel(period)} yet. Add one to see how much is spent and how much is left.`} /> : (
        <TourTarget id="fin.budget_bars"><View style={{ gap: 10 }}>{rows.map((b) => (
          <View key={b.id} style={s.card}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
              <View style={{ flex: 1, gap: 6 }}><Text style={s.cardTitle}>{b.category_name || b.project_name}</Text><View style={s.chipRow}><Pill text={b.scope === 'project' ? 'Project' : monthLabel(b.period)} tone={b.scope === 'project' ? 'blue' : 'gray'} /></View></View>
              <Text style={s.cardTitle}>{b.percent}% used</Text>
            </View>
            <PercentBar percent={b.percent} />
            <View style={s.row}>
              <View style={{ flex: 1 }}><Text style={s.meta}>Budget</Text><Text style={s.cardTitle}>{b.amount}</Text></View>
              <View style={{ flex: 1 }}><Text style={s.meta}>Spent</Text><Text style={s.cardTitle}>{b.spent}</Text></View>
              <View style={{ flex: 1 }}><Text style={s.meta}>Left</Text><Text style={[s.cardTitle, b.left_kobo < 0 && { color: theme.colors.error }]}>{b.left}</Text></View>
            </View>
            {b.left_kobo < 0 ? <Text style={s.error}>This budget has been overspent.</Text> : null}
            <View style={s.row}>
              <Btn label="Change the budget" tone="plain" small flex onPress={() => setModal({ k: 'change', b })} />
              <Btn label="Change history" tone="plain" small flex onPress={() => setModal({ k: 'history', b })} />
            </View>
          </View>
        ))}</View></TourTarget>
      )}</Async>
      {modal?.k === 'create' && <CreateBudget period={period} onClose={() => setModal(null)} onDone={done} />}
      {modal?.k === 'change' && <ChangeBudget b={modal.b} onClose={() => setModal(null)} onDone={done} />}
      {modal?.k === 'history' && <BudgetHistory b={modal.b} onClose={() => setModal(null)} />}
    </View>
  )
}

// ---- Church releases (allocations)
const periodWord = (p: string): string => {
  if (/^\d{4}-\d{2}$/.test(p)) return monthLabel(p)
  const q = /^(\d{4})-Q([1-4])$/.exec(p)
  if (q) return `Quarter ${q[2]} of ${q[1]}`
  return /^\d{4}$/.test(p) ? `The year ${p}` : p
}

const CreateAllocation: React.FC<{ onClose: () => void; onDone: (m: string) => void }> = ({ onClose, onDone }) => {
  const lk = useLookups()
  const { s } = useFin()
  const year = Number(todayWAT().slice(0, 4))
  const [kind, setKind] = useState<'quarter' | 'month' | 'year'>('quarter')
  const [y, setY] = useState(String(year))
  const [q, setQ] = useState(String(Math.floor((Number(todayWAT().slice(5, 7)) - 1) / 3) + 1))
  const [m, setM] = useState(thisMonth())
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [received, setReceived] = useState(false)
  const [accountId, setAccountId] = useState('')
  const [date, setDate] = useState(todayWAT())
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<null | { kobo: number; plain: string }>(null)
  const period = kind === 'quarter' ? `${y}-Q${q}` : kind === 'month' ? m : y
  const review = () => {
    setError(null)
    if (received && !accountId) { setError('Choose the account the money was paid into.'); return }
    try { setConfirm(readAmount(amount)) } catch (e) { setError(errText(e)) }
  }
  const accountName = lk.accounts.find((a) => String(a.id) === accountId)?.name || ''
  return (
    <Sheet title="Record a church release" onClose={onClose}>
      <OptionPicker label="Which period is it for?" value={kind} onChange={(v) => setKind(v as 'quarter' | 'month' | 'year')} options={[{ value: 'quarter', label: 'A quarter' }, { value: 'month', label: 'A month' }, { value: 'year', label: 'The whole year' }]} />
      {kind === 'month' ? (
        <OptionPicker label="Month" value={m} onChange={setM} options={recentMonths(12).map((x) => ({ value: x, label: monthLabel(x) }))} />
      ) : (
        <>
          <OptionPicker label="Year" value={y} onChange={setY} options={[year + 1, year, year - 1, year - 2].map((v) => ({ value: String(v), label: String(v) }))} />
          {kind === 'quarter' ? <OptionPicker label="Quarter" value={q} onChange={setQ} options={[{ value: '1', label: '1 (Jan - Mar)' }, { value: '2', label: '2 (Apr - Jun)' }, { value: '3', label: '3 (Jul - Sep)' }, { value: '4', label: '4 (Oct - Dec)' }]} /> : null}
        </>
      )}
      <MoneyInput label="Amount the church released" value={amount} onChange={setAmount} />
      <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={255} multiline />
      <TouchableOpacity style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 }} onPress={() => setReceived(!received)} accessibilityRole="checkbox" accessibilityState={{ checked: received }} accessibilityLabel="The money has already arrived">
        <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: '#4A5CFF', backgroundColor: received ? '#4A5CFF' : 'transparent' }} />
        <Text style={s.line}>The money has already arrived</Text>
      </TouchableOpacity>
      {received ? (
        <Card>
          <Muted text="It will also be recorded as money in (Church allocation, from Koinonia Global) with a receipt number." />
          <OptionPicker label="Paid into which account?" value={accountId} onChange={setAccountId} placeholder="Choose an account" options={lk.accounts.map((a) => ({ value: String(a.id), label: a.name }))} />
          <Text style={s.label}>Date it arrived</Text>
          <DateField value={date} onChange={setDate} maxDate={todayWAT()} label="Date it arrived" />
        </Card>
      ) : null}
      <Err text={error} />
      <Btn label="Review" onPress={review} />
      {confirm && (
        <ConfirmSheet title="Save this release?"
          text={received ? `Record ${formatKobo(confirm.kobo)} from Koinonia Global for ${periodWord(period)} as received into ${accountName}?` : `Note that Koinonia Global has promised ${formatKobo(confirm.kobo)} for ${periodWord(period)}?`}
          confirm="Yes, save it" tone="success" onClose={() => setConfirm(null)}
          onConfirm={async () => {
            await financeApi.createAllocation({ period, amount: confirm.plain, note: note.trim() || undefined, received, account_id: received ? Number(accountId) : undefined, date: received ? date : undefined })
            onDone('The church release was saved.')
          }} />
      )}
    </Sheet>
  )
}

const MarkReceived: React.FC<{ a: FinAllocation; onClose: () => void; onDone: (m: string) => void }> = ({ a, onClose, onDone }) => {
  const lk = useLookups()
  const { s } = useFin()
  const [accountId, setAccountId] = useState('')
  const [date, setDate] = useState(todayWAT())
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const accountName = lk.accounts.find((x) => String(x.id) === accountId)?.name || ''
  return (
    <Sheet title="The money arrived" onClose={onClose}>
      <Muted text={`${periodWord(a.period)}: ${a.amount}. It will be recorded as money in with a receipt number.`} />
      <OptionPicker label="Paid into which account?" value={accountId} onChange={setAccountId} placeholder="Choose an account" options={lk.accounts.map((x) => ({ value: String(x.id), label: x.name }))} />
      <Text style={s.label}>Date it arrived</Text>
      <DateField value={date} onChange={setDate} maxDate={todayWAT()} label="Date it arrived" />
      <Err text={error} />
      <Btn label="Review" tone="success" onPress={() => { if (!accountId) setError('Choose the account the money was paid into.'); else { setError(null); setConfirm(true) } }} />
      {confirm && (
        <ConfirmSheet title="Record this money?" text={`Record ${a.amount} from Koinonia Global as received into ${accountName}?`} confirm="Yes, record it" tone="success" onClose={() => setConfirm(false)}
          onConfirm={async () => { await financeApi.allocationReceived(a.id, { account_id: Number(accountId), date }); onDone('Recorded as money in.') }} />
      )}
    </Sheet>
  )
}

const AllocationsTab: React.FC = () => {
  const { s } = useFin()
  const thisYear = Number(todayWAT().slice(0, 4))
  const [year, setYear] = useState(thisYear)
  const sum = useLoad(() => financeApi.allocationSummary(year), [year])
  const [modal, setModal] = useState<null | { k: 'create' } | { k: 'received'; a: FinAllocation }>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const done = (m: string) => { setModal(null); setNotice(m); sum.reload() }
  return (
    <View style={{ gap: 12 }}>
      {notice ? <Banner text={notice} onClose={() => setNotice(null)} /> : null}
      <OptionPicker label="Year" value={String(year)} onChange={(v) => setYear(Number(v))} options={[thisYear + 1, thisYear, thisYear - 1, thisYear - 2].map((v) => ({ value: String(v), label: String(v) }))} />
      <Btn label="Record a church release" onPress={() => setModal({ k: 'create' })} />
      <Async state={sum}>{(d) => (
        <View style={{ gap: 10 }}>
          <View style={s.row}>
            {([['Promised', d.promised_kobo], ['Received', d.received_kobo], ['Used', d.used_kobo]] as const).map(([l, k]) => (
              <View key={l} style={[s.card, { flex: 1, alignItems: 'center', padding: 10 }]}><Text style={s.meta}>{l}</Text><Text style={[s.cardTitle, { textAlign: 'center' }]} adjustsFontSizeToFit numberOfLines={2}>{formatKobo(k)}</Text></View>
            ))}
          </View>
          <Muted text={d.received_kobo > 0 ? `You have used ${d.used_percent_of_received}% of the money received in ${d.year}.` : `Nothing has been received from the church for ${d.year} yet.`} />
          {d.allocations.length === 0 ? <Empty text={`No church releases have been recorded for ${d.year}.`} /> : d.allocations.map((a) => (
            <View key={a.id} style={s.card}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <View style={{ flex: 1, gap: 6 }}><Text style={s.cardTitle}>{periodWord(a.period)}</Text><View style={s.chipRow}><Pill text={a.received ? `Received ${plainDay(a.received_on)}` : 'Not received yet'} tone={a.received ? 'green' : 'amber'} /></View></View>
                <Text style={s.cardTitle}>{a.amount}</Text>
              </View>
              <Text style={s.line}>Used in this period: {a.used}</Text>
              {a.note ? <Text style={s.line}>{a.note}</Text> : null}
              {!a.received ? <Btn label="The money arrived" tone="success" small onPress={() => setModal({ k: 'received', a })} /> : null}
            </View>
          ))}
        </View>
      )}</Async>
      {modal?.k === 'create' && <CreateAllocation onClose={() => setModal(null)} onDone={done} />}
      {modal?.k === 'received' && <MarkReceived a={modal.a} onClose={() => setModal(null)} onDone={done} />}
    </View>
  )
}

const BudgetsScreen = () => {
  const [tab, setTab] = useState<'budgets' | 'church'>('budgets')
  const { s } = useFin()
  return (
    <FinPage title="Budgets" subtitle="Planned, spent, left" icon="pie-chart">
      <View style={s.row}>
        <Btn label="Budgets" tone={tab === 'budgets' ? 'primary' : 'plain'} flex onPress={() => setTab('budgets')} />
        <TourTarget id="fin.church_releases_tab" style={{ flex: 1 }}><Btn label="Church releases" tone={tab === 'church' ? 'primary' : 'plain'} flex onPress={() => setTab('church')} /></TourTarget>
      </View>
      {tab === 'budgets' ? <BudgetsTab /> : <AllocationsTab />}
    </FinPage>
  )
}

export default BudgetsScreen
