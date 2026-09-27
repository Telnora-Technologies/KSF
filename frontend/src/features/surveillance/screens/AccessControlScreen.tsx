import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { router } from 'expo-router';
import { useGetBadgesQuery, useGetVehiclesQuery, useGetLostFoundItemsQuery, useGetBroadcastsQuery } from '@/src/state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { ActionGrid } from '../../shared/components/ActionGrid';

const AccessControlScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: badges = [] } = useGetBadgesQuery();
    const { data: vehicles = [] } = useGetVehiclesQuery();
    const { data: lostFoundResult } = useGetLostFoundItemsQuery();

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Access Control" subtitle="Force Perimeter System" icon="finger-print" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

            <View style={styles.statsRow}>
                <StatCard count={badges.length} label="Entries" color={theme.colors.info} />
                <StatCard count={vehicles.length} label="Vehicles" color={theme.colors.success} />
                <StatCard count={lostFoundResult?.total ?? 0} label="Lost & Found" color={theme.colors.warning} />
            </View>

            <DashboardSection title="Gate Commands">
                <ActionGrid items={[
                    { icon: "scan", iconColor: theme.colors.info, title: "Face Scan", subtitle: "Auto ID", href: "/(app)/scanner" },
                    // #8B5CF6: genuine one-off decorative accent (violet) used to visually distinguish this action icon; no semantic/theme meaning and no matching token
                    { icon: "car", iconColor: "#8B5CF6", title: "Vehicle Log", subtitle: "Plate ID", href: "/(app)/vehicles" },
                    { icon: "star", iconColor: theme.colors.warning, title: "VIP Pass", subtitle: "Elite Entry", href: "/(app)/badgePass" },
                ]} />
            </DashboardSection>

            <DashboardSection title="System Integrity">
                <TouchableOpacity
                    style={styles.emergencyBtn}
                    onPress={() => router.push('/(app)/emergencyPush')}
                    accessibilityLabel="Trigger force alarm"
                    accessibilityRole="button"
                >
                    <Ionicons name="warning" size={24} color={theme.colors.white} />
                    <Text style={styles.emergencyBtnText}>TRIGGER FORCE ALARM</Text>
                </TouchableOpacity>
            </DashboardSection>

            <DashboardSection title="Active Fleet Tracking">
                {vehicles.slice(0, 3).map(v => (
                    <View key={v.id} style={styles.itemCard}>
                        <View style={styles.itemInfo}>
                            <Text style={styles.itemTitle}>{v.plate_number}</Text>
                            <Text style={styles.itemSub}>{v.owner_name} • {v.make}</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
                    </View>
                ))}
            </DashboardSection>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  emergencyBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: theme.colors.error, padding: 18, borderRadius: 16 },
  emergencyBtnText: { color: theme.colors.white, fontWeight: '900', fontSize: 15, letterSpacing: 1 },
  itemCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: theme.colors.border },
  itemInfo: { flex: 1 },
  itemTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  itemSub: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
});

export default AccessControlScreen;
