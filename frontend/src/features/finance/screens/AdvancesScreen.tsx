import { TourTarget } from '../../tutor/TourTarget'
import React, { useCallback, useState } from 'react'
import { Text, TouchableOpacity, View } from 'react-native'
import { useFocusEffect, useLocalSearchParams } from 'expo-router'
import DateField from '../../../components/DateField'
import { todayWAT, addDays } from '../../../utils/calendarGrid'
import { financeApi, FinAdvance, FinRetirement } from '../financeApi'
import { formatKobo } from '../money'
import { DocumentButton } from '../documents'
import { AdvanceStatusPill, AdvanceTimeline, CheckRow, Person, PersonPicker, ReportSheet, RetirementCard } from '../advanceParts'
import { Async, Banner, Btn, Card, ConfirmSheet, Empty, Err, errText, Field, FinPage, Group, MoneyInput, Muted, OptionPicker, Pill, ReasonSheet, Sheet, plainDay, readAmount, useFin, useLoad, useLookups, useOnce } from '../ui'

// Advances: cash given to a person to spend for the work, and the report they send back. Steward only.
// Nothing is deleted: cancelling an advance adds a reversal line with the reason.

// ---------------------------------------------------------------- give an advance
const GiveForm: React.FC<{ onDone: (a: FinAdvance) => void; onClose: () => void }> = ({ onDone, onClose }) => {
  const lk = useLookups()
  const { s } = useFin()
  const [person, setPerson] = useState<Person | null>(null)
  const [amount, setAmount] = useState('')
  const [accountId, setAccountId] = useState('')
  const [purpose, setPurpose] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [projectId, setProjectId] = useState('')
  const [due, setDue] = useState(addDays(todayWAT(), 7) || todayWAT())
  const [inPerson, setInPerson] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<null | { kobo: number; plain: string }>(null)
  const account = lk.accounts.find((a) => String(a.id) === accountId)

  const review = () => {
    setError(null)
    if (!person) { setError('Choose the person the advance is for.'); return }
    if (!accountId) { setError('Choose the account the cash comes out of.'); return }
    if (purpose.trim().length < 3) { setError('Say what the advance is for (at least 3 letters).'); return }
    if (!categoryId) { setError('Choose what kind of cost it is.'); return }
    if (!due) { setError('Give the date the advance must be accounted for.'); return }
    try { setConfirm(readAmount(amount)) } catch (e) { setError(errText(e, 'Check the amount.')) }
  }

  const send = async () => {
    if (!confirm || !person) return
    const saved = await financeApi.giveAdvance({
      person_id: person.id, amount: confirm.plain, account_id: Number(accountId), purpose: purpose.trim(), category_id: Number(categoryId),
      project_id: projectId ? Number(projectId) : undefined, due_on: due, collected_in_person: inPerson || undefined, note: note.trim() || undefined,
    })
    setConfirm(null)
    onDone(saved)
  }

  return (
    <Sheet title="Give an advance" onClose={onClose}>
      {lk.loading && !lk.accounts.length ? <Muted text="Loading..." /> : lk.error ? <Err text={lk.error} /> : lk.accounts.length === 0 ? (
        <Banner tone="warn" text="There is no account to give from yet. Add one in Accounts first." />
      ) : (
        <>
          <PersonPicker value={person} onChange={setPerson} />
          <MoneyInput label="Amount" value={amount} onChange={setAmount} />
          <OptionPicker label="Give it from which account?" value={accountId} onChange={setAccountId} placeholder="Choose an account" options={lk.accounts.map((a) => ({ value: String(a.id), label: `${a.name} (${a.balance})` }))} />
          <Field label="What is it for?" value={purpose} onChangeText={setPurpose} maxLength={200} placeholder="e.g. fuel for the outreach" />
          <OptionPicker label="What kind of cost?" value={categoryId} onChange={setCategoryId} placeholder="Choose a kind" options={lk.expenseCategories.map((c) => ({ value: String(c.id), label: c.name }))} />
          <OptionPicker label="Project (optional)" value={projectId} onChange={setProjectId} placeholder="No project" options={[{ value: '', label: 'No project' }, ...lk.projects.map((p) => ({ value: String(p.id), label: p.name }))]} />
          <Text style={s.label}>The person must report on it by</Text>
          <DateField value={due} onChange={setDue} minDate={todayWAT()} label="Report due date" />
          <Muted text="Pick the date from the calendar. They get reminders from this day." />
          <CheckRow checked={inPerson} onChange={setInPerson} label="I handed the cash over in person, just now."
            detail="The advance then counts as received straight away and the person is not asked to confirm in the app. Leave this empty to send them a request to confirm with their fingerprint or phone PIN." />
          <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={255} multiline />
          <Err text={error} />
          <Btn label="Review and give" onPress={review} />
        </>
      )}
      {confirm && person && (
        <ConfirmSheet title="Give this advance?"
          text={`Give ${person.name} ${formatKobo(confirm.kobo)} from ${account?.name || 'the account'} as an advance for ${purpose.trim()}?`}
          detail={inPerson ? 'It will count as received at once.' : 'They will be told to open the app and confirm they received it. The amount is never written in the notice.'}
          confirm="Yes, give it" onClose={() => setConfirm(null)} onConfirm={send} />
      )}
    </Sheet>
  )
}

