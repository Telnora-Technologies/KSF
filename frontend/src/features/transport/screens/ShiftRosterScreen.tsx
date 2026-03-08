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
import { User, TransportShift } from '../../../types'
import { router } from 'expo-router'

import {
  useGetTransportShiftsByProgramQuery,
  useGetTransportProgramsQuery,
  useGetTransportAlertsQuery,
  useGetTransportRoutesByProgramQuery,
} from '../../../state/features/apiSlice'
import { useTheme } from '../../../theme/ThemeContext';
import type { AppTheme } from '../../../theme/theme';


// --- Types ---
type RosterTab = 'unread' | 'all'
type PersonnelStatus = 'active' | 'handover' | 'incoming'

interface RosterPersonnel {
  id: string
  name: string
  role: string
  location: string
  status: PersonnelStatus
}

interface ShiftHandover {
  id: string
  name: string
  role: string
  status: 'incoming' | 'waiting'
  time?: string
}

// --- Reusable Components ---

const Header = ({ user }: { user: User | null }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={styles.header}>
      <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
        <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>Shift & Roster Oversight</Text>
      <View style={styles.headerRight}>
        <TouchableOpacity
          style={styles.notificationButton}
          onPress={() => router.push('/(app)/notifications')}
        >
          <Ionicons name="notifications-outline" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <TouchableOpacity style={styles.profileButton}>
          <Ionicons name="person-circle" size={36} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    </View>
  )
}

const StatusBadge = ({ status, label }: { status: string; label: string }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const statusConfig: { [key: string]: { bg: string; color: string } } = {
    active: { bg: '#DCFCE7', color: '#166534' },
    handover: { bg: '#FEF3C7', color: '#92400E' },
    incoming: { bg: '#DBEAFE', color: '#1E40AF' },
    critical: { bg: '#FEE2E2', color: '#DC2626' },
    waiting: { bg: '#E5E7EB', color: theme.colors.text },
  }

  const config = statusConfig[status] || statusConfig.active

  return (
    <View style={[styles.statusBadge, { backgroundColor: config.bg }]}>
      <Text style={[styles.statusBadgeText, { color: config.color }]}>{label}</Text>
    </View>
  )
}

const TabButton = ({
  label,
  isActive,
  onPress,
}: {
  label: string
  isActive: boolean
  onPress: () => void
}) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <TouchableOpacity
      style={[styles.tabButton, isActive && styles.activeTabButton]}
      onPress={onPress}
    >
      <Text style={[styles.tabButtonText, isActive && styles.activeTabButtonText]}>
        {label}
      </Text>
    </TouchableOpacity>
  )
}

const CurrentShiftCard = ({ shift, criticalCount, activeCount, handoverDue }: { shift: TransportShift; criticalCount: number; activeCount: number; handoverDue: boolean }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const shiftTypeLabel = shift.shift_type === 'pickup' ? 'Morning' : shift.shift_type === 'return' ? 'Return' : 'Full'
  
  return (
    <View style={styles.currentShiftCard}>
      <Text style={styles.currentShiftLabel}>Current Shift Highlight</Text>
      <View style={styles.currentShiftRow}>
        <Text style={styles.currentShiftTime}>
          {new Date(shift.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - 
          {new Date(shift.end_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </Text>
        <Text style={styles.currentShiftName}>{shift.program?.name || 'Transport Shift'}</Text>
      </View>
      <View style={styles.currentShiftStatus}>
        {criticalCount > 0 && (
          <StatusBadge status="critical" label={`${criticalCount} CRITICAL ISSUES`} />
        )}
        {activeCount > 0 && (
          <StatusBadge status="active" label={`${activeCount} ACTIVE`} />
        )}
      </View>
      {handoverDue && (
        <Text style={styles.handoverNote}>SHIFT HANDOVER DUE SOON</Text>
      )}
    </View>
  )
}

const PersonnelCard = ({ personnel }: { personnel: RosterPersonnel }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={styles.personnelCard}>
      <View style={styles.personnelHeader}>
        <View style={styles.personnelAvatar}>
          <Ionicons name="person" size={20} color={theme.colors.textSecondary} />
        </View>
        <View style={styles.personnelInfo}>
          <Text style={styles.personnelName}>{personnel.name}</Text>
          <Text style={styles.personnelRole}>{personnel.role}</Text>
        </View>
        <StatusBadge
          status={personnel.status}
          label={personnel.status === 'handover' ? 'HANDOVER SOON' : personnel.status.toUpperCase()}
        />
      </View>
      <View style={styles.personnelLocation}>
        <Ionicons name="location-outline" size={14} color={theme.colors.textSecondary} />
        <Text style={styles.personnelLocationText}>{personnel.location}</Text>
      </View>
    </View>
  )
}

const HandoverCard = ({ handover }: { handover: ShiftHandover }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={styles.handoverCard}>
      <View style={styles.handoverHeader}>
        <View style={styles.personnelAvatar}>
          <Ionicons name="person" size={20} color={theme.colors.textSecondary} />
        </View>
        <View style={styles.personnelInfo}>
          <Text style={styles.personnelName}>{handover.name}</Text>
          <Text style={styles.personnelRole}>{handover.role}</Text>
        </View>
        <StatusBadge
          status={handover.status}
          label={handover.status === 'incoming' ? 'INCOMING' : 'WAITING'}
        />
      </View>
      {handover.time && (
        <Text style={styles.handoverTime}>Arriving: {handover.time}</Text>
      )}
    </View>
  )
}

const DispatchingGapCard = ({ unassignedCount, awaitingResponse }: { unassignedCount: number; awaitingResponse: number }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={styles.gapCard}>
      <View style={styles.gapHeader}>
        <View style={styles.personnelAvatar}>
          <Ionicons name="warning" size={20} color="#DC2626" />
        </View>
        <View style={styles.personnelInfo}>
          <Text style={styles.gapTitle}>Dispatching Gaps - {unassignedCount} SUBMISSION NEEDED</Text>
          <Text style={styles.gapSubtitle}>
            {unassignedCount} coordinator unassigned ï¿½ {awaitingResponse} vehicle awaiting response
          </Text>
        </View>
        <StatusBadge status="waiting" label="AWAITING RESPONSE" />
      </View>
    </View>
  )
}

const LoadingState = () => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={styles.loadingContainer}>
      <ActivityIndicator size="large" color={theme.colors.primary} />
      <Text style={styles.loadingText}>Loading roster...</Text>
    </View>
  )
}

