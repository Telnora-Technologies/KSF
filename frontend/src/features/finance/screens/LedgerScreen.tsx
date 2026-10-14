import { TourTarget } from '../../tutor/TourTarget'
import React, { useEffect, useState } from 'react'
import { View } from 'react-native'
import { useLocalSearchParams } from 'expo-router'
import { financeApi, FinEntry } from '../financeApi'
import { SeeReceipt } from '../ReceiptPhoto'
import { DocumentButton } from '../documents'
import { Async, Banner, Btn, Card, Empty, EntryCard, Field, FinPage, KIND_WORDS, Muted, OptionPicker, Pager, ReasonSheet, monthLabel, recentMonths, useLoad, useLookups } from '../ui'

// The ledger: every line, newest first. Filter by account, category, project, month, kind or words.
// Nothing here can be changed or deleted. "Reverse" adds a matching line with the reason.

const REASON_CHIPS = ['Entered by mistake', 'Wrong amount', 'Wrong account']
const KIND_OPTIONS = [{ value: '', label: 'All kinds' }, ...(['opening', 'income', 'expense', 'transfer_in', 'transfer_out', 'reversal'] as const).map((k) => ({ value: k as string, label: KIND_WORDS[k] }))]

const LedgerScreen = () => {
  const params = useLocalSearchParams<{ account?: string }>()
  const lk = useLookups(true)
  const [account, setAccount] = useState(params.account ? String(params.account) : '')
  const [category, setCategory] = useState('')
  const [project, setProject] = useState('')
  const [month, setMonth] = useState('')
  const [kind, setKind] = useState('')
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [reversing, setReversing] = useState<FinEntry | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => { const t = setTimeout(() => { setQ(text.trim()); setPage(1) }, 400); return () => clearTimeout(t) }, [text])

  const list = useLoad(() => financeApi.ledger({
    account: account ? Number(account) : undefined, category: category ? Number(category) : undefined,
    project: project ? Number(project) : undefined, month: month || undefined, kind: kind || undefined, q: q || undefined, page, limit: 25,
  }), [account, category, project, month, kind, q, page])

  const pick = (set: (v: string) => void) => (v: string) => { set(v); setPage(1) }
  const filtersOn = !!(account || category || project || month || kind || q)

  return (
    <FinPage title="Ledger" subtitle="Nothing is ever deleted here" icon="book" refreshing={list.loading && !!list.data} onRefresh={list.reload}>
      {notice ? <Banner text={notice} onClose={() => setNotice(null)} /> : null}
      <TourTarget id="fin.ledger_filters"><Card>
        <Field label="Search a name" value={text} onChangeText={setText} placeholder="Who was paid or who gave" autoCorrect={false} />
        <OptionPicker label="Account" value={account} onChange={pick(setAccount)} placeholder="All accounts" options={[{ value: '', label: 'All accounts' }, ...lk.accounts.map((a) => ({ value: String(a.id), label: a.name + (a.active ? '' : ' (switched off)') }))]} />
        <OptionPicker label="Category" value={category} onChange={pick(setCategory)} placeholder="All categories" options={[{ value: '', label: 'All categories' }, ...lk.allCategories.map((c) => ({ value: String(c.id), label: `${c.name} (${c.kind === 'income' ? 'in' : 'out'})` }))]} />
        <OptionPicker label="Project" value={project} onChange={pick(setProject)} placeholder="All projects" options={[{ value: '', label: 'All projects' }, ...lk.projects.map((p) => ({ value: String(p.id), label: p.name }))]} />
        <OptionPicker label="Month" value={month} onChange={pick(setMonth)} placeholder="Any month" options={[{ value: '', label: 'Any month' }, ...recentMonths(24).map((m) => ({ value: m, label: monthLabel(m) }))]} />
        <OptionPicker label="Kind of line" value={kind} onChange={pick(setKind)} options={KIND_OPTIONS} />
        {filtersOn ? <Btn label="Clear the filters" tone="plain" small onPress={() => { setAccount(''); setCategory(''); setProject(''); setMonth(''); setKind(''); setText(''); setQ(''); setPage(1) }} /> : null}
      </Card></TourTarget>

      <Async state={list}>{(p) => p.items.length === 0 ? (
        <Empty text={filtersOn ? 'Nothing matches those filters.' : 'The ledger is empty. Add an account with an opening balance, or record money in.'} />
      ) : (
        <View style={{ gap: 10 }}>
          <Muted text={`${p.total} line${p.total === 1 ? '' : 's'}`} />
          {p.items.map((e) => (
            <EntryCard key={e.id} e={e}>
              {e.has_receipt ? <SeeReceipt url={e.receipt_url} /> : null}
              {!e.reversed && e.kind !== 'reversal' ? <TourTarget id="fin.ledger_reverse"><Btn label="Reverse" tone="plain" small onPress={() => setReversing(e)} /></TourTarget> : null}
              {e.kind === 'income' ? <DocumentButton kind="receipt" id={e.id} label="Document" /> : null}
              {e.kind === 'expense' ? <DocumentButton kind="voucher" id={e.id} label="Document" /> : null}
            </EntryCard>
          ))}
          <Pager page={p.page} limit={p.limit} total={p.total} onPage={setPage} />
        </View>
      )}</Async>

      {reversing && (
        <ReasonSheet title="Reverse this line" sentence="This does not delete anything: a matching reverse line is added with your reason."
          label={`Why are you reversing ${reversing.amount} (${reversing.counterparty || KIND_WORDS[reversing.kind]})?`}
          confirm="Reverse it" chips={REASON_CHIPS} onClose={() => setReversing(null)}
          onSubmit={async (reason) => {
            await financeApi.reverse(reversing.id, reason)
            setNotice('Done. A reverse line was added with your reason. The first line stays in the ledger, marked as reversed.')
            list.reload()
          }} />
      )}
    </FinPage>
  )
}

export default LedgerScreen
