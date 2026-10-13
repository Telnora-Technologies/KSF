import React, { useEffect, useState } from 'react'
import { View, Text } from 'react-native'
import {
  useGetSecDocumentQuery, useUpdateSecDocumentMutation, useSubmitSecDocumentMutation, useApproveSecDocumentMutation,
  useReturnSecDocumentMutation, useWithdrawSecDocumentMutation,
} from '../../../state/features/apiSlice'
import type { SecDocument } from '../../../types'
import { audienceWords } from './AudiencePicker'
import { Btn, Field, Loading, ReasonSheet, Sheet, useSecRole, useSecStyles } from './ui'
import { errText, fmtDateTimeLong, shareText } from '../utils'
import { TourModalScope, TourTarget } from '../../tutor/TourTarget'

// One letter, memo or circular. A draft can be edited and sent; a letter waiting for approval can be
// approved or sent back by the Admin (only the Admin); a sealed one shows its reference number and can be shared.

export const letterAsText = (d: SecDocument): string =>
  [
    'KOINONIA SPECIAL FORCES',
    d.ref_code ? `Ref: ${d.ref_code}` : '',
    d.sealed_at ? `Date: ${fmtDateTimeLong(d.sealed_at)}` : '',
    d.to ? `\nTo: ${d.to}` : '',
    `\nSubject: ${d.subject}`,
    `\n${d.body}`,
    d.footer ? `\n${d.footer}` : '',
  ].filter(Boolean).join('\n')

const LetterPaper: React.FC<{ d: SecDocument }> = ({ d }) => {
  const { s } = useSecStyles()
  return (
    <View style={{ backgroundColor: '#FFFFFF', borderRadius: 8, padding: 16, gap: 8, borderWidth: 1, borderColor: '#D1D5DB' }}>
      <Text style={{ textAlign: 'center', fontWeight: '900', fontSize: 15, letterSpacing: 1, color: '#111827' }}>KOINONIA SPECIAL FORCES</Text>
      {d.ref_code ? <Text style={{ fontWeight: '800', color: '#111827' }}>Ref: {d.ref_code}</Text> : null}
      {d.sealed_at ? <Text style={{ color: '#374151', fontSize: 12 }}>{fmtDateTimeLong(d.sealed_at)}</Text> : null}
      {d.to ? <Text style={{ color: '#111827' }}>To: {d.to}</Text> : null}
      {d.kind === 'circular' ? <Text style={{ color: '#374151', fontSize: 12 }}>For: {audienceWords(d.audience)}</Text> : null}
      <Text style={{ fontWeight: '800', color: '#111827', textDecorationLine: 'underline' }}>{d.subject}</Text>
      <Text style={[s.body, { color: '#111827' }]} selectable>{d.body}</Text>
      {d.footer ? <Text style={{ color: '#374151', fontSize: 12, fontStyle: 'italic' }}>{d.footer}</Text> : null}
    </View>
  )
}

