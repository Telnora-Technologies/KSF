import React, { useMemo } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  Image,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { router } from 'expo-router'
import { useAppTheme } from '../../../theme/useAppTheme'
import {
  useGetMyAssignedRouteQuery,
  useGetTransportAlertsQuery,
  useGetTransportRouteByIdQuery,
  useGetBroadcastsQuery
} from '../../../state/features/apiSlice'
import { VehicleAssignment } from '../../../types'
import { canCoordinatorAccessRoute } from '../utils/transportPermissions'

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { TourTarget } from '../../tutor/TourTarget';
import { EmergencyAlertButton } from '../../shared/components/EmergencyAlertButton';
import { SecretariatForYouCard } from '../../shared/components/SecretariatForYouCard'

const ROUTE_STATUS_LABELS: Record<string, { label: string; type: 'success' | 'warning' | 'info' | 'neutral' }> = {
  planned: { label: 'Planned', type: 'neutral' },
  active: { label: 'In Transit', type: 'success' },
  loading: { label: 'Loading', type: 'warning' },
  pickup_done: { label: 'At Venue', type: 'success' },
  return: { label: 'Return Trip', type: 'info' },
  completed: { label: 'Completed', type: 'neutral' },
  paused: { label: 'Paused', type: 'warning' },
}

const CoordinatorDashboardScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user, selectedRole } = useSelector((state: RootState) => state.auth)
  const [refreshing, setRefreshing] = React.useState(false)

  const { data: broadcasts } = useGetBroadcastsQuery()
  const {
    data: assignedRoute,
    refetch: refetchRoute,
  } = useGetMyAssignedRouteQuery()

  const {
    data: routeDetail,
  } = useGetTransportRouteByIdQuery(assignedRoute?.route_id || 0, {
    skip: !assignedRoute?.route_id,
  })

  const programId = routeDetail?.route?.program_id || 0

  const {
    data: alerts = [],
    refetch: refetchAlerts,
  } = useGetTransportAlertsQuery(
    { programId, isResolved: false },
    { skip: !programId }
  )

  const onRefresh = React.useCallback(async () => {
    setRefreshing(true)
    await Promise.all([refetchRoute(), refetchAlerts()])
    setRefreshing(false)
  }, [refetchRoute, refetchAlerts])

  const broadcastCount = broadcasts?.length || 0;
  const criticalAlerts = alerts.filter(a => a.severity === 'critical' || a.severity === 'high')

  const totalPassengers = routeDetail?.latest_confirmed_count || assignedRoute?.last_submitted_count || 0
  // The server sends each assigned vehicle as a flat row (capacity, plate_number,
  // vehicle_type, vehicle_image_url), not a nested `vehicle` object - reading the
  // nested one made total capacity always 0 and every route look over capacity.
  const totalCapacity = routeDetail?.vehicles?.reduce((sum: number, va: any) =>
    sum + (va.capacity || va.vehicle?.capacity || 0), 0) || 0
  const firstAssigned: any = routeDetail?.vehicles?.[0]
  const assignedVehicle: any = firstAssigned?.vehicle ?? firstAssigned

  // Memoized ETA calculation
  const estimatedArrivalTime = useMemo(() => {
    if (!routeDetail?.route?.estimated_arrival) {
      return 'TBA'
    }
    return routeDetail.route.estimated_arrival
  }, [routeDetail?.route?.estimated_arrival])

  // Memoized coordinator name
  const latestCoordinatorName = useMemo(() => {
    return routeDetail?.latest_coordinator_data?.coordinator_name || 'No Coordinator'
  }, [routeDetail?.latest_coordinator_data?.coordinator_name])

  // Vehicle image URL
  const vehicleImageUrl = assignedVehicle?.vehicle_image_url

  // Check permissions
  // C18b: was user?.role (whichever role happened to be listed first in the
  // database), not selectedRole (the role actually picked right now) - same
  // mistake as C18, here too.
  const canAccessRoute = canCoordinatorAccessRoute(
    selectedRole || null,
    assignedRoute?.route_id || 0, 
    assignedRoute?.route_id
  )

  // Handle route navigation with permission check
  const handleRouteNavigation = () => {
    if (!assignedRoute || !canAccessRoute) {
      return
    }
    router.push({ pathname: '/(app)/transportRouteDetail', params: { routeId: assignedRoute.route_id } })
  }

  // Helper for mission stage UI
  const getMissionAction = () => {
    if (!assignedRoute) return null;
    const status = assignedRoute.route_status;
    
    switch(status) {
      case 'planned': return { label: 'Start Mission', icon: 'play', color: theme.colors.info };
      case 'loading': return { label: 'Confirm Departure', icon: 'arrow-forward', color: theme.colors.warning };
      case 'active': return { label: 'Arrive at Venue', icon: 'location', color: theme.colors.success };
      case 'pickup_done': return { label: 'Start Return Trip', icon: 'repeat', color: '#8B5CF6' }; // no theme token for this purple accent - left literal
      case 'return': return { label: 'Complete Mission', icon: 'flag', color: '#111827' }; // one-off near-black accent for the final status - left literal
      default: return { label: 'Update Status', icon: 'create', color: theme.colors.info };
    }
  }

  const missionAction = getMissionAction();

  return (
    <ScreenContainer 
      edges={['top']}
      scrollViewProps={{ refreshControl: <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> }}
    >
      <AppHeader
        title="Field Mission"
        notificationCount={broadcastCount}
        userAvatar={user?.avatar}
      />

      <TourTarget id="trn.emergency_button"><EmergencyAlertButton /></TourTarget>
      <SecretariatForYouCard />

      {assignedRoute && (
        <View style={styles.primaryActionContainer}>
          <Text style={styles.actionPrompt}>Current Task</Text>
          <TourTarget id="trn.current_task"><TouchableOpacity
            style={[styles.primaryMissionBtn, { backgroundColor: missionAction?.color }]}
            onPress={() => router.push({ pathname: '/(app)/transportUpdateReport', params: { routeId: assignedRoute.route_id } })}
            accessibilityLabel={missionAction?.label || 'Update Status'}
            accessibilityRole="button"
          >
            <Ionicons name={missionAction?.icon as any} size={24} color={theme.colors.white} />
            <Text style={styles.primaryMissionBtnText}>{missionAction?.label}</Text>
          </TouchableOpacity></TourTarget>
        </View>
      )}

      <TourTarget id="trn.route_overview"><DashboardSection title="Route Overview" actionText="Details" onActionPress={handleRouteNavigation}>
        {assignedRoute ? (
          <TouchableOpacity
            style={styles.routeCard}
            onPress={handleRouteNavigation}
            disabled={!canAccessRoute}
            accessibilityLabel={`View details for ${assignedRoute.route_name}`}
            accessibilityRole="button"
          >
            <View style={styles.routeHeader}>
                <View style={styles.routeNameContainer}>
                    <Text style={styles.routeName}>{assignedRoute.route_name}</Text>
                    <Text style={styles.routeCode}>KSF-{String(assignedRoute.route_id).padStart(4, '0')} {assignedRoute.venue_name}</Text>
                </View>
                <StatusBadge
                  label={ROUTE_STATUS_LABELS[assignedRoute.route_status]?.label || assignedRoute.route_status}
                  type={ROUTE_STATUS_LABELS[assignedRoute.route_status]?.type || 'neutral'}
                />
            </View>
            
            <Text style={styles.pickupPoint}>Pickup {assignedRoute.meeting_point_address} {'\u2192'} Arrive in: {estimatedArrivalTime}</Text>

            <View style={styles.vehicleInfoRow}>
                <View style={styles.capacityBadge}>
                    <Text style={styles.capacityBadgeText}>{totalPassengers}</Text>
                </View>
                <View style={styles.driverInfo}>
                    <Text style={styles.driverName}>{latestCoordinatorName}</Text>
                    <Text style={styles.vehicleDetails}>{assignedVehicle?.make ? `${assignedVehicle.make} ${assignedVehicle.model}` : (assignedVehicle?.vehicle_type || assignedVehicle?.plate_number || 'Vehicle')} |{totalPassengers} passengers</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color={theme.colors.textSecondary} />
                {vehicleImageUrl ? (
                  <Image
                    source={{ uri: vehicleImageUrl }}
                    style={styles.vehicleImage}
                  />
                ) : (
                  <View style={styles.vehicleImagePlaceholder}>
                    <Ionicons name="bus" size={32} color={theme.colors.textSecondary} />
                  </View>
                )}
            </View>

            <View style={styles.capacityStatusBar}>
                <View style={styles.capacityStatusHeader}>
                    <View style={styles.loadingInfo}>
                        <Ionicons name="add-circle" size={16} color={theme.colors.warning} />
                        <Text style={styles.loadingText}>{assignedRoute.route_status === 'loading' ? 'Loading' : 'Status'}</Text>
                    </View>
                    <TouchableOpacity
                        style={styles.capacityStatusBtn}
                        onPress={() => router.push({ pathname: '/(app)/transportUpdateReport', params: { routeId: assignedRoute.route_id } })}
                        accessibilityLabel="Capacity Status"
                        accessibilityRole="button"
                    >
                        <Text style={styles.capacityStatusBtnText}>Capacity Status</Text>
                    </TouchableOpacity>
                </View>
                <Text style={styles.overCapacityText}>
                    {totalPassengers > totalCapacity ? `${totalPassengers - totalCapacity} over capacity` : 'Within capacity'}
                </Text>
            </View>
          </TouchableOpacity>
        ) : (
          <Text style={styles.emptyText}>No route assigned</Text>
        )}
      </DashboardSection></TourTarget>

      <TourTarget id="trn.alerts_section"><DashboardSection title={`Alerts - ${criticalAlerts.length} Critical / ${alerts.length - criticalAlerts.length} Pending`} actionText="View All" onActionPress={() => router.push('/(app)/transportAlertsTasks')}>
        {criticalAlerts.length > 0 ? (
            <>
                <View style={styles.urgentPriorityHeader}>
                    <Ionicons name="warning" size={18} color={theme.colors.error} />
                    <Text style={styles.urgentPriorityText}>Urgent Priority</Text>
                    <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} style={{marginLeft: 'auto'}} />
                </View>

                <View style={styles.alertCardLarge}>
                    <View style={styles.alertHeaderLarge}>
                        <View style={styles.alertIconLarge}>
                            <Ionicons name="warning" size={24} color={theme.colors.error} />
                        </View>
                        <View style={styles.alertTitleContainer}>
                            <Text style={styles.alertTitleLarge}>{criticalAlerts[0].title}</Text>
                            <Text style={styles.alertSubtitleLarge}>{criticalAlerts[0].description}</Text>
                        </View>
                    </View>
                    
                    <View style={styles.alertFooterLarge}>
                        <Text style={styles.alertTimeLarge}>{new Date(criticalAlerts[0].created_at).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})} Warned. Awaiting Reassignment</Text>
                        <TouchableOpacity
                            style={styles.checkIssueBtn}
                            onPress={() => router.push('/(app)/transportAlertsTasks')}
                            accessibilityLabel="Check Issue"
                            accessibilityRole="button"
                        >
                            <Text style={styles.checkIssueBtnText}>Check Issue</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </>
        ) : (
            <Text style={styles.emptyText}>No critical alerts</Text>
        )}
      </DashboardSection></TourTarget>

    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  primaryActionContainer: {
    marginHorizontal: 20,
    marginTop: 10,
    marginBottom: 20,
    gap: 8,
  },
  actionPrompt: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  primaryMissionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
    borderRadius: 16,
    gap: 12,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
  },
  primaryMissionBtnText: {
    color: theme.colors.white,
    fontSize: 18,
    fontWeight: '800',
  },
  // Decorative soft-surface tint, not a card/border token - already
  // branches on theme.isDark so both modes are handled explicitly.
  messageDispatcher: {
    backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6',
    marginHorizontal: 20,
    marginTop: 12,
    marginBottom: 20,
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  // Fixed info-tinted icon chip - branches on theme.isDark already, no
  // exact matching token for this specific tint.
  messageIconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.isDark ? 'rgba(59, 130, 246, 0.1)' : '#DBEAFE',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  messageTextContainer: { flex: 1 },
  messageTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  messageSubtitle: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  routeCard: { 
    backgroundColor: theme.colors.card, 
    padding: 16, 
    borderRadius: 16, 
    borderWidth: 1, 
    borderColor: theme.colors.border, 
    elevation: 2,
    marginBottom: 16,
  },
  routeHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  routeNameContainer: { flex: 1 },
  routeName: { fontSize: 17, fontWeight: '800', color: theme.colors.text },
  routeCode: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  pickupPoint: { fontSize: 13, color: theme.colors.textSecondary, marginBottom: 16 },
  vehicleInfoRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  capacityBadge: { 
    width: 40, 
    height: 40, 
    borderRadius: 8, 
    backgroundColor: theme.isDark ? 'rgba(255,255,255,0.1)' : theme.colors.border,
    justifyContent: 'center', 
    alignItems: 'center',
    marginRight: 12,
  },
  capacityBadgeText: { fontSize: 18, fontWeight: '700', color: theme.colors.text },
  driverInfo: { flex: 1 },
  driverName: { fontSize: 15, fontWeight: '600', color: theme.colors.text },
  vehicleDetails: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  // Decorative soft-surface tint - already branches on theme.isDark.
  vehicleImagePlaceholder: {
    width: 80,
    height: 50,
    borderRadius: 8,
    backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F9FAFB',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 12,
  },
  vehicleImage: {
    width: 80,
    height: 50,
    borderRadius: 8,
    marginLeft: 12,
    resizeMode: 'cover',
  },
  // Warning-tinted card - background already branched on theme.isDark, but
  // the border was a static pale-yellow literal that stayed light even in
  // dark mode (didn't match the darkened tint background); now branches too.
  capacityStatusBar: {
    backgroundColor: theme.isDark ? 'rgba(245, 158, 11, 0.05)' : '#FFFBEB',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.isDark ? 'rgba(245, 158, 11, 0.2)' : '#FEF3C7',
  },
  capacityStatusHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  loadingInfo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  loadingText: { fontSize: 14, fontWeight: '700', color: theme.colors.warning },
  // Fixed-contrast warning chip pair (pale-gold bg + darker gold text) -
  // same deliberate always-light pairing convention as StatusBadge.tsx's
  // warning case, left as literals.
  capacityStatusBtn: { backgroundColor: '#FDE68A', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  capacityStatusBtnText: { fontSize: 12, fontWeight: '700', color: '#92400E' },
  overCapacityText: { fontSize: 12, color: '#92400E' },
  urgentPriorityHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  urgentPriorityText: { fontSize: 15, fontWeight: '700', color: theme.colors.error },
  // Decorative soft-surface tint - already branches on theme.isDark.
  alertCardLarge: {
    backgroundColor: theme.isDark ? 'rgba(255,255,255,0.03)' : '#F9FAFB',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  alertHeaderLarge: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  // Fixed error-tinted icon chip - same isDark-branched pattern as
  // messageIconContainer above, no exact matching token for this tint.
  alertIconLarge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.isDark ? 'rgba(239, 68, 68, 0.1)' : '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  alertTitleContainer: { flex: 1 },
  alertTitleLarge: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  alertSubtitleLarge: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  alertFooterLarge: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.colors.border },
  alertTimeLarge: { fontSize: 12, color: theme.colors.textSecondary },
  checkIssueBtn: { backgroundColor: theme.colors.error, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10 },
  checkIssueBtnText: { color: theme.colors.white, fontWeight: '700', fontSize: 12 },
  emptyText: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },
});

export default CoordinatorDashboardScreen;
