import { TourTarget } from '../../tutor/TourTarget'
import React, { useEffect, useState } from 'react'
import { Text, TouchableOpacity, View } from 'react-native'
import DateField from '../../../components/DateField'
import { financeApi, FinDocRow } from '../financeApi'
import { Async, Btn, Empty, Err, Field, FinPage, Muted, OptionPicker, Pager, Sheet, plainDay, useFin, useLoad, whenLabel } from '../ui'
import { DOC_KIND_WORDS, DocumentButton, PreviewFields, SharePdfButton, StatusPill, docMoney, rowStatus } from '../documents'
import { ConfirmLinkPanel, ConfirmPill } from '../confirmLink'

// Documents: every official receipt, payment voucher and advance slip that was issued, newest first.
// "Print again / Share PDF" gets the same PDF as before (nothing new is issued). "Issue another copy" makes a new copy marked DUPLICATE.

const KINDS = [
  { value: '', label: 'All documents' }, { value: 'receipt', label: 'Official receipts' },
  { value: 'voucher', label: 'Payment vouchers' }, { value: 'advance', label: 'Advance slips' },
]

/** The line or advance the document is about, and its newest copy (that is the one "Print again" opens). */
const sourceOf = (r: FinDocRow): number | undefined => r.subject_id
const issueOf = (r: FinDocRow): number | undefined => r.last_issue_id

const Detail: React.FC<{ row: FinDocRow; onClose: () => void; onChanged: () => void }> = ({ row, onClose, onChanged }) => {
  const { s } = useFin()
  const src = sourceOf(row)
  const issue = issueOf(row)
  const pv = useLoad(async () => (src ? financeApi.documentPreview(row.kind, src) : Promise.reject(new Error('This document cannot be opened from here.'))), [row.kind, src])
  return (
    <Sheet title={`${DOC_KIND_WORDS[row.kind]} ${row.number}`} onClose={onClose}>
      <View style={s.chipRow}><StatusPill status={rowStatus(row)} copyNo={row.copies} /></View>
      <Text style={s.meta}>{row.copies} cop{row.copies === 1 ? 'y' : 'ies'} issued · last on {whenLabel(row.last_issued_at || row.issued_at)}</Text>
      <Async state={pv}>{(p) => <PreviewFields p={p} />}</Async>
      {src && issue ? (
        <>
          <SharePdfButton title={row.number} fetchPdf={() => financeApi.downloadDocumentPdf(row.kind, src, issue, row.number)} />
          <ConfirmLinkPanel kind={row.kind} id={src} party={row.party_name} cancelled={row.cancelled} onChanged={onChanged} />
          <Muted text="Need another one? A new copy is marked DUPLICATE and recorded in Finance's private record." />
          <DocumentButton kind={row.kind} id={src} label="Issue another copy" onIssued={onChanged} />
        </>
      ) : null}
      <Btn label="Close" tone="plain" onPress={onClose} />
    </Sheet>
  )
}

const DocumentsScreen = () => {
  const { s } = useFin()
  const [kind, setKind] = useState('')
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState<FinDocRow | null>(null)

  useEffect(() => { const t = setTimeout(() => { setQ(text.trim()); setPage(1) }, 350); return () => clearTimeout(t) }, [text])
  const list = useLoad(() => financeApi.documents({ kind: kind || undefined, q: q || undefined, from: from || undefined, to: to || undefined, page, limit: 25 }), [kind, q, from, to, page])
  const filtersOn = !!(kind || q || from || to)
  const badRange = !!(from && to && from > to)

  return (
    <FinPage title="Documents" subtitle="Receipts, vouchers and advance slips that were issued" icon="document-text" refreshing={list.loading && !!list.data} onRefresh={list.reload}>
      <Field label="Search" value={text} onChangeText={setText} placeholder="A name or a number" autoCapitalize="none" />
      <OptionPicker label="Kind of document" value={kind} onChange={(v) => { setKind(v); setPage(1) }} options={KINDS} />
      <DateField value={from} onChange={(d) => { setFrom(d); setPage(1) }} label="From" placeholder="Any day" optional />
      <DateField value={to} onChange={(d) => { setTo(d); setPage(1) }} label="To" placeholder="Any day" optional />
      {badRange ? <Err text='The "From" day must not be after the "To" day.' /> : null}
      {filtersOn ? <Btn label="Clear the filters" tone="plain" small onPress={() => { setKind(''); setText(''); setQ(''); setFrom(''); setTo(''); setPage(1) }} /> : null}
      <Async state={list}>{(p) => p.items.length === 0 ? (
        <Empty text={filtersOn ? 'Nothing matches those filters.' : 'No document has been issued yet. Issue an official receipt from Money in, a payment voucher from Payments, or an advance slip from Advances.'} />
      ) : (
        <TourTarget id="fin.documents_list"><View style={{ gap: 10 }}>
          <Text style={s.meta}>{p.total} document{p.total === 1 ? '' : 's'}</Text>
          {p.items.map((r, i) => (
            <TouchableOpacity key={`${r.kind}-${issueOf(r) ?? r.number}-${i}`} style={s.card} onPress={() => setOpen(r)} accessibilityRole="button" accessibilityLabel={`${DOC_KIND_WORDS[r.kind]} ${r.number}`}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={s.cardTitle}>{r.number}</Text>
                  <View style={s.chipRow}>
                    <StatusPill status={rowStatus(r)} copyNo={r.copies} />
                    <ConfirmPill c={r.payee_confirmation} party={r.party_name} />
                  </View>
                  <Text style={s.line}>{DOC_KIND_WORDS[r.kind] || r.kind} · {r.party_name}</Text>
                  <Text style={s.meta}>{plainDay(r.issued_at?.slice(0, 10))} · {r.copies} cop{r.copies === 1 ? 'y' : 'ies'} issued</Text>
                </View>
                <Text style={s.amount}>{docMoney(r.amount, r.amount_kobo)}</Text>
              </View>
            </TouchableOpacity>
          ))}
          <Pager page={p.page} limit={p.limit} total={p.total} onPage={setPage} />
        </View></TourTarget>
      )}</Async>
      {open ? <Detail row={open} onClose={() => setOpen(null)} onChanged={list.reload} /> : null}
    </FinPage>
  )
}

export default DocumentsScreen
