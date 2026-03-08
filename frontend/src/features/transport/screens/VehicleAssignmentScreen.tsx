import React, { useState, useCallback, useMemo } from 'react'
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  TextInput,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { User, TransportVehicle, TransportRoute } from '../../../types'
import { router, useLocalSearchParams } from 'expo-router'

import {
  useGetTransportVehiclesQuery,
  useGetTransportRoutesQuery,
  useAssignVehicleToRouteMutation,
} from '../../../state/features/apiSlice'
import { useTheme } from '../../../theme/ThemeContext';
import type { AppTheme } from '../../../theme/theme';


// --- Types ---
interface VehicleOption {
  id: number
  plateNumber: string
  driverName: string
  vehicleType: string
  capacity: number
  isAssigned: boolean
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
    <View style={styles.headerRight}>
      <TouchableOpacity style={styles.notificationButton}>
        <Ionicons name="notifications-outline" size={24} color="#FFFFFF" />
      </TouchableOpacity>
      <TouchableOpacity style={styles.profileButton}>
        <Ionicons name="person-circle" size={36} color="#FFFFFF" />
      </TouchableOpacity>
    </View>
  </View>
  );
}

const StatusBadge = ({ status, label }: { status: string; label: string }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const statusConfig: { [key: string]: { bg: string; color: string } } = {
    shortage: { bg: '#FEE2E2', color: '#DC2626' },
    available: { bg: '#DCFCE7', color: '#166534' },
    assigned: { bg: '#DBEAFE', color: '#1E40AF' },
    limited: { bg: '#FEF3C7', color: '#92400E' },
  }

  const config = statusConfig[status] || statusConfig.available

  return (
    <View style={[styles.statusBadge, { backgroundColor: config.bg }]}>
      <Text style={[styles.statusBadgeText, { color: config.color }]}>{label}</Text>
    </View>
  )
}

const VehicleCard = ({
  vehicle,
  onAssign,
  onCallDriver,
  canAssign,
}: {
  vehicle: VehicleOption
  onAssign: () => void
  onCallDriver: () => void
  canAssign: boolean
}) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.vehicleCard}>
    <View style={styles.vehicleHeader}>
      <View style={styles.vehicleInfo}>
        <Text style={styles.vehiclePlate}>{vehicle.plateNumber}</Text>
        <Text style={styles.vehicleDriver}>{vehicle.driverName}</Text>
        <Text style={styles.vehicleDetails}>
          {vehicle.vehicleType} � {vehicle.capacity} seats
        </Text>
      </View>
      <View style={styles.vehicleActions}>
        {vehicle.isAssigned ? (
          <View style={styles.assignedBadge}>
            <Text style={styles.assignedBadgeText}>Assigned</Text>
          </View>
        ) : (
          <TouchableOpacity
            style={[styles.assignButton, !canAssign && { opacity: 0.5 }]}
            onPress={onAssign}
            disabled={!canAssign}
          >
            <Text style={[styles.assignButtonText, !canAssign && { opacity: 0.5 }]}>ASSIGN</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={styles.callButton} onPress={onCallDriver}>
          <Ionicons name="call" size={16} color="#3B82F6" />
          <Text style={styles.callButtonText}>CALL DRIVER</Text>
        </TouchableOpacity>
      </View>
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
    <Text style={styles.loadingText}>Loading vehicles...</Text>
  </View>
  );
}

const ErrorState = ({ onRetry }: { onRetry: () => void }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.errorContainer}>
    <Ionicons name="alert-circle" size={48} color="#DC2626" />
    <Text style={styles.errorText}>Failed to load vehicles</Text>
    <TouchableOpacity style={styles.retryButton} onPress={onRetry}>
      <Text style={styles.retryButtonText}>Retry</Text>
    </TouchableOpacity>
  </View>
  );
}

