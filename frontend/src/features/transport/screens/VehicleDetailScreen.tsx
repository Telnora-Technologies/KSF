import React, { useState, useCallback , useMemo} from 'react'
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  Image,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { User, TransportVehicle, VehicleAssignment } from '../../../types'
import { router, useLocalSearchParams } from 'expo-router'

import {
  useGetTransportVehicleByIdQuery,
  useGetVehicleAssignmentsByRouteQuery,
  useGetTransportRoutesByProgramQuery,
  useGetTransportProgramsQuery,
} from '../../../state/features/apiSlice'
import { useTheme } from '../../../theme/ThemeContext';
import type { AppTheme } from '../../../theme/theme';


// --- Types ---
interface VehicleHistoryItem {
  id: string
  type: 'pickup' | 'dropoff'
  route: string
  time: string
  status: 'completed' | 'in_progress'
  passengers: number
}

// --- Reusable Components ---

const Header = ({ title }: { title: string }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.header}>
    <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
      <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
    </TouchableOpacity>
    <Text style={styles.headerTitle}>{title}</Text>
    <TouchableOpacity style={styles.notificationButton}>
      <Ionicons name="notifications-outline" size={24} color="#FFFFFF" />
    </TouchableOpacity>
  </View>
  );
}

const StatusBadge = ({ status, label }: { status: string; label: string }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const statusConfig: { [key: string]: { bg: string; color: string } } = {
    delayed: { bg: '#FEF3C7', color: '#92400E' },
    active: { bg: '#DCFCE7', color: '#166534' },
    maintenance: { bg: '#E5E7EB', color: theme.colors.text },
    assigned: { bg: '#DBEAFE', color: '#1E40AF' },
  }

  const config = statusConfig[status] || statusConfig.active

  return (
    <View style={[styles.statusBadge, { backgroundColor: config.bg }]}>
      <Text style={[styles.statusBadgeText, { color: config.color }]}>{label}</Text>
    </View>
  )
}

const CapacityCard = ({
  route,
  shift,
  time,
  passengers,
  capacity,
  status,
}: {
  route: string
  shift: string
  time: string
  passengers: number
  capacity: number
  status: string
}) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.capacityCard}>
    <View style={styles.capacityHeader}>
      <Ionicons name="bus" size={20} color="#3B82F6" />
      <Text style={styles.capacityRoute}>{route}</Text>
    </View>
    <Text style={styles.capacityShift}>
      {shift} � {time}
    </Text>
    <View style={styles.capacityFooter}>
      <StatusBadge status="assigned" label={status.toUpperCase()} />
      <Text style={styles.capacityPassengers}>{passengers}/{capacity} seats</Text>
    </View>
  </View>
  );
}

const CurrentStatusCard = ({
  status,
  delay,
  location,
}: {
  status: string
  delay: string
  location: string
}) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.currentStatusCard}>
    <Text style={styles.currentStatusLabel}>Current Status</Text>
    <View style={styles.statusRow}>
      <View style={[styles.statusDot, { backgroundColor: '#F59E0B' }]} />
      <Text style={styles.currentStatusValue}>{status}</Text>
    </View>
    <Text style={styles.statusDetail}>{delay}</Text>
    <Text style={styles.statusLocation}>{location}</Text>
  </View>
  );
}

const HistoryItem = ({ item }: { item: VehicleHistoryItem }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.historyItem}>
    <View style={styles.historyIcon}>
      <Ionicons
        name={item.type === 'pickup' ? 'arrow-up-circle' : 'arrow-down-circle'}
        size={24}
        color={item.type === 'pickup' ? '#3B82F6' : '#10B981'}
      />
    </View>
    <View style={styles.historyContent}>
      <View style={styles.historyHeader}>
        <StatusBadge status={item.status} label={item.status === 'completed' ? 'COMPLETED' : 'IN PROGRESS'} />
        <Text style={styles.historyTime}>{item.time}</Text>
      </View>
      <Text style={styles.historyRoute}>{item.route}</Text>
      <Text style={styles.historyPassengers}>{item.passengers} passengers</Text>
    </View>
  </View>
  );
}

const LoadingState = () => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.loadingContainer}>
    <ActivityIndicator size="large" color={theme.colors.primary} />
    <Text style={styles.loadingText}>Loading vehicle details...</Text>
  </View>
  );
}

const ErrorState = ({ onRetry }: { onRetry: () => void }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.errorContainer}>
    <Ionicons name="alert-circle" size={48} color="#DC2626" />
    <Text style={styles.errorText}>Failed to load vehicle details</Text>
    <TouchableOpacity style={styles.retryButton} onPress={onRetry}>
      <Text style={styles.retryButtonText}>Retry</Text>
    </TouchableOpacity>
  </View>
  );
}

