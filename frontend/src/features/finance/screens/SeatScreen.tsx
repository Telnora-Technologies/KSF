import React, { useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { router } from 'expo-router'
import { SecPage } from '../../secretariat/components/ui'
import { TourTarget } from '../../tutor/TourTarget'
import { useRoleRefresh } from '../../../contexts/RoleRefreshContext'
import { financeApi, FinSeat, FinSeatPerson, FinSeatProposal } from '../financeApi'
import { Async, Banner, Btn, Card, ConfirmSheet, Empty, Err, Field, Group, Pill, Sheet, errText, useFin, useLoad, useOnce, whenLabel } from '../ui'

// The protected Finance seat: who holds it, the seat code, changes waiting for an answer, handing the seat over, and (only when
// the server allows it) removing the other holder. This screen is NOT behind the Finance gate: the seat routes work from any
// phone, so a holder on a new phone can still reach it. The seat code is typed, sent once, and wiped from the screen at once.
// It is never kept and never logged.

const MIN_CODE = 6
const MAX_CODE = 12

/** A sheet that asks for the seat code (and anything extra) and calls onSubmit with the code. The code is wiped after every try. */
const CodeSheet: React.FC<{
  title: string; text?: string; confirm: string; tone?: 'primary' | 'success' | 'danger'
  extra?: React.ReactNode; check?: () => string | null
  onClose: () => void; onSubmit: (code: string) => Promise<void>
}> = ({ title, text, confirm, tone = 'primary', extra, check, onClose, onSubmit }) => {
  const { s } = useFin()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const { busy, run } = useOnce()
  const go = () => run(async () => {
    const problem = check ? check() : null
    if (problem) { setError(problem); return }
    if (code.length < MIN_CODE || code.length > MAX_CODE) { setError(`Your seat code is ${MIN_CODE} to ${MAX_CODE} letters or numbers.`); return }
    setError(null)
    const sent = code
    setCode('')
    try { await onSubmit(sent); onClose() } catch (e) { setError(errText(e)) }
  })
  return (
    <Sheet title={title} onClose={busy ? () => undefined : onClose}>
      {text ? <Text style={[s.line, { fontWeight: '700' }]}>{text}</Text> : null}
      {extra}
      <Field label="Your seat code" value={code} onChangeText={setCode} secureTextEntry autoCapitalize="none" autoCorrect={false} maxLength={MAX_CODE} />
      <Err text={error} />
      <Btn label={confirm} tone={tone} busy={busy} onPress={go} />
      <Btn label="Not now" tone="plain" disabled={busy} onPress={onClose} />
    </Sheet>
  )
}

const names = (list: string[]) => list.join(', ')

/** Sends one harmless test email so the owner can see the mail settings work. Green when it went out, amber when not. */
const AlertEmails: React.FC = () => {
  const { s } = useFin()
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const { busy, run } = useOnce()
  const send = () => run(async () => {
    setResult(null)
    try {
      const r = await financeApi.sendTestEmail()
      const to = r?.addresses && r.addresses.length ? ` (${r.addresses.join(', ')})` : ''
      setResult({ ok: true, text: `${r?.message || 'Test email sent.'}${to}` })
    } catch (e) {
      setResult({ ok: false, text: errText(e) })
    }
  })
  return (
    <TourTarget id="fin.seat_test_email">
      <Card title="Alert emails">
        <Text style={s.hint}>Finance alerts are also emailed to the owner&apos;s private addresses.</Text>
        <Btn label="Send a test email" busy={busy} onPress={send} />
        {result ? (
          <Card tone={result.ok ? 'green' : 'amber'}>
            <Text style={s.line}>{result.text}</Text>
          </Card>
        ) : null}
      </Card>
    </TourTarget>
  )
}

const SeatBody: React.FC<{ seat: FinSeat; reload: () => void }> = ({ seat, reload }) => {
  const { s, theme } = useFin()
  const { refreshNow } = useRoleRefresh()
  const [note, setNote] = useState('')
  const [approving, setApproving] = useState<FinSeatProposal | null>(null)
  const [refusing, setRefusing] = useState<FinSeatProposal | null>(null)
  const [handStep, setHandStep] = useState<'' | 'confirm' | 'code'>('')
  const [handedOver, setHandedOver] = useState('')
  const [removing, setRemoving] = useState<FinSeatPerson | null>(null)
  const [removeReason, setRemoveReason] = useState('')

  // change my seat code
  const [oldCode, setOldCode] = useState('')
  const [newCode, setNewCode] = useState('')
  const [again, setAgain] = useState('')
  const [codeError, setCodeError] = useState<string | null>(null)
  const changing = useOnce()
  const lock = useRef(false)

  if (handedOver) {
    return (
      <View style={{ gap: 12 }}>
        <Card tone="green">
          <Text style={s.cardTitle}>Your seat is empty</Text>
          <Text style={s.line}>{handedOver}</Text>
        </Card>
        <Btn label="Back to the main screen" onPress={() => router.replace('/(app)/dashboard' as any)} />
      </View>
    )
  }

  const changeCode = () => changing.run(async () => {
    if (lock.current) return
    if (newCode.length < MIN_CODE || newCode.length > MAX_CODE) { setCodeError(`Your new seat code must be ${MIN_CODE} to ${MAX_CODE} letters or numbers.`); return }
    if (newCode !== again) { setCodeError('The two new codes are not the same. Please type them again.'); return }
    lock.current = true
    setCodeError(null)
    const o = oldCode; const n = newCode
    setOldCode(''); setNewCode(''); setAgain('')
    try {
      await financeApi.changeSeatCode(o, n)
      setNote('Your seat code is changed.')
      reload()
    } catch (e) {
      setCodeError(errText(e))
    } finally {
      lock.current = false
    }
  })

  const removeCheck = (): string | null => {
    const t = removeReason.trim()
    if (t.length < 3) return 'Please write why, at least 3 letters.'
    if (t.length > 255) return 'Please keep the reason to 255 letters or fewer.'
    return null
  }

  return (
    <View style={{ gap: 12 }}>
      <Banner tone="good" text={note} onClose={() => setNote('')} />

      <TourTarget id="fin.seat_holders">
        <Card title="Who holds the Finance seat">
          {seat.holders.length === 0 ? <Text style={s.line}>Nobody holds the seat yet.</Text> : seat.holders.map((h) => (
            <View key={h.id} style={[s.row, { minHeight: 44 }]}>
              <Text style={[s.line, { flex: 1, fontSize: 15, fontWeight: '700' }]}>{h.name}</Text>
              {h.is_me ? <Pill text="You" tone="blue" /> : null}
            </View>
          ))}
          <Text style={s.hint}>At most {seat.max_holders || 2} people can hold it.</Text>
        </Card>
      </TourTarget>

      <TourTarget id="fin.seat_code">
        <Card title="Change my seat code">
          <Text style={s.hint}>Your seat code is {MIN_CODE} to {MAX_CODE} characters. Nobody else can see it.</Text>
          <Field label="Old seat code" value={oldCode} onChangeText={setOldCode} secureTextEntry autoCapitalize="none" autoCorrect={false} maxLength={MAX_CODE} />
          <Field label="New seat code" value={newCode} onChangeText={setNewCode} secureTextEntry autoCapitalize="none" autoCorrect={false} maxLength={MAX_CODE} />
          <Field label="Type the new seat code again" value={again} onChangeText={setAgain} secureTextEntry autoCapitalize="none" autoCorrect={false} maxLength={MAX_CODE} />
          <Err text={codeError} />
          <Btn label="Save new seat code" busy={changing.busy} onPress={changeCode} />
        </Card>
      </TourTarget>

      <TourTarget id="fin.seat_pending">
        <View style={{ gap: 10 }}>
          <Group text="Changes waiting for an answer" />
          {seat.pending.length === 0 ? <Empty text="No seat change is waiting." /> : seat.pending.map((p) => (
            <Card key={p.id} tone="amber">
              <Text style={s.cardTitle}>{p.message}</Text>
              {p.reason ? <Text style={s.line}>Reason: {p.reason}</Text> : null}
              {p.needed_from.length > 0 ? <Text style={s.line}>Still has to answer: {names(p.needed_from)}</Text> : null}
              {p.approved_by.length > 0 ? <Text style={s.line}>Approved by: {names(p.approved_by)}</Text> : null}
              {p.refused_by.length > 0 ? <Text style={s.line}>Refused by: {names(p.refused_by)}</Text> : null}
              <Text style={s.meta}>Asked {whenLabel(p.created_at)}. Runs out {whenLabel(p.expires_at)}.</Text>
              {p.about_me ? <Text style={[s.line, { fontWeight: '700' }]}>This is about your own seat. The other holder decides.</Text> : null}
              {p.my_decision ? <Text style={[s.line, { fontWeight: '700' }]}>You answered.</Text> : null}
              {p.can_decide ? (
                <View style={s.row}>
                  <Btn label="Approve" tone="success" flex onPress={() => setApproving(p)} />
                  <Btn label="Refuse" tone="danger" flex onPress={() => setRefusing(p)} />
                </View>
              ) : null}
            </Card>
          ))}
        </View>
      </TourTarget>

      <AlertEmails />

      <TourTarget id="fin.seat_handover">
        <View style={[s.card, { borderColor: theme.colors.error }]}>
          <Text style={[s.cardTitle, { color: theme.colors.error }]}>Hand over my seat</Text>
          <Text style={s.line}>Use this when you will no longer be a Finance holder. Your seat will be empty at once and you will lose Finance.</Text>
          <Btn label="Hand over my seat" tone="danger" onPress={() => setHandStep('confirm')} />
        </View>
      </TourTarget>

      {seat.can_remove_other ? seat.others.map((o) => (
        <View key={o.id} style={[s.card, { borderColor: theme.colors.error }]}>
          <Text style={[s.cardTitle, { color: theme.colors.error }]}>Remove {o.name}</Text>
          <Text style={s.line}>Use this only if they have left, cannot be reached or have died. It is kept on record and the owner is told.</Text>
          <Btn label={`Remove ${o.name}`} tone="danger" onPress={() => { setRemoveReason(''); setRemoving(o) }} />
        </View>
      )) : null}

      {approving ? (
        <CodeSheet title="Approve this change" text={approving.message} confirm="Approve" tone="success"
          onClose={() => setApproving(null)}
          onSubmit={async (code) => { const r = await financeApi.approveProposal(approving.id, code); setNote(r?.message || 'You approved it.'); reload() }} />
      ) : null}

      {refusing ? (
        <ConfirmSheet title="Refuse this change?" text={refusing.message} confirm="Yes, refuse" tone="danger"
          onClose={() => setRefusing(null)}
          onConfirm={async () => { const r = await financeApi.refuseProposal(refusing.id); setRefusing(null); setNote(r?.message || 'You refused it.'); reload() }} />
      ) : null}

      {handStep === 'confirm' ? (
        <ConfirmSheet title="Hand over my seat?" text="Your seat will be empty at once and you will lose Finance. You cannot undo this yourself."
          confirm="Yes, continue" tone="danger" onClose={() => setHandStep('')}
          onConfirm={async () => { setHandStep('code') }} />
      ) : null}

      {handStep === 'code' ? (
        <CodeSheet title="Hand over my seat" text="Type your seat code to hand over your seat." confirm="Hand over my seat" tone="danger"
          onClose={() => setHandStep('')}
          onSubmit={async (code) => {
            const r = await financeApi.handover(code)
            setHandedOver(r?.message || 'Your seat is handed over. You no longer hold Finance.')
            void refreshNow()
          }} />
      ) : null}

      {removing ? (
        <CodeSheet title={`Remove ${removing.name}`} text="Use this only if they have left, cannot be reached or have died. It is kept on record and the owner is told."
          confirm={`Remove ${removing.name}`} tone="danger" check={removeCheck}
          extra={<Field label="Why (3 to 255 letters)" value={removeReason} onChangeText={setRemoveReason} multiline maxLength={255} hint={`${removeReason.trim().length}/255`} />}
          onClose={() => setRemoving(null)}
          onSubmit={async (code) => { const r = await financeApi.removeOther(removing.id, code, removeReason.trim()); setNote(r?.message || `${removing.name} is removed.`); reload() }} />
      ) : null}
    </View>
  )
}

const SeatScreen = () => {
  const seat = useLoad(() => financeApi.seat(), [])
  return (
    <SecPage title="Seat" subtitle="The protected Finance seat" icon="key" refreshing={seat.loading && !!seat.data} onRefresh={seat.reload}>
      <Async state={seat}>{(d) => <SeatBody seat={d} reload={seat.reload} />}</Async>
    </SecPage>
  )
}

export default SeatScreen
