import React, { useState, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Modal,
  FlatList,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { useAppTheme } from '../../../theme/useAppTheme'
import {
  useCreateVipVehicleMutation,
  useMarkVipVehicleEntryMutation,
  useCreateBroadcastMutation,
  useGetVipVehiclesQuery,
  useBlockVipVehicleMutation,
  useUnblockVipVehicleMutation,
  useGetVipVehicleActivitiesQuery,
  useSearchVipMembersQuery,
  useCheckInVipMemberMutation,
  VipVehicle,
  VipMember,
} from '../../../state/features/apiSlice'

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { TourTarget } from '../../tutor/TourTarget';

const statusMeta: Record<VipVehicle['status'], { label: string; type: 'error' | 'success' | 'warning' | 'neutral' }> = {
  active: { label: 'Active', type: 'success' },
  inactive: { label: 'Inactive', type: 'neutral' },
  blacklisted: { label: 'Blocked', type: 'error' },
  expired: { label: 'Expired', type: 'warning' },
}

// Reused for both the entry-log list and the standalone activity-history
// modal — a vehicle's activity trail (entry/exit/block/unblock) was tracked
// server-side but had no UI anywhere in the app.
const ActivityHistoryModal = ({ vehicle, onClose, styles, theme }: { vehicle: VipVehicle | null; onClose: () => void; styles: any; theme: any }) => {
  const { data: activities, isLoading } = useGetVipVehicleActivitiesQuery(vehicle?.id ?? 0, { skip: !vehicle })
  return (
    <Modal visible={!!vehicle} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <View style={styles.modalHeader}>
            <View>
              <Text style={styles.modalTitle}>Activity History</Text>
              <Text style={styles.modalSubtitle}>{vehicle?.plate_number} · {vehicle?.owner_name}</Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              accessibilityLabel="Close activity history"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="close" size={24} color={theme.colors.text} />
            </TouchableOpacity>
          </View>
          {isLoading ? (
            <ActivityIndicator style={{ padding: 30 }} color={theme.colors.primary} />
          ) : (
            <FlatList
              data={activities ?? []}
              keyExtractor={(item) => item.id.toString()}
              contentContainerStyle={{ paddingBottom: 20 }}
              ListEmptyComponent={<Text style={styles.emptyText}>No activity recorded yet.</Text>}
              renderItem={({ item }) => (
                <View style={styles.activityRow}>
                  <View style={styles.activityIconWrap}>
                    <Ionicons
                      name={item.activity_type === 'entry' ? 'log-in-outline' : item.activity_type === 'exit' ? 'log-out-outline' : item.activity_type === 'blocked' ? 'ban-outline' : item.activity_type === 'unblocked' ? 'checkmark-circle-outline' : 'create-outline'}
                      size={18}
                      color={theme.colors.primary}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.activityType}>{item.activity_type.replace(/_/g, ' ')}</Text>
                    {!!item.gate && <Text style={styles.activityDetail}>Gate: {item.gate}</Text>}
                    {!!item.notes && <Text style={styles.activityDetail}>{item.notes}</Text>}
                  </View>
                  <Text style={styles.activityTime}>{new Date(item.created_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</Text>
                </View>
              )}
            />
          )}
        </View>
      </View>
    </Modal>
  )
}

const VehicleAccessScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth)

  // Registration state
  const [vehiclePlate, setVehiclePlate] = useState('')
  const [vehicleOwner, setVehicleOwner] = useState('')
  const [vehicleMake, setVehicleMake] = useState('')
  const [vehicleNotes, setVehicleNotes] = useState('')
  const [activityVehicle, setActivityVehicle] = useState<VipVehicle | null>(null)

  // Linking this quick log to a real VIP directory entry, so it counts
  // toward their visit record (VIP Report) instead of being just a typed
  // name with no connection to anyone's actual profile.
  const [selectedVip, setSelectedVip] = useState<VipMember | null>(null)
  const [debouncedOwnerSearch, setDebouncedOwnerSearch] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDebouncedOwnerSearch(vehicleOwner.trim()), 350)
    return () => clearTimeout(t)
  }, [vehicleOwner])
  const { data: vipSuggestions } = useSearchVipMembersQuery(
    { page: 1, limit: 5, search: debouncedOwnerSearch },
    { skip: !!selectedVip || debouncedOwnerSearch.length < 2 }
  )

  // API hooks — the VIP-vehicle subsystem (access_control), not the generic
  // traffic_control vehicle table this screen used to call. The VIP-vehicle
  // path has its own blacklist check on registration and dedicated
  // entry/exit/block tracking this screen is actually meant to drive.
  const [createVipVehicle, { isLoading: isRegistering }] = useCreateVipVehicleMutation()
  const [markEntry] = useMarkVipVehicleEntryMutation()
  const [checkInVipMember] = useCheckInVipMemberMutation()
  const [createBroadcast] = useCreateBroadcastMutation()
  const { data: vehicles, isLoading: isLoadingVehicles } = useGetVipVehiclesQuery()
  const [blockVehicle] = useBlockVipVehicleMutation()
  const [unblockVehicle] = useUnblockVipVehicleMutation()

  const recentScans = (Array.isArray(vehicles) ? vehicles : [])
    .slice(0, 10)
    .map((v) => ({
      vehicle: v,
      id: v.id,
      plate: v.plate_number,
      title: v.owner_name || 'VIP Arrival',
      subtitle: [v.vehicle_make, v.vehicle_model].filter(Boolean).join(' '),
      time: new Date(v.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status: v.status,
    }))

  const handleSetStatus = async (vehicleId: number, status: 'active' | 'blacklisted') => {
    try {
      if (status === 'blacklisted') await blockVehicle({ id: vehicleId }).unwrap()
      else await unblockVehicle(vehicleId).unwrap()
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Failed to update vehicle status.')
    }
  }

  const handleRegisterVehicle = async () => {
    if (!vehiclePlate.trim() || !vehicleOwner.trim()) {
      Alert.alert('Error', 'Plate number and owner name are required.')
      return
    }

    try {
      // A returning car is already registered (the plate is unique): log its arrival
      // instead of trying to register it again, which the server refuses.
      const plate = vehiclePlate.trim().toUpperCase()
      const known = (Array.isArray(vehicles) ? vehicles : []).find((v) => v.plate_number?.toUpperCase() === plate)
      const vehicle = known ?? await createVipVehicle({
        plate_number: plate,
        owner_name: vehicleOwner.trim(),
        vehicle_type: 'car',
        vehicle_make: vehicleMake.trim() || undefined,
        notes: vehicleNotes.trim() || undefined,
        vip_member_id: selectedVip?.id,
      }).unwrap()

      // This screen logs an arrival, not just a directory entry — mark the
      // vehicle as having entered right after registering it.
      await markEntry({ id: vehicle.id }).unwrap()

      // Linked to a real VIP: also log a real check-in, so this arrival
      // counts toward their visit history/report, not just this vehicle's
      // own activity log. If they're already checked in (e.g. they walked
      // in earlier and this is just their car arriving separately), that's
      // an ordinary outcome, not a failure — the vehicle log already
      // succeeded either way.
      if (selectedVip) {
        try {
          await checkInVipMember(selectedVip.id).unwrap()
        } catch {
          // already checked in, or check-in failed for some other reason —
          // the vehicle is still logged, so this is silently ignored
        }
      }

      Alert.alert('Success', 'Vehicle logged successfully.')
      setVehiclePlate('')
      setVehicleOwner('')
      setVehicleMake('')
      setVehicleNotes('')
      setSelectedVip(null)
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Failed to log vehicle.')
    }
  }

  const handleAlertSecurity = async () => {
    try {
      await createBroadcast({
        title: 'Security Alert: Entry Point',
        type: 'text',
        message: 'Assistance needed at VIP entry point.',
        targets: [{ role_name: 'quick_response' }],
      }).unwrap()
      Alert.alert('Success', 'Security alerted.')
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Failed to alert.')
    }
  }

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader
        title="Vehicle Registry"
        subtitle="VIP & Entry Log"
        icon="car"
        userAvatar={user?.avatar}
        showBackButton
      />

      <DashboardSection title="New Entry Log">
        <TourTarget id="ac.entry_form">
        <View style={styles.formCard}>
          <View style={styles.inputGroup}>
            <Text style={styles.label}>License Plate *</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. ABC-1234"
              placeholderTextColor={theme.colors.textSecondary}
              value={vehiclePlate}
              onChangeText={setVehiclePlate}
              autoCapitalize="characters"
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>VIP / Owner Name *</Text>
            <TextInput
              style={styles.input}
              placeholder="Name for identification"
              placeholderTextColor={theme.colors.textSecondary}
              value={vehicleOwner}
              onChangeText={(text) => {
                setVehicleOwner(text)
                if (selectedVip) setSelectedVip(null)
              }}
            />
            {selectedVip ? (
              <View style={styles.linkedBadge}>
                <Ionicons name="link" size={14} color={theme.colors.success} />
                <Text style={styles.linkedBadgeText}>Linked to VIP directory — this arrival will count toward their visit history</Text>
                <TouchableOpacity
                  onPress={() => setSelectedVip(null)}
                  accessibilityLabel="Unlink VIP"
                  accessibilityRole="button"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="close" size={16} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              </View>
            ) : (vipSuggestions && vipSuggestions.members.length > 0) ? (
              <View style={styles.suggestionsBox}>
                {vipSuggestions.members.map((vip) => (
                  <TouchableOpacity
                    key={vip.id}
                    style={styles.suggestionRow}
                    onPress={() => {
                      setSelectedVip(vip)
                      setVehicleOwner(`${vip.first_name} ${vip.last_name}`)
                    }}
                    accessibilityLabel={`Link vehicle to VIP ${vip.first_name} ${vip.last_name}`}
                    accessibilityRole="button"
                  >
                    <Ionicons name="star" size={14} color={theme.colors.warning} />
                    <Text style={styles.suggestionText}>{vip.first_name} {vip.last_name}{vip.title ? ` · ${vip.title}` : ''}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Vehicle Description</Text>
            <TextInput
              style={styles.input}
              placeholder="Make, Model, Color"
              placeholderTextColor={theme.colors.textSecondary}
              value={vehicleMake}
              onChangeText={setVehicleMake}
            />
          </View>

          <TourTarget id="ac.log_entry_button">
          <TouchableOpacity
            style={[styles.submitButton, isRegistering && styles.disabledButton]}
            onPress={handleRegisterVehicle}
            disabled={isRegistering}
            accessibilityLabel="Log vehicle entry"
            accessibilityRole="button"
          >
            {isRegistering ? (
              <ActivityIndicator color={theme.colors.white} />
            ) : (
              <>
                <Ionicons name="add-circle" size={20} color={theme.colors.white} />
                <Text style={styles.submitButtonText}>Log Entry</Text>
              </>
            )}
          </TouchableOpacity>
          </TourTarget>
        </View>
        </TourTarget>
      </DashboardSection>

      <TourTarget id="ac.recent_activity">
      <DashboardSection title="Recent Activity">
        {isLoadingVehicles ? (
          <ActivityIndicator style={{ padding: 20 }} />
        ) : recentScans.length > 0 ? (
          recentScans.map((item) => {
            const meta = statusMeta[item.status] ?? statusMeta.active
            return (
              <TouchableOpacity
                key={item.id}
                style={styles.scanCard}
                onPress={() => setActivityVehicle(item.vehicle)}
                activeOpacity={0.85}
                accessibilityLabel={`View activity history for ${item.title}, plate ${item.plate}`}
                accessibilityRole="button"
              >
                <View style={styles.plateBadge}>
                  <Text style={styles.plateText}>{item.plate}</Text>
                </View>
                <View style={styles.scanInfo}>
                  <Text style={styles.scanTitle}>{item.title}</Text>
                  <Text style={styles.scanSubtitle}>{item.subtitle}</Text>
                  <View style={styles.statusActions}>
                    {item.status !== 'active' && (
                      <TouchableOpacity
                        style={styles.statusActionBtn}
                        onPress={() => handleSetStatus(item.id, 'active')}
                        accessibilityLabel={`Clear status for ${item.title}`}
                        accessibilityRole="button"
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Text style={styles.statusActionText}>Clear</Text>
                      </TouchableOpacity>
                    )}
                    {item.status !== 'blacklisted' && (
                      <TouchableOpacity
                        style={[styles.statusActionBtn, styles.statusActionBtnDanger]}
                        onPress={() => handleSetStatus(item.id, 'blacklisted')}
                        accessibilityLabel={`Block ${item.title}`}
                        accessibilityRole="button"
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Text style={[styles.statusActionText, styles.statusActionTextDanger]}>Block</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
                <View style={styles.scanEnd}>
                  <Text style={styles.scanTime}>{item.time}</Text>
                  <StatusBadge label={meta.label} type={meta.type} />
                </View>
              </TouchableOpacity>
            )
          })
        ) : (
          <Text style={styles.emptyText}>No recent entries</Text>
        )}
      </DashboardSection>
      </TourTarget>

      <View style={{ paddingHorizontal: 20, paddingBottom: 20 }}>
          <TourTarget id="ac.qrf_request">
          <TouchableOpacity
            style={styles.alertButton}
            onPress={handleAlertSecurity}
            accessibilityLabel="Send urgent QRF request"
            accessibilityRole="button"
          >
            <Ionicons name="warning" size={24} color={theme.colors.white} />
            <Text style={styles.alertText}>URGENT QRF REQUEST</Text>
          </TouchableOpacity>
          </TourTarget>
      </View>

      <ActivityHistoryModal vehicle={activityVehicle} onClose={() => setActivityVehicle(null)} styles={styles} theme={theme} />
    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  formCard: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.borderRadius.l,
    padding: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 3,
  },
  inputGroup: { marginBottom: 16 },
  label: { fontSize: 14, fontWeight: '700', color: theme.colors.text, marginBottom: 8 },
  input: {
    backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F9FAFB',
    borderRadius: 10,
    padding: 14,
    fontSize: 16,
    color: theme.colors.text,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primary,
    paddingVertical: 14,
    borderRadius: 12,
    gap: 8,
    marginTop: 8,
  },
  disabledButton: { opacity: 0.6 },
  linkedBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: theme.isDark ? 'rgba(16,185,129,0.15)' : '#ECFDF5', borderRadius: 8, padding: 8, marginTop: 8 },
  linkedBadgeText: { flex: 1, fontSize: 11, color: theme.colors.success, fontWeight: '600' },
  suggestionsBox: { marginTop: 6, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card, overflow: 'hidden' },
  suggestionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  suggestionText: { fontSize: 13, color: theme.colors.text, fontWeight: '600' },
  submitButtonText: { color: theme.colors.white, fontWeight: '800', fontSize: 16 },

  scanCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    padding: 14,
    borderRadius: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  plateBadge: {
    backgroundColor: theme.isDark ? 'rgba(255,255,255,0.1)' : '#F3F4F6',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    marginRight: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  plateText: { fontWeight: '800', color: theme.colors.text, fontSize: 14 },
  scanInfo: { flex: 1 },
  scanTitle: { fontWeight: '700', color: theme.colors.text, fontSize: 15 },
  scanSubtitle: { color: theme.colors.textSecondary, fontSize: 12, marginTop: 2 },
  statusActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  statusActionBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6, backgroundColor: theme.isDark ? 'rgba(16,185,129,0.15)' : '#ECFDF5' },
  statusActionBtnDanger: { backgroundColor: theme.isDark ? 'rgba(239,68,68,0.15)' : '#FEF2F2' },
  // '#059669' is a fixed darker green chosen for text contrast against the tinted status-chip
  // background above (not the same shade as theme.colors.success) - no table entry matches it,
  // and it's a one-off text/background pairing rather than a general status color, so left as a literal.
  statusActionText: { fontSize: 11, fontWeight: '800', color: '#059669' },
  // '#DC2626' is likewise a fixed darker red for contrast against its tinted chip background,
  // distinct from theme.colors.error - left as a literal for the same reason as above.
  statusActionTextDanger: { color: '#DC2626' },
  scanEnd: { alignItems: 'flex-end', gap: 4 },
  scanTime: { color: theme.colors.textSecondary, fontSize: 11, fontWeight: '600' },

  alertButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.error,
    paddingVertical: 18,
    borderRadius: 16,
    gap: 12,
    shadowColor: theme.colors.error,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
  alertText: { color: theme.colors.white, fontWeight: '900', fontSize: 16, letterSpacing: 1 },
  emptyText: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },

  // Activity history modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: theme.colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '75%', padding: 24 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
  modalSubtitle: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  activityRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.colors.border, gap: 10 },
  activityIconWrap: { width: 32, height: 32, borderRadius: 16, backgroundColor: theme.isDark ? 'rgba(74,92,255,0.15)' : '#EEF0FF', alignItems: 'center', justifyContent: 'center' },
  activityType: { fontSize: 13, fontWeight: '700', color: theme.colors.text, textTransform: 'capitalize' },
  activityDetail: { fontSize: 12, color: theme.colors.textSecondary },
  activityTime: { fontSize: 11, color: theme.colors.textSecondary, textAlign: 'right' },
})


export default VehicleAccessScreen
