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

import {
  useGetTransportAlertsQuery,
  useGetTransportProgramsQuery,
  useGetTransportRoutesByProgramQuery,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'

const TransportRoutesManagementScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const params = useLocalSearchParams<{ programId?: string }>()
  const [refreshing, setRefreshing] = useState(false)

  const { data: programs = [], isLoading: isLoadingPrograms, refetch: refetchPrograms } = useGetTransportProgramsQuery({})
  const explicitProgramId = Number(params.programId || 0)
  const activeProgram = programs.find((program) => program.id === explicitProgramId) || programs.find((program) => program.status === 'pickup_active') || programs[0]
  const programId = activeProgram?.id || 0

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

  if (isLoadingPrograms || isLoadingRoutes) {
    return (
      <View style={styles.centerState}>
        <ActivityIndicator color={theme.colors.primary} size="large" />
      </View>
    )
  }

  return (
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
                color={activeProgram.status === 'pickup_active' ? '#D97706' : '#16A34A'}
              />
              <Text style={styles.programTitle}>{activeProgram.name}</Text>
              <Text style={styles.programTime}>{activeProgram.pickup_window || 'Today'}</Text>
            </View>
            <View style={styles.activeBadge}>
              <Text style={styles.activeBadgeText}>
                {activeProgram.status === 'pickup_active' ? 'ACTIVE' : activeProgram.status.toUpperCase()}
              </Text>
            </View>
          </View>

          <View style={styles.heroSubsection}>
            <View style={styles.subsectionHeader}>
              <Ionicons name="warning" size={16} color="#B91C1C" />
              <Text style={styles.subsectionTitle}>Route Alerts & Tasks ({alerts.length})</Text>
              <Ionicons name="chevron-forward" size={16} color={theme.colors.textSecondary} />
            </View>
          </View>

          {routes[0] ? (
            <View style={styles.priorityCard}>
              <View style={styles.routeHeader}>
                <Text style={styles.priorityName}>
                  {routes[0].name} {routes[0].meeting_point_address}
                </Text>
                <View style={styles.shortageBadge}>
                  <Text style={styles.shortageBadgeText}>SHORTAGE</Text>
                </View>
              </View>
              <Text style={styles.priorityMeta}>
                {Math.max(routes[0].capacity_gap, 0)} ROUTES {alerts.length ? ' | MULTIPLE SHORTAGES' : ''}
              </Text>
              <Text style={styles.timestamp}>Last updated 5 min ago | Updated 3 min ago</Text>
              <View style={styles.actionRow}>
                <TouchableOpacity style={styles.followButton} onPress={() => router.push('/(app)/chat')}>
                  <Text style={styles.followButtonText}>Follow Up</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.messageButton} onPress={() => router.push('/(app)/chat')}>
                  <Text style={styles.messageButtonText}>Message Dispatcher</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.broadcastButton} onPress={() => router.push('/(app)/broadcast')}>
                  <Text style={styles.broadcastButtonText}>Broadcast</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.sectionBlock}>
        <Text style={styles.sectionTitle}>Routes Overview</Text>

        {routes.map((route) => {
          const routeIssues = groupedAlertsByRoute.get(route.id) || 0
          const statusLabel =
            route.capacity_gap > 0 ? 'SHORTAGE' : route.status === 'active' ? 'OK' : route.status.toUpperCase()
          const statusStyle = route.capacity_gap > 0 ? styles.shortageStatus : styles.okStatus

          return (
            <View key={route.id} style={styles.routeCard}>
              <View style={styles.routeTopRow}>
                <View style={styles.routeNameWrap}>
                  <Ionicons name="checkmark-circle" size={15} color={route.capacity_gap > 0 ? '#D97706' : '#16A34A'} />
                  <Text style={styles.routeName}>{route.name}</Text>
                  <Text style={styles.routeAddress}>{route.meeting_point_address}</Text>
                </View>
                <View style={[styles.statusTag, statusStyle]}>
                  <Text style={[styles.statusTagText, route.capacity_gap > 0 ? styles.shortageStatusText : styles.okStatusText]}>
                    {statusLabel}
                  </Text>
                </View>
              </View>

              <Text style={styles.routeCounts}>
                {Math.max(route.expected_attendance - route.capacity_gap, 0)}/{route.expected_attendance} Riders
              </Text>
              <Text style={styles.routeCoordinator}>
                Coordinator: Assigned {routeIssues ? `| ${routeIssues} alerts` : ''}
              </Text>

              <View style={styles.routeFooter}>
                <View style={styles.routeFooterLeft}>
                  <Text style={styles.routeFooterText}>
                    {route.capacity_gap > 0 ? `${routeIssues || 1} ROUTES | DELAYS` : `Arrived | ${Math.max(route.expected_attendance - route.capacity_gap, 0)}/${route.expected_attendance} Riders`}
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
                >
                  <Text style={styles.viewRoutesButtonText}>View Routes</Text>
                </TouchableOpacity>
              </View>
            </View>
          )
        })}
      </View>

      <View style={styles.bottomActions}>
        <TouchableOpacity style={styles.bottomButton} onPress={() => router.push('/(app)/chat')}>
          <Text style={styles.bottomButtonText}>Message Dispatcher</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.bottomButton, styles.bottomButtonPrimary]} onPress={() => router.push('/(app)/broadcast')}>
          <Text style={styles.bottomButtonText}>Broadcast to Routes</Text>
        </TouchableOpacity>
      </View>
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
    activeBadge: {
      backgroundColor: '#FDE68A',
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    activeBadgeText: {
      color: '#92400E',
      fontSize: 10,
      fontWeight: '800',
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
      backgroundColor: theme.isDark ? '#111827' : '#F8FAFC',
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
    shortageBadge: {
      backgroundColor: '#FDE68A',
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 4,
    },
    shortageBadgeText: {
      color: '#92400E',
      fontSize: 10,
      fontWeight: '800',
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
      backgroundColor: '#FDE68A',
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    followButtonText: {
      color: '#92400E',
      fontSize: 11,
      fontWeight: '700',
    },
    messageButton: {
      backgroundColor: '#3730A3',
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    messageButtonText: {
      color: '#FFFFFF',
      fontSize: 11,
      fontWeight: '700',
    },
    broadcastButton: {
      backgroundColor: '#4F46E5',
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    broadcastButtonText: {
      color: '#FFFFFF',
      fontSize: 11,
      fontWeight: '700',
    },
    sectionBlock: {
      gap: 12,
    },
    sectionTitle: {
      fontSize: 17,
      fontWeight: '700',
      color: theme.colors.text,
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
    statusTag: {
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    statusTagText: {
      fontSize: 10,
      fontWeight: '800',
    },
    shortageStatus: { backgroundColor: '#FDE68A' },
    shortageStatusText: { color: '#92400E' },
    okStatus: { backgroundColor: '#DCFCE7' },
    okStatusText: { color: '#166534' },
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
      backgroundColor: '#2563EB',
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    viewRoutesButtonText: {
      color: '#FFFFFF',
      fontSize: 11,
      fontWeight: '700',
    },
    bottomActions: {
      flexDirection: 'row',
      gap: 10,
    },
    bottomButton: {
      flex: 1,
      backgroundColor: '#4338CA',
      borderRadius: 10,
      paddingVertical: 12,
      alignItems: 'center',
    },
    bottomButtonPrimary: {
      backgroundColor: '#4F46E5',
    },
    bottomButtonText: {
      color: '#FFFFFF',
      fontWeight: '700',
      fontSize: 12,
    },
  })

export default TransportRoutesManagementScreen
