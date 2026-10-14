import React, { useState } from 'react'
import { Share, Text, View } from 'react-native'
import { financeApi, FinChurchReport } from './financeApi'
import { Async, Banner, Btn, Card, Err, errText, Muted, OptionPicker, Pill, monthLabel, plainDay, recentMonths, thisMonth, useFin, useLoad, useOnce } from './ui'

// The account for Koinonia Global: a month, a quarter or a year, laid out as a clean page. The figures are the server's
// own. The printable page and the CSV download are on the website; here the report can be read and shared as text.

const quarters = (n = 8): string[] => {
  const [y, m] = thisMonth().split('-').map(Number)
  let year = y; let q = Math.ceil(m / 3)
  const out: string[] = []
  for (let i = 0; i < n; i++) { out.push(`${year}-Q${q}`); q -= 1; if (q === 0) { q = 4; year -= 1 } }
  return out
}
const years = (n = 6): string[] => { const y = Number(thisMonth().slice(0, 4)); return Array.from({ length: n }, (_, i) => String(y - i)) }
const periodWord = (p: string): string => (/^\d{4}-Q[1-4]$/.test(p) ? `${p.slice(5)} ${p.slice(0, 4)}` : /^\d{4}$/.test(p) ? p : monthLabel(p))

const asText = (r: FinChurchReport): string => {
  const L: string[] = []
  L.push(`Account for Koinonia Global - ${r.title}`)
  L.push(`Made on ${plainDay(r.generated_on)}. Status: ${r.status === 'closed' ? 'closed' : r.status === 'open' ? 'open' : 'partly closed'}.`)
  L.push('', `Opening balance: ${r.opening}`, `Closing balance: ${r.closing}`)
  r.accounts.forEach((a) => L.push(`  ${a.name}: start ${a.opening}, in ${a.in}, out ${a.out}, end ${a.closing}`))
  L.push('', `Church allocation: promised ${r.allocation.promised}, received ${r.allocation.received}, used ${r.allocation.used} (${r.allocation.used_percent_of_received}% of what was received)`)
  L.push('', `Money in: ${r.income}`)
  r.income_by_category.forEach((c) => L.push(`  ${c.name}: ${c.total}`))
  L.push(`Money out: ${r.expenses}`)
  r.expenses_by_category.forEach((c) => L.push(`  ${c.name}: ${c.total}`))
  if (r.count_adjustments_kobo) L.push(`Cash count differences (not income or spending): ${r.count_adjustments}`)
  if (r.budget_vs_actual.length) {
    L.push('', 'Budget and actual')
    r.budget_vs_actual.forEach((b) => L.push(`  ${b.category}: budget ${b.budget}, spent ${b.spent}, left ${b.left} (${b.percent}%)`))
  }
  if (r.advances_outstanding.length) {
    L.push('', 'Advances not yet settled')
    r.advances_outstanding.forEach((a) => L.push(`  ${a.person}: ${a.amount}, given ${plainDay(a.given_on)}, due ${plainDay(a.due_on)}`))
    L.push(`  Total: ${r.advances_outstanding_total}`)
  }
  L.push('', r.receipt_numbers.count === 0 ? 'No income receipts were issued in this period.' : `Income receipts: ${r.receipt_numbers.count}, from ${r.receipt_numbers.first} to ${r.receipt_numbers.last}`)
  if (r.signatures.length) { L.push('', 'Signed:'); r.signatures.forEach((x) => L.push(`  ${x.name} - ${x.role}`)) }
  return L.join('\n')
}

const Row: React.FC<{ a: string; b: string; bold?: boolean }> = ({ a, b, bold }) => {
  const { s } = useFin()
  return <View style={s.row}><Text style={[bold ? s.cardTitle : s.line, { flex: 1 }]}>{a}</Text><Text style={bold ? s.cardTitle : s.line}>{b}</Text></View>
}

