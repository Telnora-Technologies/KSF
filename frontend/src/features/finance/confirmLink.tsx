import React, { useState } from 'react'
import { Share, Text, TextInput, View } from 'react-native'
import { TourTarget } from '../tutor/TourTarget'
import { financeApi, FinConfirmLinkMade, FinDocKind, FinPayeeConfirmation } from './financeApi'
import { Async, Btn, Err, Muted, Pill, Sheet, errText, useFin, useLoad, useOnce, whenLabel } from './ui'

// The payee confirms by link. A person who was paid usually has no app. The Steward makes a private link for a payment
// voucher or an advance slip, sends it himself (WhatsApp, SMS or email: this app never sends it) and the person opens
// it on their own phone. The address of the link is shown ONLY inside the sheet that opens when it is made. It is never
// kept, never shown again and never put in a list. The server cannot give it back either.
// (There is no clipboard module in this app, so "Share or copy" opens the phone's own share list, which has Copy in it.)

/** True for the two kinds that can have a confirm link. */
export const canConfirmKind = (k: FinDocKind): boolean => k === 'voucher' || k === 'advance'

/** The small coloured line that says where the confirmation stands. Null when there is nothing worth saying. */
export const ConfirmPill: React.FC<{ c?: FinPayeeConfirmation | null; party?: string }> = ({ c, party }) => {
  if (!c) return null
  const who = (c.typed_name || party || 'the person').trim()
  switch (c.status) {
    case 'open': return <Pill text={`Waiting for ${party || 'the person'} to confirm`} tone="amber" />
    case 'confirmed': return <Pill text={`Confirmed by ${who}${c.responded_at ? ` on ${whenLabel(c.responded_at)}` : ''}`} tone="green" />
    case 'disputed': return <Pill text={`Disputed${c.dispute_note ? `: ${c.dispute_note}` : ''}`} tone="red" />
    case 'expired': return <Pill text="Link expired" tone="gray" />
    default: return null
  }
}

/** The sheet that shows a new link once. Closing it forgets the address. */
const ConfirmLinkSheet: React.FC<{ made: FinConfirmLinkMade; onClose: () => void }> = ({ made, onClose }) => {
  const { s } = useFin()
  const [error, setError] = useState<string | null>(null)
  const name = made.party_name || 'the person'
  const share = async () => {
    setError(null)
    try {
      await Share.share({ message: `Koinonia Special Forces: please confirm the payment ${made.number}. ${made.url}` })
    } catch (e) { setError(errText(e)) }
  }
  return (
    <Sheet title="Confirm link" onClose={onClose}>
      <Text style={[s.line, { fontSize: 16, fontWeight: '800' }]}>{`Send this to ${name}. It works for ${made.days} days.`}</Text>
      <TextInput value={made.url} editable={false} selectTextOnFocus multiline accessibilityLabel="The confirm link"
        style={{ borderWidth: 1, borderColor: '#D1D5DB', borderRadius: 10, padding: 10, fontSize: 13, color: '#111827', backgroundColor: '#F9FAFB' }} />
      <Btn label="Share or copy the link" onPress={share} />
      <Muted text="In the list that opens, choose WhatsApp, Messages or Email to send it, or Copy to copy it." />
      {made.replaced ? <Muted text="The older link for this document does not work any more." /> : null}
      <Text style={[s.line, { color: '#92400E', fontWeight: '700' }]}>You will not see this link again after you close this. If you lose it, make a new one.</Text>
      <Err text={error} />
      <Btn label="Close" tone="plain" onPress={onClose} />
    </Sheet>
  )
}

/**
 * "Get confirm link" for one voucher or advance slip, with where the confirmation stands.
 * Never shown for a receipt; says so plainly for a cancelled document.
 */
export const ConfirmLinkPanel: React.FC<{ kind: FinDocKind; id: number; party?: string; cancelled?: boolean; onChanged?: () => void }> = ({ kind, id, party, cancelled, onChanged }) => {
  const { s } = useFin()
  const st = useLoad(() => (canConfirmKind(kind) && !cancelled ? financeApi.confirmLinkStatus(kind, id) : Promise.resolve(null as FinPayeeConfirmation | null)), [kind, id, cancelled])
  const [made, setMade] = useState<FinConfirmLinkMade | null>(null)
  const [error, setError] = useState<string | null>(null)
  const act = useOnce()
  if (!canConfirmKind(kind)) return null
  if (cancelled) return <Muted text="This document was cancelled, so it cannot be confirmed." />
  const make = () => act.run(async () => {
    setError(null)
    try { setMade(await financeApi.makeConfirmLink(kind, id)); st.reload(); onChanged?.() } catch (e) { setError(errText(e)) }
  })
  const withdraw = () => act.run(async () => {
    setError(null)
    try { await financeApi.withdrawConfirmLink(kind, id); st.reload(); onChanged?.() } catch (e) { setError(errText(e)) }
  })
  return (
    <View style={[s.card, { gap: 8 }]}>
      <Text style={[s.line, { fontWeight: '800' }]}>Payee confirmation</Text>
      <Async state={st}>{(c) => {
        const status = c?.status || 'none'
        const fresh = status === 'none' || status === 'withdrawn'
        return (
          <>
            <View style={s.chipRow}>
              <ConfirmPill c={c} party={party} />
            </View>
            {fresh ? <Text style={s.meta}>{status === 'withdrawn' ? 'The last link was taken back.' : 'No link has been made yet.'}</Text> : null}
            {status === 'open' && c?.expires_at ? <Muted text={`The link works until ${whenLabel(c.expires_at)}.`} /> : null}
            {status === 'disputed' ? <Muted text="Look at the document, correct it if needed, then make a new link." /> : null}
            {status !== 'confirmed' ? (
              <TourTarget id="fin.confirm_link"><Btn label={fresh ? 'Get confirm link' : 'Make a new link'} tone={fresh ? 'primary' : 'plain'} small busy={act.busy} onPress={make} /></TourTarget>
            ) : <Muted text="It is also printed under the signatures when you print the document again." />}
            {status === 'open' ? <Btn label="Take the link back" tone="plain" small busy={act.busy} onPress={withdraw} /> : null}
          </>
        )
      }}</Async>
      <Err text={error} />
      {made ? <ConfirmLinkSheet made={made} onClose={() => setMade(null)} /> : null}
    </View>
  )
}
