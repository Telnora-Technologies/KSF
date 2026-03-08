import React, { useState, useMemo } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  RefreshControl
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { router } from 'expo-router'
import {
  useGetShiftsQuery,
  useGetUsersByUnitQuery,
  useGetBroadcastsQuery,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';

const UnitHeadScheduleScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth)
  const [activeTab, setActiveTab] = useState('All')

  const { data: broadcasts } = useGetBroadcastsQuery()
  const { data: unitMembers } = useGetUsersByUnitQuery(user?.unit?.id || 0)
  const { data: allShifts, isLoading, refetch } = useGetShiftsQuery()

  const filteredShifts = useMemo(() => {
    if (!allShifts) return [];
    const now = new Date();
    return allShifts.filter(s => {
        const start = new Date(s.start_time);
        const end = new Date(s.end_time);
        if (activeTab === 'Current') return start <= now && end >= now;
        if (activeTab === 'Upcoming') return start > now;
        if (activeTab === 'Completed') return end < now;
        return true;
    });
  }, [allShifts, activeTab]);

  return (
    <ScreenContainer edges={['top']} scrollViewProps={{ refreshControl: <RefreshControl refreshing={isLoading} onRefresh={refetch} /> }}>
      <AppHeader title="Shift Schedule" subtitle="Force Rostering" icon="calendar" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <View style={styles.statsRow}>
          <StatCard count={filteredShifts.length} label="Total Shifts" color="#3B82F6" />
          <StatCard count={unitMembers?.length || 0} label="Unit Size" color="#10B981" />
          <StatCard count="LIVE" label="Roster" color="#F59E0B" />
      </View>

      <View style={styles.tabBar}>
          {['All', 'Current', 'Upcoming', 'Completed'].map(tab => (
              <TouchableOpacity key={tab} style={[styles.tab, activeTab === tab && styles.tabActive]} onPress={() => setActiveTab(tab)}>
                  <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>{tab}</Text>
              </TouchableOpacity>
          ))}
      </View>

      <DashboardSection title="Deployments" actionText="Create Shift" onActionPress={() => router.push('/(app)/createShift')}>
        {isLoading ? <ActivityIndicator color={theme.colors.primary} /> :
         filteredShifts.map(s => (
            <View key={s.id} style={styles.shiftCard}>
                <View style={styles.cardHeader}>
                    <View style={styles.userBox}>
                        <Image source={{ uri: s.assigned_to?.avatar }} style={styles.avatar} />
                        <View>
                            <Text style={styles.userName}>{s.assigned_to?.firstname} {s.assigned_to?.lastname}</Text>
                            <Text style={styles.userDuty}>{s.special_duty || 'General Patrol'}</Text>
                        </View>
                    </View>
                    <StatusBadge label={s.status || 'Unknown'} type={s.status === 'Active' ? 'success' : 'info'} />
                </View>
                <View style={styles.cardFooter}>
                    <View style={styles.meta}>
                        <Ionicons name="time-outline" size={14} color={theme.colors.textSecondary} />
                        <Text style={styles.metaText}>{new Date(s.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - {new Date(s.end_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                    </View>
                    <TouchableOpacity style={styles.editBtn} onPress={() => {}}><Ionicons name="pencil" size={16} color={theme.colors.primary} /></TouchableOpacity>
                </View>
            </View>
         ))
        }
      </DashboardSection>

    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  tabBar: { flexDirection: 'row', paddingHorizontal: 20, gap: 8, marginBottom: 20 },
  tab: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
  tabActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  tabText: { fontSize: 12, fontWeight: '800', color: theme.colors.textSecondary },
  tabTextActive: { color: '#FFFFFF' },
  shiftCard: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: theme.colors.border },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 },
  userBox: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 36, height: 36, borderRadius: 18 },
  userName: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  userDuty: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.colors.border },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary },
  editBtn: { padding: 4 },
});

export default UnitHeadScheduleScreen;
