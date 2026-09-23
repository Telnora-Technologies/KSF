import { useGetActiveUsersQuery } from '../../../state/hooks/useGetActiveUsersQuery';
import React, { useMemo, useState, useCallback } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  FlatList,
  Modal,
  Alert
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router, useFocusEffect } from 'expo-router'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { User, Shift } from '../../../types'
import {
    useGetBroadcastsQuery,
    useGetShiftsQuery,
    useGetUsersByUnitQuery,
    useGetMyLeadershipDashboardQuery,
    useAssignShiftMutation
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { DashboardSection } from '../../shared/components/DashboardSection'
import { StatCard } from '../../shared/components/StatCard'
import { StatusBadge } from '../../shared/components/StatusBadge'

const ShiftSchedulerScreen = () => {
    const theme = useAppTheme()
    const styles = createStyles(theme)
    const { user: authUser } = useSelector((state: RootState) => state.auth)
    const [activeTab, setActiveTab] = useState<'current' | 'upcoming' | 'availability'>('current')
    // This screen is shared with Unit Head (who reaches it from their own
    // Command/Schedule screens and does manage shifts). Gideon can view it
    // but no longer creates or reassigns shifts — shifts aren't linked to an
    // operation, so there's no way to scope a Gideon's shift authority to
    // just their own operation the way incidents/broadcasts are scoped.
    const canManageShifts = !authUser?.roles?.includes('gideon') || authUser?.roles?.includes('admin')
    const isUnitHead = authUser?.roles?.includes('unit_head')
    const isAdmin = authUser?.roles?.includes('admin')
    const unitId = authUser?.unit?.id

    // API Queries
    const { data: broadcasts } = useGetBroadcastsQuery()
    const { data: shifts = [], isLoading: isLoadingShifts, refetch: refetchShifts } = useGetShiftsQuery()
    const { data: users = [], isLoading: isLoadingUsers } = useGetActiveUsersQuery()
    const { data: unitUsers = [] } = useGetUsersByUnitQuery(unitId as number, { skip: !isUnitHead || !unitId })
    const { data: leadershipGroups = [] } = useGetMyLeadershipDashboardQuery(undefined, { skip: isUnitHead || isAdmin })
    const [assignShift, { isLoading: isAssigning }] = useAssignShiftMutation()

    // Same fix as CreateShiftScreen's picker: reassignment candidates are
    // scoped to who the caller can actually reassign TO, per
    // validateAssigneeInScope on the backend — Unit Head sees their unit,
    // Team Lead sees their own (operation, role) team, Admin sees everyone.
    // Previously this hardcoded a "team_member" role filter regardless of
    // who was reassigning, showing every team member in the organization.
    const reassignCandidates = useMemo(() => {
        if (isUnitHead) return unitUsers
        if (isAdmin) return users
        if (leadershipGroups.length > 0) {
            const ledIds = new Set<number>()
            leadershipGroups.forEach((g) => g.members.forEach((m) => ledIds.add(m.user_id)))
            return users.filter((u) => ledIds.has(parseInt(u.id, 10)))
        }
        return users.filter((u) => u.role === 'team_member')
    }, [isUnitHead, isAdmin, unitUsers, users, leadershipGroups])

    // Reassignment Modal State
    const [selectedShift, setSelectedShift] = useState<Shift | null>(null)
    const [showUserModal, setShowUserModal] = useState(false)

    useFocusEffect(
        useCallback(() => {
            refetchShifts()
        }, [refetchShifts])
    )

    const broadcastCount = broadcasts?.length || 0

    const now = new Date()

    const currentShifts = useMemo(() => {
        return shifts.filter(s => {
            const start = new Date(s.start_time)
            const end = new Date(s.end_time)
            return now >= start && now <= end
        })
    }, [shifts, now])

    const upcomingShifts = useMemo(() => {
        return shifts.filter(s => {
            const start = new Date(s.start_time)
            return start > now
        }).sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())
    }, [shifts, now])

    const handleReassign = (shift: Shift) => {
        setSelectedShift(shift)
        setShowUserModal(true)
    }

    const confirmReassign = async (targetUser: User) => {
        if (!selectedShift) return

        try {
            await assignShift({
                shiftId: selectedShift.id,
                payload: { user_id: parseInt(targetUser.id) }
            }).unwrap()
            
            Alert.alert('Success', `Shift reassigned to ${targetUser.name}`)
            setShowUserModal(false)
            setSelectedShift(null)
        } catch (err) {
            Alert.alert('Error', 'Failed to reassign shift')
        }
    }

    const renderShiftItem = ({ item }: { item: Shift }) => (
        <View style={styles.shiftCard}>
            <View style={styles.info}>
                <Text style={styles.shiftTitle}>
                    {item.assigned_personnel 
                        ? `${item.assigned_personnel.firstname} ${item.assigned_personnel.lastname}` 
                        : item.assigned_to
                        ? `${item.assigned_to.firstname} ${item.assigned_to.lastname}`
                        : 'Unassigned Node'}
                </Text>
                <Text style={styles.shiftMeta}>
                    <Ionicons name="time-outline" size={12} /> {new Date(item.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - {new Date(item.end_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </Text>
                {item.location && (
                    <Text style={styles.shiftLocation}>
                        <Ionicons name="location-outline" size={12} /> {item.location}
                    </Text>
                )}
            </View>
            <View style={styles.rightAction}>
                <StatusBadge
                    label={(item.status || 'Scheduled').toUpperCase()}
                    type={item.status === 'Active' ? 'success' : 'info'}
                />
                {canManageShifts && (
                    <TouchableOpacity
                        style={styles.reassignBtn}
                        onPress={() => handleReassign(item)}
                    >
                        <Ionicons name="person-add-outline" size={18} color={theme.colors.primary} />
                    </TouchableOpacity>
                )}
            </View>
        </View>
    )

    const renderUserItem = ({ item }: { item: User }) => (
        <TouchableOpacity style={styles.userCard} onPress={() => confirmReassign(item)}>
            <Image source={{ uri: item.avatar }} style={styles.userAvatar} />
            <View style={styles.userInfo}>
                <Text style={styles.userName}>{item.name}</Text>
                <Text style={styles.userMeta}>{item.role.replace('_', ' ').toUpperCase()}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={theme.colors.textSecondary} />
        </TouchableOpacity>
    )

    return (
        <ScreenContainer edges={['top']} scrollable={false}>
            <AppHeader 
                title="Shift Scheduler" 
                subtitle="Force Deployment" 
                icon="calendar" 
                showBackButton 
                userAvatar={authUser?.avatar} 
                notificationCount={broadcastCount} 
            />

            <View style={styles.statsRow}>
                <StatCard count={currentShifts.length} label="On Duty" color="#10B981" />
                <StatCard count={upcomingShifts.length} label="Upcoming" color="#3B82F6" />
                <StatCard count={users.length} label="Staff Pool" color="#8B5CF6" />
            </View>

            <View style={styles.tabContainer}>
                {(['current', 'upcoming', 'availability'] as const).map((tab) => (
                    <TouchableOpacity 
                        key={tab}
                        style={[styles.tab, activeTab === tab && styles.activeTab]}
                        onPress={() => setActiveTab(tab)}
                    >
                        <Text style={[styles.tabText, activeTab === tab && styles.activeTabText]}>
                            {tab.charAt(0).toUpperCase() + tab.slice(1)}
                        </Text>
                    </TouchableOpacity>
                ))}
            </View>

            <View style={{ flex: 1, paddingHorizontal: 20 }}>
                {activeTab === 'current' && (
                    <FlatList
                        data={currentShifts}
                        renderItem={renderShiftItem}
                        keyExtractor={(item) => item.id.toString()}
                        ListEmptyComponent={<Text style={styles.empty}>No active shifts right now</Text>}
                        refreshing={isLoadingShifts}
                        onRefresh={refetchShifts}
                    />
                )}

                {activeTab === 'upcoming' && (
                    <View style={{ flex: 1 }}>
                        {canManageShifts && (
                            <TouchableOpacity
                                style={styles.createBtn}
                                onPress={() => router.push('/(app)/createShift')}
                            >
                                <Ionicons name="add-circle" size={20} color="#FFF" />
                                <Text style={styles.createBtnText}>Schedule New Shift</Text>
                            </TouchableOpacity>
                        )}
                        <FlatList
                            data={upcomingShifts}
                            renderItem={renderShiftItem}
                            keyExtractor={(item) => item.id.toString()}
                            ListEmptyComponent={<Text style={styles.empty}>No upcoming shifts scheduled</Text>}
                        />
                    </View>
                )}

                {activeTab === 'availability' && (
                    <FlatList
                        data={users}
                        renderItem={({ item }) => (
                            <View style={styles.userCard}>
                                <Image source={{ uri: item.avatar }} style={styles.userAvatar} />
                                <View style={styles.userInfo}>
                                    <Text style={styles.userName}>{item.name}</Text>
                                    <Text style={styles.userMeta}>{item.role.replace('_', ' ').toUpperCase()}</Text>
                                </View>
                                <View style={[styles.statusDot, { backgroundColor: item.current_location ? '#10B981' : '#9CA3AF' }]} />
                                <Text style={styles.statusText}>{item.current_location ? 'Available' : 'Offline'}</Text>
                            </View>
                        )}
                        keyExtractor={(item) => item.id}
                        ListEmptyComponent={<ActivityIndicator size="large" color={theme.colors.primary} />}
                    />
                )}
            </View>

            <Modal visible={showUserModal} transparent animationType="slide">
                <View style={styles.modalOverlay}>
                    <View style={[styles.modalContent, { backgroundColor: theme.colors.card }]}>
                        <View style={styles.modalHeader}>
                            <Text style={styles.modalTitle}>Reassign Shift</Text>
                            <TouchableOpacity onPress={() => setShowUserModal(false)}>
                                <Ionicons name="close" size={24} color={theme.colors.text} />
                            </TouchableOpacity>
                        </View>
                        <FlatList
                            data={reassignCandidates}
                            renderItem={renderUserItem}
                            keyExtractor={(item) => item.id}
                            style={{ padding: 20 }}
                            ListEmptyComponent={<Text style={styles.empty}>No one available to reassign to</Text>}
                        />
                    </View>
                </View>
            </Modal>
        </ScreenContainer>
    )
}

const createStyles = (theme: any) => StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  tabContainer: { flexDirection: 'row', marginHorizontal: 20, marginBottom: 15, backgroundColor: theme.colors.card, borderRadius: 12, padding: 4 },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 8 },
  activeTab: { backgroundColor: theme.colors.primary },
  tabText: { fontSize: 13, fontWeight: '600', color: theme.colors.textSecondary },
  activeTabText: { color: '#FFF' },
  shiftCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, marginBottom: 12, borderWidth: 1, borderColor: theme.colors.border },
  info: { flex: 1 },
  shiftTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  shiftMeta: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4 },
  shiftLocation: { fontSize: 12, color: theme.colors.primary, marginTop: 2 },
  rightAction: { alignItems: 'flex-end', gap: 8 },
  reassignBtn: { padding: 8, backgroundColor: theme.colors.background, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, padding: 40, fontWeight: '500' },
  createBtn: { flexDirection: 'row', backgroundColor: theme.colors.primary, padding: 14, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 15 },
  createBtnText: { color: '#FFF', fontWeight: '700', fontSize: 14 },
  userCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 12, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: theme.colors.border },
  userAvatar: { width: 40, height: 40, borderRadius: 20, marginRight: 12 },
  userInfo: { flex: 1 },
  userName: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  userMeta: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  statusDot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  statusText: { fontSize: 12, color: theme.colors.textSecondary },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { borderTopLeftRadius: 24, borderTopRightRadius: 24, height: '70%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  modalTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text }
})

export default ShiftSchedulerScreen