const ErrorState = ({ onRetry }: { onRetry: () => void }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={styles.errorContainer}>
      <Ionicons name="alert-circle" size={48} color="#DC2626" />
      <Text style={styles.errorText}>Failed to load roster data</Text>
      <TouchableOpacity style={styles.retryButton} onPress={onRetry}>
        <Text style={styles.retryButtonText}>Retry</Text>
      </TouchableOpacity>
    </View>
  )
}

// --- Main Screen Component ---
const ShiftRosterScreen = () => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useSelector((state: RootState) => state.auth)
  const [refreshing, setRefreshing] = useState(false)
  const [activeTab, setActiveTab] = useState<RosterTab>('all')
  const [activeSubTab, setActiveSubTab] = useState<'dispatchers' | 'coordinators' | 'handovers'>('dispatchers')

  const { data: programs } = useGetTransportProgramsQuery({ status: 'pickup_active' })
  const activeProgram = programs?.[0]
  const programId = activeProgram?.id || 0

  const {
    data: shifts = [],
    isLoading: isLoadingShifts,
    isError: isShiftsError,
    refetch: refetchShifts,
  } = useGetTransportShiftsByProgramQuery(programId, {
    skip: !activeProgram,
  })

  const { data: alerts = [] } = useGetTransportAlertsQuery(
    { programId, isResolved: false },
    { skip: !activeProgram }
  )

  const { data: routes = [] } = useGetTransportRoutesByProgramQuery(programId, {
    skip: !activeProgram,
  })

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await refetchShifts()
    setRefreshing(false)
  }, [refetchShifts])

  // Transform shift data into personnel
  const dispatchers: RosterPersonnel[] = shifts
    .filter(s => s.user && s.user.firstname)
    .map((shift) => ({
      id: shift.id.toString(),
      name: `${shift.user?.firstname} ${shift.user?.lastname || ''}`,
      role: 'Dispatcher',
      location: shift.program?.venue_name || 'Not Assigned',
      status: shift.check_in_time ? 'active' as const : 'incoming' as const,
    }))

  const coordinators: RosterPersonnel[] = [] // Coordinators would come from a different API
  const handovers: ShiftHandover[] = [] // Handover data would come from API

  if (isLoadingShifts) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Header user={user} />
        <LoadingState />
      </SafeAreaView>
    )
  }

  if (isShiftsError) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Header user={user} />
        <ErrorState onRetry={onRefresh} />
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <Header user={user} />
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Tabs */}
        <View style={styles.tabContainer}>
          <TabButton
            label="Current Shift"
            isActive={activeTab === 'unread'}
            onPress={() => setActiveTab('unread')}
          />
          <TabButton
            label="ALL"
            isActive={activeTab === 'all'}
            onPress={() => setActiveTab('all')}
          />
          <TouchableOpacity style={styles.filterButton}>
            <Ionicons name="filter" size={20} color="#3B82F6" />
          </TouchableOpacity>
        </View>

        {/* Current Shift Card */}
        {shifts.length > 0 && (
          <CurrentShiftCard
            shift={shifts[0]}
            criticalCount={alerts.filter(a => a.severity === 'critical').length}
            activeCount={routes.length}
            handoverDue={false}
          />
        )}

        {/* Sub Tabs */}
        <View style={styles.subTabContainer}>
          <TouchableOpacity
            style={[styles.subTab, activeSubTab === 'dispatchers' && styles.activeSubTab]}
            onPress={() => setActiveSubTab('dispatchers')}
          >
            <Text style={[styles.subTabText, activeSubTab === 'dispatchers' && styles.activeSubTabText]}>
              DISPATCHERS
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.subTab, activeSubTab === 'coordinators' && styles.activeSubTab]}
            onPress={() => setActiveSubTab('coordinators')}
          >
            <Text style={[styles.subTabText, activeSubTab === 'coordinators' && styles.activeSubTabText]}>
              COORDINATORS
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.subTab, activeSubTab === 'handovers' && styles.activeSubTab]}
            onPress={() => setActiveSubTab('handovers')}
          >
            <Text style={[styles.subTabText, activeSubTab === 'handovers' && styles.activeSubTabText]}>
              HANDOVERS
            </Text>
          </TouchableOpacity>
        </View>

        {/* Roster Overview */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Roster Overview</Text>
          {activeSubTab === 'dispatchers' &&
            dispatchers.map((person) => <PersonnelCard key={person.id} personnel={person} />)}
          {activeSubTab === 'coordinators' &&
            coordinators.map((person) => <PersonnelCard key={person.id} personnel={person} />)}
          {activeSubTab === 'handovers' &&
            handovers.map((handover) => <HandoverCard key={handover.id} handover={handover} />)}
        </View>

        {/* Shift Handover Queue */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Shift Handover Queue</Text>
          <View style={styles.handoversCard}>
            <Text style={styles.handoversCount}>0/5 Shift Handovers Between 08-10 AM</Text>
            <Text style={styles.handoversDetail}>Inside the city (10km/6.2mi radius)</Text>
            <Text style={styles.handoversNote}>
              1 from 5 Shift Lead coordinators... Awaiting response now
            </Text>
          </View>
        </View>

        {/* Dispatching Gaps */}
        <View style={styles.section}>
          <DispatchingGapCard unassignedCount={0} awaitingResponse={0} />
        </View>
      </ScrollView>

      {/* Quick Actions */}
      <View style={styles.quickActionsBar}>
        <TouchableOpacity style={styles.quickActionButton}>
          <Ionicons name="chatbubble-ellipses" size={20} color="#FFFFFF" />
          <Text style={styles.quickActionText}>Message Lead Coordinator</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.quickActionButtonPrimary}>
          <Ionicons name="eye" size={20} color="#FFFFFF" />
          <Text style={styles.quickActionText}>Monitor Handover Queue</Text>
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
  tabContainer: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 12,
    gap: 12,
  },
  tabButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  activeTabButton: {
    backgroundColor: '#3B82F6',
    borderColor: '#3B82F6',
  },
  tabButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  activeTabButtonText: {
    color: '#FFFFFF',
  },
  filterButton: {
    marginLeft: 'auto',
    padding: 10,
  },
  currentShiftCard: {
    backgroundColor: theme.colors.card,
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  currentShiftLabel: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginBottom: 8,
  },
  currentShiftRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  currentShiftTime: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
  },
  currentShiftName: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
  currentShiftStatus: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  handoverNote: {
    fontSize: 12,
    color: '#F59E0B',
    fontWeight: '600',
    backgroundColor: '#FEF3C7',
    padding: 8,
    borderRadius: 6,
  },
  subTabContainer: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 16,
    backgroundColor: theme.colors.card,
    borderRadius: 8,
    padding: 4,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  subTab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 6,
  },
  activeSubTab: {
    backgroundColor: '#3B82F6',
  },
  subTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  activeSubTabText: {
    color: '#FFFFFF',
  },
  section: {
    marginHorizontal: 16,
    marginBottom: 16,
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
    fontSize: 9,
    fontWeight: 'bold',
  },
  personnelCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  personnelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  personnelAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.card,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  personnelInfo: {
    flex: 1,
  },
  personnelName: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.text,
  },
  personnelRole: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  personnelLocation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  personnelLocationText: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  handoverCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  handoverHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  handoverTime: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: 8,
  },
  handoversCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  handoversCount: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 4,
  },
  handoversDetail: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginBottom: 4,
  },
  handoversNote: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  gapCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  gapHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  gapTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
  },
  gapSubtitle: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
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

export default ShiftRosterScreen
