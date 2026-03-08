import React, { useState , useMemo} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Image,
  ActivityIndicator,
  Alert
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { router } from 'expo-router';
import { useGetBlacklistQuery, useRemoveFromBlacklistMutation, useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { ActionRow } from '../../shared/components/ActionRow';

const BlacklistScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: blacklistData, isLoading } = useGetBlacklistQuery();
    const [removeFromBlacklist] = useRemoveFromBlacklistMutation();

    const broadcastCount = broadcasts?.length || 0;
    const highRiskCount = blacklistData?.filter((item: any) => item.priority === 'HIGH').length || 0;

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Blacklist" subtitle="Force Intelligence" icon="close-circle" showBackButton userAvatar={user?.avatar} notificationCount={broadcastCount} />

            <View style={styles.statsRow}>
                <StatCard count={blacklistData?.length || 0} label="Total Entries" color="#6B7280" />
                <StatCard count={highRiskCount} label="High Risk" color="#EF4444" />
                <StatCard count="LIVE" label="Active" color="#10B981" />
            </View>

            <DashboardSection title="Threat Database">
                <View style={styles.searchBar}>
                    <Ionicons name="search" size={20} color="#9CA3AF" />
                    <TextInput placeholder="Search individuals..." style={styles.searchInput} placeholderTextColor="#9CA3AF" />
                </View>

                {isLoading ? <ActivityIndicator color={theme.colors.primary} /> :
                 blacklistData?.map((person: any) => (
                    <View key={person.id} style={styles.personCard}>
                        <Image source={{ uri: person.other_user?.photo || person.avatar }} style={styles.avatar} />
                        <View style={styles.info}>
                            <Text style={styles.name}>{person.other_user?.name || person.name || 'Unknown'}</Text>
                            <Text style={styles.reason} numberOfLines={1}>{person.reason || 'Security threat'}</Text>
                        </View>
                        <StatusBadge label={person.priority || 'LOW'} type={person.priority === 'HIGH' ? 'error' : 'warning'} />
                        <TouchableOpacity style={styles.removeBtn} onPress={() => removeFromBlacklist(person.id)}>
                            <Ionicons name="trash-outline" size={20} color="#EF4444" />
                        </TouchableOpacity>
                    </View>
                 ))
                }
            </DashboardSection>

            <View style={{ padding: 20 }}>
                <TouchableOpacity style={styles.addBtn} onPress={() => router.push('/(app)/blacklist/add' as any)}>
                    <Ionicons name="add" size={24} color="#FFFFFF" />
                    <Text style={styles.addText}>ADD TO BLACKLIST</Text>
                </TouchableOpacity>
            </View>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, paddingHorizontal: 16, height: 48, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 16 },
  searchInput: { flex: 1, marginLeft: 12, fontSize: 15, color: theme.colors.text },
  personCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 12, borderRadius: 16, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border },
  avatar: { width: 44, height: 44, borderRadius: 22, marginRight: 12 },
  info: { flex: 1 },
  name: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  reason: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  removeBtn: { padding: 8, marginLeft: 8 },
  addBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: theme.colors.primary, padding: 18, borderRadius: 16 },
  addText: { color: '#FFFFFF', fontWeight: '900', fontSize: 15, letterSpacing: 1 },
});

export default BlacklistScreen;
