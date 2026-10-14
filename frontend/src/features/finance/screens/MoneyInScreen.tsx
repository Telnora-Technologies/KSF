import { TourTarget } from '../../tutor/TourTarget'
import React, { useState } from 'react'
import { Text, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import DateField from '../../../components/DateField'
import { todayWAT } from '../../../utils/calendarGrid'
import { financeApi, FinEntry, FinMethod } from '../financeApi'
import { formatKobo } from '../money'
import { DocumentButton } from '../documents'
import { Async, Banner, Btn, Card, ConfirmSheet, Empty, Err, EntryCard, Field, FinPage, METHODS, MoneyInput, Muted, OptionPicker, Pager, Sheet, errText, readAmount, useFin, useLoad, useLookups } from '../ui'

// Money in: record money received (a receipt number is made), and see the list of money that came in.

const IncomeForm: React.FC<{ onDone: (e: FinEntry) => void; onClose: () => void }> = ({ onDone, onClose }) => {
  const lk = useLookups()
  const { s } = useFin()
  const [source, setSource] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayWAT())
  const [accountId, setAccountId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [restrictedCat, setRestrictedCat] = useState('')
  const [restrictedProj, setRestrictedProj] = useState('')
  const [method, setMethod] = useState<FinMethod>('cash')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<null | { kobo: number; plain: string }>(null)

  const review = () => {
    setError(null)
    if (source.trim().length < 2) { setError('Write who the money came from (at least 2 letters).'); return }
    if (!accountId) { setError('Choose the account the money goes into.'); return }
    if (!categoryId) { setError('Choose what kind of income it is.'); return }
    if (!date) { setError('Choose the date the money was received.'); return }
    try { setConfirm(readAmount(amount)) } catch (e) { setError(errText(e, 'Check the amount.')) }
  }
  const accountName = lk.accounts.find((a) => String(a.id) === accountId)?.name || 'the account'

  const send = async () => {
    if (!confirm) return
    const saved = await financeApi.addIncome({
      source: source.trim(), amount: confirm.plain, date, account_id: Number(accountId), category_id: Number(categoryId), method,
      reference: reference.trim() || undefined, note: note.trim() || undefined,
      restricted_category_id: restrictedCat ? Number(restrictedCat) : undefined, restricted_project_id: restrictedProj ? Number(restrictedProj) : undefined,
    })
    setConfirm(null)
    onDone(saved)
  }

  return (
    <Sheet title="Add money in" onClose={onClose}>
      {lk.loading && !lk.accounts.length ? <Muted text="Loading..." /> : lk.error ? <Err text={lk.error} /> : lk.accounts.length === 0 ? (
        <Banner tone="warn" text="There is no account to put the money into yet. Add one in Accounts first." />
      ) : (
        <>
          <Field label="Who gave the money?" value={source} onChangeText={setSource} maxLength={120} placeholder="e.g. Mrs Ade, or Koinonia Global" />
          <TourTarget id="fin.moneyin_amount"><MoneyInput label="Amount" value={amount} onChange={setAmount} /></TourTarget>
          <Text style={s.label}>Date received</Text>
          <DateField value={date} onChange={setDate} maxDate={todayWAT()} label="Date received" />
          <OptionPicker label="Put it into which account?" value={accountId} onChange={setAccountId} placeholder="Choose an account" options={lk.accounts.map((a) => ({ value: String(a.id), label: `${a.name} (${a.balance})` }))} />
          <TourTarget id="fin.moneyin_category"><OptionPicker label="What kind of income is it?" value={categoryId} onChange={setCategoryId} placeholder="Choose a kind" options={lk.incomeCategories.map((c) => ({ value: String(c.id), label: c.name }))} /></TourTarget>
          <Card title="Was it given only for something? (optional)">
            <OptionPicker label="Only for this kind of spending" value={restrictedCat} onChange={setRestrictedCat} placeholder="Not restricted" options={[{ value: '', label: 'Not restricted' }, ...lk.expenseCategories.map((c) => ({ value: String(c.id), label: c.name }))]} />
            <OptionPicker label="Only for this project" value={restrictedProj} onChange={setRestrictedProj} placeholder="Not restricted" options={[{ value: '', label: 'Not restricted' }, ...lk.projects.map((p) => ({ value: String(p.id), label: p.name }))]} />
            <Muted text="You will get a warning if a payment later uses money that was kept aside like this." />
          </Card>
          <OptionPicker label="How was it given?" value={method} onChange={(v) => setMethod(v as FinMethod)} options={METHODS.map(([k, l]) => ({ value: k, label: l }))} />
          <Field label="Reference (optional)" value={reference} onChangeText={setReference} maxLength={80} />
          <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={255} multiline />
          <Err text={error} />
          <TourTarget id="fin.moneyin_save"><Btn label="Review and save" tone="success" onPress={review} /></TourTarget>
        </>
      )}
      {confirm && (
        <ConfirmSheet title="Record this money?" text={`Record ${formatKobo(confirm.kobo)} received from ${source.trim()} into ${accountName}?`}
          detail="A receipt number will be made. Nothing can be deleted later; a mistake is fixed with a reversal."
          confirm="Yes, record it" tone="success" onClose={() => setConfirm(null)} onConfirm={send} />
      )}
    </Sheet>
  )
}

const MoneyInScreen = () => {
  const { s, theme } = useFin()
  const params = useLocalSearchParams<{ new?: string }>()
  const [showForm, setShowForm] = useState(params.new === '1')
  const [done, setDone] = useState<FinEntry | null>(null)
  const [page, setPage] = useState(1)
  const list = useLoad(() => financeApi.ledger({ kind: 'income', page, limit: 25 }), [page])

  return (
    <FinPage title="Money in" subtitle="Each with its own receipt number" icon="arrow-down-circle" refreshing={list.loading && !!list.data} onRefresh={list.reload}>
      <TourTarget id="fin.add_money_button"><Btn label="Add money in" tone="success" onPress={() => { setDone(null); setShowForm(true) }} /></TourTarget>
      {done && (
        <Card tone="green">
          <Banner text="Saved. Give this receipt number to the person who gave the money." />
          <View style={{ alignItems: 'center', paddingVertical: 8 }}>
            <Text style={s.label}>Receipt number</Text>
            <Text style={{ fontSize: 32, fontWeight: '800', color: theme.colors.text, letterSpacing: 1, textAlign: 'center' }} selectable>{done.receipt_number}</Text>
            <Text style={s.line}>{done.amount} from {done.counterparty}</Text>
          </View>
          <DocumentButton kind="receipt" id={done.id} label="Official receipt" primary />
          <Btn label="Add more money in" tone="plain" onPress={() => { setDone(null); setShowForm(true) }} />
          <Btn label="Close" tone="plain" small onPress={() => setDone(null)} />
        </Card>
      )}
      <Async state={list}>{(p) => p.items.length === 0 ? <Empty text='No money has been recorded as coming in yet. Press "Add money in" when some arrives.' /> : (
        <View style={{ gap: 10 }}>
          {p.items.map((e) => (
            <EntryCard key={e.id} e={e}>
              {e.receipt_number ? <DocumentButton kind="receipt" id={e.id} label="Official receipt" primary /> : null}
            </EntryCard>
          ))}
          <Pager page={p.page} limit={p.limit} total={p.total} onPage={setPage} />
        </View>
      )}</Async>
      {showForm && <IncomeForm onClose={() => setShowForm(false)} onDone={(e) => { setShowForm(false); setDone(e); setPage(1); list.reload() }} />}
    </FinPage>
  )
}

export default MoneyInScreen
