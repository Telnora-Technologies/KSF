import { TourTarget } from '../../tutor/TourTarget'
import React, { useEffect, useRef, useState } from 'react'
import { Text, TouchableOpacity, View } from 'react-native'
import DateField from '../../../components/DateField'
import { todayWAT } from '../../../utils/calendarGrid'
import { financeApi, FinBankCheck, FinBankLine, FinCount } from '../financeApi'
import { formatKobo, koboToPlain, parseNairaToKobo } from '../money'
import { CheckRow } from '../advanceParts'
import { Async, Banner, Btn, Card, ConfirmSheet, Empty, Err, errText, Field, FinPage, Group, MoneyInput, Muted, OptionPicker, Pill, plainDay, useFin, useLoad, useLookups, whenLabel } from '../ui'

// Reconciliation: counting the cash in the tin against the books, and checking a bank statement against the books.
// Neither one ever edits the ledger. A cash count that finds a difference writes ONE adjustment line with the reason.

const COUNT_REASONS = ['Small change lost', 'A payment was not written down', 'Counted wrongly before', 'Cash given out and not recorded']

const CountCash: React.FC = () => {
  const lk = useLookups()
  const { s } = useFin()
  const [accountId, setAccountId] = useState('')
  const [counted, setCounted] = useState('')
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [dry, setDry] = useState<FinCount | null>(null)
  const [dryError, setDryError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [done, setDone] = useState<FinCount | null>(null)
  const [filter, setFilter] = useState('')
  const history = useLoad(() => financeApi.counts(filter ? Number(filter) : undefined), [filter])
  const seq = useRef(0)

  const parsed = counted.trim() ? parseNairaToKobo(counted, { allowZero: true }) : null
  const kobo = parsed && parsed.ok ? parsed.kobo : null
  const account = lk.accounts.find((a) => String(a.id) === accountId)

  // As the amount is typed, ask the server what the books expect (nothing is saved by this).
  useEffect(() => {
    setDry(null); setDryError(null)
    if (!accountId || kobo === null) return
    const mine = ++seq.current
    const t = setTimeout(() => {
      financeApi.countCash({ account_id: Number(accountId), counted: koboToPlain(kobo), dry_run: true })
        .then((r) => { if (mine === seq.current) setDry(r) })
        .catch((e) => { if (mine === seq.current) setDryError(errText(e)) })
    }, 400)
    return () => clearTimeout(t)
  }, [accountId, kobo])

  const differs = !!dry && dry.diff_kobo !== 0

  const review = () => {
    setError(null)
    if (!accountId) { setError('Choose the account you counted.'); return }
    if (kobo === null) { setError(parsed && !parsed.ok ? parsed.message : 'Enter the amount you counted.'); return }
    if (!dry) { setError('Wait a moment for the books to answer, then try again.'); return }
    if (differs && reason.trim().length < 3) { setError('The count is different from the books. Write the reason (at least 3 letters).'); return }
    setConfirm(true)
  }

  const save = async () => {
    if (kobo === null) return
    const r = await financeApi.countCash({ account_id: Number(accountId), counted: koboToPlain(kobo), reason: differs ? reason.trim() : undefined, note: note.trim() || undefined })
    setConfirm(false); setDone(r); setCounted(''); setReason(''); setNote(''); setDry(null)
    history.reload(); lk.reload()
  }

  return (
    <View style={{ gap: 12 }}>
      <Muted text="Count the money you really have in hand, then type it here. The books say what it should be. If there is a difference, you write why, and the difference is recorded as one adjustment line. Nothing is edited or deleted." />
      {done ? <Banner text={done.diff_kobo === 0 ? `Counted ${done.counted} in ${done.account_name}. It matches the books.` : `Counted ${done.counted} in ${done.account_name}. The books expected ${done.expected}, so the difference of ${done.difference} was recorded with your reason.`} onClose={() => setDone(null)} /> : null}
      <Card title="Count the cash">
        <OptionPicker label="Which account?" value={accountId} onChange={(v) => { setAccountId(v); setDone(null) }} placeholder="Choose an account" options={lk.accounts.map((a) => ({ value: String(a.id), label: a.name }))} />
        <MoneyInput label="How much did you count?" value={counted} onChange={(v) => { setCounted(v); setDone(null) }} allowZero />
        <Err text={dryError} />
        {dry ? (
          <View style={[s.card, { borderColor: differs ? '#F59E0B' : '#10B981' }]}>
            <Text style={s.line}>The books expect: {dry.expected}</Text>
            <Text style={s.line}>You counted: {dry.counted}</Text>
            <Text style={[s.cardTitle, { color: differs ? '#B45309' : '#047857' }]}>{differs ? `Difference: ${dry.difference} (${dry.diff_kobo < 0 ? 'less' : 'more'} cash than the books say)` : 'It matches the books.'}</Text>
          </View>
        ) : null}
        {differs ? (
          <>
            <View style={s.chipRow}>
              {COUNT_REASONS.map((c) => (
                <TouchableOpacity key={c} style={s.chip} onPress={() => setReason(c)} accessibilityRole="button" accessibilityLabel={c}><Text style={s.chipText}>{c}</Text></TouchableOpacity>
              ))}
            </View>
            <Field label="Why is it different? (required)" value={reason} onChangeText={setReason} multiline maxLength={200} hint={`${reason.trim().length}/200`} />
          </>
        ) : null}
        <Field label="Note (optional)" value={note} onChangeText={setNote} maxLength={255} />
        <Err text={error} />
        <Btn label="Review and record the count" onPress={review} />
      </Card>

      {confirm && dry ? (
        <ConfirmSheet title="Record this count?"
          text={differs ? `Record that you counted ${dry.counted} in ${account?.name || 'the account'}? The books expected ${dry.expected}, so ${dry.difference} will be written as an adjustment for: ${reason.trim()}.` : `Record that you counted ${dry.counted} in ${account?.name || 'the account'}? It matches the books.`}
          confirm="Yes, record it" onClose={() => setConfirm(false)} onConfirm={save} />
      ) : null}

      <Group text="Earlier counts" />
      <OptionPicker label="Show counts for" value={filter} onChange={setFilter} placeholder="All accounts" options={[{ value: '', label: 'All accounts' }, ...lk.accounts.map((a) => ({ value: String(a.id), label: a.name }))]} />
      <Async state={history}>{(rows) => rows.length === 0 ? <Empty text="No counts yet." /> : (
        <View style={{ gap: 10 }}>{rows.map((c, i) => (
          <View key={c.id ?? i} style={s.card}>
            <View style={s.row}>
              <Text style={[s.cardTitle, { flex: 1 }]}>{c.account_name}  ·  {plainDay(c.counted_on)}</Text>
              <Pill text={c.diff_kobo === 0 ? 'Matched' : `Difference ${c.difference}`} tone={c.diff_kobo === 0 ? 'green' : 'amber'} />
            </View>
            <Text style={s.line}>Books expected {c.expected}, counted {c.counted}.{c.reason ? ` Reason: ${c.reason}` : ''}</Text>
            <Text style={s.meta}>{c.created_by_name ? `By ${c.created_by_name}` : ''}{c.created_at ? `  ·  ${whenLabel(c.created_at)}` : ''}</Text>
          </View>
        ))}</View>
      )}</Async>
    </View>
  )
}

// ---------------------------------------------------------------- bank check
const BankCheckResult: React.FC<{ c: FinBankCheck }> = ({ c }) => {
  const { s } = useFin()
  return (
    <View style={s.card}>
      <View style={s.row}>
        <Text style={[s.cardTitle, { flex: 1 }]}>{c.account_name}  ·  statement of {plainDay(c.statement_date)}</Text>
        <Pill text={c.diff_kobo === 0 ? 'Matches the books' : `Difference ${c.difference}`} tone={c.diff_kobo === 0 ? 'green' : 'amber'} />
      </View>
      <Text style={s.line}>Statement: {c.statement}  ·  Books: {c.ledger}</Text>
      <Text style={s.cardTitle}>Difference: {c.difference}</Text>
      <Text style={s.line}>{c.summary}</Text>
      {c.lines_given > 0 ? (
        <Text style={s.line}>
          {c.lines_given} statement line{c.lines_given === 1 ? '' : 's'} given, {c.matched.length} matched with the books.
          {c.unexplained_kobo !== undefined ? (c.unexplained_kobo === 0 ? ' The unmatched lines explain the whole difference.' : ` ${formatKobo(Math.abs(c.unexplained_kobo))} of the difference is still unexplained.`) : ''}
        </Text>
      ) : null}
      {c.unmatched_statement.length > 0 ? (
        <>
          <Text style={s.group}>On the statement but not in the books</Text>
          {c.unmatched_statement.map((l, i) => (
            <View key={i} style={s.row}><Text style={[s.line, { flex: 1 }]}>{plainDay(l.date)}  ·  {l.description || 'No description'}</Text><Text style={s.cardTitle}>{l.direction === 'in' ? '+' : '-'}{l.amount}</Text></View>
          ))}
        </>
      ) : null}
      {c.unmatched_ledger.length > 0 ? (
        <>
          <Text style={s.group}>In the books but not on the statement</Text>
          {c.unmatched_ledger.map((l) => (
            <View key={l.id} style={s.row}><Text style={[s.line, { flex: 1 }]}>{plainDay(l.date)}  ·  {l.counterparty || l.kind}</Text><Text style={s.cardTitle}>{l.direction === 'in' ? '+' : '-'}{l.amount}</Text></View>
          ))}
        </>
      ) : null}
      <Text style={s.meta}>Nothing was changed in the books by this check.</Text>
    </View>
  )
}

type Row = { key: number; date: string; description: string; amount: string; direction: 'in' | 'out' }

const BankCheck: React.FC = () => {
  const lk = useLookups()
  const { s } = useFin()
  const nextKey = useRef(1)
  const [accountId, setAccountId] = useState('')
  const [date, setDate] = useState(todayWAT())
  const [balance, setBalance] = useState('')
  const [overdrawn, setOverdrawn] = useState(false)
  const [rows, setRows] = useState<Row[]>([])
  const [error, setError] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)
  const [result, setResult] = useState<FinBankCheck | null>(null)
  const [open, setOpen] = useState<FinBankCheck | null>(null)
  const history = useLoad(() => financeApi.bankChecks(), [])
  const account = lk.accounts.find((a) => String(a.id) === accountId)
  const bankFirst = [...lk.accounts].sort((a, b) => (a.type === 'bank' ? 0 : 1) - (b.type === 'bank' ? 0 : 1))
  const setRow = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const bal = parseNairaToKobo(balance, { allowZero: true })

  const review = () => {
    setError(null)
    if (!accountId) { setError('Choose the bank account.'); return }
    if (!date) { setError('Choose the date of the statement.'); return }
    if (!bal.ok) { setError(bal.message); return }
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i]
      if (!r.date) { setError(`Statement line ${i + 1}: choose the date.`); return }
      const lp = parseNairaToKobo(r.amount)
      if (!lp.ok) { setError(`Statement line ${i + 1}: ${lp.message}`); return }
    }
    setConfirm(true)
  }

  const send = async () => {
    if (!bal.ok) return
    const lines: FinBankLine[] = rows.map((r) => {
      const lp = parseNairaToKobo(r.amount)
      return { date: r.date, description: r.description.trim(), amount: koboToPlain(lp.ok ? lp.kobo : 0), direction: r.direction }
    })
    const body = overdrawn && bal.kobo > 0
      ? { account_id: Number(accountId), statement_date: date, statement_balance_kobo: -bal.kobo, lines: lines.length ? lines : undefined }
      : { account_id: Number(accountId), statement_date: date, statement_balance: koboToPlain(bal.kobo), lines: lines.length ? lines : undefined }
    const r = await financeApi.bankCheck(body)
    setConfirm(false); setResult(r); setOpen(null)
    history.reload()
  }

  return (
    <View style={{ gap: 12 }}>
      <Muted text="Type the balance printed on the bank statement and the date of the statement. The books are compared with the bank as of that date. You can also list the statement lines to see which ones match. This never changes the books." />
      <Card title="Check a bank statement">
        <OptionPicker label="Which account?" value={accountId} onChange={setAccountId} placeholder="Choose an account" options={bankFirst.map((a) => ({ value: String(a.id), label: a.name }))} />
        <Text style={s.label}>Date of the statement</Text>
        <DateField value={date} onChange={setDate} maxDate={todayWAT()} label="Date of the statement" />
        <MoneyInput label="Balance shown on the statement" value={balance} onChange={setBalance} allowZero />
        <CheckRow checked={overdrawn} onChange={setOverdrawn} label="The statement shows the account below zero (overdrawn)" />
        <Text style={s.cardTitle}>Statement lines (optional)</Text>
        {rows.map((r, i) => (
          <View key={r.key} style={s.card}>
            <View style={s.row}>
              <Text style={[s.cardTitle, { flex: 1 }]}>Line {i + 1}</Text>
              <Btn label="Remove" tone="plain" small onPress={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} />
            </View>
            <Text style={s.label}>Date</Text>
            <DateField value={r.date} onChange={(d) => setRow(r.key, { date: d })} maxDate={todayWAT()} label={`Line ${i + 1} date`} />
            <OptionPicker label="In or out?" value={r.direction} onChange={(v) => setRow(r.key, { direction: v as 'in' | 'out' })} options={[{ value: 'in', label: 'Money in' }, { value: 'out', label: 'Money out' }]} />
            <Field label="What the bank wrote" value={r.description} onChangeText={(v) => setRow(r.key, { description: v })} maxLength={120} />
            <MoneyInput label="Amount" value={r.amount} onChange={(v) => setRow(r.key, { amount: v })} />
          </View>
        ))}
        {rows.length < 500 ? <Btn label="Add a statement line" tone="plain" onPress={() => setRows((rs) => [...rs, { key: nextKey.current++, date, description: '', amount: '', direction: 'in' }])} /> : null}
        <Err text={error} />
        <Btn label="Compare with the books" onPress={review} />
      </Card>

      {confirm && bal.ok ? (
        <ConfirmSheet title="Compare with the books?"
          text={`Compare the statement balance of ${formatKobo(bal.kobo * (overdrawn ? -1 : 1))} for ${account?.name || 'the account'} on ${plainDay(date)} with the books?`}
          detail="This only compares. Nothing in the books is changed."
          confirm="Yes, compare" onClose={() => setConfirm(false)} onConfirm={send} />
      ) : null}

      {result ? <><Banner text="The comparison is done." /><BankCheckResult c={result} /></> : null}

      <Group text="Earlier bank checks" />
      <Async state={history}>{(list) => list.length === 0 ? <Empty text="No bank checks yet." /> : (
        <View style={{ gap: 10 }}>{list.map((c) => (
          <TouchableOpacity key={c.id} style={s.card} onPress={() => { setOpen(open?.id === c.id ? null : c); setResult(null) }} accessibilityRole="button" accessibilityLabel={`${c.account_name}, ${plainDay(c.statement_date)}`}>
            <View style={s.row}>
              <Text style={[s.cardTitle, { flex: 1 }]}>{c.account_name}  ·  {plainDay(c.statement_date)}</Text>
              <Pill text={c.diff_kobo === 0 ? 'Matched' : `Difference ${c.difference}`} tone={c.diff_kobo === 0 ? 'green' : 'amber'} />
            </View>
          </TouchableOpacity>
        ))}</View>
      )}</Async>
      {open ? <BankCheckResult c={open} /> : null}
    </View>
  )
}

const TABS: [string, string][] = [['count', 'Count the cash'], ['bank', 'Bank check']]

const ReconcileScreen = () => {
  const { s } = useFin()
  const [tab, setTab] = useState('count')
  return (
    <FinPage title="Reconciliation" subtitle="Books against cash and bank" icon="scale">
      <View style={s.chipRow}>
        {TABS.map(([k, l]) => <TourTarget key={k} id={k === 'count' ? 'fin.count_cash' : 'fin.bank_check'}><Btn label={l} tone={tab === k ? 'primary' : 'plain'} small onPress={() => setTab(k)} /></TourTarget>)}
      </View>
      {tab === 'count' && <CountCash />}
      {tab === 'bank' && <BankCheck />}
    </FinPage>
  )
}

export default ReconcileScreen
