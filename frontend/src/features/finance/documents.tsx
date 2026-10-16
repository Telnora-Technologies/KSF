import { TourTarget } from '../tutor/TourTarget'
import React, { useRef, useState } from 'react'
import { Text, View } from 'react-native'
import * as Sharing from 'expo-sharing'
import { financeApi, FinDocIssued, FinDocKind, FinDocPreview, FinDocStatus } from './financeApi'
import { Async, Banner, Btn, Err, Muted, Pill, Sheet, errText, plainDay, useFin, useLoad, useOnce } from './ui'
import { formatKobo } from './money'
import { ConfirmLinkPanel, canConfirmKind } from './confirmLink'

// Official documents as PDFs: the official receipt, the payment voucher and the advance slip.
// Issuing one is recorded in Finance's private record. The first one is the ORIGINAL, later ones are marked DUPLICATE,
// and a document about a reversed entry is marked CANCELLED. The numbers and the PDF come from the server; this file
// only asks, tells the person what will happen, then downloads the PDF into the cache and opens the share sheet
// (save, print or send). No amount is ever put in an address.

export const DOC_NAME: Record<FinDocKind, string> = { receipt: 'official receipt', voucher: 'payment voucher', advance: 'advance slip' }
export const DOC_KIND_WORDS: Record<FinDocKind, string> = { receipt: 'Official receipt', voucher: 'Payment voucher', advance: 'Advance slip' }

/** Shows the amount: the server's own text, or a number of kobo through the one shared formatter. */
export const docMoney = (amount: string | number | undefined, kobo?: number): string => {
  if (typeof kobo === 'number') return formatKobo(kobo)
  if (typeof amount === 'string') return amount
  return typeof amount === 'number' ? formatKobo(amount) : ''
}

/** A list row is one document: cancelled when its entry was reversed, a duplicate once more than one copy exists. */
export const rowStatus = (r: { cancelled: boolean; copies: number }): FinDocStatus => (r.cancelled ? 'cancelled' : r.copies > 1 ? 'duplicate' : 'original')

export const StatusPill: React.FC<{ status: FinDocStatus; copyNo?: number }> = ({ status, copyNo }) => (
  status === 'cancelled' ? <Pill text="Cancelled" tone="red" />
    : status === 'duplicate' ? <Pill text={copyNo && copyNo > 1 ? `Duplicate (copy ${copyNo})` : 'Duplicate'} tone="amber" />
    : <Pill text="Original" tone="green" />
)

/** The plain sentence that says what pressing "Issue and open PDF" will do. */
export const issueSentence = (kind: FinDocKind, p: Pick<FinDocPreview, 'status' | 'number' | 'copy_no'>): string => {
  if (p.status === 'cancelled') return 'This entry was cancelled: the document will be marked CANCELLED.'
  if (p.status === 'duplicate') return `A copy has been issued before: this will be marked DUPLICATE (copy ${p.copy_no || 2}).`
  return p.number ? `This will be the ORIGINAL ${DOC_NAME[kind]} ${p.number}.` : `This will be the ORIGINAL ${DOC_NAME[kind]}.`
}

/** Opens the phone's share sheet for a PDF (save, print or send). Throws a plain sentence when sharing is not possible. */
export async function sharePdf(uri: string, title: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('This phone cannot share files. The PDF was downloaded but could not be opened.')
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: title, UTI: 'com.adobe.pdf' })
}

const Line: React.FC<{ k: string; v?: string }> = ({ k, v }) => {
  const { s } = useFin()
  return v ? <View style={s.row}><Text style={[s.meta, { flex: 1 }]}>{k}</Text><Text style={[s.line, { flex: 2, textAlign: 'right', fontWeight: '700' }]}>{v}</Text></View> : null
}

export const PreviewFields: React.FC<{ p: FinDocPreview }> = ({ p }) => {
  const { s } = useFin()
  const by = Array.isArray(p.issued_by_names) ? p.issued_by_names.join(', ') : p.issued_by_names
  return (
    <View style={[s.card, { gap: 4 }]}>
      <Line k={p.kind === 'receipt' ? 'Received from' : p.kind === 'voucher' ? 'Paid to' : 'Given to'} v={p.party_name} />
      <Line k="Amount" v={docMoney(p.amount, p.amount_kobo)} />
      {p.amount_words ? <Text style={[s.meta, { textAlign: 'right' }]}>{p.amount_words}</Text> : null}
      <Line k="Date" v={plainDay(p.date)} />
      <Line k="Account" v={p.account_name} />
      <Line k="Kind" v={p.category_name} />
      <Line k="Project" v={p.project_name} />
      <Line k="For" v={p.purpose} />
      <Line k="Method" v={p.method ? p.method.charAt(0).toUpperCase() + p.method.slice(1) : ''} />
      <Line k="Reference" v={p.reference} />
      <Line k="Issued by" v={by} />
      {p.reversed ? <Text style={[s.line, { color: '#B91C1C', fontWeight: '700' }]}>Cancelled on {plainDay(p.reversed.date)}: {p.reversed.reason}</Text> : null}
    </View>
  )
}

