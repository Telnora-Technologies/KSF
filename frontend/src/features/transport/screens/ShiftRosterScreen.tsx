import React, { useCallback, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useSelector } from 'react-redux'

import {
  useAcknowledgeShiftHandoverMutation,
  useCreateShiftHandoverMutation,
  useGetShiftHandoversByProgramQuery,
  useGetTransportAlertsQuery,
  useGetTransportProgramsQuery,
  useGetTransportRoutesByProgramQuery,
  useGetTransportShiftsByProgramQuery,
} from '../../../state/features/apiSlice'
import { RootState } from '../../../state/store'
import { useAppTheme } from '../../../theme/useAppTheme'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { StatusBadge } from '../../shared/components/StatusBadge'

type SubTab = 'dispatchers' | 'coordinators' | 'handovers'

const formatTimeAgo = (iso?: string) => {
  if (!iso) return 'Now'
  const diffMins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (diffMins < 60) return `${diffMins} min ago`
  if (diffMins < 1440) return `${Math.floor(diffMins / 60)} hr ago`
  return `${Math.floor(diffMins / 1440)} day ago`
}

const ShiftRosterScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { user } = useSelector((state: RootState) => state.auth)
  const [refreshing, setRefreshing] = useState(false)
  const [subTab, setSubTab] = useState<SubTab>('dispatchers')
  const [composerOpen, setComposerOpen] = useState(false)
  const [selectedRecipientId, setSelectedRecipientId] = useState<number | null>(null)
  const [handoverNotes, setHandoverNotes] = useState('')

  const { data: programs = [] } = useGetTransportProgramsQuery({ status: 'pickup_active' })
  const activeProgram = programs[0]
  const programId = activeProgram?.id || 0

  const {
    data: shifts = [],
    isLoading,
    refetch: refetchShifts,
  } = useGetTransportShiftsByProgramQuery(programId, { skip: !activeProgram })

  const { data: alerts = [], refetch: refetchAlerts } = useGetTransportAlertsQuery(
    { programId, isResolved: false },
    { skip: !activeProgram }
  )
  const { data: routes = [], refetch: refetchRoutes } = useGetTransportRoutesByProgramQuery(programId, { skip: !activeProgram })

  const {
    data: handovers = [],
    refetch: refetchHandovers,
  } = useGetShiftHandoversByProgramQuery(programId, { skip: !activeProgram })

  const [createHandover, { isLoading: isCreatingHandover }] = useCreateShiftHandoverMutation()
  const [acknowledgeHandover] = useAcknowledgeShiftHandoverMutation()

  const pendingHandoverCount = useMemo(
    () => handovers.filter((h) => h.status === 'pending').length,
    [handovers]
  )

  const currentUserId = user?.id ? Number(user.id) : undefined
  const myShift = useMemo(() => shifts.find((shift) => shift.user_id === currentUserId), [shifts, currentUserId])
  const recipientOptions = useMemo(
    () => shifts.filter((shift) => shift.user && shift.user_id !== currentUserId),
    [shifts, currentUserId]
  )

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.all([
      refetchShifts(),
      ...(activeProgram ? [refetchAlerts(), refetchRoutes(), refetchHandovers()] : []),
    ])
    setRefreshing(false)
  }, [activeProgram, refetchAlerts, refetchHandovers, refetchRoutes, refetchShifts])

  const openComposer = useCallback(() => {
    if (!myShift) {
      Alert.alert('No Shift Found', "You don't have a shift on this program to hand over.")
      return
    }
    setSelectedRecipientId(null)
    setHandoverNotes('')
    setComposerOpen(true)
  }, [myShift])

  const handleSendHandover = useCallback(async () => {
    if (!myShift || !selectedRecipientId || !handoverNotes.trim()) return
    try {
      await createHandover({
        shiftId: myShift.id,
        payload: { to_user_id: selectedRecipientId, notes: handoverNotes.trim() },
      }).unwrap()
      setComposerOpen(false)
      refetchHandovers()
    } catch (error) {
      console.error('Failed to leave handover:', error)
      Alert.alert('Error', 'Failed to leave handover note. Please try again.')
    }
  }, [createHandover, handoverNotes, myShift, refetchHandovers, selectedRecipientId])

  const handleAcknowledge = useCallback(
    async (handoverId: number) => {
      try {
        await acknowledgeHandover(handoverId).unwrap()
        refetchHandovers()
      } catch (error) {
        console.error('Failed to acknowledge handover:', error)
      }
    },
    [acknowledgeHandover, refetchHandovers]
  )

  const dispatchers = useMemo(
    () =>
      shifts
        .filter((shift) => shift.user)
        .map((shift, index) => ({
          id: shift.id,
          name: `${shift.user?.firstname || 'User'} ${shift.user?.lastname || ''}`.trim(),
          location: routes[index % Math.max(routes.length, 1)]?.name || 'Unassigned route',
          status: index === 0 ? 'UNDERSTAFFED' : shift.check_in_time ? 'ACTIVE' : 'UNSCHEDULED',
          time: index === 0 ? '08:00 ending soon' : shift.check_out_time ? 'Shift complete' : 'On shift',
        })),
    [routes, shifts]
  )

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Shift Roster" subtitle={activeProgram?.name} icon="people" showBackButton userAvatar={user?.avatar} />
      {isLoading && !shifts.length ? (
        <View style={styles.centerState}>
          <ActivityIndicator color={theme.colors.primary} size="large" />
        </View>
      ) : (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.highlightCard}>
        <Text style={styles.highlightTitle}>Current Shift Highlights</Text>
        <Text style={styles.highlightSubtitle}>
          {activeProgram?.name || 'Morning Shift'} · {routes[0]?.name || 'Lugbe Express'} {routes[0] ? ` ${routes[0].meeting_point_address}` : ''}
        </Text>
        <View style={styles.badgeRow}>
          <StatusBadge label="1 UNDERSTAFFED" type="error" />
          <StatusBadge label={`${alerts.length} ALERTS`} type="warning" />
          <StatusBadge label={`${dispatchers.filter((item) => item.status === 'ACTIVE').length} ACTIVE`} type="success" />
          <StatusBadge label={`${routes.length} ACTIVE`} type="info" />
        </View>
        <Text style={styles.handoverLine}>
          {pendingHandoverCount > 0
            ? `${pendingHandoverCount} shift handover${pendingHandoverCount > 1 ? 's' : ''} pending`
            : 'No pending shift handovers'}
        </Text>
      </View>

      <View style={styles.subTabs}>
        {(['dispatchers', 'coordinators', 'handovers'] as SubTab[]).map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[styles.subTabButton, subTab === tab && styles.subTabButtonActive]}
            onPress={() => setSubTab(tab)}
            accessibilityLabel={`${tab.charAt(0).toUpperCase()}${tab.slice(1)} tab`}
            accessibilityRole="button"
          >
            <Text style={[styles.subTabText, subTab === tab && styles.subTabTextActive]}>{tab.toUpperCase()}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {subTab === 'handovers' ? (
        <View style={styles.sectionCard}>
          <View style={styles.handoverHeaderRow}>
            <Text style={styles.sectionTitle}>Shift Handovers</Text>
            <TouchableOpacity
              style={styles.leaveHandoverButton}
              onPress={openComposer}
              accessibilityLabel="Leave Note"
              accessibilityRole="button"
            >
              <Text style={styles.leaveHandoverButtonText}>Leave Note</Text>
            </TouchableOpacity>
          </View>
          {handovers.length ? (
            handovers.map((handover) => (
              <View key={handover.id} style={styles.handoverRow}>
                <View style={styles.personTitleRow}>
                  <Text style={styles.personName}>
                    {handover.created_by_user ? `${handover.created_by_user.firstname} ${handover.created_by_user.lastname}` : 'Someone'}
                    {' → '}
                    {handover.to_user ? `${handover.to_user.firstname} ${handover.to_user.lastname}` : 'Unknown'}
                  </Text>
                  <StatusBadge label={handover.status.toUpperCase()} type={handover.status === 'pending' ? 'error' : 'success'} />
                </View>
                <Text style={styles.gapText}>{handover.notes}</Text>
                <Text style={styles.personMeta}>{formatTimeAgo(handover.created_at)}</Text>
                {handover.status === 'pending' && handover.to_user_id === currentUserId && (
                  <TouchableOpacity
                    style={styles.acknowledgeButton}
                    onPress={() => handleAcknowledge(handover.id)}
                    accessibilityLabel={`Acknowledge handover from ${handover.created_by_user ? `${handover.created_by_user.firstname} ${handover.created_by_user.lastname}` : 'sender'}`}
                    accessibilityRole="button"
                  >
                    <Text style={styles.acknowledgeButtonText}>Acknowledge</Text>
                  </TouchableOpacity>
                )}
              </View>
            ))
          ) : (
            <Text style={styles.gapText}>No handover notes for this program yet.</Text>
          )}
        </View>
      ) : (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Roster Overview</Text>
          {(subTab === 'dispatchers' ? dispatchers : dispatchers.slice(0, 2)).map((person, index) => (
            <View key={person.id} style={styles.personRow}>
              <View style={styles.avatar}>
                <Ionicons name="person" size={18} color={theme.colors.textSecondary} />
              </View>
              <View style={styles.personInfo}>
                <View style={styles.personTitleRow}>
                  <Text style={styles.personName}>{person.name}</Text>
                  <StatusBadge
                    label={person.status}
                    type={person.status === 'UNDERSTAFFED' ? 'error' : person.status === 'UNSCHEDULED' ? 'warning' : 'success'}
                  />
                </View>
                <Text style={styles.personMeta}>{person.location}</Text>
                <Text style={styles.personMeta}>{person.time}</Text>
              </View>
            </View>
          ))}
        </View>
      )}

      <View style={styles.gapCard}>
        <Text style={styles.gapTitle}>Dispatching Gaps · 1 Supervisor Needed</Text>
        <Text style={styles.gapText}>1 inside-the-city gap · 1 vehicle awaiting response</Text>
      </View>

      <View style={styles.bottomActions}>
        <TouchableOpacity
          style={styles.bottomButton}
          onPress={() => router.push('/(app)/chat')}
          accessibilityLabel="Message Daniel (Shift Lead)"
          accessibilityRole="button"
        >
          <Text style={styles.bottomButtonText}>Message Daniel (Shift Lead)</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.bottomButton, styles.bottomPrimary]}
          onPress={() => setSubTab('handovers')}
          accessibilityLabel="Monitor Handover Queue"
          accessibilityRole="button"
        >
          <Text style={styles.bottomButtonText}>Monitor Handover Queue</Text>
        </TouchableOpacity>
      </View>

      <Modal visible={composerOpen} animationType="slide" transparent onRequestClose={() => setComposerOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Leave Handover Note</Text>
            <ScrollView style={{ maxHeight: 180 }} keyboardShouldPersistTaps="handled">
              {recipientOptions.map((shift) => (
                <TouchableOpacity
                  key={shift.id}
                  style={[
                    styles.recipientRow,
                    selectedRecipientId === shift.user_id && styles.recipientRowActive,
                  ]}
                  onPress={() => setSelectedRecipientId(shift.user_id)}
                  accessibilityLabel={`${shift.user?.firstname || ''} ${shift.user?.lastname || ''}`.trim() || 'Recipient'}
                  accessibilityRole="button"
                >
                  <Text style={styles.recipientText}>
                    {shift.user?.firstname} {shift.user?.lastname}
                  </Text>
                </TouchableOpacity>
              ))}
              {!recipientOptions.length && (
                <Text style={styles.gapText}>No other scheduled staff to hand over to yet.</Text>
              )}
            </ScrollView>
            <TextInput
              value={handoverNotes}
              onChangeText={setHandoverNotes}
              multiline
              placeholder="What does the next person need to know?"
              placeholderTextColor={theme.colors.textSecondary}
              style={styles.modalInput}
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelButton}
                onPress={() => setComposerOpen(false)}
                accessibilityLabel="Cancel"
                accessibilityRole="button"
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalSendButton, (!selectedRecipientId || !handoverNotes.trim() || isCreatingHandover) && { opacity: 0.6 }]}
                disabled={!selectedRecipientId || !handoverNotes.trim() || isCreatingHandover}
                onPress={handleSendHandover}
                accessibilityLabel={isCreatingHandover ? 'Sending handover note' : 'Send handover note'}
                accessibilityRole="button"
              >
                <Text style={styles.modalSendText}>{isCreatingHandover ? 'Sending…' : 'Send'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
      )}
    </ScreenContainer>
  )
}