// ---------------------------------------------------------------- the list
const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: 'active', label: 'Not settled yet' }, { value: 'all', label: 'All' }, { value: 'waiting_confirm', label: 'Waiting for them to confirm' }, { value: 'open', label: 'Open' },
  { value: 'retirement_pending', label: 'Report waiting for me' }, { value: 'retired', label: 'Settled' }, { value: 'cancelled', label: 'Cancelled' },
]

const AdvanceList: React.FC<{ onOpen: (id: number) => void; startNew: boolean }> = ({ onOpen, startNew }) => {
  const { s, theme } = useFin()
  const [status, setStatus] = useState('active')
  const [person, setPerson] = useState('')
  const [overdue, setOverdue] = useState(false)
  const [showForm, setShowForm] = useState(startNew)
  const [given, setGiven] = useState<FinAdvance | null>(null)
  const holdings = useLoad(() => financeApi.holdings(), [])
  const list = useLoad(() => financeApi.advances({ status: status === 'all' ? undefined : status, person: person ? Number(person) : undefined, overdue }), [status, person, overdue])
  const refresh = () => { holdings.reload(); list.reload() }

  return (
    <FinPage title="Advances" subtitle="Cash given for the work" icon="cash" refreshing={list.loading && !!list.data} onRefresh={refresh}>
      <TourTarget id="fin.give_advance_button"><Btn label="Give an advance" onPress={() => { setGiven(null); setShowForm(true) }} /></TourTarget>
      {given && (
        <Card tone="green">
          <Banner text={given.status === 'open' ? `Done. ${given.person_name} holds ${given.amount} for ${given.purpose}.` : `Done. ${given.person_name} has been asked to confirm they received ${given.amount}.`} />
          <Btn label="See the advance" tone="plain" small onPress={() => onOpen(given.id)} />
          <Btn label="Close" tone="plain" small onPress={() => setGiven(null)} />
        </Card>
      )}

      <Async state={holdings}>{(rows) => rows.length === 0 ? null : (
        <>
          <Group text="Who is holding money" />
          {rows.map((h) => (
            <TouchableOpacity key={h.person_id} style={s.card} onPress={() => { setPerson(String(h.person_id)); setStatus('active') }} accessibilityRole="button" accessibilityLabel={`${h.person_name} holds ${h.holding}`}>
              <Text style={s.cardTitle}>{h.person_name}</Text>
              <Text style={{ fontSize: 20, fontWeight: '800', color: theme.colors.text }}>{h.holding}</Text>
              <View style={s.chipRow}>
                <Pill text={`${h.count} advance${h.count === 1 ? '' : 's'}`} />
                {h.overdue_count > 0 ? <Pill text={`${h.overdue_count} overdue`} tone="red" /> : null}
                {h.retirements_waiting > 0 ? <Pill text={`${h.retirements_waiting} report${h.retirements_waiting === 1 ? '' : 's'} waiting`} tone="amber" /> : null}
              </View>
            </TouchableOpacity>
          ))}
        </>
      )}</Async>

      <Group text="Show" />
      <OptionPicker label="Which advances?" value={status} onChange={setStatus} options={STATUS_FILTERS} />
      <OptionPicker label="Person" value={person} onChange={setPerson} placeholder="Everyone" options={[{ value: '', label: 'Everyone' }, ...(holdings.data ?? []).map((h) => ({ value: String(h.person_id), label: h.person_name }))]} />
      <CheckRow checked={overdue} onChange={setOverdue} label="Only the overdue ones" />

      <Async state={list}>{(rows) => rows.length === 0 ? <Empty text='No advances match. Press "Give an advance" when you give cash to someone for the work.' /> : (
        <TourTarget id="fin.advances_list"><View style={{ gap: 10 }}>
          {rows.map((a) => (
            <TouchableOpacity key={a.id} style={s.card} onPress={() => onOpen(a.id)} accessibilityRole="button" accessibilityLabel={`${a.person_name}, ${a.amount}, ${a.purpose}`}>
              <View style={s.row}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={s.cardTitle}>{a.person_name}</Text>
                  <Text style={s.line}>{a.purpose}</Text>
                  <View style={s.chipRow}>
                    <AdvanceStatusPill status={a.status} />
                    {a.overdue ? <Pill text={a.days_overdue ? `${a.days_overdue} day${a.days_overdue === 1 ? '' : 's'} late` : 'Overdue'} tone="red" /> : null}
                  </View>
                  <Text style={s.meta}>Given {plainDay(a.given_on)}  ·  Due {plainDay(a.due_on)}</Text>
                </View>
                <Text style={s.amount}>{a.amount}</Text>
              </View>
            </TouchableOpacity>
          ))}
        </View></TourTarget>
      )}</Async>
      {showForm && <GiveForm onClose={() => setShowForm(false)} onDone={(a) => { setShowForm(false); setGiven(a); refresh() }} />}
    </FinPage>
  )
}

