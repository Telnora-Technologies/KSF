import React, { useEffect, useState } from 'react'
import { View, Text, Alert } from 'react-native'
import {
  useGetSecDocumentQuery, useUpdateSecDocumentMutation, useSubmitSecDocumentMutation, useWithdrawSecDocumentMutation, usePreviewSecAudienceMutation,
} from '../../../state/features/apiSlice'
import type { SecDocument } from '../../../types'
import { audienceWords, DeliverPicker } from './AudiencePicker'
import { Btn, Field, Loading, ReasonSheet, Sheet, useSecRole, useSecStyles } from './ui'
import { errText, fmtDateTimeLong, shareText } from '../utils'
import { TourModalScope, TourTarget } from '../../tutor/TourTarget'

// One letter, memo or circular. The Secretary edits a draft and SENDS it directly (no Admin approval step: the
// Admin receives it like everyone else). An old letter that was left "awaiting" is shown as Ready to send.
// A sent one shows its reference number and can be shared.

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
  const { isSecretary } = useSecRole()
  const { data: d, isLoading } = useGetSecDocumentQuery(id)
  const [update, { isLoading: saving }] = useUpdateSecDocumentMutation()
  const [submit, { isLoading: submitting }] = useSubmitSecDocumentMutation()
  const [withdraw, { isLoading: withdrawing }] = useWithdrawSecDocumentMutation()
  const [preview] = usePreviewSecAudienceMutation()
  const [to, setTo] = useState('')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [deliver, setDeliver] = useState('') // who in KSF receives a letter or memo in the app (empty = nobody)
  const [ask, setAsk] = useState<null | 'withdraw'>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { if (d) { setTo(d.to ?? ''); setSubject(d.subject); setBody(d.body); setDeliver(d.kind === 'circular' ? '' : d.audience ?? '') } }, [d?.id, d?.updated_at])

  const finish = (text: string, bad = false) => { onMessage(text, bad); onClose() }
  // a letter or memo: 'none' takes the people in KSF off again (a circular keeps its own audience)
  const save = async () => update({ id, to, subject, body, ...(d && d.kind !== 'circular' ? { audience: deliver && deliver !== 'user:' ? deliver : 'none' } : {}) }).unwrap()

  if (isLoading || !d) return <Sheet title="Letter" onClose={onClose}><Loading /></Sheet>

  if (ask === 'withdraw') {
    return (
      <ReasonSheet title="Withdraw this document" label="Why is it withdrawn? It stays in the record." confirmLabel="Withdraw (with this reason)" busy={withdrawing}
        onClose={() => setAsk(null)}
        onConfirm={async (reason) => { try { const r = await withdraw({ id, reason }).unwrap(); finish(r.message || 'Withdrawn. It stays in the record.') } catch (e) { finish(errText(e), true) } }} />
    )
  }

  const readyToSend = d.status === 'draft' || d.status === 'awaiting'
  const editable = readyToSend && isSecretary
  const stillBlank = /\[[a-z_]+\]/.test(body)

  const doSend = async () => {
    setError(null)
    try {
      await save()
      const r = await submit(id).unwrap()
      finish(r.message)
    } catch (e) { setError(errText(e)) }
  }
  const send = async () => {
    setError(null)
    let who = ''
    if (d.kind !== 'circular' && deliver && deliver !== 'user:') {
      try {
        const p = await preview(deliver).unwrap()
        who = p.count === 0 ? '' : p.count <= 2 ? p.names.slice(0, p.count).join(' and ') : `${p.names[0]} and ${p.count - 1} others`
      } catch (e) { setError(errText(e)); return }
    }
    Alert.alert(
      'Send now?',
      `Send this letter now${who ? ` to ${who}` : ''}? It will be numbered KSF-... and cannot be changed after sending.`,
      [{ text: 'Cancel', style: 'cancel' }, { text: 'Send', onPress: doSend }],
    )
  }

  return (
    <Sheet title={d.kind === 'circular' ? 'Circular' : d.kind === 'memo' ? 'Memo' : 'Letter'} onClose={onClose}>
      <Text style={s.meta}>
        {d.status === 'draft' ? 'Draft' : d.status === 'awaiting' ? 'Ready to send' : d.status === 'sealed' ? 'Sent' : 'Withdrawn'}
        {' · written by '}{d.creator_name}
      </Text>
      {d.status === 'withdrawn' ? <Text style={s.error}>Withdrawn: {d.withdrawn_reason}</Text> : null}

      {editable ? (
        <>
          {d.kind !== 'circular' && <TourTarget id="sec.letter_written_to"><Field label="To" value={to} onChangeText={setTo} /></TourTarget>}
          <Field label="Subject" value={subject} onChangeText={setSubject} />
          <Field label="The words" value={body} onChangeText={setBody} multiline style={{ minHeight: 200 }} />
          {stillBlank ? <Text style={[s.hint, { color: theme.colors.warning, fontWeight: '800' }]}>Some blanks are still in square brackets, like [name]. Fill them in before sending.</Text> : null}
          {d.kind === 'circular' ? <Text style={s.meta}>Goes to: {audienceWords(d.audience)}</Text> : (
            <>
              <TourTarget id="sec.letter_deliver_to"><View style={{ gap: 10 }}>
              <Text style={s.label}>Deliver to people in KSF</Text>
              <DeliverPicker value={deliver} onChange={setDeliver} />
              </View></TourTarget>
            </>
          )}
          {error ? <Text style={s.error}>{error}</Text> : null}
          <Btn label="Save my changes" tone="plain" busy={saving} onPress={async () => { try { await save(); onMessage('Saved.') ; onClose() } catch (e) { setError(errText(e)) } }} />
          <TourModalScope><TourTarget id="sec.letters_send"><Btn label="Send" tone="success" busy={submitting || saving} disabled={stillBlank} onPress={send} /></TourTarget></TourModalScope>
        </>
      ) : (
        <LetterPaper d={d} />
      )}

      {d.status === 'sealed' && d.kind !== 'circular' && (d.recipient_count ?? 0) > 0 ? <Text style={s.meta}>Delivered to {d.recipient_count} {d.recipient_count === 1 ? 'person' : 'people'} in KSF. They find it under Letters for me.</Text> : null}
      {d.status === 'sealed' && <Btn label="Share this letter" tone="primary" onPress={() => shareText(d.subject, letterAsText(d))} />}
      {(d.status === 'draft' || d.status === 'awaiting' || d.status === 'sealed') && isSecretary && (
        <Btn label="Withdraw (with a reason)" tone="danger" onPress={() => setAsk('withdraw')} />
      )}
    </Sheet>
  )
}
