import { TourTarget } from '../../tutor/TourTarget'
import React, { useState } from 'react'
import { Text, View } from 'react-native'
import DateField from '../../../components/DateField'
import { financeApi, FinCategoryTotal } from '../financeApi'
import { formatKobo } from '../money'
import ChurchReport from '../ChurchReport'
import { Async, Banner, Btn, Card, ConfirmSheet, Empty, FinPage, Muted, OptionPicker, Pill, Sheet, monthLabel, monthRange, plainDay, recentMonths, thisMonth, useFin, useLoad, whenLabel } from '../ui'

// Reports: the monthly statement, spending by category, the audit pack, and closing a month.
// (The spreadsheet download of the audit pack is on the website.)

const CategoryList: React.FC<{ title: string; rows: FinCategoryTotal[]; total: number }> = ({ title, rows, total }) => {
  const { s } = useFin()
  return (
    <View style={{ gap: 4 }}>
      <Text style={s.cardTitle}>{title}</Text>
      {rows.length === 0 ? <Muted text="Nothing." /> : (
        <>
          {rows.map((r) => <View key={r.category_id} style={s.row}><Text style={[s.line, { flex: 1 }]}>{r.name}</Text><Text style={s.cardTitle}>{r.total}</Text></View>)}
          <View style={s.row}><Text style={[s.cardTitle, { flex: 1 }]}>Total</Text><Text style={s.cardTitle}>{formatKobo(total)}</Text></View>
        </>
      )}
    </View>
  )
}

const Statement: React.FC = () => {
  const { s } = useFin()
  const [month, setMonth] = useState(thisMonth())
  const st = useLoad(() => financeApi.statement(month), [month])
  return (
    <View style={{ gap: 12 }}>
      <OptionPicker label="Month" value={month} onChange={setMonth} options={recentMonths(24).map((m) => ({ value: m, label: monthLabel(m) }))} />
      <Async state={st}>{(d) => (
        <Card title={`Statement for ${monthLabel(d.month)}`}>
          <View style={s.chipRow}><Pill text={d.status === 'closed' ? 'Closed' : 'Open'} tone={d.status === 'closed' ? 'gray' : 'green'} /></View>
          {d.accounts.length === 0 ? <Empty text="No accounts." /> : d.accounts.map((a) => (
            <View key={a.account_id} style={{ gap: 2, borderTopWidth: 1, borderTopColor: '#E5E7EB33', paddingTop: 8 }}>
              <Text style={s.cardTitle}>{a.name}</Text>
              <Text style={s.line}>Start {a.opening}  ·  In {a.in}  ·  Out {a.out}</Text>
              <Text style={s.cardTitle}>End {a.closing}</Text>
            </View>
          ))}
          <CategoryList title="Money in, by kind" rows={d.income_by_category} total={d.income_kobo} />
          <CategoryList title="Money out, by kind" rows={d.expenses_by_category} total={d.expenses_kobo} />
          <Muted text="A reversal is counted in the month it was made." />
        </Card>
      )}</Async>
    </View>
  )
}

const ByCategory: React.FC = () => {
  const { s } = useFin()
  const r0 = monthRange(thisMonth())
  const [from, setFrom] = useState(r0.from)
  const [to, setTo] = useState(r0.to)
  const rep = useLoad(() => financeApi.byCategory(from, to), [from, to])
  return (
    <View style={{ gap: 12 }}>
      <Text style={s.label}>From</Text>
      <DateField value={from} onChange={(d) => d && setFrom(d)} maxDate={to} label="From" />
      <Text style={s.label}>To</Text>
      <DateField value={to} onChange={(d) => d && setTo(d)} minDate={from} label="To" />
      <Async state={rep}>{(d) => (
        <Card title={`${plainDay(d.from)} to ${plainDay(d.to)}`}>
          <CategoryList title="Money in, by kind" rows={d.income} total={d.income_kobo} />
          <CategoryList title="Money out, by kind" rows={d.expenses} total={d.expenses_kobo} />
        </Card>
      )}</Async>
    </View>
  )
}