// ---------------------------------------------------------------- accept the report
const SHORTFALL_REASONS = ['Spent, but no receipt', 'Small change not returned', 'Agreed with the person']

const AcceptSheet: React.FC<{ a: FinAdvance; r: FinRetirement; onClose: () => void; onDone: () => void }> = ({ a, r, onClose, onDone }) => {
  const lk = useLookups()
  const { s } = useFin()
  const [accountId, setAccountId] = useState(String(r.returned_account_id || a.account_id))
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const { busy, run } = useOnce()
  const short = r.diff_kobo > 0
  const over = r.diff_kobo < 0
  const accName = lk.accounts.find((x) => String(x.id) === accountId)?.name || r.returned_account_name || a.account_name || 'the account'

  const accept = () => run(async () => {
    setError(null)
    if (short && reason.trim().length < 3) { setError('Write a reason of at least 3 letters to accept a report that does not add up.'); return }
    try {
      await financeApi.acceptReport(a.id, { reason: short ? reason.trim() : undefined, returned_account_id: r.returned_kobo > 0 ? Number(accountId) : undefined })
      onDone()
    } catch (e) { setError(errText(e)) }
  })

  return (
    <Sheet title="Accept the report" onClose={busy ? () => undefined : onClose}>
      <Text style={[s.line, { fontSize: 16, fontWeight: '700' }]}>{a.person_name} spent {r.spent} and handed back {r.returned} of the {a.amount} advance.</Text>
      {over ? (
        <Banner tone="bad" text={`This report adds up to ${formatKobo(-r.diff_kobo)} more than was given, so it cannot be accepted. Send it back to the person with a note.`} />
      ) : (
        <>
          {r.returned_kobo > 0 ? (
            <OptionPicker label="Where did the returned cash go?" value={accountId} onChange={setAccountId} options={lk.accounts.map((x) => ({ value: String(x.id), label: x.name }))} />
          ) : null}
          {short ? (
            <>
              <Banner tone="warn" text={`${formatKobo(r.diff_kobo)} is not accounted for. Give the reason you are accepting it anyway.`} />
              <View style={s.chipRow}>
                {SHORTFALL_REASONS.map((c) => (
                  <TouchableOpacity key={c} style={s.chip} onPress={() => setReason(c)} accessibilityRole="button" accessibilityLabel={c}><Text style={s.chipText}>{c}</Text></TouchableOpacity>
                ))}
              </View>
              <Field label="Your reason" value={reason} onChangeText={setReason} multiline maxLength={200} hint={`${reason.trim().length}/200`} />
            </>
          ) : null}
          <View style={s.card}>
            <Text style={s.cardTitle}>If you accept, this is what will be written:</Text>
            <Text style={s.line}>- {r.lines.length} payment line{r.lines.length === 1 ? '' : 's'} totalling {r.spent} (spending, by kind).</Text>
            {r.returned_kobo > 0 ? <Text style={s.line}>- {r.returned} put back into {accName}.</Text> : null}
            {short ? <Text style={s.line}>{`- ${formatKobo(r.diff_kobo)} booked as spending called "Unaccounted", with your reason.`}</Text> : null}
            <Text style={s.meta}>Nothing is deleted; the advance becomes settled.</Text>
          </View>
        </>
      )}
      <Err text={error} />
      {!over ? <Btn label="Accept the report" tone="success" busy={busy} onPress={accept} /> : null}
      <Btn label="Not now" tone="plain" disabled={busy} onPress={onClose} />
    </Sheet>
  )
}

