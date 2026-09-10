import React, { useCallback, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useLocalSearchParams } from 'expo-router'

import {
  useAssignVehicleToRouteMutation,
  useGetTransportRouteByIdQuery,
  useGetTransportVehiclesQuery,
  useGetVehicleAssignmentsByRouteQuery,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'
import type { TransportVehicle } from '../../../types'

const formatRouteCode = (id?: number) => `KSF-${String(id || 0).padStart(4, '0')}`

const VehicleAssignmentScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { routeId } = useLocalSearchParams<{ routeId: string }>()
  const parsedRouteId = Number(routeId || 0)

  const [refreshing, setRefreshing] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [activeTab, setActiveTab] = useState<'available' | 'limited'>('available')

  const {
    data: routeData,
    isLoading: isLoadingRoute,
    refetch: refetchRoute,
  } = useGetTransportRouteByIdQuery(parsedRouteId, { skip: !parsedRouteId })

  const {
    data: vehicles = [],
    isLoading: isLoadingVehicles,
    refetch: refetchVehicles,
  } = useGetTransportVehiclesQuery({ is_active: true })

  const {
    data: assignments = [],
    refetch: refetchAssignments,
  } = useGetVehicleAssignmentsByRouteQuery({ routeId: parsedRouteId }, { skip: !parsedRouteId })

  const [assignVehicle, { isLoading: isAssigning }] = useAssignVehicleToRouteMutation()

  const route = routeData?.route
  const coordinator = routeData?.coordinator
  const assignedVehicleIds = useMemo(() => new Set(assignments.map((item) => item.vehicle_id)), [assignments])
  const totalAssignedSeats = useMemo(
    () => assignments.reduce((sum, assignment) => sum + (assignment.vehicle?.capacity || 0), 0),
    [assignments]
  )
  const confirmedCount = routeData?.latest_confirmed_count || 0
  const capacityGap = Math.max(confirmedCount - totalAssignedSeats, route?.capacity_gap || 0)

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.all([refetchRoute(), refetchVehicles(), refetchAssignments()])
    setRefreshing(false)
  }, [refetchAssignments, refetchRoute, refetchVehicles])

  const filteredVehicles = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase()

    return vehicles
      .filter((vehicle) => {
        const isLarge = vehicle.capacity >= 20
        return activeTab === 'available' ? isLarge : !isLarge
      })
      .filter((vehicle) => {
        if (!normalizedQuery) return true

        return [
          vehicle.plate_number,
          vehicle.driver_name || '',
          vehicle.vehicle_type,
          vehicle.make,
          vehicle.model,
        ]
          .join(' ')
          .toLowerCase()
          .includes(normalizedQuery)
      })
  }, [activeTab, searchQuery, vehicles])

  const handleAssignVehicle = useCallback(
    async (vehicleId: number) => {
      try {
        await assignVehicle({
          route_id: parsedRouteId,
          vehicle_id: vehicleId,
          is_return_trip: false,
          notes: 'Assigned from dispatcher vehicle assignment screen',
        }).unwrap()
      } catch (error) {
        console.error('Failed to assign vehicle:', error)
        Alert.alert('Assignment failed', 'Unable to assign this vehicle right now.')
      }
    },
    [assignVehicle, parsedRouteId]
  )

  const handleCallDriver = useCallback((vehicle: TransportVehicle) => {
    Alert.alert('Driver contact', vehicle.driver_name || `Driver for ${vehicle.plate_number}`)
  }, [])

  const handleRequestHelp = useCallback(() => {
    Alert.alert('Dispatch help requested', 'This route has been flagged for dispatch support.')
  }, [])

  if (isLoadingRoute || isLoadingVehicles) {
    return (
      <View style={styles.centerState}>
        <ActivityIndicator color={theme.colors.primary} size="large" />
      </View>
    )
  }

  if (!route) {
    return (
      <View style={styles.centerState}>
        <Text style={styles.emptyText}>Route not found.</Text>
      </View>
    )
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <View style={styles.routeHeader}>
        <Text style={styles.routeTitle}>
          {formatRouteCode(route.id)} {route.name} - Assign Vehicle(s)
        </Text>
        <Text style={styles.routeSubtitle}>{route.meeting_point_address}</Text>
      </View>

      <View style={styles.shortageCard}>
        <View style={styles.shortageTopRow}>
          <Text style={styles.shortageText}>
            +{capacityGap} Over Capacity | {confirmedCount}/{Math.max(totalAssignedSeats, route.expected_attendance)} Riders
          </Text>
          <View style={styles.shortageBadge}>
            <Text style={styles.shortageBadgeText}>SHORTAGE</Text>
          </View>
        </View>
        <Text style={styles.metaText}>
          Coordinator {coordinator ? `${coordinator.firstname} ${coordinator.lastname}` : 'Not Assigned'} | Updated recently
        </Text>
      </View>

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Assign Vehicle(s)</Text>
        <Ionicons name="chevron-down" size={18} color={theme.colors.textSecondary} />
      </View>

      <View style={styles.tabRow}>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'available' && styles.activeTabButton]}
          onPress={() => setActiveTab('available')}
        >
          <Text style={[styles.tabButtonText, activeTab === 'available' && styles.activeTabButtonText]}>
            AVAILABLE
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'limited' && styles.activeTabButton]}
          onPress={() => setActiveTab('limited')}
        >
          <Text style={[styles.tabButtonText, activeTab === 'limited' && styles.activeTabButtonText]}>
            LIMITED
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color={theme.colors.textSecondary} />
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search by ID, Driver, or Type..."
          placeholderTextColor={theme.colors.textSecondary}
          style={styles.searchInput}
        />
      </View>

      <View style={styles.listSection}>
        {filteredVehicles.length ? (
          filteredVehicles.map((vehicle) => {
            const isAssigned = assignedVehicleIds.has(vehicle.id)
            return (
              <View key={vehicle.id} style={styles.vehicleCard}>
                <View style={styles.vehicleIdBubble}>
                  <Text style={styles.vehicleIdText}>{vehicle.id}</Text>
                </View>
                <View style={styles.vehicleInfo}>
                  <Text style={styles.vehicleName}>
                    {vehicle.driver_name || 'No Driver'} · {vehicle.plate_number}
                  </Text>
                  <Text style={styles.vehicleDetail}>
                    {vehicle.make} {vehicle.model} {vehicle.vehicle_type}
                  </Text>
                  <Text style={styles.vehicleDetail}>{vehicle.capacity} seats</Text>
                </View>
                <View style={styles.vehicleActions}>
                  <TouchableOpacity
                    style={[styles.assignButton, isAssigned && styles.assignedButton]}
                    disabled={isAssigned || isAssigning}
                    onPress={() => handleAssignVehicle(vehicle.id)}
                  >
                    <Text style={[styles.assignButtonText, isAssigned && styles.assignedButtonText]}>
                      {isAssigned ? 'Assigned' : 'ASSIGN'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.callButton} onPress={() => handleCallDriver(vehicle)}>
                    <Ionicons name="call-outline" size={14} color="#4B5563" />
                    <Text style={styles.callButtonText}>CALL DRIVER</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )
          })
        ) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>No vehicles match the current filter.</Text>
          </View>
        )}
      </View>

      <TouchableOpacity style={styles.helpButton} onPress={handleRequestHelp}>
        <View style={styles.helpLeft}>
          <Ionicons name="warning" size={16} color="#B91C1C" />
          <Text style={styles.helpText}>Request Dispatch Help</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color="#B91C1C" />
      </TouchableOpacity>
    </ScrollView>
  )
}