const AuditPack: React.FC = () => {
  const { s } = useFin()
  const r0 = monthRange(thisMonth())
  const [from, setFrom] = useState(r0.from)
  const [to, setTo] = useState(r0.to)
  const pack = useLoad(() => financeApi.auditPack(from, to), [from, to])
  return (
    <View style={{ gap: 12 }}>
      <Muted text="Every line in the period, including reversals, so an auditor can follow the whole story. To get it as a spreadsheet file, open Finance on the website and press Download CSV." />
      <Text style={s.label}>From</Text>
      <DateField value={from} onChange={(d) => d && setFrom(d)} maxDate={to} label="From" />
      <Text style={s.label}>To</Text>
      <DateField value={to} onChange={(d) => d && setTo(d)} minDate={from} label="To" />
      <Async state={pack}>{(rows) => rows.length === 0 ? <Empty text="There are no lines in this period." /> : (
        <View style={{ gap: 8 }}>
          <Muted text={`${rows.length} line${rows.length === 1 ? '' : 's'}`} />
          {rows.map((r) => (
            <View key={r.id} style={s.card}>
              <View style={s.row}><Text style={[s.cardTitle, { flex: 1 }]}>{r.counterparty || r.kind}</Text><Text style={s.cardTitle}>{r.direction === 'in' ? '+' : '-'}{r.amount}</Text></View>
              <Text style={s.meta}>{plainDay(r.date)} · {r.account} · {r.kind}{r.reverses_id ? ` (reverses ${r.reverses_id})` : ''}{r.reversed_by_id ? ' (reversed)' : ''}{r.category ? ` · ${r.category}` : ''}</Text>
              {r.receipt_number || r.has_receipt ? <Text style={s.meta}>Receipt: {r.receipt_number || 'photo'}</Text> : null}
            </View>
          ))}
        </View>
      )}</Async>
    </View>
  )
}

// What is still undone for a month, shown BEFORE it is closed. Closing is never refused because of these; they are only a reminder.
const ChecklistSheet: React.FC<{ month: string; canClose: boolean; onClose: () => void; onContinue: () => void }> = ({ month, canClose, onClose, onContinue }) => {
  const { s } = useFin()
  const list = useLoad(() => financeApi.checklist(month), [month])
  return (
    <Sheet title={`Before closing ${monthLabel(month)}`} onClose={onClose}>
      <Async state={list}>{(c) => (
        <View style={{ gap: 10 }}>
          {!c.ended ? <Banner tone="warn" text={`${monthLabel(month)} has not ended yet, so it cannot be closed. This is how it looks so far.`} /> : null}
          <Muted text={c.open_items === 0 ? 'Everything is done.' : `${c.open_items} thing${c.open_items === 1 ? ' is' : 's are'} still open. You can close the month anyway; this is only a reminder.`} />
          {c.items.map((it) => (
            <View key={it.key} style={[s.card, { borderColor: it.open ? '#F59E0B' : '#10B981' }]}>
              <Text style={s.cardTitle}>{it.open ? 'To do: ' : 'Done: '}{it.label}{it.open ? ` (${it.count})` : ''}</Text>
              <Text style={s.line}>{it.detail}</Text>
            </View>
          ))}
          {canClose && c.ended ? <Btn label={c.open_items === 0 ? 'Continue to close the month' : 'Close the month anyway'} tone="danger" onPress={onContinue} /> : null}
          <Btn label={canClose && c.ended ? 'Not now' : 'Close this window'} tone="plain" onPress={onClose} />
        </View>
      )}</Async>
    </Sheet>
  )
}

