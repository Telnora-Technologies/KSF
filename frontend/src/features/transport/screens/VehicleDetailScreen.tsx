import React, { useCallback, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Image,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router, useLocalSearchParams } from 'expo-router'

import {
  useGetTransportProgramsQuery,
  useGetTransportRoutesByProgramQuery,
  useGetTransportVehicleByIdQuery,
  useUpdateTransportVehicleMutation,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'

const VehicleDetailScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { vehicleId } = useLocalSearchParams<{ vehicleId: string }>()
  const parsedVehicleId = Number(vehicleId || 0)
  const [refreshing, setRefreshing] = useState(false)

  const {
    data: vehicle,
    isLoading,
    refetch: refetchVehicle,
  } = useGetTransportVehicleByIdQuery(parsedVehicleId, { skip: !parsedVehicleId })
  const [updateVehicle, { isLoading: isFlagging }] = useUpdateTransportVehicleMutation()

  const handleFlagForReview = useCallback(async () => {
    if (!vehicle) return
    Alert.alert('Flag for Review', 'Flag this vehicle for maintenance/fleet review?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Flag It',
        onPress: async () => {
          try {
            const flagNote = `[FLAGGED FOR REVIEW ${new Date().toLocaleDateString()}]`
            const existingNotes = vehicle.notes || ''
            await updateVehicle({
              id: parsedVehicleId,
              payload: { notes: existingNotes ? `${existingNotes}\n${flagNote}` : flagNote },
            }).unwrap()
            Alert.alert('Flagged', 'This vehicle has been flagged for review.')
          } catch (error) {
            Alert.alert('Error', 'Failed to flag vehicle. Please try again.')
          }
        },
      },
    ])
  }, [vehicle, parsedVehicleId, updateVehicle])

  const { data: programs = [] } = useGetTransportProgramsQuery({ status: 'pickup_active' })
  const activeProgram = programs[0]
  const { data: routes = [], refetch: refetchRoutes } = useGetTransportRoutesByProgramQuery(activeProgram?.id || 0, {
    skip: !activeProgram,
  })

  const route = useMemo(() => routes.find((item) => item.expected_attendance >= (vehicle?.capacity || 0) - 1) || routes[0], [routes, vehicle?.capacity])

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.all([refetchVehicle(), ...(activeProgram ? [refetchRoutes()] : [])])
    setRefreshing(false)
  }, [activeProgram, refetchRoutes, refetchVehicle])

  if (isLoading || !vehicle) {
    return (
      <View style={styles.centerState}>
        <ActivityIndicator color={theme.colors.primary} size="large" />
      </View>
    )
  }

  const pressure = route?.capacity_gap && route.capacity_gap > 0 ? 'HIGH PRESSURE' : 'NORMAL'

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <View style={styles.header}>
        <Text style={styles.vehicleId}>
          {`KSF-${String(vehicle.id).padStart(4, '0')}`} | {vehicle.make} {vehicle.model}
        </Text>
        <Text style={styles.subtitle}>&quot;Bus {vehicle.id}&quot;</Text>
      </View>

      <View style={styles.imageCard}>
        {vehicle.vehicle_image_url ? (
          <Image source={{ uri: vehicle.vehicle_image_url }} style={styles.image} />
        ) : (
          <View style={styles.imagePlaceholder}>
            <Ionicons name="bus" size={84} color="#9CA3AF" />
          </View>
        )}
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionHeaderLeft}>
            <Ionicons name="bus" size={16} color="#4338CA" />
            <Text style={styles.sectionTitle}>Capacity & Assignment</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
        </View>
        <Text style={styles.assignmentTitle}>{route?.name || 'Lugbe Express'} {route?.meeting_point_address || ''}</Text>
        <Text style={styles.assignmentMeta}>{activeProgram?.name || 'Morning Shift'} · {route?.pickup_time_window || 'Today 05:30 - 08:30'}</Text>
        <View style={styles.tagRow}>
          <View style={styles.assignedTag}>
            <Text style={styles.assignedTagText}>ASSIGNED</Text>
          </View>
          <View style={[styles.assignedTag, styles.dangerTag]}>
            <Text style={styles.dangerTagText}>
              {Math.max(route?.expected_attendance || 24, vehicle.capacity - 1)}/{vehicle.capacity} Passengers
            </Text>
          </View>
        </View>
        <Text style={styles.metaText}>Updated 2 min ago · Dispatcher</Text>
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionHeaderLeft}>
            <Ionicons name="pulse" size={16} color="#4338CA" />
            <Text style={styles.sectionTitle}>Current Status</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
        </View>
        <Text style={styles.statusHeadline}>DELAYED · {pressure}</Text>
        <Text style={styles.statusLine}>Delayed arrival to destination was noted by 11 min.</Text>
        <Text style={styles.statusLine}>HIGHLY OVERDUE for routine check.</Text>
        <Text style={styles.metaText}>Updated 2 min ago · Dispatcher</Text>
      </View>

      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.sectionHeaderLeft}>
            <Ionicons name="time" size={16} color="#4338CA" />
            <Text style={styles.sectionTitle}>Vehicle History</Text>
          </View>
        </View>
        {[0, 1].map((index) => (
          <View key={index} style={styles.historyRow}>
            <Text style={styles.historyTime}>{index === 0 ? '06:07' : '05:35'}</Text>
            <View style={styles.historyContent}>
              <Text style={styles.historyTitle}>{route?.name || 'Lugbe'} - {index === 0 ? 'NOW' : 'Early Shift'}</Text>
              <Text style={styles.historyMeta}>
                {index === 0 ? `${Math.max(route?.expected_attendance || 24, vehicle.capacity - 1)}/${vehicle.capacity} Passengers` : `6/33 passengers`} · {vehicle.make} {vehicle.model}
              </Text>
            </View>
            <View style={[styles.historyBadge, index === 0 ? styles.historyBadgeDanger : styles.historyBadgeNormal]}>
              <Text style={[styles.historyBadgeText, index === 0 ? styles.historyBadgeDangerText : styles.historyBadgeNormalText]}>
                {index === 0 ? 'FULL / HIGH' : 'NORMAL'}
              </Text>
            </View>
          </View>
        ))}
      </View>

      <View style={styles.bottomActions}>
        <TouchableOpacity style={styles.bottomButton} onPress={() => router.push('/(app)/chat')}>
          <Text style={styles.bottomButtonText}>Message Dispatcher</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.bottomButton, styles.flagButton]} onPress={handleFlagForReview} disabled={isFlagging}>
          <Text style={styles.bottomButtonText}>{isFlagging ? 'Flagging...' : 'Flag for Review'}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.bottomButton, styles.broadcastButton]} onPress={() => router.push('/(app)/broadcast')}>
          <Text style={styles.bottomButtonText}>Broadcast</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  )
}

