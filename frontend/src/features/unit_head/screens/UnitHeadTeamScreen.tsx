import React, { useState , useMemo} from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  TouchableOpacity, 
  Image,
  ActivityIndicator,
  ScrollView
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { router } from 'expo-router';
import { RootState } from '../../../state/store';
import { User } from '../../../types';
import {
  useGetBroadcastsQuery,
  useGetUsersByUnitQuery,
  useGetUsersLocationsQuery,
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';

const UnitHeadTeamScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const { data: broadcasts } = useGetBroadcastsQuery(); 
    const { data: unitUsers, isLoading: isLoadingUsers } = useGetUsersByUnitQuery(user?.unit?.id || 0);
    const { data: usersLocations } = useGetUsersLocationsQuery();
    
    const teamMembers = (unitUsers || []).map(u => {
        const loc = usersLocations?.find(l => l.id === u.id);
        const lastUpd = loc?.current_location?.updated_at ? new Date(loc.current_location.updated_at) : null;
        const mins = lastUpd ? (new Date().getTime() - lastUpd.getTime()) / (1000 * 60) : Infinity;
        let status = mins <= 5 ? 'Online' : mins <= 30 ? 'Idle' : 'Offline';
        return { ...u, status, lastSeen: mins < 60 ? `${Math.round(mins)}m` : 'Off' };
    });

    const onlineCount = teamMembers.filter(m => m.status === 'Online').length;

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="My Team" subtitle={user?.unit?.name || 'Unit Command'} icon="people" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

            <View style={styles.statsRow}>
                <StatCard count={teamMembers.length} label="Total Force" color="#3B82F6" />
                <StatCard count={onlineCount} label="Active Now" color="#10B981" />
                <StatCard count={teamMembers.length - onlineCount} label="Standby" color="#F59E0B" />
            </View>

            <DashboardSection title="Personnel Status">
                {isLoadingUsers ? <ActivityIndicator color={theme.colors.primary} /> :
                 teamMembers.map(m => (
                    <View key={m.id} style={styles.memberCard}>
                        <Image source={{ uri: m.avatar }} style={styles.avatar} />
                        <View style={styles.info}>
                            <Text style={styles.name}>{m.name}</Text>
                            <Text style={styles.role}>{m.role.replace(/_/g, ' ')} • {m.lastSeen}</Text>
                        </View>
                        <StatusBadge label={m.status.toUpperCase()} type={m.status === 'Online' ? 'success' : m.status === 'Idle' ? 'warning' : 'neutral'} />
                        <TouchableOpacity style={styles.actionBtn} onPress={() => router.push('/(app)/chat')}>
                            <Ionicons name="chatbubble-ellipses-outline" size={20} color={theme.colors.primary} />
                        </TouchableOpacity>
                    </View>
                 ))
                }
            </DashboardSection>

            <View style={{ padding: 20 }}>
                <TouchableOpacity style={styles.alertBtn} onPress={() => router.push('/(app)/broadcast')}>
                    <Ionicons name="megaphone" size={24} color="#FFFFFF" />
                    <Text style={styles.alertText}>BROADCAST TO UNIT</Text>
                </TouchableOpacity>
            </View>
        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  memberCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 12, borderRadius: 16, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border },
  avatar: { width: 44, height: 44, borderRadius: 22, marginRight: 12 },
  info: { flex: 1 },
  name: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  role: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2, textTransform: 'capitalize' },
  actionBtn: { padding: 10, marginLeft: 8 },
  alertBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.primary, padding: 18, borderRadius: 16, gap: 12 },
  alertText: { color: '#FFFFFF', fontWeight: '900', fontSize: 15, letterSpacing: 1 },
});

export default UnitHeadTeamScreen;
