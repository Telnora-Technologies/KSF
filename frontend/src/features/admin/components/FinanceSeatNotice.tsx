import React, { useCallback, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useFocusEffect } from 'expo-router'
import { useAppTheme } from '../../../theme/useAppTheme'
import { financeApi, AdminSeatWaiting } from '../../finance/financeApi'

// The Admin home: a small notice while a change to the protected Finance seat is waiting for the Finance holders.
// It shows only the server's neutral sentence and the names (Add <person> / Remove <person>). Nothing else about Finance.
// It hides itself when nothing is waiting, and says nothing if the server cannot be reached.
export const FinanceSeatNotice: React.FC = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const [waiting, setWaiting] = useState<AdminSeatWaiting | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    financeApi.adminSeatWaiting().then((w) => setWaiting(w)).catch(() => { /* say nothing */ })
  }, [])
  useFocusEffect(useCallback(() => { load() }, [load]))

  const takeBack = async (id: number) => {
    if (busyId !== null) return
    setBusyId(id); setError('')
    try {
      await financeApi.adminWithdrawProposal(id)
      load()
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'That did not work. Please try again.')
    } finally {
      setBusyId(null)
    }
  }

  if (!waiting || waiting.count <= 0) return null

  return (
    <View style={styles.card} accessibilityRole="summary">
      <Text style={styles.title}>{waiting.message || 'A change to a protected seat is waiting for approval.'}</Text>
      {waiting.items.map((it) => (
        <View key={it.id} style={styles.row}>
          <Text style={styles.item}>{it.action === 'remove' ? 'Remove' : 'Add'} {it.person}</Text>
          {it.mine ? (
            <TouchableOpacity style={styles.btn} disabled={busyId !== null} onPress={() => takeBack(it.id)} accessibilityRole="button" accessibilityLabel={`Take back: ${it.action === 'remove' ? 'Remove' : 'Add'} ${it.person}`}>
              {busyId === it.id ? <ActivityIndicator color={theme.colors.text} /> : <Text style={styles.btnText}>Take back</Text>}
            </TouchableOpacity>
          ) : null}
        </View>
      ))}
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
    </View>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  card: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, marginHorizontal: 20, marginBottom: 24, borderWidth: 2, borderColor: theme.colors.warning, gap: 8 },
  title: { fontSize: 15, fontWeight: '800', color: theme.colors.text },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 44 },
  item: { flex: 1, fontSize: 14, color: theme.colors.text },
  btn: { minHeight: 44, minWidth: 96, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
  error: { color: theme.colors.error, fontWeight: '700', fontSize: 13 },
})

export default FinanceSeatNotice
