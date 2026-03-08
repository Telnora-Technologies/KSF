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
  useGetTransportDashboardOverviewQuery,
  useGetTransportProgramsQuery,
  useGetTransportRoutesByProgramQuery,
  useGetTransportAlertsQuery,
  useResolveTransportAlertMutation,
  useGetBroadcastsQuery
} from '../../../state/features/apiSlice'


// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { ActionRow } from '../../shared/components/ActionRow';
import { StatusBadge } from '../../shared/components/StatusBadge';

const DispatcherDashboardScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth)
  const [refreshing, setRefreshing] = React.useState(false)

  const { data: broadcasts } = useGetBroadcastsQuery()
  const { data: programs } = useGetTransportProgramsQuery({ status: 'pickup_active' })
  const activeProgram = programs?.[0]
  const programId = activeProgram?.id || 0

  const {
    data: dashboardData,
    isLoading: isLoadingDashboard,
    refetch: refetchDashboard,
  } = useGetTransportDashboardOverviewQuery(programId, { skip: !activeProgram })

  const {
    data: routes = [],
    refetch: refetchRoutes,
  } = useGetTransportRoutesByProgramQuery(programId, { skip: !activeProgram })

  const {
    data: alerts = [],
    refetch: refetchAlerts,
  } = useGetTransportAlertsQuery({ programId, isResolved: false }, { skip: !activeProgram })

  const [resolveAlert] = useResolveTransportAlertMutation()

  const onRefresh = React.useCallback(async () => {
    setRefreshing(true)
    await Promise.all([refetchDashboard(), refetchRoutes(), refetchAlerts()])
    setRefreshing(false)
  }, [refetchDashboard, refetchRoutes, refetchAlerts])

  const broadcastCount = broadcasts?.length || 0;

  if (isLoadingDashboard) {
    return (
      <ScreenContainer edges={['top']}>
        <AppHeader title="Dispatcher" icon="headset" userAvatar={user?.avatar} />
        <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 40 }} />
      </ScreenContainer>
    )
  }

  return (
    <ScreenContainer 
      edges={['top']}
      scrollViewProps={{ refreshControl: <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> }}
    >
      <AppHeader 
        title="KSF Dispatcher" 
        subtitle="Fleet Control Center" 
        icon="headset" 
        notificationCount={broadcastCount} 
        userAvatar={user?.avatar} 
      />

      <View style={styles.statsContainer}>
        <StatCard count={dashboardData?.total_routes || 0} label="Routes" color="#3B82F6" />
        <StatCard count={dashboardData?.active_vehicles || 0} label="Vehicles" color="#10B981" />
        <StatCard count={dashboardData?.open_alerts || 0} label="Alerts" color="#EF4444" />
      </View>

      <View style={styles.programBanner}>
        <Text style={styles.programLabel}>Active Program</Text>
        <Text style={styles.programName}>{activeProgram?.name || 'No Active Program'}</Text>
        <Text style={styles.programVenue}>{activeProgram?.venue_name}</Text>
      </View>

      <DashboardSection title="Command Actions">
        <ActionGrid items={[
            { icon: "map", iconColor: "#3B82F6", title: "Fleet Map", subtitle: "Live Track", href: "/(app)/centralMap" },
            { icon: "megaphone", iconColor: "#10B981", title: "Broadcast", subtitle: "Send Alert", href: "/(app)/broadcast" },
            { icon: "warning", iconColor: "#EF4444", title: "Incidents", subtitle: "Manage", href: "/(app)/transportAlerts" },
            { icon: "list", iconColor: "#8B5CF6", title: "Operations", subtitle: "Logs", href: "/(app)/transportOperationsLog" },
        ]} />
      </DashboardSection>

      <DashboardSection title="Pending Alerts">
        {alerts.length > 0 ? (
          alerts.slice(0, 5).map((alert) => (
            <ActionRow 
                key={alert.id}
                icon="alert-circle" 
                iconColor={alert.severity === 'critical' ? "#EF4444" : "#F59E0B"} 
                title={alert.title} 
                subtitle={alert.description}
                href="#"
            />
          ))
        ) : (
          <Text style={styles.emptyText}>All systems normal</Text>
        )}
      </DashboardSection>

      <DashboardSection title="Route Progress">
        {routes.slice(0, 5).map((route) => (
          <TouchableOpacity 
            key={route.id} 
            style={styles.routeRow}
            onPress={() => router.push({ pathname: '/(app)/transportRouteDetail', params: { routeId: route.id } })}
          >
            <View style={styles.routeInfo}>
                <Text style={styles.routeName}>{route.name}</Text>
                <Text style={styles.routeCode}>KSF-{String(route.id).padStart(4, '0')}</Text>
            </View>
            <StatusBadge label={route.status} type="info" />
          </TouchableOpacity>
        ))}
      </DashboardSection>

    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  statsContainer: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 16 },
  programBanner: { backgroundColor: theme.isDark ? 'rgba(30, 58, 95, 0.5)' : '#1E3A5F', marginHorizontal: 20, padding: 20, borderRadius: 16, marginBottom: 20 },
  programLabel: { color: '#93C5FD', fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  programName: { color: '#FFFFFF', fontSize: 18, fontWeight: '800', marginTop: 4 },
  programVenue: { color: '#BFDBFE', fontSize: 13, marginTop: 2 },
  routeRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border },
  routeInfo: { flex: 1 },
  routeName: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  routeCode: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  emptyText: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },
});

export default DispatcherDashboardScreen;