const createStyles = (theme: ReturnType<typeof useAppTheme>) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: 16, paddingBottom: 32, gap: 12 },
  centerState: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.background },
  highlightCard: { backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, padding: 14, gap: 8 },
  highlightTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  highlightSubtitle: { fontSize: 12, color: theme.colors.textSecondary },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  handoverLine: { fontSize: 11, color: theme.colors.textSecondary },
  subTabs: { flexDirection: 'row', gap: 8 },
  subTabButton: { flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center' },
  subTabButtonActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  subTabText: { fontSize: 11, fontWeight: '700', color: theme.colors.textSecondary },
  subTabTextActive: { color: theme.colors.white },
  sectionCard: { backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, padding: 14, gap: 10 },
  sectionTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  personRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: theme.colors.card, justifyContent: 'center', alignItems: 'center' },
  personInfo: { flex: 1 },
  personTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 },
  personName: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  personMeta: { fontSize: 11, color: theme.colors.textSecondary, marginBottom: 2 },
  gapCard: { backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.warning, padding: 14, gap: 4 },
  gapTitle: { fontSize: 13, fontWeight: '700', color: theme.colors.warning },
  gapText: { fontSize: 12, color: theme.colors.textSecondary, lineHeight: 17 },
  bottomActions: { flexDirection: 'row', gap: 8 },
  bottomButton: { flex: 1, backgroundColor: theme.colors.primary, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  bottomPrimary: { backgroundColor: theme.colors.warning },
  bottomButtonText: { color: theme.colors.white, fontSize: 11, fontWeight: '700' },
  handoverHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  leaveHandoverButton: { backgroundColor: theme.colors.primary, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  leaveHandoverButtonText: { color: theme.colors.white, fontSize: 11, fontWeight: '700' },
  handoverRow: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.colors.border, gap: 4 },
  acknowledgeButton: { alignSelf: 'flex-start', backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.success, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, marginTop: 4 },
  acknowledgeButtonText: { color: theme.colors.success, fontSize: 11, fontWeight: '700' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: theme.colors.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 12 },
  modalTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  recipientRow: { padding: 10, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 6 },
  recipientRowActive: { backgroundColor: theme.colors.card, borderColor: theme.colors.primary, borderWidth: 2 },
  recipientText: { fontSize: 13, color: theme.colors.text },
  modalInput: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, padding: 12, minHeight: 80, color: theme.colors.text, textAlignVertical: 'top' },
  modalActions: { flexDirection: 'row', gap: 10 },
  modalCancelButton: { flex: 1, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center' },
  modalCancelText: { color: theme.colors.text, fontSize: 13, fontWeight: '600' },
  modalSendButton: { flex: 1, paddingVertical: 12, borderRadius: 10, backgroundColor: theme.colors.primary, alignItems: 'center' },
  modalSendText: { color: theme.colors.white, fontSize: 13, fontWeight: '700' },
})

export default ShiftRosterScreen
