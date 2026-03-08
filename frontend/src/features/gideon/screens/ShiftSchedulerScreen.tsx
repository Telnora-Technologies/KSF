import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { User } from '../../../types';
import { useGetBroadcastsQuery, useGetShiftsQuery, useGetUsersQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { StatusBadge } from '../../shared/components/StatusBadge';

const ShiftSchedulerScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: shifts, isLoading: isLoadingShifts } = useGetShiftsQuery();
    const broadcastCount = broadcasts?.length || 0;

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Shift Scheduler" subtitle="Force Deployment Manager" icon="calendar" showBackButton userAvatar={user?.avatar} notificationCount={broadcastCount} />

            <View style={styles.statsRow}>
                <StatCard count={shifts?.length || 0} label="Total Shifts" color="#3B82F6" />
                <StatCard count="LIVE" label="Roster Status" color="#10B981" />
                <StatCard count="A" label="Efficiency" color="#F59E0B" />
            </View>

            <DashboardSection title="Strategic Actions">
                <ActionGrid items={[
                    { icon: "add-circle", iconColor: "#10B981", title: "Create Shift", subtitle: "Assign Unit", href: "/(app)/createShift" },
                    { icon: "time", iconColor: "#3B82F6", title: "History", subtitle: "Past Roster", href: "#" },
                    { icon: "notifications", iconColor: "#F59E0B", title: "Reminders", subtitle: "Auto Alerts", href: "#" },
                    { icon: "people", iconColor: "#8B5CF6", title: "Availability", subtitle: "Staff Pool", href: "#" },
                ]} />
            </DashboardSection>

            <DashboardSection title="Active Roster">
                {isLoadingShifts ? <ActivityIndicator color={theme.colors.primary} /> :
                 shifts?.slice(0, 5).map((s: any, i: number) => (
                    <View key={i} style={styles.shiftCard}>
                        <View style={styles.info}>
                            <Text style={styles.shiftTitle}>{s.assigned_personnel ? `${s.assigned_personnel.firstname} ${s.assigned_personnel.lastname}` : 'Unassigned Node'}</Text>
                            <Text style={styles.shiftMeta}>{new Date(s.start_time).toLocaleTimeString()} - {new Date(s.end_time).toLocaleTimeString()}</Text>
                        </View>
                        <StatusBadge label={s.status.toUpperCase()} type={s.status === 'Active' ? 'success' : 'info'} />
                    </View>
                 ))
                }
                {shifts?.length === 0 && !isLoadingShifts && (
                    <Text style={styles.empty}>No shifts deployed for this cycle</Text>
                )}
            </DashboardSection>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  shiftCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: theme.colors.border },
  info: { flex: 1 },
  shiftTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  shiftMeta: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 4 },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },
});

export default ShiftSchedulerScreen;
