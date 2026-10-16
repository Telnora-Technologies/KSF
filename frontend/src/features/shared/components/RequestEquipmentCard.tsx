import React, { useEffect, useState } from 'react'
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, TextInput } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { useAppTheme } from '../../../theme/useAppTheme'
import { TourTarget } from '../../tutor/TourTarget'
import {
  useGetEquipmentRequestOptionsQuery,
  useGetMyEquipmentRequestsQuery,
  useAskForEquipmentMutation,
  useMarkEquipmentReceivedMutation,
} from '../../../state/features/apiSlice'
import { RootState } from '../../../state/store'

// "Request equipment": anyone on an operation (Gideon, team lead or field officer) can ask the Guardian for
// what the team needs. The server decides who may ask, so the card is hidden when the person has no operation
// to ask for. The Guardian decides; the person is told and can follow it under "My requests".
// Twin of the web's RequestEquipment component.

interface Line { name: string; quantity: number; picking: boolean }

const newLine = (): Line => ({ name: '', quantity: 1, picking: false })

const dayOf = (iso?: string): string => {
  if (!iso) return ''
  const d = new Date(iso)
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString()
}

const statusOf = (status: string, handedToRequester?: boolean, receivedAt?: string): { label: string; color: string } => {
  switch (status) {
    case 'requested': return { label: 'Waiting for the Guardian', color: '#B45309' }
    case 'issued': {
      if (handedToRequester) return { label: 'Approved - handed to you. Confirm it on your home screen.', color: '#047857' }
      if (receivedAt) return { label: `Approved - you confirmed it arrived ${dayOf(receivedAt)}`.trim(), color: '#047857' }
      return { label: 'Approved - items are with the operation', color: '#047857' }
    }
    case 'approved': return { label: 'Approved', color: '#047857' }
    case 'refused': return { label: 'Declined', color: '#B91C1C' }
    default: return { label: status, color: '#4B5563' }
  }
}