const Months: React.FC = () => {
  const { s } = useFin()
  const closed = useLoad(() => financeApi.months(), [])
  const [closing, setClosing] = useState<string | null>(null)
  const [checking, setChecking] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ text: string; warn?: boolean; list?: string[] } | null>(null)
  const now = thisMonth()
  return (
    <View style={{ gap: 12 }}>
      {notice ? <Banner tone={notice.warn ? 'warn' : 'good'} text={notice.text} onClose={() => setNotice(null)} /> : null}
      {notice?.list && notice.list.length > 0 ? (
        <Banner tone="warn" text={`These things were still open when the month was closed:\n${notice.list.map((w) => `- ${w}`).join('\n')}`} />
      ) : null}
      <Muted text="A month can be closed only after it has ended. Closing it locks it: no money can be dated into it any more." />
      <Async state={closed}>{(rows) => {
        const status = new Map(rows.map((m) => [m.month, m]))
        return (
          <View style={{ gap: 8 }}>{recentMonths(14).map((m) => {
            const c = status.get(m)
            const over = m < now
            return (
              <View key={m} style={s.card}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.cardTitle}>{monthLabel(m)}</Text>
                    <Text style={s.meta}>{c ? `Closed ${whenLabel(c.closed_at)}` : over ? 'Over, not closed yet' : 'Open (still running)'}</Text>
                  </View>
                  {c ? <Pill text="Closed" /> : over ? null : <Pill text="Open" tone="green" />}
                </View>
                {!c && over ? <TourTarget id="fin.close_month_button"><Btn label="Close this month" tone="plain" small onPress={() => setChecking(m)} /></TourTarget> : null}
                {!c && !over ? <Btn label="See the checklist" tone="plain" small onPress={() => setChecking(`view:${m}`)} /> : null}
              </View>
            )
          })}</View>
        )
      }}</Async>
      {checking && (
        <ChecklistSheet month={checking.replace('view:', '')} canClose={!checking.startsWith('view:')} onClose={() => setChecking(null)}
          onContinue={() => { const m = checking; setChecking(null); setClosing(m) }} />
      )}
      {closing && (
        <ConfirmSheet title={`Close ${monthLabel(closing)}?`}
          text={`Close ${monthLabel(closing)}? After this, nothing can be dated into ${monthLabel(closing)}.`}
          detail="A closed month can never be opened again. If a mistake is found later, you correct it with a reversal, and the reversal is dated into the month that is open."
          confirm="Yes, close the month" tone="danger" onClose={() => setClosing(null)}
          onConfirm={async () => {
            const r = await financeApi.closeMonth(closing)
            setClosing(null)
            setNotice(r.receipts_missing > 0 || (r.warnings && r.warnings.length > 0)
              ? { text: `${monthLabel(closing)} is closed.${r.receipts_missing > 0 ? ` ${r.receipts_missing} payment${r.receipts_missing === 1 ? ' still has' : 's still have'} no receipt, so please keep chasing ${r.receipts_missing === 1 ? 'it' : 'them'}.` : ''}`, warn: true, list: r.warnings }
              : { text: `${monthLabel(closing)} is closed.` })
            closed.reload()
          }} />
      )}
    </View>
  )
}

const TABS: [string, string][] = [['statement', 'Monthly statement'], ['church', 'Report for Koinonia Global'], ['category', 'By category'], ['pack', 'Audit pack'], ['months', 'Months']]

const ReportsScreen = () => {
  const { s } = useFin()
  const [tab, setTab] = useState('statement')
  return (
    <FinPage title="Reports" subtitle="The account for the church" icon="bar-chart">
      <TourTarget id="fin.reports_tabs"><View style={s.chipRow}>
        {TABS.map(([k, l]) => <Btn key={k} label={l} tone={tab === k ? 'primary' : 'plain'} small onPress={() => setTab(k)} />)}
      </View></TourTarget>
      {tab === 'statement' && <Statement />}
      {tab === 'church' && <ChurchReport />}
      {tab === 'category' && <ByCategory />}
      {tab === 'pack' && <AuditPack />}
      {tab === 'months' && <Months />}
    </FinPage>
  )
}

export default ReportsScreen
