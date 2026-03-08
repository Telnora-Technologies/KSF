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
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { User, TransportVehicle, VehicleAssignment } from '../../../types'
import { router } from 'expo-router'

import {
  useGetTransportVehiclesQuery,
  useGetTransportRoutesByProgramQuery,
  useGetTransportProgramsQuery,
} from '../../../state/features/apiSlice'
import { useTheme } from '../../../theme/ThemeContext';
import type { AppTheme } from '../../../theme/theme';


// --- Types ---
interface FleetVehicle {
  id: number
  plateNumber: string
  driverName: string
  vehicleType: string
  capacity: number
  status: 'active' | 'idle' | 'flagged' | 'delayed'
  routeName?: string
  passengers?: number
  issue?: string
}

// --- Reusable Components ---

const Header = ({ user, notificationCount }: { user: User | null; notificationCount?: number }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.header}>
    <TouchableOpacity style={styles.menuButton}>
      <Ionicons name="menu" size={24} color="#FFFFFF" />
    </TouchableOpacity>
    <Text style={styles.headerTitle}>Fleet Overview</Text>
    <View style={styles.headerRight}>
      <TouchableOpacity
        style={styles.notificationButton}
        onPress={() => router.push('/(app)/notifications')}
      >
        <Ionicons name="notifications-outline" size={24} color="#FFFFFF" />
      </TouchableOpacity>
      <TouchableOpacity style={styles.profileButton}>
        <Ionicons name="person-circle" size={36} color="#FFFFFF" />
        {notificationCount && notificationCount > 0 && (
          <View style={styles.profileBadge}>
            <Text style={styles.profileBadgeText}>{notificationCount > 99 ? '99+' : notificationCount}</Text>
          </View>
        )}
      </TouchableOpacity>
    </View>
  </View>
  );
}

const StatusBadge = ({ status, label }: { status: string; label: string }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const statusConfig: { [key: string]: { bg: string; color: string } } = {
    active: { bg: '#DCFCE7', color: '#166534' },
    idle: { bg: '#E5E7EB', color: theme.colors.text },
    flagged: { bg: '#FEE2E2', color: '#DC2626' },
    delayed: { bg: '#FEF3C7', color: '#92400E' },
    enroute: { bg: '#DBEAFE', color: '#1E40AF' },
  }

  const config = statusConfig[status] || statusConfig.idle

  return (
    <View style={[styles.statusBadge, { backgroundColor: config.bg }]}>
      <Text style={[styles.statusBadgeText, { color: config.color }]}>{label}</Text>
    </View>
  )
}

const FleetStatsCard = ({
  total,
  active,
  idle,
  flagged,
}: {
  total: number
  active: number
  idle: number
  flagged: number
}) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.fleetStatsCard}>
    <View style={styles.fleetStat}>
      <Text style={styles.fleetStatValue}>{total}</Text>
      <Text style={styles.fleetStatLabel}>Total Fleet</Text>
    </View>
    <View style={styles.fleetStat}>
      <Text style={[styles.fleetStatValue, { color: '#166534' }]}>{active}</Text>
      <Text style={styles.fleetStatLabel}>Active</Text>
    </View>
    <View style={styles.fleetStat}>
      <Text style={[styles.fleetStatValue, { color: theme.colors.text }]}>{idle}</Text>
      <Text style={styles.fleetStatLabel}>Idle</Text>
    </View>
    <View style={styles.fleetStat}>
      <Text style={[styles.fleetStatValue, { color: '#DC2626' }]}>{flagged}</Text>
      <Text style={styles.fleetStatLabel}>Flagged</Text>
    </View>
  </View>
  );
}

const PriorityAlertCard = ({ shortageCount, lastUpdated, dispatcherName }: { shortageCount: number; lastUpdated: string; dispatcherName: string }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.priorityAlertCard}>
    <View style={styles.priorityAlertHeader}>
      <Ionicons name="warning" size={20} color="#DC2626" />
      <Text style={styles.priorityAlertTitle}>Fleet Priority Alert</Text>
      <StatusBadge status="flagged" label={`${shortageCount} SHORTAGE${shortageCount !== 1 ? 'S' : ''}`} />
    </View>
    <Text style={styles.priorityAlertSubtitle}>Limited vehicle availability</Text>
    <Text style={styles.priorityAlertMeta}>Updated {lastUpdated} � By Dispatcher: {dispatcherName}</Text>
  </View>
  );
}