export const RequestEquipmentCard: React.FC = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  // Who is signed in and which role they act as: the list of operations they may ask for depends on both, so a change of either asks again.
  const { user: signedIn, selectedRole } = useSelector((state: RootState) => state.auth)
  const { data: options } = useGetEquipmentRequestOptionsQuery(`${signedIn?.id ?? 0}:${selectedRole ?? ''}`, { refetchOnFocus: true })
  const { data: mine = [] } = useGetMyEquipmentRequestsQuery(undefined, { pollingInterval: 60000, skipPollingIfUnfocused: true })
  const [ask, { isLoading }] = useAskForEquipmentMutation()
  const [markReceived, { isLoading: saving }] = useMarkEquipmentReceivedMutation()
  const [receivingId, setReceivingId] = useState<number | null>(null)
  const [receivedNote, setReceivedNote] = useState('')
  const [thanksId, setThanksId] = useState<number | null>(null)
  const [receiveError, setReceiveError] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [operationId, setOperationId] = useState(0)
  const [lines, setLines] = useState<Line[]>([newLine()])
  const [note, setNote] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const operations = options?.operations ?? []
  const items = options?.items ?? []

  useEffect(() => {
    if (operations.length > 0 && !operations.some((o) => o.id === operationId)) setOperationId(operations[0].id)
  }, [operations, operationId])

  if (operations.length === 0) return null

  const setLine = (i: number, patch: Partial<Line>) => setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)))
  const ready = operationId > 0 && lines.some((l) => l.name) && !isLoading

  const send = async () => {
    setError(null)
    setMessage(null)
    try {
      const chosen = lines.filter((l) => l.name).map((l) => ({ name: l.name, quantity: Math.max(1, Math.floor(l.quantity || 1)) }))
      await ask({ operation_id: operationId, lines: chosen, note: note.trim() || undefined }).unwrap()
      setMessage('Sent. The Guardian will decide and you will be told.')
      setLines([newLine()])
      setNote('')
      setOpen(false)
    } catch (e: any) {
      setError(e?.data?.message || e?.message || 'Could not send the request. Please try again.')
    }
  }

  const recent = mine.slice(0, 5)

  const confirmReceived = async (id: number) => {
    setReceiveError(null)
    try {
      await markReceived({ id, note: receivedNote.trim() || undefined }).unwrap()
      setThanksId(id)
      setReceivingId(null)
      setReceivedNote('')
    } catch (e: any) {
      setReceiveError(e?.data?.message || e?.message || 'Could not save that. Please try again.')
    }
  }

  return (
    <TourTarget id="equip.ask_card" inset={{ left: 20, right: 20, bottom: 24 }}>
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.icon}><Ionicons name="add-circle" size={26} color="#FFFFFF" /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Request equipment</Text>
          <Text style={styles.sub}>Need vests, radios or anything else for your team? Ask the Guardian here.</Text>
        </View>
      </View>

      {!open && (
        <TourTarget id="equip.ask_open">
        <TouchableOpacity style={styles.primaryBtn} onPress={() => { setOpen(true); setMessage(null); setError(null) }} accessibilityRole="button" accessibilityLabel="Request equipment">
          <Text style={styles.primaryText}>Request equipment</Text>
        </TouchableOpacity>
        </TourTarget>
      )}

      {open && (
        <View style={{ gap: 12 }}>
          {operations.length > 1 ? (
            <View style={{ gap: 6 }}>
              <Text style={styles.label}>Which operation is it for?</Text>
              <View style={styles.chips}>
                {operations.map((o) => (
                  <TouchableOpacity key={o.id} style={[styles.chip, o.id === operationId && styles.chipOn]} onPress={() => setOperationId(o.id)} accessibilityRole="button">
                    <Text style={[styles.chipText, o.id === operationId && styles.chipTextOn]}>{o.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : (
            <Text style={styles.label}>For: {operations[0].name}</Text>
          )}

          <TourTarget id="equip.ask_lines"><View style={{ gap: 12 }}>
          <Text style={styles.label}>What do you need?</Text>
          {items.length === 0 && <Text style={styles.sub}>The store has no items listed yet. Please ask the Guardian.</Text>}
          {lines.map((l, i) => (
            <View key={i} style={styles.lineBox}>
              <View style={styles.lineRow}>
                <TouchableOpacity style={[styles.pick, { flex: 1 }]} onPress={() => setLine(i, { picking: !l.picking })} accessibilityRole="button" accessibilityLabel="Choose a thing">
                  <Text style={styles.pickText} numberOfLines={1}>{l.name || 'Choose a thing...'}</Text>
                  <Ionicons name={l.picking ? 'chevron-up' : 'chevron-down'} size={18} color={theme.colors.text} />
                </TouchableOpacity>
                <View style={styles.stepper}>
                  <TouchableOpacity style={styles.stepBtn} onPress={() => setLine(i, { quantity: Math.max(1, l.quantity - 1) })} accessibilityRole="button" accessibilityLabel="One less">
                    <Ionicons name="remove" size={20} color={theme.colors.text} />
                  </TouchableOpacity>
                  <Text style={styles.qty}>{l.quantity}</Text>
                  <TouchableOpacity style={styles.stepBtn} onPress={() => setLine(i, { quantity: Math.min(100000, l.quantity + 1) })} accessibilityRole="button" accessibilityLabel="One more">
                    <Ionicons name="add" size={20} color={theme.colors.text} />
                  </TouchableOpacity>
                </View>
                {lines.length > 1 && (
                  <TouchableOpacity style={styles.stepBtn} onPress={() => setLines((ls) => ls.filter((_, idx) => idx !== i))} accessibilityRole="button" accessibilityLabel="Remove this line">
                    <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
                  </TouchableOpacity>
                )}
              </View>
              {l.picking && (
                <View style={styles.chips}>
                  {items.map((n) => (
                    <TouchableOpacity key={n} style={[styles.chip, n === l.name && styles.chipOn]} onPress={() => setLine(i, { name: n, picking: false })} accessibilityRole="button">
                      <Text style={[styles.chipText, n === l.name && styles.chipTextOn]}>{n}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          ))}
          <TouchableOpacity style={styles.addLine} onPress={() => setLines((ls) => [...ls, newLine()])} accessibilityRole="button">
            <Ionicons name="add" size={18} color={theme.colors.primary} />
            <Text style={styles.addLineText}>Add another thing</Text>
          </TouchableOpacity>
          </View></TourTarget>

          <Text style={styles.label}>A note for the Guardian (optional)</Text>
          <TextInput
            style={styles.input}
            value={note}
            onChangeText={setNote}
            maxLength={255}
            multiline
            placeholder="For example: needed at the main gate by 6pm"
            placeholderTextColor={theme.colors.textSecondary}
          />

          {error && <Text style={styles.err}>{error}</Text>}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <TourTarget id="equip.ask_send" style={{ flex: 1 }}>
            <TouchableOpacity style={[styles.primaryBtn, !ready && { opacity: 0.5 }]} onPress={send} disabled={!ready} accessibilityRole="button" accessibilityLabel="Send the request">
              {isLoading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Send</Text>}
            </TouchableOpacity>
            </TourTarget>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setOpen(false)} disabled={isLoading} accessibilityRole="button">
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {message && <Text style={styles.ok}>{message}</Text>}

      {recent.length > 0 && (
        <TourTarget id="equip.ask_mine"><View style={{ gap: 8 }}>
          <Text style={styles.mineTitle}>My requests</Text>
          {recent.map((r) => {
            const s = statusOf(r.status, r.handed_to_requester, r.received ? r.received_at : undefined)
            const canReceive = r.status === 'issued' && !r.handed_to_requester && !r.received
            return (
              <View key={r.id} style={styles.mineRow}>
                <Text style={styles.mineText}>{(r.lines || []).map((l) => `${l.quantity} ${l.name}`).join(', ')}</Text>
                <Text style={styles.mineOp}>{r.operation_name}</Text>
                <Text style={[styles.mineStatus, { color: s.color }]}>{s.label}</Text>
                {r.status === 'refused' && !!r.decision_note && <Text style={styles.mineText}>The Guardian says: {r.decision_note}</Text>}
                {thanksId === r.id && <Text style={styles.ok}>Thank you. The Guardian has been told.</Text>}
                {canReceive && receivingId !== r.id && (
                  <TouchableOpacity style={styles.receivedBtn} onPress={() => { setReceivingId(r.id); setReceivedNote(''); setReceiveError(null); setThanksId(null) }} accessibilityRole="button" accessibilityLabel="I received it">
                    <Text style={styles.primaryText}>I received it</Text>
                  </TouchableOpacity>
                )}
                {canReceive && receivingId === r.id && (
                  <View style={{ gap: 8 }}>
                    <Text style={styles.label}>Did the equipment arrive? Add a note if you like (optional).</Text>
                    <TextInput style={styles.noteInput} value={receivedNote} onChangeText={setReceivedNote} maxLength={255}
                      placeholder="For example: all there, thank you" placeholderTextColor={theme.colors.textSecondary} />
                    {!!receiveError && <Text style={styles.err}>{receiveError}</Text>}
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <TouchableOpacity style={[styles.primaryBtn, { flex: 1 }, saving && { opacity: 0.5 }]} disabled={saving} onPress={() => confirmReceived(r.id)} accessibilityRole="button" accessibilityLabel="Yes, I received it">
                        {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>Yes, I received it</Text>}
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.cancelBtn} disabled={saving} onPress={() => setReceivingId(null)} accessibilityRole="button">
                        <Text style={styles.cancelText}>Not yet</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </View>
            )
          })}
        </View></TourTarget>
      )}
    </View>
    </TourTarget>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  card: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 20, marginHorizontal: 20, marginBottom: 24, borderWidth: 2, borderColor: '#4F46E5', gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  icon: { width: 48, height: 48, borderRadius: 14, backgroundColor: '#4F46E5', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '900', color: theme.colors.text },
  sub: { fontSize: 13, color: theme.colors.textSecondary },
  label: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
  primaryBtn: { backgroundColor: '#4F46E5', minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  primaryText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  cancelBtn: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, borderWidth: 1, borderColor: theme.colors.border },
  cancelText: { color: theme.colors.text, fontSize: 16, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.background, justifyContent: 'center' },
  chipOn: { backgroundColor: '#4F46E5', borderColor: '#4F46E5' },
  chipText: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  chipTextOn: { color: '#FFFFFF' },
  lineBox: { gap: 8 },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pick: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.background, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  pickText: { flex: 1, fontSize: 15, fontWeight: '700', color: theme.colors.text },
  stepper: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.background },
  stepBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  qty: { minWidth: 30, textAlign: 'center', fontSize: 16, fontWeight: '900', color: theme.colors.text },
  addLine: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  addLineText: { fontSize: 14, fontWeight: '800', color: theme.colors.primary },
  input: { minHeight: 60, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.background, color: theme.colors.text, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, textAlignVertical: 'top' },
  err: { fontSize: 13, fontWeight: '700', color: theme.colors.error },
  ok: { fontSize: 13, fontWeight: '700', color: theme.colors.success },
  mineTitle: { fontSize: 14, fontWeight: '900', color: theme.colors.text },
  mineRow: { borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.background, padding: 12, gap: 2 },
  mineText: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  mineOp: { fontSize: 12, color: theme.colors.textSecondary },
  receivedBtn: { minHeight: 44, marginTop: 6, borderRadius: 12, backgroundColor: '#047857', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  noteInput: { minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card, color: theme.colors.text, paddingHorizontal: 12, fontSize: 15 },
  mineStatus: { fontSize: 13, fontWeight: '800' },
})

export default RequestEquipmentCard