/**
 * Gets a PDF that already exists (never creates an issue) and opens the share sheet. Used by "Print again / Share PDF".
 * Keeps the downloaded file so a second press only shares it again.
 */
export const SharePdfButton: React.FC<{ label?: string; title: string; fetchPdf: () => Promise<string>; tone?: 'primary' | 'plain' }> = ({ label = 'Print again / Share PDF', title, fetchPdf, tone = 'primary' }) => {
  const held = useRef<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [step, setStep] = useState('')
  const act = useOnce()
  const go = () => act.run(async () => {
    setError(null)
    try {
      if (!held.current) { setStep('Getting the PDF...'); held.current = await fetchPdf() }
      setStep('')
      await sharePdf(held.current, title)
    } catch (e) { setError(errText(e)) } finally { setStep('') }
  })
  return (
    <View style={{ gap: 6 }}>
      <Btn label={error ? 'Try again' : label} tone={tone} busy={act.busy} onPress={go} />
      {step ? <Muted text={step} /> : null}
      <Err text={error} />
    </View>
  )
}

/**
 * The small sheet: reads the preview, says what will happen, and on "Issue and open PDF" records the issue, downloads the
 * PDF and opens the share sheet. If recording worked but the PDF could not be fetched, "Try again" only fetches the PDF
 * again (it keeps the issue number), so nothing is ever issued twice.
 */
export const IssueDocumentSheet: React.FC<{ kind: FinDocKind; id: number; onClose: () => void; onIssued?: () => void }> = ({ kind, id, onClose, onIssued }) => {
  const { s } = useFin()
  const pv = useLoad(() => financeApi.documentPreview(kind, id), [kind, id])
  const issuedRef = useRef<FinDocIssued | null>(null)
  const fileRef = useRef<string | null>(null)
  const [issued, setIssued] = useState<FinDocIssued | null>(null)
  const [got, setGot] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [step, setStep] = useState('')
  const act = useOnce()

  const go = () => act.run(async () => {
    setError(null)
    try {
      let rec = issuedRef.current
      if (!rec) {
        setStep('Recording the document...')
        rec = await financeApi.issueDocument(kind, id)
        issuedRef.current = rec; setIssued(rec)
        onIssued?.()
      }
      if (!fileRef.current) {
        setStep('Getting the PDF...')
        fileRef.current = await financeApi.downloadDocumentPdf(kind, id, rec.issue_id, rec.number || DOC_NAME[kind])
      }
      setGot(true); setStep('')
      await sharePdf(fileRef.current, rec.number || DOC_KIND_WORDS[kind])
    } catch (e) {
      setError(errText(e))
    } finally { setStep('') }
  })

  const p = pv.data
  return (
    <Sheet title={DOC_KIND_WORDS[kind]} onClose={act.busy ? () => undefined : onClose}>
      <Async state={pv}>{() => p ? (
        <>
          {!issued ? (
            <>
              <Text style={[s.line, { fontSize: 16, fontWeight: '800' }]}>{issueSentence(kind, p)}</Text>
              <PreviewFields p={p} />
              <Text style={s.hint}>{"Issuing is recorded in Finance's private record."}</Text>
            </>
          ) : (
            <>
              <Banner text={got
                ? `Done. ${issued.number ? `${issued.number} - ` : ''}${issued.status === 'cancelled' ? 'CANCELLED' : issued.status === 'duplicate' ? `DUPLICATE (copy ${issued.copy_no})` : 'ORIGINAL'}. Use the share sheet to save, print or send the PDF.`
                  : 'The document is recorded, but the PDF did not come through yet.'} />
              {!got ? <Text style={s.hint}>{'Press "Try again". Nothing will be issued a second time.'}</Text> : null}
              {got && canConfirmKind(kind) ? <ConfirmLinkPanel kind={kind} id={id} party={issued.party_name} cancelled={issued.status === 'cancelled'} /> : null}
            </>
          )}
          <Err text={error} />
          {step ? <Muted text={step} /> : null}
          <Btn label={got ? 'Share the PDF again' : issued || error ? 'Try again' : 'Issue and open PDF'} busy={act.busy} onPress={go} />
          <Btn label={got ? 'Close' : 'Cancel'} tone="plain" disabled={act.busy} onPress={onClose} />
        </>
      ) : null}</Async>
    </Sheet>
  )
}

/** A button that opens the sheet above. Put it wherever a line or an advance can have a document. */
export const DocumentButton: React.FC<{ kind: FinDocKind; id: number; label?: string; primary?: boolean; onIssued?: () => void }> = ({ kind, id, label, primary, onIssued }) => {
  const [open, setOpen] = useState(false)
  return (
    <>
      <TourTarget id="fin.issue_document"><Btn label={label || DOC_KIND_WORDS[kind]} tone={primary ? 'primary' : 'plain'} small={!primary} onPress={() => setOpen(true)} /></TourTarget>
      {open ? <IssueDocumentSheet kind={kind} id={id} onClose={() => setOpen(false)} onIssued={onIssued} /> : null}
    </>
  )
}
