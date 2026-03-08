import React, { useState, useCallback , useMemo} from 'react'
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
  useGetTransportShiftsByProgramQuery,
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

const TransportLeadDashboardScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth)
  const [refreshing, setRefreshing] = useState(false)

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

  const {
    data: shifts = [],
    refetch: refetchShifts,
  } = useGetTransportShiftsByProgramQuery(programId, { skip: !activeProgram })

  const [resolveAlert] = useResolveTransportAlertMutation()

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.all([refetchDashboard(), refetchRoutes(), refetchAlerts(), refetchShifts()])
    setRefreshing(false)
  }, [refetchDashboard, refetchRoutes, refetchAlerts, refetchShifts])

  const broadcastCount = broadcasts?.length || 0;
  const criticalAlerts = alerts.filter(a => a.severity === 'critical' || a.severity === 'high')

  if (isLoadingDashboard) {
    return (
      <ScreenContainer edges={['top']}>
        <AppHeader title="Transport Lead" icon="diamond" userAvatar={user?.avatar} />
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
        title="Transport Lead" 
        subtitle="Strategic Logistics" 
        icon="diamond" 
        notificationCount={broadcastCount} 
        userAvatar={user?.avatar} 
      />

      <View style={styles.statsContainer}>
        <StatCard count={dashboardData?.total_routes || 0} label="Force Routes" color="#3B82F6" />
        <StatCard count={dashboardData?.active_vehicles || 0} label="Units" color="#10B981" />
        <StatCard count={criticalAlerts.length} label="Criticals" color="#EF4444" />
      </View>

      <DashboardSection title="Lead Oversight">
        <ActionGrid items={[
            { icon: "analytics", iconColor: "#F59E0B", title: "Analytics", subtitle: "Fleet KPIs", href: "/(app)/analytics" },
            { icon: "calendar", iconColor: "#3B82F6", title: "Shifts", subtitle: "Force Roster", href: "/(app)/transportShiftRoster" },
            { icon: "git-merge", iconColor: "#8B5CF6", title: "Routes", subtitle: "Optimization", href: "/(app)/transportRoutes" },
            { icon: "shield", iconColor: "#10B981", title: "Safety", subtitle: "Audit Check", href: "/(app)/trainingCenter" },
        ]} />
      </DashboardSection>

      <DashboardSection title="Active Program">
        <View style={styles.programCard}>
            <View style={styles.programHeader}>
                <Text style={styles.programName}>{activeProgram?.name || 'No Active Program'}</Text>
                <StatusBadge label="ACTIVE" type="success" />
            </View>
            <Text style={styles.programVenue}>{activeProgram?.venue_name}</Text>
            <View style={styles.progressBox}>
                <Text style={styles.progressText}>Fleet Coverage: {Math.round(dashboardData?.coverage_percentage || 0)}%</Text>
            </View>
        </View>
      </DashboardSection>

      <DashboardSection title="Urgent Alerts" actionText="View All" onActionPress={() => router.push('/(app)/transportAlerts')}>
        {criticalAlerts.length > 0 ? (
          criticalAlerts.slice(0, 3).map((alert) => (
            <ActionRow 
                key={alert.id}
                icon="warning" 
                iconColor="#EF4444" 
                title={alert.title} 
                subtitle={alert.description}
                href="#"
            />
          ))
        ) : (
          <Text style={styles.emptyText}>All sectors clear</Text>
        )}
      </DashboardSection>

      <View style={{ padding: 20 }}>
        <TouchableOpacity style={styles.broadcastBtn}>
          <Ionicons name="megaphone" size={24} color="#FFFFFF" />
          <Text style={styles.broadcastText}>FLEET BROADCAST</Text>
        </TouchableOpacity>
      </View>

    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  statsContainer: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 16 },
  programCard: { backgroundColor: theme.colors.card, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border },
  programHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  programName: { fontSize: 17, fontWeight: '800', color: theme.colors.text },
  programVenue: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 4 },
  progressBox: { marginTop: 16, backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6', padding: 12, borderRadius: 8 },
  progressText: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
  broadcastBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: theme.colors.primary, padding: 18, borderRadius: 16 },
  broadcastText: { color: '#FFFFFF', fontWeight: '900', fontSize: 16, letterSpacing: 1 },
  emptyText: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },
})

export default TransportLeadDashboardScreen;
