import { TourTarget } from '../../tutor/TourTarget'
import React, { useState } from 'react'
import { Text, View } from 'react-native'
import DateField from '../../../components/DateField'
import { todayWAT } from '../../../utils/calendarGrid'
import { financeApi, FinAccount, FinAccountType } from '../financeApi'
import { formatKobo } from '../money'
import { ACCOUNT_TYPES, Async, Banner, Btn, ConfirmSheet, Empty, Err, errText, Field, FinPage, MoneyInput, Muted, OptionPicker, Pill, Sheet, readAmount, useFin, useLoad, useOnce } from '../ui'

// Accounts: where the money sits. Add, rename, switch off (never delete), and move money between accounts.

const typeWord = (t: string) => ACCOUNT_TYPES.find(([k]) => k === t)?.[1] ?? t

const CreateAccount: React.FC<{ onClose: () => void; onDone: (m: string) => void }> = ({ onClose, onDone }) => {
  const { s } = useFin()
  const [name, setName] = useState('')
  const [type, setType] = useState<FinAccountType>('cash')
  const [opening, setOpening] = useState('')
  const [openingDate, setOpeningDate] = useState(todayWAT())
  const [error, setError] = useState<string | null>(null)
  const { busy, run } = useOnce()
  const save = () => run(async () => {
    setError(null)
    if (name.trim().length < 2) { setError('Give the account a name of at least 2 letters.'); return }
    let plain: string | undefined
    if (opening.trim()) {
      try { plain = readAmount(opening, { allowZero: true }).plain } catch (e) { setError(errText(e)); return }
      if (plain === '0') plain = undefined // zero means "starts empty": no opening line is needed
    }
    try {
      await financeApi.createAccount({ name: name.trim(), type, opening_balance: plain, opening_date: plain ? openingDate : undefined })
      onDone(`The account "${name.trim()}" was added.`)
    } catch (e) { setError(errText(e)) }
  })
  return (
    <Sheet title="Add an account" onClose={busy ? () => undefined : onClose}>
      <Field label="Name" value={name} onChangeText={setName} maxLength={80} placeholder="e.g. Cash on hand, Bank (GTB), Welfare fund" />
      <OptionPicker label="What kind of account?" value={type} onChange={(v) => setType(v as FinAccountType)} options={ACCOUNT_TYPES.map(([k, l]) => ({ value: k, label: l }))} />
      <MoneyInput label="Money already in it (optional)" value={opening} onChange={setOpening} allowZero hint="This is saved as the opening balance. Leave empty if the account starts at zero." />
      {opening.trim() ? (<><Text style={s.label}>As at which date?</Text><DateField value={openingDate} onChange={setOpeningDate} maxDate={todayWAT()} label="Opening balance date" /></>) : null}
      <Err text={error} />
      <Btn label="Add the account" busy={busy} onPress={save} />
    </Sheet>
  )
}

const RenameAccount: React.FC<{ account: FinAccount; onClose: () => void; onDone: (m: string) => void }> = ({ account, onClose, onDone }) => {
  const [name, setName] = useState(account.name)
  const [error, setError] = useState<string | null>(null)
  const { busy, run } = useOnce()
  return (
    <Sheet title="Rename the account" onClose={busy ? () => undefined : onClose}>
      <Field label="New name" value={name} onChangeText={setName} maxLength={80} />
      <Err text={error} />
      <Btn label="Save the name" busy={busy} onPress={() => run(async () => { setError(null); try { await financeApi.updateAccount(account.id, { name: name.trim() }); onDone('The name was changed.') } catch (e) { setError(errText(e)) } })} />
    </Sheet>
  )
}

