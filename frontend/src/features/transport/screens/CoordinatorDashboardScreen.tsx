import React, { useMemo } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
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

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { ActionRow } from '../../shared/components/ActionRow';
import { StatusBadge } from '../../shared/components/StatusBadge';

const CoordinatorDashboardScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth)
  const [refreshing, setRefreshing] = React.useState(false)

  const { data: broadcasts } = useGetBroadcastsQuery()
  const {
    data: assignedRoute,
    refetch: refetchRoute,
  } = useGetMyAssignedRouteQuery()

  const {
    data: routeDetail,
    isLoading: isLoadingDetail,
  } = useGetTransportRouteByIdQuery(assignedRoute?.route_id || 0, {
    skip: !assignedRoute?.route_id,
  })

  const {
    data: alerts = [],
    refetch: refetchAlerts,
  } = useGetTransportAlertsQuery(
    { programId: assignedRoute ? 1 : 0, isResolved: false },
    { skip: !assignedRoute }
  )

  const onRefresh = React.useCallback(async () => {
    setRefreshing(true)
    await Promise.all([refetchRoute(), refetchAlerts()])
    setRefreshing(false)
  }, [refetchRoute, refetchAlerts])

  const broadcastCount = broadcasts?.length || 0;
  const criticalAlerts = alerts.filter(a => a.severity === 'critical' || a.severity === 'high')

  const totalPassengers = routeDetail?.latest_confirmed_count || 0
  const totalCapacity = routeDetail?.vehicles?.reduce((sum: number, va: VehicleAssignment) => 
    sum + (va.vehicle?.capacity || 0), 0) || 0

  return (
    <ScreenContainer 
      edges={['top']}
      scrollViewProps={{ refreshControl: <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> }}
    >
      <AppHeader 
        title="KSF Coordinator" 
        subtitle="Transport Operations" 
        icon="bus" 
        notificationCount={broadcastCount} 
        userAvatar={user?.avatar} 
      />

      <View style={styles.statsContainer}>
        <StatCard count={totalPassengers} label="Passengers" color="#3B82F6" />
        <StatCard count={totalCapacity} label="Capacity" color="#10B981" />
        <StatCard count={criticalAlerts.length} label="Crit Alerts" color="#EF4444" />
      </View>

      <DashboardSection title="Route Overview">
        {assignedRoute ? (
          <TouchableOpacity 
            style={styles.routeCard} 
            onPress={() => router.push({ pathname: '/(app)/transportRouteDetail', params: { routeId: assignedRoute.route_id } })}
          >
            <View style={styles.routeHeader}>
                <View>
                    <Text style={styles.routeName}>{assignedRoute.route_name}</Text>
                    <Text style={styles.routeVenue}>{assignedRoute.venue_name}</Text>
                </View>
                <StatusBadge label={assignedRoute.route_status} type="info" />
            </View>
            <View style={styles.routeMeta}>
                <Ionicons name="time" size={16} color={theme.colors.textSecondary} />
                <Text style={styles.metaText}>{assignedRoute.pickup_time_window}</Text>
            </View>
          </TouchableOpacity>
        ) : (
          <Text style={styles.emptyText}>No route assigned</Text>
        )}
      </DashboardSection>

      <DashboardSection title="Actions">
        <ActionGrid items={[
            { icon: "chatbubbles", iconColor: "#3B82F6", title: "Dispatcher", subtitle: "Messaging", href: "/(app)/transportDispatcher" },
            { icon: "map", iconColor: "#10B981", title: "Live Map", subtitle: "Fleet Track", href: "/(app)/centralMap" },
            { icon: "warning", iconColor: "#EF4444", title: "Alerts", subtitle: "Incidents", href: "/(app)/transportAlerts" },
            { icon: "list", iconColor: "#F59E0B", title: "Fleet", subtitle: "Vehicle List", href: "/(app)/transportFleet" },
        ]} />
      </DashboardSection>

      <DashboardSection title="Active Alerts">
        {alerts.length > 0 ? (
          alerts.map((alert) => (
            <ActionRow 
              key={alert.id}
              icon="alert-circle" 
              iconColor={alert.severity === 'critical' ? "#EF4444" : "#F59E0B"} 
              title={alert.title} 
              subtitle={alert.severity.toUpperCase()}
              href="#"
            />
          ))
        ) : (
          <Text style={styles.emptyText}>No pending alerts</Text>
        )}
      </DashboardSection>

    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  statsContainer: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 16 },
  routeCard: { backgroundColor: theme.colors.card, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, elevation: 2 },
  routeHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 },
  routeName: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
  routeVenue: { fontSize: 14, color: theme.colors.textSecondary, marginTop: 2 },
  routeMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  metaText: { fontSize: 13, fontWeight: '600', color: theme.colors.textSecondary },
  emptyText: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },
});

export default CoordinatorDashboardScreen;
