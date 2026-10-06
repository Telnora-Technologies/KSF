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
import { useSelector } from 'react-redux'

import {
  useAssignVehicleToRouteMutation,
  useCreateTransportAlertMutation,
  useGetTransportRouteByIdQuery,
  useGetTransportVehiclesQuery,
  useGetVehicleAssignmentsByRouteQuery,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'
import { RootState } from '../../../state/store'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { StatusBadge } from '../../shared/components/StatusBadge'
import type { TransportVehicle } from '../../../types'

const formatRouteCode = (id?: number) => `KSF-${String(id || 0).padStart(4, '0')}`

const VehicleAssignmentScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { routeId } = useLocalSearchParams<{ routeId: string }>()
  const parsedRouteId = Number(routeId || 0)
  const { user } = useSelector((state: RootState) => state.auth)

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
  } = useGetTransportVehiclesQuery({ is_active: true, limit: 500 })

  const {
    data: assignments = [],
    refetch: refetchAssignments,
  } = useGetVehicleAssignmentsByRouteQuery({ routeId: parsedRouteId }, { skip: !parsedRouteId })

  const [assignVehicle, { isLoading: isAssigning }] = useAssignVehicleToRouteMutation()
  const [createAlert, { isLoading: isRequestingHelp }] = useCreateTransportAlertMutation()

  const route = routeData?.route
  const coordinator = routeData?.coordinator
  const assignedVehicleIds = useMemo(() => new Set(assignments.map((item) => item.vehicle_id)), [assignments])
  const totalAssignedSeats = useMemo(
    () => assignments.reduce((sum, assignment) => sum + (assignment.vehicle?.capacity || 0), 0),
    [assignments]
  )
  const confirmedCount = routeData?.latest_confirmed_count || 0
  // Positive = shortage (more confirmed riders than assigned seats),
  // negative = spare seats.
  const seatShortfall = confirmedCount - totalAssignedSeats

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
      } catch (error: any) {
        console.error('Failed to assign vehicle:', error)
        Alert.alert('Assignment failed', error?.data?.message || 'Unable to assign this vehicle right now.')
      }
    },
    [assignVehicle, parsedRouteId]
  )

  const handleCallDriver = useCallback((vehicle: TransportVehicle) => {
    const name = vehicle.driver_name || `Driver for ${vehicle.plate_number}`
    Alert.alert('Driver contact', vehicle.driver_phone ? `${name}\n${vehicle.driver_phone}` : name)
  }, [])

  const handleRequestHelp = useCallback(async () => {
    if (!route) return
    try {
      await createAlert({
        type: 'vehicle_delay',
        severity: seatShortfall > 0 ? 'high' : 'medium',
        title: `Dispatch support requested — ${route.name}`,
        description:
          seatShortfall > 0
            ? `Route is ${seatShortfall} seats short (${confirmedCount}/${totalAssignedSeats} riders).`
            : 'Coordinator flagged this route for dispatch support.',
        route_id: route.id,
        program_id: route.program_id,
      }).unwrap()
      Alert.alert('Dispatch help requested', 'This route has been flagged for dispatch support.')
    } catch (error) {
      console.error('Failed to request dispatch help:', error)
      Alert.alert('Error', 'Failed to send the request. Please try again.')
    }
  }, [seatShortfall, confirmedCount, createAlert, route, totalAssignedSeats])

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Assign Vehicle" subtitle={route?.name} icon="bus" showBackButton userAvatar={user?.avatar} />
      {isLoadingRoute || isLoadingVehicles ? (
        <View style={styles.centerState}>
          <ActivityIndicator color={theme.colors.primary} size="large" />
        </View>
      ) : !route ? (
        <View style={styles.centerState}>
          <Text style={styles.emptyText}>Route not found.</Text>
        </View>
      ) : (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      keyboardShouldPersistTaps="handled"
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
            {seatShortfall > 0 ? `${seatShortfall} Over Capacity` : `${Math.abs(seatShortfall)} Spare Seats`} | {confirmedCount}/{totalAssignedSeats} Riders
          </Text>
          {seatShortfall > 0 && <StatusBadge label="SHORTAGE" type="warning" />}
        </View>
        <Text style={styles.metaText}>
          Coordinator {coordinator ? `${coordinator.firstname} ${coordinator.lastname}` : 'Not Assigned'}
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
          accessibilityLabel="Show large vehicles, 20 or more seats"
          accessibilityRole="button"
        >
          <Text style={[styles.tabButtonText, activeTab === 'available' && styles.activeTabButtonText]}>
            LARGE (20+ SEATS)
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'limited' && styles.activeTabButton]}
          onPress={() => setActiveTab('limited')}
          accessibilityLabel="Show small vehicles, under 20 seats"
          accessibilityRole="button"
        >
          <Text style={[styles.tabButtonText, activeTab === 'limited' && styles.activeTabButtonText]}>
            SMALL (UNDER 20)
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
                    accessibilityLabel={isAssigned ? `${vehicle.plate_number} already assigned` : `Assign vehicle ${vehicle.plate_number}`}
                    accessibilityRole="button"
                  >
                    <Text style={[styles.assignButtonText, isAssigned && styles.assignedButtonText]}>
                      {isAssigned ? 'Assigned' : 'ASSIGN'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.callButton}
                    onPress={() => handleCallDriver(vehicle)}
                    accessibilityLabel={`Driver info for ${vehicle.driver_name || vehicle.plate_number}`}
                    accessibilityRole="button"
                  >
                    <Ionicons name="call-outline" size={14} color={theme.colors.textSecondary} />
                    <Text style={styles.callButtonText}>DRIVER INFO</Text>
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

      <TouchableOpacity
        style={styles.helpButton}
        onPress={handleRequestHelp}
        disabled={isRequestingHelp}
        accessibilityLabel={isRequestingHelp ? 'Sending dispatch help request' : 'Request Dispatch Help'}
        accessibilityRole="button"
      >
        <View style={styles.helpLeft}>
          <Ionicons name="warning" size={16} color={theme.colors.error} />
          <Text style={styles.helpText}>{isRequestingHelp ? 'Sending…' : 'Request Dispatch Help'}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={theme.colors.error} />
      </TouchableOpacity>
    </ScrollView>
      )}
    </ScreenContainer>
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
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.border,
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
      color: theme.colors.warning,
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
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
    },
    tabButtonText: {
      fontSize: 12,
      fontWeight: '700',
      color: theme.colors.textSecondary,
    },
    activeTabButtonText: {
      color: theme.colors.white,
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
      backgroundColor: theme.colors.card,
    },
    vehicleIdText: {
      color: theme.colors.info,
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
      backgroundColor: theme.colors.primary,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 8,
      minWidth: 88,
      alignItems: 'center',
    },
    assignButtonText: {
      color: theme.colors.white,
      fontSize: 12,
      fontWeight: '800',
    },
    assignedButton: {
      backgroundColor: theme.colors.card,
    },
    assignedButtonText: {
      color: theme.colors.textSecondary,
    },
    callButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: theme.colors.card,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 8,
    },
    callButtonText: {
      fontSize: 10,
      fontWeight: '700',
      color: theme.colors.textSecondary,
    },
    helpButton: {
      marginTop: 16,
      borderRadius: 12,
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.error,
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
      color: theme.colors.error,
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
