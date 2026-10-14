import { TourTarget } from '../../tutor/TourTarget'
import React, { useState } from 'react'
import { Text, TouchableOpacity, View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import DateField from '../../../components/DateField'
import { todayWAT } from '../../../utils/calendarGrid'
import type { PickedPhoto } from '../../secretariat/components/PhotoParts'
import { financeApi, FinEntry, FinMethod } from '../financeApi'
import { formatKobo } from '../money'
import { AddReceiptPanel, ReceiptPhotoPicker, SeeReceipt } from '../ReceiptPhoto'
import { DocumentButton } from '../documents'
import { Async, Banner, Btn, Card, ConfirmSheet, Empty, Err, EntryCard, Field, FinPage, METHODS, MoneyInput, Muted, OptionPicker, Pager, Sheet, errText, plainDay, readAmount, useFin, useLoad, useLookups } from '../ui'

// Payments: record money paid out (with an optional receipt photo), and see the payments with "receipt missing" badges.

const PaymentForm: React.FC<{ onDone: (e: FinEntry) => void; onClose: () => void }> = ({ onDone, onClose }) => {
  const lk = useLookups()
  const { s } = useFin()
  const [payee, setPayee] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayWAT())
  const [accountId, setAccountId] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [projectId, setProjectId] = useState('')
  const [method, setMethod] = useState<FinMethod>('cash')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState<PickedPhoto | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<null | { kobo: number; plain: string }>(null)

  const review = () => {
    setError(null)
    if (payee.trim().length < 2) { setError('Write who is being paid (at least 2 letters).'); return }
    if (!accountId) { setError('Choose the account the money comes out of.'); return }
    if (!categoryId) { setError('Choose what the payment is for.'); return }
    if (!date) { setError('Choose the date of the payment.'); return }
    try { setConfirm(readAmount(amount)) } catch (e) { setError(errText(e, 'Check the amount.')) }
  }
  const account = lk.accounts.find((a) => String(a.id) === accountId)

  const send = async () => {
    if (!confirm) return
    const saved = await financeApi.addPayment({
      payee: payee.trim(), amount: confirm.plain, date, account_id: Number(accountId), category_id: Number(categoryId),
      project_id: projectId ? Number(projectId) : undefined, method,
      reference: reference.trim() || undefined, note: note.trim() || undefined, receipt: photo?.dataUrl,
    })
    setConfirm(null)
    onDone(saved)
  }

  return (
    <Sheet title="Record a payment" onClose={onClose}>
      {lk.loading && !lk.accounts.length ? <Muted text="Loading..." /> : lk.error ? <Err text={lk.error} /> : lk.accounts.length === 0 ? (
        <Banner tone="warn" text="There is no account to pay from yet. Add one in Accounts first." />
      ) : (
        <>
          <Field label="Who is being paid?" value={payee} onChangeText={setPayee} maxLength={120} placeholder="e.g. Musa Fuel" />
          <MoneyInput label="Amount" value={amount} onChange={setAmount} />
          <Text style={s.label}>Date of payment</Text>
          <DateField value={date} onChange={setDate} maxDate={todayWAT()} label="Date of payment" />
          <OptionPicker label="Pay from which account?" value={accountId} onChange={setAccountId} placeholder="Choose an account" options={lk.accounts.map((a) => ({ value: String(a.id), label: `${a.name} (${a.balance})` }))} />
          <OptionPicker label="What is it for?" value={categoryId} onChange={setCategoryId} placeholder="Choose a kind" options={lk.expenseCategories.map((c) => ({ value: String(c.id), label: c.name }))} />
          <OptionPicker label="Project (optional)" value={projectId} onChange={setProjectId} placeholder="No project" options={[{ value: '', label: 'No project' }, ...lk.projects.map((p) => ({ value: String(p.id), label: p.name }))]} />
          <OptionPicker label="How was it paid?" value={method} onChange={(v) => setMethod(v as FinMethod)} options={METHODS.map(([k, l]) => ({ value: k, label: l }))} />
          <Field label="Reference (optional)" value={reference} onChangeText={setReference} maxLength={80} placeholder="e.g. transfer number" />
          <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={255} multiline />
          <TourTarget id="fin.payment_receipt_photo"><ReceiptPhotoPicker value={photo} onChange={setPhoto} /></TourTarget>
          <Err text={error} />
          <TourTarget id="fin.payment_save"><Btn label="Review and save" onPress={review} /></TourTarget>
        </>
      )}
      {confirm && (
        <ConfirmSheet title="Record this payment?" text={`Record a payment of ${formatKobo(confirm.kobo)} to ${payee.trim()} from ${account?.name || 'the account'}?`}
          detail="Nothing can be deleted later; a mistake is fixed with a reversal that keeps a reason."
          confirm="Yes, record it" onClose={() => setConfirm(null)} onConfirm={send} />
      )}
    </Sheet>
  )
}