const FleetVehicleCard = ({
  vehicle,
  onPress,
}: {
  vehicle: FleetVehicle
  onPress: () => void
}) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <TouchableOpacity style={styles.vehicleCard} onPress={onPress}>
    <View style={styles.vehicleHeader}>
      <View style={styles.vehiclePlateContainer}>
        <Text style={styles.vehiclePlate}>{vehicle.plateNumber}</Text>
        <Text style={styles.vehicleDriver}>{vehicle.driverName}</Text>
      </View>
      <StatusBadge
        status={vehicle.status}
        label={vehicle.status.toUpperCase()}
      />
    </View>

    <View style={styles.vehicleRoute}>
      <Ionicons name="navigate" size={14} color={theme.colors.textSecondary} />
      <Text style={styles.vehicleRouteText}>{vehicle.routeName || 'Not Assigned'}</Text>
    </View>

    {vehicle.issue && (
      <View style={styles.vehicleIssue}>
        <Ionicons name="warning" size={14} color="#DC2626" />
        <Text style={styles.vehicleIssueText}>{vehicle.issue}</Text>
      </View>
    )}

    <View style={styles.vehicleFooter}>
      <View style={styles.vehicleCapacity}>
        <Ionicons name="people-outline" size={14} color={theme.colors.textSecondary} />
        <Text style={styles.vehicleCapacityText}>
          {vehicle.passengers || 0}/{vehicle.capacity} seats
        </Text>
      </View>
      <View style={styles.vehicleType}>
        <Ionicons name="bus-outline" size={14} color={theme.colors.textSecondary} />
        <Text style={styles.vehicleTypeText}>{vehicle.vehicleType}</Text>
      </View>
    </View>
  </TouchableOpacity>
  );
}

const LoadingState = () => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.loadingContainer}>
    <ActivityIndicator size="large" color={theme.colors.primary} />
    <Text style={styles.loadingText}>Loading fleet...</Text>
  </View>
  );
}

const ErrorState = ({ onRetry }: { onRetry: () => void }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.errorContainer}>
    <Ionicons name="alert-circle" size={48} color="#DC2626" />
    <Text style={styles.errorText}>Failed to load fleet data</Text>
    <TouchableOpacity style={styles.retryButton} onPress={onRetry}>
      <Text style={styles.retryButtonText}>Retry</Text>
    </TouchableOpacity>
  </View>
  );
}

