import React, { useState } from 'react'
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useAppTheme } from '../../../theme/useAppTheme'
import { useGetPendingHandoversQuery, useConfirmHandoverMutation } from '../../../state/features/apiSlice'
import { confirmItIsYou } from '../../../utils/secureCheckIn'

// Equipment the Guardian issued to this person that they have not confirmed yet. They confirm with their
// fingerprint (or the phone's PIN on a phone without fingerprints), so nobody can confirm for someone else.
// Shown only when something is waiting.
export const PendingEquipmentCard: React.FC = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { data: pending = [] } = useGetPendingHandoversQuery(undefined, { pollingInterval: 60000, skipPollingIfUnfocused: true })
  const [confirm] = useConfirmHandoverMutation()
  const [busy, setBusy] = useState<number | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  if (pending.length === 0 && !message) return null

  const go = async (moveId: number) => {
    setBusy(moveId)
    setMessage(null)
    try {
      const method = await confirmItIsYou('Confirm you received your equipment')
      const res = await confirm({ id: moveId, unlock_method: method }).unwrap()
      setMessage(res.message)
    } catch (e: any) {
      setMessage(e?.data?.message || e?.message || 'Could not confirm. Please try again.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.icon}><Ionicons name="cube" size={24} color="#FFFFFF" /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Confirm your equipment</Text>
          <Text style={styles.sub}>The Guardian issued this to you. Confirm you received it.</Text>
        </View>
      </View>
      {pending.map((p) => (
        <View key={p.move_id} style={styles.row}>
          <Text style={styles.rowText}>{p.text}</Text>
          <TouchableOpacity style={[styles.btn, busy === p.move_id && { opacity: 0.6 }]} onPress={() => go(p.move_id)} disabled={busy === p.move_id} accessibilityRole="button" accessibilityLabel="Confirm receipt">
            {busy === p.move_id ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.btnText}>Confirm</Text>}
          </TouchableOpacity>
        </View>
      ))}
      {message && <Text style={styles.msg}>{message}</Text>}
    </View>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  card: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 20, marginHorizontal: 20, marginBottom: 24, borderWidth: 2, borderColor: '#F59E0B', gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  icon: { width: 48, height: 48, borderRadius: 14, backgroundColor: '#F59E0B', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '900', color: theme.colors.text },
  sub: { fontSize: 13, color: theme.colors.textSecondary },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FEF3C7', borderRadius: 12, padding: 12 },
  rowText: { flex: 1, fontSize: 14, fontWeight: '700', color: '#1F2937' },
  btn: { backgroundColor: '#D97706', paddingHorizontal: 16, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#FFFFFF', fontWeight: '800' },
  msg: { fontSize: 13, fontWeight: '700', color: theme.colors.success },
})

export default PendingEquipmentCard
