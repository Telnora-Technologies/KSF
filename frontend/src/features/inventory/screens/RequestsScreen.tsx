import React, { useState } from 'react'
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, RefreshControl } from 'react-native'
import { useAppTheme } from '../../../theme/useAppTheme'
import { useGetInventoryRequestsQuery, useDecideInventoryRequestMutation } from '../../../state/features/apiSlice'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { TourTarget } from '../../tutor/TourTarget'

// Wraps a child in a tutor marker only when an id is given (used for "the first one on the list").
const MaybeTour = ({ id, children }: { id?: string; children: React.ReactElement }) => (id ? <TourTarget id={id}>{children}</TourTarget> : children)

// Equipment requests from operations (made by a Gideon or a team lead). The Guardian approves, which issues what
// is in the store to the operation at once and says what is still to come, or refuses.
const RequestsScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { data: requests = [], isLoading, isFetching, refetch } = useGetInventoryRequestsQuery()
  const [decide, { isLoading: deciding }] = useDecideInventoryRequestMutation()
  const [message, setMessage] = useState<string | null>(null)

  const waiting = requests.filter((r) => r.status === 'requested')
  const decided = requests.filter((r) => r.status !== 'requested')

  const act = async (id: number, approve: boolean) => {
    setMessage(null)
    try {
      const r = await decide({ id, approve }).unwrap()
      setMessage(r.message)
    } catch (e: any) {
      setMessage(e?.data?.message || e?.message || 'Could not decide that request.')
    }
  }

  const card = (r: (typeof requests)[number], actions: boolean) => (
    <MaybeTour key={r.id} id={actions && waiting[0]?.id === r.id ? 'inv.request_card' : undefined}>
    <View style={styles.card}>
      <View style={styles.top}>
        <Text style={styles.op}>{r.operation_name}</Text>
        <Text style={styles.status}>{r.status}</Text>
      </View>
      <Text style={styles.meta}>Asked by {r.requester_name}{r.note ? ` · “${r.note}”` : ''}</Text>
      {r.lines.map((l, i) => (
        <Text key={i} style={styles.line}>• {l.quantity} {l.name} <Text style={{ color: l.available >= l.quantity ? theme.colors.success : theme.colors.warning }}>({l.available} available now)</Text></Text>
      ))}
      {actions && (
        <MaybeTour id={waiting[0]?.id === r.id ? 'inv.request_decide' : undefined}>
        <View style={styles.actions}>
          <TouchableOpacity style={[styles.approve, deciding && { opacity: 0.6 }]} disabled={deciding} onPress={() => act(r.id, true)} accessibilityRole="button" accessibilityLabel="Approve and issue">
            <Text style={styles.approveText}>Approve and issue</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.refuse} disabled={deciding} onPress={() => act(r.id, false)} accessibilityRole="button" accessibilityLabel="Refuse">
            <Text style={styles.refuseText}>Refuse</Text>
          </TouchableOpacity>
        </View>
        </MaybeTour>
      )}
    </View>
    </MaybeTour>
  )

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Requests" subtitle="Equipment asked for by operations" icon="clipboard" showBackButton />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 12 }} refreshControl={<RefreshControl refreshing={isFetching && !isLoading} onRefresh={refetch} />}>
        {message && <View style={styles.msg}><Text style={styles.msgText}>{message}</Text></View>}
        {isLoading ? <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 30 }} /> : (
          <>
            <Text style={styles.group}>Waiting for you · {waiting.length}</Text>
            {waiting.length === 0 ? <Text style={styles.empty}>No request is waiting.</Text> : waiting.map((r) => card(r, true))}
            {decided.length > 0 && <Text style={styles.group}>Decided</Text>}
            {decided.map((r) => card(r, false))}
          </>
        )}
      </ScrollView>
    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  group: { fontSize: 12, fontWeight: '800', letterSpacing: 0.6, color: theme.colors.textSecondary, textTransform: 'uppercase' },
  card: { backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, padding: 14, gap: 6 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  op: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  status: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', color: theme.colors.textSecondary },
  meta: { fontSize: 12, color: theme.colors.textSecondary },
  line: { fontSize: 14, color: theme.colors.text },
  actions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  approve: { flex: 1, height: 44, borderRadius: 10, backgroundColor: theme.colors.success, alignItems: 'center', justifyContent: 'center' },
  approveText: { color: '#FFFFFF', fontWeight: '800' },
  refuse: { paddingHorizontal: 18, height: 44, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center' },
  refuseText: { color: theme.colors.text, fontWeight: '800' },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, paddingVertical: 30 },
  msg: { backgroundColor: '#ECFDF5', borderRadius: 12, borderWidth: 1, borderColor: '#A7F3D0', padding: 12 },
  msgText: { fontSize: 13, fontWeight: '700', color: '#064E3B' },
})

export default RequestsScreen
