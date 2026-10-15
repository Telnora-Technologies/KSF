import React, { useCallback, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router, useLocalSearchParams } from 'expo-router'
import { useSelector } from 'react-redux'

import {
  useGetMyTransportTeamQuery,
  useGetTransportAlertsQuery,
  useGetTransportProgramsQuery,
  useGetTransportRoutesByProgramQuery,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'
import { RootState } from '../../../state/store'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { StatusBadge } from '../../shared/components/StatusBadge'
import { TourTarget } from '../../tutor/TourTarget'
import { getDispatcherId } from '../../../utils/transportDispatcher'

const TransportRoutesManagementScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const params = useLocalSearchParams<{ programId?: string }>()
  const { user } = useSelector((state: RootState) => state.auth)
  const [refreshing, setRefreshing] = useState(false)

  const { data: programs = [], isLoading: isLoadingPrograms, refetch: refetchPrograms } = useGetTransportProgramsQuery({})
  const { data: team = [] } = useGetMyTransportTeamQuery()
  const explicitProgramId = Number(params.programId || 0)
  const activeProgram = programs.find((program) => program.id === explicitProgramId) || programs.find((program) => program.status === 'pickup_active') || programs[0]
  const programId = activeProgram?.id || 0
  const dispatcherId = getDispatcherId(team, activeProgram)

  const {
    data: routes = [],
    isLoading: isLoadingRoutes,
    refetch: refetchRoutes,
  } = useGetTransportRoutesByProgramQuery(programId, { skip: !activeProgram })

  const {
    data: alerts = [],
    refetch: refetchAlerts,
  } = useGetTransportAlertsQuery({ programId, isResolved: false }, { skip: !activeProgram })

  const groupedAlertsByRoute = useMemo(() => {
    const map = new Map<number, number>()
    alerts.forEach((alert) => {
      const routeId = alert.route_id || 0
      map.set(routeId, (map.get(routeId) || 0) + 1)
    })
    return map
  }, [alerts])

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.all([refetchPrograms(), refetchRoutes(), ...(activeProgram ? [refetchAlerts()] : [])])
    setRefreshing(false)
  }, [activeProgram, refetchAlerts, refetchPrograms, refetchRoutes])

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Routes Management" subtitle={activeProgram?.name} icon="map" showBackButton userAvatar={user?.avatar} />
      {isLoadingPrograms || isLoadingRoutes ? (
        <View style={styles.centerState}>
          <ActivityIndicator color={theme.colors.primary} size="large" />
        </View>
      ) : (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      {activeProgram ? (
        <View style={styles.programHero}>
          <View style={styles.programHeader}>
            <View style={styles.programTitleWrap}>
              <Ionicons
                name={activeProgram.status === 'pickup_active' ? 'warning' : 'checkmark-circle'}
                size={16}
                color={activeProgram.status === 'pickup_active' ? theme.colors.warning : theme.colors.success}
              />
              <Text style={styles.programTitle}>{activeProgram.name}</Text>
              <Text style={styles.programTime}>{activeProgram.pickup_window || 'Today'}</Text>
            </View>
            <StatusBadge
              label={activeProgram.status === 'pickup_active' ? 'ACTIVE' : activeProgram.status.toUpperCase()}
              type="warning"
            />
          </View>

          <View style={styles.heroSubsection}>
            <View style={styles.subsectionHeader}>
              <Ionicons name="warning" size={16} color={theme.colors.error} />
              <Text style={styles.subsectionTitle}>Route Alerts & Tasks ({alerts.length})</Text>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
            </View>
          </View>

          {routes[0] && routes[0].capacity_gap < 0 ? (
            <View style={styles.priorityCard}>
              <View style={styles.routeHeader}>
                <Text style={styles.priorityName}>
                  {routes[0].name} {routes[0].meeting_point_address}
                </Text>
                <StatusBadge label="SHORTAGE" type="warning" />
              </View>
              <Text style={styles.priorityMeta}>
                {Math.abs(routes[0].capacity_gap)} seats short{alerts.length ? ` | ${alerts.length} alert${alerts.length > 1 ? 's' : ''}` : ''}
              </Text>
              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={styles.followButton}
                  onPress={() => router.push('/(app)/chat')}
                  accessibilityLabel="Follow Up"
                  accessibilityRole="button"
                >
                  <Text style={styles.followButtonText}>Follow Up</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.messageButton}
                  onPress={() => router.push({ pathname: '/(app)/chat', params: dispatcherId ? { startUserId: String(dispatcherId) } : {} })}
                  accessibilityLabel="Message Dispatcher"
                  accessibilityRole="button"
                >
                  <Text style={styles.messageButtonText}>Message Dispatcher</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.broadcastButton}
                  onPress={() => router.push('/(app)/broadcast')}
                  accessibilityLabel="Broadcast"
                  accessibilityRole="button"
                >
                  <Text style={styles.broadcastButtonText}>Broadcast</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.sectionBlock}>
        <TourTarget id="trn.routes_list"><View style={styles.sectionTitleRow}>
          <Text style={styles.sectionTitle}>Routes Overview</Text>
          <TourTarget id="trn.add_route_button"><TouchableOpacity
            style={styles.addRouteButton}
            onPress={() => router.push('/(app)/transportCreateRoute')}
            accessibilityLabel="Add Route"
            accessibilityRole="button"
          >
            <Ionicons name="add" size={16} color={theme.colors.white} />
            <Text style={styles.addRouteButtonText}>Add Route</Text>
          </TouchableOpacity></TourTarget>
        </View></TourTarget>

        {!activeProgram ? (
          <View style={styles.emptyState}>
            <Ionicons name="calendar-outline" size={28} color={theme.colors.textSecondary} />
            <Text style={styles.emptyStateText}>No active pickup program right now</Text>
          </View>
        ) : routes.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="map-outline" size={28} color={theme.colors.textSecondary} />
            <Text style={styles.emptyStateText}>No routes set up for this program yet</Text>
          </View>
        ) : null}

        {routes.map((route) => {
          const routeIssues = groupedAlertsByRoute.get(route.id) || 0
          const hasShortage = route.capacity_gap < 0
          const statusLabel = hasShortage ? 'SHORTAGE' : route.status === 'active' ? 'OK' : route.status.toUpperCase()

          return (
            <View key={route.id} style={styles.routeCard}>
              <View style={styles.routeTopRow}>
                <View style={styles.routeNameWrap}>
                  <Ionicons name="checkmark-circle" size={15} color={hasShortage ? theme.colors.warning : theme.colors.success} />
                  <Text style={styles.routeName}>{route.name}</Text>
                  <Text style={styles.routeAddress}>{route.meeting_point_address}</Text>
                </View>
                <StatusBadge label={statusLabel} type={hasShortage ? 'warning' : 'success'} />
              </View>

              <Text style={styles.routeCounts}>
                {route.expected_attendance} Expected · {hasShortage ? `${Math.abs(route.capacity_gap)} short on seats` : `${route.capacity_gap} spare seats`}
              </Text>
              {routeIssues > 0 && (
                <Text style={styles.routeCoordinator}>{routeIssues} alert{routeIssues > 1 ? 's' : ''}</Text>
              )}

              <View style={styles.routeFooter}>
                <View style={styles.routeFooterLeft}>
                  <Text style={styles.routeFooterText}>
                    {hasShortage ? `${Math.abs(route.capacity_gap)} seats short` : `Status: ${route.status}`}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.viewRoutesButton}
                  onPress={() =>
                    router.push({
                      pathname: '/(app)/transportRouteDetail',
                      params: { routeId: String(route.id) },
                    })
                  }
                  accessibilityLabel={`View routes for ${route.name}`}
                  accessibilityRole="button"
                >
                  <Text style={styles.viewRoutesButtonText}>View Routes</Text>
                </TouchableOpacity>
              </View>
            </View>
          )
        })}
      </View>

      <View style={styles.bottomActions}>
        <TouchableOpacity
          style={styles.bottomButton}
          onPress={() => router.push({ pathname: '/(app)/chat', params: dispatcherId ? { startUserId: String(dispatcherId) } : {} })}
          accessibilityLabel="Message Dispatcher"
          accessibilityRole="button"
        >
          <Text style={styles.bottomButtonText}>Message Dispatcher</Text>
        </TouchableOpacity>
        <TourTarget id="trn.routes_broadcast" style={{ flex: 1 }}><TouchableOpacity
          style={[styles.bottomButton, styles.bottomButtonPrimary]}
          onPress={() => router.push('/(app)/broadcast')}
          accessibilityLabel="Broadcast to Routes"
          accessibilityRole="button"
        >
          <Text style={styles.bottomButtonText}>Broadcast to Routes</Text>
        </TouchableOpacity></TourTarget>
      </View>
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
      gap: 16,
    },
    centerState: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: theme.colors.background,
    },
    programHero: {
      backgroundColor: theme.colors.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 14,
    },
    programHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 10,
      marginBottom: 10,
    },
    programTitleWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 8,
      flex: 1,
    },
    programTitle: {
      fontSize: 15,
      fontWeight: '700',
      color: theme.colors.text,
    },
    programTime: {
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    heroSubsection: { marginBottom: 10 },
    subsectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    subsectionTitle: {
      flex: 1,
      fontSize: 14,
      fontWeight: '700',
      color: theme.colors.text,
    },
    priorityCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 14,
      padding: 12,
      gap: 8,
    },
    routeHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 10,
    },
    priorityName: {
      flex: 1,
      fontSize: 14,
      fontWeight: '700',
      color: theme.colors.text,
    },
    priorityMeta: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.text,
    },
    timestamp: {
      fontSize: 11,
      color: theme.colors.textSecondary,
    },
    actionRow: {
      flexDirection: 'row',
      gap: 8,
      flexWrap: 'wrap',
    },
    followButton: {
      backgroundColor: theme.colors.warning,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    followButtonText: {
      color: theme.colors.white,
      fontSize: 11,
      fontWeight: '700',
    },
    messageButton: {
      backgroundColor: theme.colors.primaryDark,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    messageButtonText: {
      color: theme.colors.white,
      fontSize: 11,
      fontWeight: '700',
    },
    broadcastButton: {
      backgroundColor: theme.colors.primary,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    broadcastButtonText: {
      color: theme.colors.white,
      fontSize: 11,
      fontWeight: '700',
    },
    sectionBlock: {
      gap: 12,
    },
    sectionTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    sectionTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: theme.colors.text,
    },
    addRouteButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: theme.colors.primary,
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    addRouteButtonText: {
      color: theme.colors.white,
      fontSize: 12,
      fontWeight: '700',
    },
    emptyState: {
      alignItems: 'center',
      gap: 8,
      paddingVertical: 24,
    },
    emptyStateText: {
      fontSize: 13,
      color: theme.colors.textSecondary,
      textAlign: 'center',
    },
    routeCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 14,
      gap: 6,
    },
    routeTopRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 10,
    },
    routeNameWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flex: 1,
      flexWrap: 'wrap',
    },
    routeName: {
      fontSize: 14,
      fontWeight: '700',
      color: theme.colors.text,
    },
    routeAddress: {
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    routeCounts: {
      fontSize: 12,
      color: theme.colors.text,
      fontWeight: '600',
    },
    routeCoordinator: {
      fontSize: 11,
      color: theme.colors.textSecondary,
    },
    routeFooter: {
      marginTop: 4,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 12,
    },
    routeFooterLeft: { flex: 1 },
    routeFooterText: {
      fontSize: 11,
      color: theme.colors.textSecondary,
    },
    viewRoutesButton: {
      backgroundColor: theme.colors.primary,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    viewRoutesButtonText: {
      color: theme.colors.white,
      fontSize: 11,
      fontWeight: '700',
    },
    bottomActions: {
      flexDirection: 'row',
      gap: 10,
    },
    bottomButton: {
      flex: 1,
      backgroundColor: theme.colors.primary,
      borderRadius: 10,
      paddingVertical: 12,
      alignItems: 'center',
    },
    bottomButtonPrimary: {
      backgroundColor: theme.colors.primaryDark,
    },
    bottomButtonText: {
      color: theme.colors.white,
      fontWeight: '700',
      fontSize: 12,
    },
  })

export default TransportRoutesManagementScreen