// --- Main Screen Component ---
const VehicleDetailScreen = () => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useSelector((state: RootState) => state.auth)
  const { vehicleId } = useLocalSearchParams<{ vehicleId: string }>()
  const parsedVehicleId = vehicleId ? parseInt(vehicleId, 10) : 0

  const [refreshing, setRefreshing] = useState(false)

  const {
    data: vehicle,
    isLoading: isLoadingVehicle,
    isError: isVehicleError,
    refetch: refetchVehicle,
  } = useGetTransportVehicleByIdQuery(parsedVehicleId, {
    skip: !parsedVehicleId,
  })

  const { data: programs } = useGetTransportProgramsQuery({ status: 'pickup_active' })
  const activeProgram = programs?.[0]
  const programId = activeProgram?.id || 0

  const { data: routes = [] } = useGetTransportRoutesByProgramQuery(programId, {
    skip: !activeProgram,
  })

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await refetchVehicle()
    setRefreshing(false)
  }, [refetchVehicle])

  // Vehicle history - would come from API endpoint GET /api/v1/transport/fleet/vehicles/{id}/history
  const historyItems: VehicleHistoryItem[] = []

  if (isLoadingVehicle) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Header title="Vehicle Details" />
        <LoadingState />
      </SafeAreaView>
    )
  }

  if (isVehicleError || !vehicle) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Header title="Vehicle Details" />
        <ErrorState onRetry={onRefresh} />
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <Header title="Transport Lead Dashboard" />
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Vehicle Image */}
        <View style={styles.vehicleImageContainer}>
          <View style={styles.vehicleImagePlaceholder}>
            <Ionicons name="bus" size={80} color="#9CA3AF" />
          </View>
        </View>

        {/* Vehicle Info */}
        <View style={styles.vehicleInfoCard}>
          <Text style={styles.vehicleTitle}>
            KSF-{String(vehicle.id).padStart(4, '0')} {vehicle.model}
          </Text>
          <View style={styles.vehicleMeta}>
            <Text style={styles.vehicleType}>{vehicle.make} Coaster 25</Text>
            <Text style={styles.vehiclePlate}>{vehicle.plate_number}</Text>
          </View>
        </View>

        {/* Capacity & Assignment */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Capacity & Assignment</Text>
          <CapacityCard
            route={vehicle?.model ? `${vehicle.make} ${vehicle.model}` : 'Unknown Vehicle'}
            shift="Assigned Route"
            time="Current"
            passengers={0}
            capacity={vehicle?.capacity || 0}
            status="assigned"
          />
        </View>

        {/* Current Status */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Current Status</Text>
          <CurrentStatusCard
            status="No Active Assignment"
            delay="No current assignment"
            location="Not assigned to any route"
          />
        </View>

        {/* Vehicle History */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Vehicle History</Text>
          <Text style={styles.historySubtitle}>Today's Trips (3)</Text>
          {historyItems.map((item) => (
            <HistoryItem key={item.id} item={item} />
          ))}
        </View>
      </ScrollView>

      {/* Quick Actions */}
      <View style={styles.quickActionsBar}>
        <TouchableOpacity style={styles.quickActionButton}>
          <Ionicons name="chatbubble-ellipses" size={20} color="#FFFFFF" />
          <Text style={styles.quickActionText}>Message Dispatcher</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.quickActionButtonWarning}>
          <Ionicons name="flag" size={20} color="#FFFFFF" />
          <Text style={styles.quickActionText}>Flag for Review</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  )
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    backgroundColor: theme.colors.background,
    paddingBottom: 100,
  },
  header: {
    backgroundColor: theme.colors.background,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backButton: {
    padding: 4,
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginLeft: 12,
  },
  notificationButton: {
    padding: 4,
  },
  vehicleImageContainer: {
    backgroundColor: theme.colors.card,
    margin: 16,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  vehicleImagePlaceholder: {
    height: 200,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
  },
  vehicleInfoCard: {
    backgroundColor: theme.colors.card,
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  vehicleTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: 8,
  },
  vehicleMeta: {
    flexDirection: 'row',
    gap: 12,
  },
  vehicleType: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
  vehiclePlate: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    fontWeight: '500',
  },
  section: {
    marginHorizontal: 16,
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 12,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: 'bold',
  },
  capacityCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  capacityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  capacityRoute: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.text,
  },
  capacityShift: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginBottom: 12,
  },
  capacityFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  capacityPassengers: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  currentStatusCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  currentStatusLabel: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginBottom: 8,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  statusDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  currentStatusValue: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#F59E0B',
  },
  statusDetail: {
    fontSize: 14,
    color: theme.colors.text,
    marginBottom: 4,
  },
  statusLocation: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  historySubtitle: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginBottom: 12,
  },
  historyItem: {
    flexDirection: 'row',
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  historyIcon: {
    marginRight: 12,
  },
  historyContent: {
    flex: 1,
  },
  historyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  historyTime: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  historyRoute: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 4,
  },
  historyPassengers: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  quickActionsBar: {
    position: 'absolute',
    bottom: 80,
    left: 16,
    right: 16,
    flexDirection: 'row',
    gap: 8,
    backgroundColor: '#1E3A5F',
    padding: 12,
    borderRadius: 12,
  },
  quickActionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#3B82F6',
    paddingVertical: 12,
    borderRadius: 8,
  },
  quickActionButtonWarning: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#F59E0B',
    paddingVertical: 12,
    borderRadius: 8,
  },
  quickActionText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: theme.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: theme.colors.textSecondary,
  },
  errorContainer: {
    flex: 1,
    backgroundColor: theme.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  errorText: {
    marginTop: 16,
    fontSize: 16,
    color: theme.colors.text,
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 24,
    backgroundColor: '#3B82F6',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
})

export default VehicleDetailScreen