// --- Main Screen Component ---
const VehicleAssignmentScreen = () => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useSelector((state: RootState) => state.auth)
  const { routeId } = useLocalSearchParams<{ routeId: string }>()
  const parsedRouteId = routeId ? parseInt(routeId, 10) : 0

  const [refreshing, setRefreshing] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [activeTab, setActiveTab] = useState<'available' | 'limited'>('available')

  const {
    data: vehicles = [],
    isLoading: isLoadingVehicles,
    isError: isVehiclesError,
    refetch: refetchVehicles,
  } = useGetTransportVehiclesQuery({ is_active: true })

  const {
    data: routes = [],
    refetch: refetchRoutes,
  } = useGetTransportRoutesQuery({})

  const [assignVehicle, { isLoading: isAssigning }] = useAssignVehicleToRouteMutation()

  // Check if user can assign vehicles (lead or admin only)
  const canAssignVehicles = React.useMemo(() => {
    if (!user?.role) return false
    return ['transport_lead', 'admin', 'gideon'].includes(user.role)
  }, [user?.role])

  const currentRoute = routes.find((r) => r.id === parsedRouteId)

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.all([refetchVehicles(), refetchRoutes()])
    setRefreshing(false)
  }, [refetchVehicles, refetchRoutes])

  const handleAssignVehicle = async (vehicleId: number) => {
    try {
      await assignVehicle({
        route_id: parsedRouteId,
        vehicle_id: vehicleId,
        is_return_trip: false,
      }).unwrap()
    } catch (error) {
      console.error('Failed to assign vehicle:', error)
    }
  }

  const handleCallDriver = (driverName: string) => {
    console.log('Calling driver:', driverName)
  }

  // Filter vehicles
  const filteredVehicles = vehicles
    .filter((v) => {
      if (activeTab === 'available') {
        return v.capacity > 15
      } else {
        return v.capacity <= 15
      }
    })
    .filter((v) => {
      if (!searchQuery) return true
      const query = searchQuery.toLowerCase()
      return (
        v.plate_number.toLowerCase().includes(query) ||
        v.driver_name?.toLowerCase().includes(query) ||
        v.vehicle_type.toLowerCase().includes(query)
      )
    })

  const vehicleOptions: VehicleOption[] = filteredVehicles.map((v) => ({
    id: v.id,
    plateNumber: v.plate_number,
    driverName: v.driver_name || 'No Driver',
    vehicleType: `${v.make} ${v.model}`,
    capacity: v.capacity,
    isAssigned: false, // Would need to check actual assignments
  }))

  if (isLoadingVehicles) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Header title="Vehicle Assignment" />
        <LoadingState />
      </SafeAreaView>
    )
  }

  if (isVehiclesError) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Header title="Vehicle Assignment" />
        <ErrorState onRetry={onRefresh} />
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <Header title="Vehicle Assignment" />
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Route Info Card */}
        <View style={styles.routeInfoCard}>
          <Text style={styles.routeCode}>
            KSF-{String(currentRoute?.id || 0).padStart(4, '0')} {currentRoute?.name || 'Unknown Route'}
          </Text>
          <View style={styles.capacityInfo}>
            <StatusBadge status="shortage" label="Capacity Alert" />
            <Text style={styles.capacityText}>Check assignments</Text>
          </View>
          <View style={styles.metaInfo}>
            <Ionicons name="person" size={14} color={theme.colors.textSecondary} />
            <Text style={styles.metaText}>Route Coordinator</Text>
            <Text style={styles.metaDivider}>�</Text>
            <Text style={styles.metaText}>Updated: recently</Text>
          </View>
        </View>

        {/* Tab Navigation */}
        <View style={styles.tabContainer}>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'available' && styles.activeTab]}
            onPress={() => setActiveTab('available')}
          >
            <Text style={[styles.tabText, activeTab === 'available' && styles.activeTabText]}>
              AVAILABLE
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'limited' && styles.activeTab]}
            onPress={() => setActiveTab('limited')}
          >
            <Text style={[styles.tabText, activeTab === 'limited' && styles.activeTabText]}>
              LIMITED
            </Text>
          </TouchableOpacity>
        </View>

        {/* Search */}
        <View style={styles.searchContainer}>
          <Ionicons name="search" size={20} color={theme.colors.textSecondary} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by Driver or Type..."
            placeholderTextColor="#9CA3AF"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>

        {/* Vehicle List */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Assign Vehicles</Text>
          {vehicleOptions.length > 0 ? (
            vehicleOptions.map((vehicle) => (
              <VehicleCard
                key={vehicle.id}
                vehicle={vehicle}
                onAssign={() => handleAssignVehicle(vehicle.id)}
                onCallDriver={() => handleCallDriver(vehicle.driverName)}
                canAssign={canAssignVehicles}
              />
            ))
          ) : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>No vehicles available</Text>
            </View>
          )}
        </View>

        {/* Request Help Button */}
        <TouchableOpacity style={styles.requestHelpButton}>
          <Ionicons name="warning" size={20} color="#DC2626" />
          <Text style={styles.requestHelpText}>Request Dispatch Help</Text>
          <Ionicons name="chevron-forward" size={20} color="#DC2626" />
        </TouchableOpacity>
      </ScrollView>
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
    paddingBottom: 24,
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
  routeInfoCard: {
    backgroundColor: theme.colors.card,
    margin: 16,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  routeCode: {
    fontSize: 16,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: 8,
  },
  capacityInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  capacityText: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  metaInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  metaDivider: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  tabContainer: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 16,
    backgroundColor: theme.colors.card,
    borderRadius: 8,
    padding: 4,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 6,
  },
  activeTab: {
    backgroundColor: '#3B82F6',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  activeTabText: {
    color: '#FFFFFF',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    marginHorizontal: 16,
    marginBottom: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 14,
    color: theme.colors.text,
  },
  section: {
    marginHorizontal: 16,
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
    fontSize: 11,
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
  },
  vehicleInfo: {
    flex: 1,
  },
  vehiclePlate: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#3B82F6',
    marginBottom: 4,
  },
  vehicleDriver: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 2,
  },
  vehicleDetails: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  vehicleActions: {
    alignItems: 'flex-end',
    gap: 8,
  },
  assignButton: {
    backgroundColor: '#3B82F6',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
  },
  assignButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 12,
  },
  assignedBadge: {
    backgroundColor: '#E5E7EB',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  assignedBadgeText: {
    color: theme.colors.textSecondary,
    fontWeight: '600',
    fontSize: 12,
  },
  callButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
  },
  callButtonText: {
    fontSize: 12,
    color: '#3B82F6',
    fontWeight: '600',
  },
  requestHelpButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEE2E2',
    margin: 16,
    padding: 14,
    borderRadius: 8,
    gap: 8,
  },
  requestHelpText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#DC2626',
    flex: 1,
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
  emptyCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  emptyText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
})

export default VehicleAssignmentScreen