export const LetterSheet: React.FC<{ id: number; onClose: () => void; onMessage: (t: string, bad?: boolean) => void }> = ({ id, onClose, onMessage }) => {
  const { theme, s } = useSecStyles()
  const { isAdmin, isSecretary } = useSecRole()
  const { data: d, isLoading } = useGetSecDocumentQuery(id)
  const [update, { isLoading: saving }] = useUpdateSecDocumentMutation()
  const [submit, { isLoading: submitting }] = useSubmitSecDocumentMutation()
  const [approve, { isLoading: approving }] = useApproveSecDocumentMutation()
  const [sendBack, { isLoading: returning }] = useReturnSecDocumentMutation()
  const [withdraw, { isLoading: withdrawing }] = useWithdrawSecDocumentMutation()
  const [to, setTo] = useState('')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [ask, setAsk] = useState<null | 'back' | 'withdraw'>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { if (d) { setTo(d.to ?? ''); setSubject(d.subject); setBody(d.body) } }, [d?.id, d?.updated_at])

  const finish = (text: string, bad = false) => { onMessage(text, bad); onClose() }
  const save = async () => update({ id, to, subject, body }).unwrap()

  if (isLoading || !d) return <Sheet title="Letter" onClose={onClose}><Loading /></Sheet>

  if (ask === 'back') {
    return (
      <ReasonSheet title="Send it back" label="What should the Secretary change?" confirmLabel="Send back with this note" tone="primary" busy={returning}
        onClose={() => setAsk(null)}
        onConfirm={async (note) => { try { const r = await sendBack({ id, note }).unwrap(); finish(r.message || 'Sent back to the Secretary.') } catch (e) { finish(errText(e), true) } }} />
    )
  }
  if (ask === 'withdraw') {
    return (
      <ReasonSheet title="Withdraw this document" label="Why is it withdrawn? It stays in the record." confirmLabel="Withdraw (with this reason)" busy={withdrawing}
        onClose={() => setAsk(null)}
        onConfirm={async (reason) => { try { const r = await withdraw({ id, reason }).unwrap(); finish(r.message || 'Withdrawn. It stays in the record.') } catch (e) { finish(errText(e), true) } }} />
    )
  }

  const editable = d.status === 'draft' && (isSecretary || isAdmin)
  const sendsAtOnce = isAdmin || d.kind === 'circular'
  const stillBlank = /\[[a-z_]+\]/.test(body)

  const send = async () => {
    setError(null)
    try {
      await save()
      const r = await submit(id).unwrap()
      finish(r.message)
    } catch (e) { setError(errText(e)) }
  }

  return (
    <Sheet title={d.kind === 'circular' ? 'Circular' : d.kind === 'memo' ? 'Memo' : 'Letter'} onClose={onClose}>
      <Text style={s.meta}>
        {d.status === 'draft' ? 'Draft' : d.status === 'awaiting' ? 'Waiting for the Admin to approve' : d.status === 'sealed' ? 'Approved and sent' : 'Withdrawn'}
        {' · written by '}{d.creator_name}
      </Text>
      {d.status === 'draft' && d.return_note ? (
        <View style={[s.card, { borderColor: theme.colors.warning, backgroundColor: '#FFFBEB' }]}>
          <Text style={[s.title, { color: '#92400E' }]}>The Admin sent it back</Text>
          <Text style={{ color: '#1F2937' }}>{d.return_note}</Text>
        </View>
      ) : null}
      {d.status === 'withdrawn' ? <Text style={s.error}>Withdrawn: {d.withdrawn_reason}</Text> : null}

      {editable ? (
        <>
          {d.kind !== 'circular' && <Field label="To" value={to} onChangeText={setTo} />}
          <Field label="Subject" value={subject} onChangeText={setSubject} />
          <Field label="The words" value={body} onChangeText={setBody} multiline style={{ minHeight: 200 }} />
          {stillBlank ? <Text style={[s.hint, { color: theme.colors.warning, fontWeight: '800' }]}>Some blanks are still in square brackets, like [name]. Fill them in before sending.</Text> : null}
          {d.kind === 'circular' ? <Text style={s.meta}>Goes to: {audienceWords(d.audience)}</Text> : null}
          {error ? <Text style={s.error}>{error}</Text> : null}
          <Btn label="Save my changes" tone="plain" busy={saving} onPress={async () => { try { await save(); onMessage('Saved.') ; onClose() } catch (e) { setError(errText(e)) } }} />
          <TourModalScope><TourTarget id="sec.letters_send"><Btn label={sendsAtOnce ? 'Send now' : 'Send for approval'} tone="success" busy={submitting || saving} disabled={stillBlank} onPress={send} /></TourTarget></TourModalScope>
        </>
      ) : (
        <LetterPaper d={d} />
      )}

      {d.status === 'awaiting' && isAdmin && (
        <>
          <Btn label="Approve and send" tone="success" busy={approving} onPress={async () => { try { const r = await approve(id).unwrap(); finish(r.message) } catch (e) { setError(errText(e)) } }} />
          <Btn label="Send back with a note" tone="plain" onPress={() => setAsk('back')} />
          {error ? <Text style={s.error}>{error}</Text> : null}
        </>
      )}
      {d.status === 'sealed' && <Btn label="Share this letter" tone="primary" onPress={() => shareText(d.subject, letterAsText(d))} />}
      {(d.status === 'draft' || d.status === 'awaiting' || d.status === 'sealed') && (isSecretary || isAdmin) && (
        <Btn label="Withdraw (with a reason)" tone="danger" onPress={() => setAsk('withdraw')} />
      )}
    </Sheet>
  )
}
