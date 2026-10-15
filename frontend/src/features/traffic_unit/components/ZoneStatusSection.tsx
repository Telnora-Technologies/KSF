import React, { useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import {
  useGetParkingZonesQuery,
  useGetParkingZoneHistoryQuery,
  useUpdateParkingZoneCountMutation,
  useMarkParkingZoneFullMutation,
  useReopenParkingZoneMutation,
} from '../../../state/features/apiSlice'
import { ParkingZone } from '../../../types'
import { useAppTheme } from '../../../theme/useAppTheme'
import type { AppTheme } from '../../../theme/theme'
import { TourTarget } from '../../tutor/TourTarget'

// Zone status for the Traffic Unit: how full every zone is, kept up to date by the officers on
// it. Every zone can take cars at the same time. An officer updates the parked count ("now
// 500") and marks a zone FULL (it also happens by itself when the count reaches capacity).
// The alert then names the other zones that still have room, so cars can be sent to several
// zones. The server decides who may update a zone (the officers on it, the Traffic Team Lead,
// Admin) and returns a plain message to anyone else.
type ModalState = { kind: 'count' | 'full' | 'reopen' | 'history'; zone: ParkingZone } | null

const spacesText = (z: { capacity?: number; occupied?: number }) => {
  const cap = z.capacity || 0
  if (cap <= 0) return 'no limit set'
  const over = (z.occupied || 0) - cap
  if (over > 0) return `OVER by ${over}`
  return `${Math.max(cap - (z.occupied || 0), 0)} spaces left`
}

const errorMessage = (e: any) => e?.data?.message || e?.message || 'Could not save this update.'

const HistoryList: React.FC<{ zoneId: number; theme: AppTheme }> = ({ zoneId, theme }) => {
  const { data, isLoading } = useGetParkingZoneHistoryQuery(zoneId)
  const label = (e: string) => (e === 'full' ? 'Marked full' : e === 'reopen' ? 'Reopened' : 'Count')
  if (isLoading) return <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 12 }} />
  if (!data || data.length === 0) {
    return <Text style={{ color: theme.colors.textSecondary, marginTop: 12 }}>No updates yet.</Text>
  }
  return (
    <ScrollView style={{ maxHeight: 360, marginTop: 8 }}>
      {data.map((h) => (
        <View key={h.id} style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: theme.colors.border }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ color: theme.colors.text, fontWeight: '700', fontSize: 13, flexShrink: 1 }}>
              {label(h.event)} · {h.count}
              {h.capacity > 0 ? ` / ${h.capacity}` : ''}
            </Text>
            <Text style={{ color: theme.colors.textSecondary, fontSize: 11 }}>
              {new Date(h.created_at).toLocaleString()}
            </Text>
          </View>
          <Text style={{ color: theme.colors.textSecondary, fontSize: 11, marginTop: 2 }}>
            {`${h.by_user?.firstname || ''} ${h.by_user?.lastname || ''}`.trim() || 'Someone'}
          </Text>
          {h.note ? <Text style={{ color: theme.colors.text, fontSize: 12, marginTop: 2 }}>{h.note}</Text> : null}
        </View>
      ))}
    </ScrollView>
  )
}