const PaymentsScreen = () => {
  const { s, theme } = useFin()
  const params = useLocalSearchParams<{ new?: string }>()
  const [showForm, setShowForm] = useState(params.new === '1')
  const [done, setDone] = useState<FinEntry | null>(null)
  const [page, setPage] = useState(1)
  const [onlyMissing, setOnlyMissing] = useState(false)
  const list = useLoad(() => financeApi.ledger({ kind: 'expense', page, limit: 25 }), [page])
  const addReceipt = (id: number) => async (dataUrl: string) => { await financeApi.addReceipt(id, dataUrl); list.reload() }

  return (
    <FinPage title="Payments" subtitle="Money paid out" icon="arrow-up-circle" refreshing={list.loading && !!list.data} onRefresh={list.reload}>
      <TourTarget id="fin.record_payment_button"><Btn label="Record a payment" onPress={() => { setDone(null); setShowForm(true) }} /></TourTarget>
      {done && (
        <Card tone="green">
          <Banner text={`Saved: ${done.amount} paid to ${done.counterparty} from ${done.account_name}.`} />
          {done.warnings?.map((w, i) => <Banner key={i} tone="warn" text={w} />)}
          {done.receipt_missing ? <Banner tone="warn" text={`There is no receipt photo yet. Please add one by ${done.receipt_due_on ? plainDay(done.receipt_due_on) : 'the due date'} (press "Add receipt" on the payment below).`} /> : null}
          <DocumentButton kind="voucher" id={done.id} label="Payment voucher" primary />
          <Btn label="Record another payment" tone="plain" onPress={() => { setDone(null); setShowForm(true) }} />
          <Btn label="Close" tone="plain" small onPress={() => setDone(null)} />
        </Card>
      )}
      <TouchableOpacity style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 }} onPress={() => setOnlyMissing(!onlyMissing)} accessibilityRole="checkbox" accessibilityState={{ checked: onlyMissing }} accessibilityLabel="Show only payments with the receipt missing">
        <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: theme.colors.primary, backgroundColor: onlyMissing ? theme.colors.primary : 'transparent' }} />
        <Text style={s.line}>Show only payments with the receipt missing</Text>
      </TouchableOpacity>
      <Async state={list}>{(p) => {
        const items = onlyMissing ? p.items.filter((e) => e.receipt_missing) : p.items
        return items.length === 0 ? <Empty text={onlyMissing ? 'No payment on this page is missing a receipt.' : 'No payments have been recorded yet. Press "Record a payment" when you pay someone.'} /> : (
          <View style={{ gap: 10 }}>
            {items.map((e) => (
              <EntryCard key={e.id} e={e}>
                {e.has_receipt ? <SeeReceipt url={e.receipt_url} /> : null}
                {!e.reversed && e.kind === 'expense' ? <AddReceiptPanel has={e.has_receipt} onSend={addReceipt(e.id)} /> : null}
                {e.kind === 'expense' ? <DocumentButton kind="voucher" id={e.id} label="Payment voucher" primary /> : null}
              </EntryCard>
            ))}
            <Pager page={p.page} limit={p.limit} total={p.total} onPage={setPage} />
          </View>
        )
      }}</Async>
      {showForm && <PaymentForm onClose={() => setShowForm(false)} onDone={(e) => { setShowForm(false); setDone(e); setPage(1); list.reload() }} />}
    </FinPage>
  )
}

export default PaymentsScreen