// ---------------------------------------------------------------- one advance
const AdvanceDetail: React.FC<{ id: number; back: () => void }> = ({ id, back }) => {
  const { s } = useFin()
  const state = useLoad(() => financeApi.advance(id), [id])
  const lk = useLookups()
  const [dlg, setDlg] = useState<'' | 'report' | 'accept' | 'sendback' | 'cancel'>('')
  const [notice, setNotice] = useState<string | null>(null)

  return (
    <FinPage title="Advance" subtitle="What was given and the report" icon="cash" refreshing={state.loading && !!state.data} onRefresh={state.reload}>
      <Btn label="All advances" tone="plain" small onPress={back} />
      {notice ? <Banner text={notice} onClose={() => setNotice(null)} /> : null}
      <Async state={state}>{(a) => {
        const waiting = (a.retirements || []).find((r) => r.status === 'pending')
        const done = (msg: string) => { setDlg(''); setNotice(msg); state.reload() }
        return (
          <>
            <Card title={`${a.person_name} - ${a.amount}`}>
              <View style={s.chipRow}><AdvanceStatusPill status={a.status} />{a.overdue ? <Pill text="Overdue" tone="red" /> : null}</View>
              <Text style={[s.line, { fontWeight: '700' }]}>{a.purpose}</Text>
              <Text style={s.meta}>From {a.account_name || 'the account'}{a.category_name ? ` · ${a.category_name}` : ''}{a.project_name ? ` · ${a.project_name}` : ''}</Text>
              <Text style={s.meta}>Given {plainDay(a.given_on)}  ·  Report due {plainDay(a.due_on)}</Text>
              {a.overdue ? <Banner tone="warn" text={`This is ${a.days_overdue ? `${a.days_overdue} day${a.days_overdue === 1 ? '' : 's'} ` : ''}late. The person has not reported yet.`} /> : null}
              {a.note ? <Text style={s.line}>Note: {a.note}</Text> : null}
              {a.send_back_note && a.status === 'open' ? <Banner tone="warn" text={`You sent the last report back with: ${a.send_back_note}`} /> : null}
              <AdvanceTimeline a={a} />
              <DocumentButton kind="advance" id={a.id} label="Advance slip" primary />
              {a.status === 'open' ? <Btn label="Record their report for them" onPress={() => setDlg('report')} /> : null}
              {a.status === 'open' ? <Muted text="This is for a person without the app: you write down what they tell you and add their receipt photos." /> : null}
              {a.status === 'retirement_pending' ? <TourTarget id="fin.accept_report"><Btn label="Accept the report" tone="success" onPress={() => setDlg('accept')} /></TourTarget> : null}
              {a.status === 'retirement_pending' ? <Btn label="Send back with a note" tone="plain" onPress={() => setDlg('sendback')} /> : null}
              {a.status === 'waiting_confirm' || a.status === 'open' ? <Btn label="Cancel this advance" tone="danger" onPress={() => setDlg('cancel')} /> : null}
            </Card>

            {(a.retirements || []).length === 0
              ? (a.status === 'open' || a.status === 'waiting_confirm' ? <Empty text="No report yet." /> : null)
              : (a.retirements || []).map((r) => <RetirementCard key={r.id} r={r} />)}

            {dlg === 'report' && (
              <ReportSheet title="Record their report" categories={lk.expenseCategories} advanceKobo={a.amount_kobo} accounts={lk.accounts} defaultAccountId={a.account_id}
                confirmTitle="Send this report?" submitLabel="Review the report"
                confirmSentence={(spent, back2) => `Record that ${a.person_name} spent ${spent} and handed back ${back2} of the ${a.amount} advance?`}
                onSubmit={async (b) => { await financeApi.retireForPerson(a.id, b); setNotice('The report is recorded. Now check it and accept it, or send it back.'); state.reload() }}
                onClose={() => setDlg('')} />
            )}
            {dlg === 'accept' && waiting ? <AcceptSheet a={a} r={waiting} onClose={() => setDlg('')} onDone={() => done('The report is accepted and the advance is settled.')} /> : null}
            {dlg === 'sendback' && (
              <ReasonSheet title="Send the report back" label="What should they check?" confirm="Send it back" tone="primary"
                sentence={`${a.person_name} will be told that Finance has a question about the report. Your note is kept with the report.`}
                chips={['Please check the total', 'A receipt photo is missing', 'The amounts do not add up']}
                onClose={() => setDlg('')} onSubmit={async (t) => { await financeApi.sendBack(a.id, t); done('The report was sent back.') }} />
            )}
            {dlg === 'cancel' && (
              <ReasonSheet title="Cancel this advance" label="Why is it being cancelled?" confirm="Cancel the advance" tone="danger"
                sentence={`Cancel the ${a.amount} advance to ${a.person_name}? The cash goes back into ${a.account_name || 'the account'} by a reversal line with your reason. Nothing is deleted.`}
                chips={['Given by mistake', 'Wrong amount', 'The plan changed']}
                onClose={() => setDlg('')}
                onSubmit={async (t) => {
                  if (!a.ledger_id) throw new Error('The ledger line for this advance was not found.')
                  await financeApi.reverse(a.ledger_id, t); done('The advance is cancelled.')
                }} />
            )}
          </>
        )
      }}</Async>
    </FinPage>
  )
}

const AdvancesScreen = () => {
  const params = useLocalSearchParams<{ id?: string; new?: string }>()
  const [openId, setOpenId] = useState(Number(params.id) || 0)
  // The screen stays mounted after the header arrow: show the list again next time, or the advance a notification points to.
  useFocusEffect(useCallback(() => { setOpenId(Number(params.id) || 0); return () => { setOpenId(0) } }, [params.id]))
  if (openId > 0) return <AdvanceDetail id={openId} back={() => setOpenId(0)} />
  return <AdvanceList onOpen={setOpenId} startNew={params.new === '1'} />
}

export default AdvancesScreen