const ZoneStatusSection: React.FC = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { data: zones = [], isLoading } = useGetParkingZonesQuery(undefined, {
    pollingInterval: 20000,
    skipPollingIfUnfocused: true,
  })
  const [updateCount, { isLoading: savingCount }] = useUpdateParkingZoneCountMutation()
  const [markFull, { isLoading: savingFull }] = useMarkParkingZoneFullMutation()
  const [reopen, { isLoading: savingReopen }] = useReopenParkingZoneMutation()

  const [modal, setModal] = useState<ModalState>(null)
  const [count, setCount] = useState('')
  const [note, setNote] = useState('')
  const [routeTo, setRouteTo] = useState<number[]>([])
  const busy = savingCount || savingFull || savingReopen

  const open = (kind: 'count' | 'full' | 'reopen' | 'history', zone: ParkingZone) => {
    setCount(String(zone.occupied ?? 0))
    setNote('')
    setRouteTo([])
    setModal({ kind, zone })
  }
  const close = () => setModal(null)

  const submit = async () => {
    if (!modal) return
    const zoneId = modal.zone.id
    try {
      if (modal.kind === 'count') {
        const n = Math.floor(Number(count))
        if (count.trim() === '' || Number.isNaN(n) || n < 0) {
          Alert.alert('Enter the number of cars', 'Type how many cars are parked right now.')
          return
        }
        await updateCount({ zoneId, count: n, note }).unwrap()
      } else if (modal.kind === 'full') {
        await markFull({ zoneId, note, route_to: routeTo }).unwrap()
      } else if (modal.kind === 'reopen') {
        const n = Math.floor(Number(count))
        if (count.trim() === '' || Number.isNaN(n) || n < 0) {
          Alert.alert('Enter the number of cars', 'Type how many cars are parked right now.')
          return
        }
        await reopen({ zoneId, note, count: n }).unwrap()
      }
      close()
    } catch (e: any) {
      close()
      Alert.alert('Not saved', errorMessage(e))
    }
  }

  const titles = { count: 'Update count', full: 'Mark zone full', reopen: 'Reopen zone', history: 'History' }
  const others = modal ? zones.filter((z) => z.id !== modal.zone.id) : []

  return (
    <View>
      {isLoading ? (
        <ActivityIndicator color={theme.colors.primary} />
      ) : zones.length === 0 ? (
        <Text style={styles.meta}>No parking zone to show. If you are a Traffic officer, ask your team lead to assign you to a zone.</Text>
      ) : (
        zones.map((z) => {
          const cap = z.capacity || 0
          const occ = z.occupied || 0
          const pct = cap > 0 ? Math.min(100, Math.round((occ / cap) * 100)) : 0
          const barColor = z.is_full ? theme.colors.error : pct >= 80 ? theme.colors.warning : theme.colors.success
          const routes = z.route_to_zones || []
          return (
            <View key={z.id} style={[styles.card, z.is_full && { borderColor: theme.colors.error }]}>
              <View style={styles.rowTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title} numberOfLines={1}>{z.name}</Text>
                  <Text style={[styles.meta, occ > cap && cap > 0 && { color: theme.colors.error, fontWeight: '700' }]}>
                    {occ}
                    {cap > 0 ? ` / ${cap}` : ''} cars parked · {spacesText(z)}
                  </Text>
                </View>
                <View style={[styles.badge, { backgroundColor: z.is_full ? theme.colors.error : z.is_open ? theme.colors.success : theme.colors.textSecondary }]}>
                  <Text style={styles.badgeText}>{z.is_full ? 'FULL' : z.is_open ? 'OPEN' : 'CLOSED'}</Text>
                </View>
              </View>
              {cap > 0 ? (
                <View style={styles.barTrack}>
                  <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: barColor }]} />
                </View>
              ) : null}
              {z.is_full ? (
                <View style={[styles.fullBox, { borderColor: theme.colors.error }]}>
                  {z.full_note ? <Text style={styles.fullNote}>{z.full_note}</Text> : null}
                  <Text style={styles.fullRoute}>
                    {routes.length === 0
                      ? 'No other zone has room right now.'
                      : `Send cars to: ${routes
                          .map((r) => (r.spaces_left >= 0 ? `${r.name} (${r.spaces_left} left)` : r.name))
                          .join(', ')}`}
                  </Text>
                </View>
              ) : null}
              <View style={styles.actions}>
                <TourTarget id="zone.update_count_button">
                <TouchableOpacity style={[styles.btn, { backgroundColor: theme.colors.primary }]} onPress={() => open('count', z)} accessibilityRole="button" accessibilityLabel={`Update count for ${z.name}`}>
                  <Text style={styles.btnText}>Update count</Text>
                </TouchableOpacity>
                </TourTarget>
                {z.is_full ? (
                  <TouchableOpacity style={[styles.btn, { backgroundColor: theme.colors.success }]} onPress={() => open('reopen', z)} accessibilityRole="button" accessibilityLabel={`Reopen ${z.name}`}>
                    <Text style={styles.btnText}>Reopen</Text>
                  </TouchableOpacity>
                ) : (
                  <TourTarget id="zone.mark_full_button">
                  <TouchableOpacity style={[styles.btn, { backgroundColor: theme.colors.error }]} onPress={() => open('full', z)} accessibilityRole="button" accessibilityLabel={`Mark ${z.name} full`}>
                    <Text style={styles.btnText}>Mark full</Text>
                  </TouchableOpacity>
                  </TourTarget>
                )}
                <TourTarget id="traffic.zone_history">
                <TouchableOpacity style={[styles.btn, styles.btnGhost]} onPress={() => open('history', z)} accessibilityRole="button" accessibilityLabel={`History of ${z.name}`}>
                  <Ionicons name="time-outline" size={14} color={theme.colors.text} />
                  <Text style={[styles.btnText, { color: theme.colors.text }]}>History</Text>
                </TouchableOpacity>
                </TourTarget>
              </View>
            </View>
          )
        })
      )}

      <Modal visible={!!modal} transparent animationType="slide" onRequestClose={close}>
        <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={close} />
          {modal ? (
            <View style={styles.sheet}>
              <View style={styles.sheetHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sheetTitle}>{titles[modal.kind]}</Text>
                  <Text style={styles.meta}>{modal.zone.name}</Text>
                </View>
                <TouchableOpacity onPress={close} accessibilityLabel="Close" hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
                  <Ionicons name="close" size={22} color={theme.colors.text} />
                </TouchableOpacity>
              </View>

              {modal.kind === 'count' ? (
                <>
                  <Text style={styles.label}>
                    Cars parked now{(modal.zone.capacity || 0) > 0 ? ` (this zone holds ${modal.zone.capacity}; if more are parked, enter the real number and your team lead is told)` : ''}
                  </Text>
                  <TextInput style={styles.input} value={count} onChangeText={setCount} keyboardType="number-pad" placeholder="0" placeholderTextColor={theme.colors.textSecondary} />
                  <Text style={styles.label}>Note (optional)</Text>
                  <TextInput style={styles.input} value={note} onChangeText={setNote} maxLength={500} placeholder="e.g. second row filling fast" placeholderTextColor={theme.colors.textSecondary} />
                  <Text style={styles.hint}>If the count reaches the zone&apos;s capacity, the zone is marked full and the team is alerted.</Text>
                </>
              ) : null}

              {modal.kind === 'full' ? (
                <>
                  <Text style={styles.label}>Note (optional)</Text>
                  <TextInput style={styles.input} value={note} onChangeText={setNote} maxLength={500} placeholder="e.g. 250 cars parked, zone is full" placeholderTextColor={theme.colors.textSecondary} />
                  <Text style={styles.label}>Send cars to</Text>
                  <Text style={styles.hint}>Leave all unticked to name every other zone that still has room.</Text>
                  <ScrollView style={{ maxHeight: 180 }}>
                    {others.length === 0 ? <Text style={styles.meta}>There are no other zones.</Text> : null}
                    {others.map((o) => {
                      const on = routeTo.includes(o.id)
                      return (
                        <TouchableOpacity key={o.id} style={styles.checkRow} onPress={() => setRouteTo((prev) => (on ? prev.filter((x) => x !== o.id) : [...prev, o.id]))} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                          <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? theme.colors.primary : theme.colors.textSecondary} />
                          <Text style={[styles.title, { flex: 1, marginLeft: 10, fontSize: 14 }]}>{o.name}</Text>
                          <Text style={styles.meta}>{o.is_full ? 'full' : spacesText(o)}</Text>
                        </TouchableOpacity>
                      )
                    })}
                  </ScrollView>
                  <Text style={styles.hint}>Traffic officers, the Traffic Team Lead, the Gideons and Admin are alerted.</Text>
                </>
              ) : null}

              {modal.kind === 'reopen' ? (
                <>
                  <Text style={styles.hint}>This tells the team the zone has space again.</Text>
                  <Text style={styles.label}>
                    Cars parked now{(modal.zone.capacity || 0) > 0 ? ` (this zone holds ${modal.zone.capacity})` : ''}
                  </Text>
                  <TextInput style={styles.input} value={count} onChangeText={setCount} keyboardType="number-pad" placeholder="0" placeholderTextColor={theme.colors.textSecondary} />
                  <Text style={styles.label}>Note (optional)</Text>
                  <TextInput style={styles.input} value={note} onChangeText={setNote} maxLength={500} placeholderTextColor={theme.colors.textSecondary} />
                </>
              ) : null}

              {modal.kind === 'history' ? <HistoryList zoneId={modal.zone.id} theme={theme} /> : null}

              {modal.kind !== 'history' ? (
                <TouchableOpacity
                  style={[styles.submit, { backgroundColor: modal.kind === 'full' ? theme.colors.error : modal.kind === 'reopen' ? theme.colors.success : theme.colors.primary }, busy && { opacity: 0.6 }]}
                  onPress={submit}
                  disabled={busy}
                  accessibilityRole="button"
                >
                  {busy ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.submitText}>{modal.kind === 'count' ? 'Save count' : modal.kind === 'full' ? 'Mark zone full' : 'Reopen zone'}</Text>}
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
        </KeyboardAvoidingView>
      </Modal>
    </View>
  )
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    card: { backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, padding: 14, marginBottom: 10 },
    rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    title: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
    meta: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
    badge: { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
    badgeText: { color: theme.colors.white, fontSize: 11, fontWeight: '800' },
    barTrack: { height: 8, borderRadius: 4, backgroundColor: theme.colors.border, marginTop: 10, overflow: 'hidden' },
    barFill: { height: 8, borderRadius: 4 },
    fullBox: { borderWidth: 1, borderRadius: 8, padding: 10, marginTop: 10 },
    fullNote: { color: theme.colors.text, fontWeight: '600', fontSize: 13, marginBottom: 4 },
    fullRoute: { color: theme.colors.text, fontSize: 13 },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
    btn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8, minHeight: 40 },
    btnGhost: { borderWidth: 1, borderColor: theme.colors.border, backgroundColor: 'transparent' },
    btnText: { color: theme.colors.white, fontSize: 12, fontWeight: '700' },
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: theme.colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 32 },
    sheetHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
    sheetTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
    label: { fontSize: 13, fontWeight: '600', color: theme.colors.text, marginTop: 12, marginBottom: 6 },
    hint: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 8 },
    input: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: theme.colors.text },
    checkRow: { flexDirection: 'row', alignItems: 'center', minHeight: 40 },
    submit: { marginTop: 18, borderRadius: 12, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
    submitText: { color: theme.colors.white, fontSize: 15, fontWeight: '800' },
  })

export default ZoneStatusSection