const createStyles = (theme: ReturnType<typeof useAppTheme>) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.colors.background },
    content: { padding: 16, paddingBottom: 32, gap: 14 },
    centerState: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.background },
    header: { gap: 4 },
    vehicleId: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
    subtitle: { fontSize: 12, color: theme.colors.textSecondary },
    imageCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.colors.border,
      overflow: 'hidden',
    },
    image: { width: '100%', height: 210, resizeMode: 'cover' },
    imagePlaceholder: { height: 210, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F3F4F6' },
    sectionCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 14,
      gap: 8,
    },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    sectionHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    sectionTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
    assignmentTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
    assignmentMeta: { fontSize: 12, color: theme.colors.textSecondary },
    tagRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
    assignedTag: { backgroundColor: '#FDE68A', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
    assignedTagText: { color: '#92400E', fontSize: 10, fontWeight: '800' },
    dangerTag: { backgroundColor: '#FEE2E2' },
    dangerTagText: { color: '#B91C1C', fontSize: 10, fontWeight: '800' },
    metaText: { fontSize: 11, color: theme.colors.textSecondary },
    statusHeadline: { fontSize: 13, fontWeight: '800', color: '#B91C1C' },
    statusLine: { fontSize: 12, color: theme.colors.textSecondary },
    historyRow: {
      flexDirection: 'row',
      gap: 10,
      alignItems: 'center',
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    historyTime: { width: 42, fontSize: 11, color: theme.colors.textSecondary },
    historyContent: { flex: 1 },
    historyTitle: { fontSize: 12, fontWeight: '700', color: theme.colors.text, marginBottom: 2 },
    historyMeta: { fontSize: 11, color: theme.colors.textSecondary },
    historyBadge: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
    historyBadgeDanger: { backgroundColor: '#FEE2E2' },
    historyBadgeDangerText: { color: '#B91C1C' },
    historyBadgeNormal: { backgroundColor: '#DCFCE7' },
    historyBadgeNormalText: { color: '#166534' },
    historyBadgeText: { fontSize: 10, fontWeight: '800' },
    bottomActions: { flexDirection: 'row', gap: 8 },
    bottomButton: {
      flex: 1,
      backgroundColor: '#4338CA',
      borderRadius: 10,
      paddingVertical: 12,
      alignItems: 'center',
    },
    flagButton: { backgroundColor: '#D97706' },
    broadcastButton: { backgroundColor: '#4F46E5' },
    bottomButtonText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  })

export default VehicleDetailScreen
