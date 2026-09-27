import React, { useState , useMemo} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  ActivityIndicator
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useGetBroadcastsQuery, useGetVehiclesQuery } from '@/src/state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';

const LiveVehicleEntryScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: vehicles, isLoading } = useGetVehiclesQuery();
    const [searchPlate, setSearchPlate] = useState('');

    const pending = vehicles?.filter((v: any) => (v.status || 'pending') === 'pending').length || 0;
    const approved = vehicles?.filter((v: any) => v.status === 'cleared').length || 0;

    const filteredVehicles = useMemo(() => {
        if (!vehicles) return [];
        const query = searchPlate.trim().toLowerCase();
        if (!query) return vehicles;
        return vehicles.filter((v: any) => v.plate_number?.toLowerCase().includes(query));
    }, [vehicles, searchPlate]);

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Vehicle Entry" subtitle="Force Access Log" icon="car" showBackButton notificationCount={broadcasts?.length} />

            <View style={styles.statsRow}>
                <StatCard count={pending} label="Awaiting" color={theme.colors.warning} />
                <StatCard count={approved} label="Cleared" color={theme.colors.success} />
                <StatCard count={vehicles?.length || 0} label="Total Logs" color={theme.colors.info} />
            </View>

            <DashboardSection title="Real-time Entry Feed">
                <View style={styles.searchBar}>
                    <Ionicons name="search" size={20} color={theme.colors.textSecondary} />
                    <TextInput style={styles.searchInput} placeholder="Filter by plate..." value={searchPlate} onChangeText={setSearchPlate} placeholderTextColor={theme.colors.textSecondary} />
                </View>

                {isLoading ? <ActivityIndicator color={theme.colors.primary} /> :
                 filteredVehicles.length === 0 ? (
                    <Text style={styles.emptyText}>No vehicles match &quot;{searchPlate}&quot;</Text>
                 ) :
                 filteredVehicles.slice(0, 10).map((v: any) => (
                    <View key={v.id} style={styles.vehicleCard}>
                        <View style={styles.plateBox}>
                            <Text style={styles.plateText}>{v.plate_number}</Text>
                        </View>
                        <View style={styles.info}>
                            <Text style={styles.owner}>{v.owner_name}</Text>
                            <Text style={styles.meta}>{v.make} • {new Date(v.created_at).toLocaleTimeString()}</Text>
                        </View>
                        <StatusBadge
                            label={(v.status || 'pending').toUpperCase()}
                            type={v.status === 'cleared' ? 'success' : v.status === 'blocked' ? 'error' : 'warning'}
                        />
                    </View>
                 ))
                }
            </DashboardSection>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, paddingHorizontal: 16, height: 48, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 16 },
  searchInput: { flex: 1, marginLeft: 12, fontSize: 15, color: theme.colors.text },
  vehicleCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 12, borderRadius: 16, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border },
  plateBox: { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.1)' : theme.colors.border, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, marginRight: 12 },
  plateText: { fontWeight: '800', color: theme.colors.text, fontSize: 13 },
  info: { flex: 1 },
  owner: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  meta: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  emptyText: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },
});

export default LiveVehicleEntryScreen;