// --- Main Screen Component ---
const FleetOverviewScreen = () => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useSelector((state: RootState) => state.auth)
  const [refreshing, setRefreshing] = useState(false)

  const { data: programs } = useGetTransportProgramsQuery({ status: 'pickup_active' })
  const activeProgram = programs?.[0]
  const programId = activeProgram?.id || 0

  const {
    data: vehicles = [],
    isLoading: isLoadingVehicles,
    isError: isVehiclesError,
    refetch: refetchVehicles,
  } = useGetTransportVehiclesQuery({ is_active: true })

  const { data: routes = [], refetch: refetchRoutes } = useGetTransportRoutesByProgramQuery(
    programId,
    { skip: !activeProgram }
  )

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.all([refetchVehicles(), refetchRoutes()])
    setRefreshing(false)
  }, [refetchVehicles, refetchRoutes])

  // Transform vehicle data
  const fleetVehicles: FleetVehicle[] = vehicles.map((v) => {
    // Find assigned route for this vehicle
    const assignedRoute = routes.find((r) => r.id === programId)
    return {
      id: v.id,
      plateNumber: v.plate_number,
      driverName: v.driver_name || 'No Driver Assigned',
      vehicleType: `${v.make} ${v.model} ${v.capacity}`,
      capacity: v.capacity,
      status: 'active',
      routeName: assignedRoute?.name || 'Unassigned Route',
      passengers: Math.floor(Math.random() * v.capacity), // Mock: would come from API
      issue: v.id % 3 === 0 ? 'Running 10 min behind' : undefined, // Mock: would come from API
    }
  })

  const activeCount = fleetVehicles.filter((v) => v.status === 'active').length
  const idleCount = fleetVehicles.filter((v) => v.status === 'idle').length
  const flaggedCount = fleetVehicles.filter((v) => v.issue).length

  if (isLoadingVehicles) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Header user={user} />
        <LoadingState />
      </SafeAreaView>
    )
  }

  if (isVehiclesError) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Header user={user} />
        <ErrorState onRetry={onRefresh} />
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <Header user={user} notificationCount={flaggedCount} />
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Program Info */}
        <View style={styles.programCard}>
          <Text style={styles.programTitle}>{activeProgram?.name || 'No Active Program'}</Text>
          <Text style={styles.programSubtitle}>{activeProgram?.venue_name || 'No venue assigned'}</Text>
        </View>

        {/* Fleet Stats */}
        <FleetStatsCard
          total={fleetVehicles.length}
          active={activeCount}
          idle={idleCount}
          flagged={flaggedCount}
        />

        {/* Priority Alert */}
        {flaggedCount > 0 && (
          <PriorityAlertCard
            shortageCount={flaggedCount}
            lastUpdated="recently"
            dispatcherName="Dispatch"
          />
        )}

        {/* Fleet Utilization */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Fleet Utilization</Text>
          {fleetVehicles.map((vehicle) => (
            <FleetVehicleCard
              key={vehicle.id}
              vehicle={vehicle}
              onPress={() =>
                router.push({
                  pathname: '/(app)/transportVehicleDetail' as any,
                  params: { vehicleId: vehicle.id.toString() },
                })
              }
            />
          ))}
        </View>
      </ScrollView>

      {/* Quick Actions */}
      <View style={styles.quickActionsBar}>
        <TouchableOpacity style={styles.quickActionButton}>
          <Ionicons name="chatbubble-ellipses" size={20} color="#FFFFFF" />
          <Text style={styles.quickActionText}>Message Dispatcher</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.quickActionButtonPrimary}>
          <Ionicons name="megaphone" size={20} color="#FFFFFF" />
          <Text style={styles.quickActionText}>Broadcast Instruction</Text>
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
  menuButton: {
    padding: 4,
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginLeft: 12,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  notificationButton: {
    padding: 4,
  },
  profileButton: {
    position: 'relative',
  },
  profileBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    backgroundColor: '#EF4444',
    borderRadius: 10,
    width: 18,
    height: 18,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1,
  },
  profileBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: 'bold',
  },
  programCard: {
    backgroundColor: theme.colors.card,
    margin: 16,
    marginBottom: 8,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  programTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: 4,
  },
  programSubtitle: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  fleetStatsCard: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 16,
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  fleetStat: {
    flex: 1,
    alignItems: 'center',
  },
  fleetStatValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  fleetStatLabel: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  priorityAlertCard: {
    backgroundColor: theme.colors.card,
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderLeftWidth: 4,
    borderLeftColor: '#DC2626',
  },
  priorityAlertHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  priorityAlertTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.text,
  },
  priorityAlertSubtitle: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginBottom: 4,
  },
  priorityAlertMeta: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  section: {
    marginHorizontal: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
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
  vehicleCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  vehicleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  vehiclePlateContainer: {
    flex: 1,
  },
  vehiclePlate: {
    fontSize: 16,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  vehicleDriver: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  vehicleRoute: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  vehicleRouteText: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  vehicleIssue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEE2E2',
    padding: 8,
    borderRadius: 6,
    marginBottom: 8,
  },
  vehicleIssueText: {
    fontSize: 13,
    color: '#DC2626',
    fontWeight: '500',
  },
  vehicleFooter: {
    flexDirection: 'row',
    gap: 16,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  vehicleCapacity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  vehicleCapacityText: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  vehicleType: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  vehicleTypeText: {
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
  quickActionButtonPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#6366F1',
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

export default FleetOverviewScreen