const Report: React.FC<{ r: FinChurchReport }> = ({ r }) => {
  const { s } = useFin()
  const al = r.allocation
  return (
    <View style={{ gap: 12 }}>
      <Card title={r.title}>
        <View style={s.chipRow}><Pill text={r.status === 'closed' ? 'Closed' : r.status === 'open' ? 'Open' : 'Partly closed'} tone={r.status === 'closed' ? 'gray' : r.status === 'open' ? 'green' : 'amber'} /></View>
        <Muted text={`Made on ${plainDay(r.generated_on)}. ${r.status !== 'closed' ? 'Some of this period is still open, so figures can still change.' : 'Every month in this period is closed.'}`} />
        <Row a="Opening balance" b={r.opening} bold />
        <Row a="Closing balance" b={r.closing} bold />
        {r.accounts.map((a) => (
          <View key={a.account_id} style={{ gap: 2, paddingTop: 6 }}>
            <Text style={s.cardTitle}>{a.name}</Text>
            <Text style={s.line}>Start {a.opening}  ·  In {a.in}  ·  Out {a.out}  ·  End {a.closing}</Text>
          </View>
        ))}
        <Muted text='"In" and "Out" count every movement, including transfers between accounts and advances being given and settled.' />
      </Card>
      <Card title="The church allocation">
        <Row a="Promised" b={al.promised} />
        <Row a="Received" b={al.received} />
        <Row a="Used (all spending)" b={al.used} />
        {al.received_kobo > 0 ? <Text style={s.line}>{al.used_percent_of_received}% of what was received has been used.</Text> : null}
      </Card>
      <Card title="Money in">
        {r.income_by_category.length === 0 ? <Muted text="Nothing." /> : r.income_by_category.map((c) => <Row key={c.category_id} a={c.name} b={c.total} />)}
        <Row a="Total" b={r.income} bold />
      </Card>
      <Card title="Money out">
        {r.expenses_by_category.length === 0 ? <Muted text="Nothing." /> : r.expenses_by_category.map((c) => <Row key={c.category_id} a={c.name} b={c.total} />)}
        <Row a="Total" b={r.expenses} bold />
        {r.count_adjustments_kobo ? <Muted text={`Cash counts found a net difference of ${r.count_adjustments}. It is not counted as income or spending.`} /> : null}
      </Card>
      <Card title="Budget and what was really spent">
        {r.budget_vs_actual.length === 0 ? <Muted text="No budgets were set for this period." /> : r.budget_vs_actual.map((b) => (
          <View key={b.category_id} style={{ gap: 2 }}>
            <Text style={s.cardTitle}>{b.category}</Text>
            <Text style={[s.line, b.left_kobo < 0 && { color: '#B91C1C', fontWeight: '700' }]}>Budget {b.budget}  ·  Spent {b.spent}  ·  Left {b.left}  ·  {b.percent}%</Text>
          </View>
        ))}
      </Card>
      <Card title="Advances not yet settled">
        {r.advances_outstanding.length === 0 ? <Muted text="No advances were outstanding at the end of this period." /> : (
          <>
            {r.advances_outstanding.map((a, i) => (
              <View key={i} style={{ gap: 2 }}>
                <Row a={a.person} b={a.amount} />
                <Text style={s.meta}>Given {plainDay(a.given_on)}  ·  Due {plainDay(a.due_on)}</Text>
              </View>
            ))}
            <Row a="Total outstanding" b={r.advances_outstanding_total} bold />
          </>
        )}
      </Card>
      <Card title="Receipts and signatures">
        <Text style={s.line}>{r.receipt_numbers.count === 0 ? 'No income receipts were issued in this period.' : `${r.receipt_numbers.count} income receipt${r.receipt_numbers.count === 1 ? '' : 's'} issued, from ${r.receipt_numbers.first} to ${r.receipt_numbers.last}.`}</Text>
        {r.signatures.length === 0 ? <Muted text="No Finance holder is on record." /> : r.signatures.map((x, i) => (
          <View key={i} style={{ borderTopWidth: 2, borderTopColor: '#9CA3AF', paddingTop: 4 }}>
            <Text style={s.cardTitle}>{x.name}</Text><Text style={s.meta}>{x.role}</Text>
          </View>
        ))}
      </Card>
    </View>
  )
}

const ChurchReport: React.FC = () => {
  const [kind, setKind] = useState('month')
  const [month, setMonth] = useState(thisMonth())
  const [quarter, setQuarter] = useState(quarters(1)[0])
  const [year, setYear] = useState(years(1)[0])
  const period = kind === 'month' ? month : kind === 'quarter' ? quarter : year
  const rep = useLoad(() => financeApi.churchReport(period), [period])
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const share = useOnce()
  const csv = useOnce()

  const shareText = () => share.run(async () => {
    setError(null); setNote(null)
    try { if (rep.data) await Share.share({ message: asText(rep.data), title: `Account for Koinonia Global - ${rep.data.title}` }) } catch (e) { setError(errText(e)) }
  })
  const shareCsv = () => csv.run(async () => {
    setError(null); setNote(null)
    try {
      const text = await financeApi.churchReportCsv(period)
      if (!text) { setError('The spreadsheet text came back empty. Please try again.'); return }
      await Share.share({ message: text, title: `Account for Koinonia Global ${period} (spreadsheet text)` })
    } catch (e) { setError(errText(e)) }
  })

  return (
    <View style={{ gap: 12 }}>
      <Muted text="The account of the department's money for Koinonia Global. Choose the period and read it here. To print it or save it as a file, open Finance on the website; here you can share it as text." />
      <OptionPicker label="Report for a" value={kind} onChange={setKind} options={[{ value: 'month', label: 'Month' }, { value: 'quarter', label: 'Quarter (3 months)' }, { value: 'year', label: 'Whole year' }]} />
      {kind === 'month' ? <OptionPicker label="Which month?" value={month} onChange={setMonth} options={recentMonths(36).map((m) => ({ value: m, label: monthLabel(m) }))} /> : null}
      {kind === 'quarter' ? <OptionPicker label="Which quarter?" value={quarter} onChange={setQuarter} options={quarters(12).map((q) => ({ value: q, label: periodWord(q) }))} /> : null}
      {kind === 'year' ? <OptionPicker label="Which year?" value={year} onChange={setYear} options={years().map((y) => ({ value: y, label: y }))} /> : null}
      <Btn label="Share as text" busy={share.busy} disabled={!rep.data} onPress={shareText} />
      <Btn label="Share as spreadsheet text (CSV)" tone="plain" busy={csv.busy} onPress={shareCsv} />
      {note ? <Banner text={note} /> : null}
      <Err text={error} />
      <Async state={rep}>{(r) => <Report r={r} />}</Async>
    </View>
  )
}

export default ChurchReport