const Transfer: React.FC<{ accounts: FinAccount[]; onClose: () => void; onDone: (m: string) => void }> = ({ accounts, onClose, onDone }) => {
  const { s } = useFin()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayWAT())
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<null | { kobo: number; plain: string }>(null)
  const opts = accounts.map((a) => ({ value: String(a.id), label: `${a.name} (${a.balance})` }))
  const fromName = accounts.find((a) => String(a.id) === from)?.name || ''
  const toName = accounts.find((a) => String(a.id) === to)?.name || ''
  const review = () => {
    setError(null)
    if (!from || !to) { setError('Choose the account the money leaves and the account it goes into.'); return }
    if (from === to) { setError('Choose two different accounts.'); return }
    try { setConfirm(readAmount(amount)) } catch (e) { setError(errText(e)) }
  }
  return (
    <Sheet title="Move money between accounts" onClose={onClose}>
      <OptionPicker label="From" value={from} onChange={setFrom} placeholder="Choose an account" options={opts} />
      <OptionPicker label="To" value={to} onChange={setTo} placeholder="Choose an account" options={opts} />
      <MoneyInput label="Amount" value={amount} onChange={setAmount} />
      <Text style={s.label}>Date</Text>
      <DateField value={date} onChange={setDate} maxDate={todayWAT()} label="Date of the transfer" />
      <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={255} multiline />
      <Err text={error} />
      <Btn label="Review" onPress={review} />
      {confirm && (
        <ConfirmSheet title="Move this money?" text={`Move ${formatKobo(confirm.kobo)} from ${fromName} to ${toName}?`}
          detail="Both sides are written together or not at all. A transfer is not income or spending." confirm="Yes, move it" onClose={() => setConfirm(null)}
          onConfirm={async () => {
            await financeApi.transfer({ from_account_id: Number(from), to_account_id: Number(to), amount: confirm.plain, date, note: note.trim() || undefined })
            onDone(`Moved ${formatKobo(confirm.kobo)} from ${fromName} to ${toName}.`)
          }} />
      )}
    </Sheet>
  )
}

const AccountsScreen = () => {
  const { s, theme } = useFin()
  const list = useLoad(() => financeApi.accounts(true), [])
  const [modal, setModal] = useState<null | { kind: 'create' } | { kind: 'transfer' } | { kind: 'rename'; a: FinAccount } | { kind: 'toggle'; a: FinAccount }>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const done = (m: string) => { setModal(null); setNotice(m); list.reload() }
  return (
    <FinPage title="Accounts" subtitle="Switched off, never deleted" icon="wallet" refreshing={list.loading && !!list.data} onRefresh={list.reload}>
      {notice ? <Banner text={notice} onClose={() => setNotice(null)} /> : null}
      <View style={s.row}>
        <Btn label="Add an account" flex onPress={() => setModal({ kind: 'create' })} />
        <Btn label="Move money" tone="plain" flex onPress={() => setModal({ kind: 'transfer' })} />
      </View>
      <Async state={list}>{(accounts) => accounts.length === 0 ? <Empty text='No accounts yet. Add your first one (for example "Cash on hand") and say how much is already in it.' /> : (
        <TourTarget id="fin.accounts_list"><View style={{ gap: 10 }}>
          {accounts.map((a) => (
            <View key={a.id} style={[s.card, !a.active && { opacity: 0.7 }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={s.cardTitle}>{a.name}</Text>
                  <View style={s.chipRow}><Pill text={typeWord(a.type)} tone="blue" />{!a.active ? <Pill text="Switched off" /> : null}</View>
                </View>
                <Text style={[{ fontSize: 20, fontWeight: '800', color: theme.colors.text }, a.balance_kobo < 0 && { color: theme.colors.error }]}>{a.balance}</Text>
              </View>
              <View style={s.row}>
                <Btn label="Rename" tone="plain" small flex onPress={() => setModal({ kind: 'rename', a })} />
                <Btn label={a.active ? 'Switch off' : 'Switch on'} tone="plain" small flex onPress={() => setModal({ kind: 'toggle', a })} />
              </View>
            </View>
          ))}
          <Muted text="An account that still holds money cannot be switched off. Move the money to another account first." />
        </View></TourTarget>
      )}</Async>
      {modal?.kind === 'create' && <CreateAccount onClose={() => setModal(null)} onDone={done} />}
      {modal?.kind === 'rename' && <RenameAccount account={modal.a} onClose={() => setModal(null)} onDone={done} />}
      {modal?.kind === 'transfer' && <Transfer accounts={(list.data ?? []).filter((a) => a.active)} onClose={() => setModal(null)} onDone={done} />}
      {modal?.kind === 'toggle' && (
        <ConfirmSheet title={modal.a.active ? 'Switch off this account?' : 'Switch on this account?'}
          text={modal.a.active ? `Switch off ${modal.a.name}? It will refuse new money in and payments.` : `Switch ${modal.a.name} on again?`}
          detail="Nothing is deleted. Its history stays." confirm={modal.a.active ? 'Yes, switch it off' : 'Yes, switch it on'} onClose={() => setModal(null)}
          onConfirm={async () => { await financeApi.updateAccount(modal.a.id, { active: !modal.a.active }); done(modal.a.active ? `${modal.a.name} was switched off.` : `${modal.a.name} was switched on.`) }} />
      )}
    </FinPage>
  )
}

export default AccountsScreen