const createStyles = (theme: ReturnType<typeof useAppTheme>) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    content: {
      padding: 16,
      paddingBottom: 32,
    },
    centerState: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: theme.colors.background,
    },
    routeHeader: {
      marginBottom: 12,
    },
    routeTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: theme.colors.text,
      marginBottom: 4,
    },
    routeSubtitle: {
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    shortageCard: {
      backgroundColor: '#FFF7ED',
      borderWidth: 1,
      borderColor: '#FED7AA',
      borderRadius: 14,
      padding: 12,
      marginBottom: 16,
    },
    shortageTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      marginBottom: 6,
    },
    shortageText: {
      flex: 1,
      fontSize: 13,
      fontWeight: '700',
      color: '#9A3412',
    },
    shortageBadge: {
      backgroundColor: '#FDE68A',
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 8,
    },
    shortageBadgeText: {
      color: '#92400E',
      fontSize: 10,
      fontWeight: '800',
    },
    metaText: {
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 12,
    },
    sectionTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: theme.colors.text,
    },
    tabRow: {
      flexDirection: 'row',
      gap: 8,
      marginBottom: 12,
    },
    tabButton: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 8,
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    activeTabButton: {
      backgroundColor: '#DBEAFE',
      borderColor: '#93C5FD',
    },
    tabButtonText: {
      fontSize: 12,
      fontWeight: '700',
      color: theme.colors.textSecondary,
    },
    activeTabButtonText: {
      color: '#1D4ED8',
    },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: theme.colors.card,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.colors.border,
      paddingHorizontal: 12,
      marginBottom: 14,
    },
    searchInput: {
      flex: 1,
      color: theme.colors.text,
      paddingVertical: 12,
      fontSize: 14,
    },
    listSection: {
      gap: 10,
    },
    vehicleCard: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: 14,
      padding: 12,
      gap: 10,
    },
    vehicleIdBubble: {
      minWidth: 30,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#DBEAFE',
    },
    vehicleIdText: {
      color: '#1D4ED8',
      fontSize: 11,
      fontWeight: '800',
    },
    vehicleInfo: {
      flex: 1,
    },
    vehicleName: {
      fontSize: 14,
      fontWeight: '700',
      color: theme.colors.text,
      marginBottom: 4,
    },
    vehicleDetail: {
      fontSize: 12,
      color: theme.colors.textSecondary,
      marginBottom: 2,
    },
    vehicleActions: {
      alignItems: 'flex-end',
      gap: 8,
    },
    assignButton: {
      backgroundColor: '#2563EB',
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 8,
      minWidth: 88,
      alignItems: 'center',
    },
    assignButtonText: {
      color: '#FFFFFF',
      fontSize: 12,
      fontWeight: '800',
    },
    assignedButton: {
      backgroundColor: '#E5E7EB',
    },
    assignedButtonText: {
      color: '#6B7280',
    },
    callButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: '#F3F4F6',
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 8,
    },
    callButtonText: {
      fontSize: 10,
      fontWeight: '700',
      color: '#4B5563',
    },
    helpButton: {
      marginTop: 16,
      borderRadius: 12,
      backgroundColor: '#FEF2F2',
      borderWidth: 1,
      borderColor: '#FECACA',
      padding: 14,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    helpLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    helpText: {
      color: '#B91C1C',
      fontWeight: '700',
      fontSize: 14,
    },
    emptyCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 18,
      alignItems: 'center',
    },
    emptyText: {
      color: theme.colors.textSecondary,
      fontSize: 13,
    },
  })

export default VehicleAssignmentScreen
