import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import {
    useGetParkingZonesQuery,
    useGetVehiclesQuery,
    useGetUserInfoQuery,
    useGetBroadcastsQuery,
    useGetMyLeadershipDashboardQuery,
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';

const ParkingZoneMapScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: zones, isLoading: isLoadingZones } = useGetParkingZonesQuery();
    const { data: vehicles } = useGetVehiclesQuery();
    const { data: userInfo } = useGetUserInfoQuery();
    const { data: leadershipGroups } = useGetMyLeadershipDashboardQuery();
    const isTrafficTeamLead = (leadershipGroups || []).some(g => g.role === 'traffic_unit');

    const broadcastCount = broadcasts?.length || 0;
    const openSlots = (zones || []).reduce((sum, z: any) => sum + Math.max((z.capacity || 0) - (z.occupied || 0), 0), 0);
    const initialRegion = {
        latitude: userInfo?.current_location?.latitude || 9.0596301, 
        longitude: userInfo?.current_location?.longitude || 7.4855197, 
        latitudeDelta: 0.005, 
        longitudeDelta: 0.005 
    };

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Zone Logistics" subtitle="Parking & Flow Control" icon="car" showBackButton userAvatar={user?.avatar} notificationCount={broadcastCount} />

            {isTrafficTeamLead ? (
                <View style={styles.leadActionsRow}>
                    <TouchableOpacity
                        style={styles.leadActionBtn}
                        onPress={() => router.push('/(app)/trafficCreateZone')}
                        accessibilityLabel="Create zone"
                        accessibilityRole="button"
                    >
                        <Ionicons name="add" size={16} color={theme.colors.white} />
                        <Text style={styles.leadActionBtnText}>Create Zone</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={styles.leadActionBtn}
                        onPress={() => router.push('/(app)/trafficAssignZoneOfficers')}
                        accessibilityLabel="Assign team to zones"
                        accessibilityRole="button"
                    >
                        <Ionicons name="people" size={16} color={theme.colors.white} />
                        <Text style={styles.leadActionBtnText}>Assign Team</Text>
                    </TouchableOpacity>
                </View>
            ) : null}

            <View style={styles.statsRow}>
                <StatCard count={zones?.length || 0} label="Force Zones" color={theme.colors.info} />
                <StatCard count={vehicles?.length || 0} label="Active Fleet" color={theme.colors.success} />
                <StatCard count={openSlots} label="Slots Open" color={theme.colors.warning} />
            </View>

            <DashboardSection title="Sector Map">
                <View style={styles.mapCard}>
                    <MapView provider={PROVIDER_GOOGLE} style={styles.map} initialRegion={initialRegion} mapType="hybrid">
                        {zones?.map(z => z.location && (
                            <Marker key={z.id} coordinate={{ latitude: z.location.latitude, longitude: z.location.longitude }} title={z.name} pinColor="blue" />
                        ))}
                    </MapView>
                </View>
            </DashboardSection>

            <DashboardSection title="Zone Status">
                {isLoadingZones ? <ActivityIndicator color={theme.colors.primary} /> :
                 zones?.slice(0, 3).map(z => (
                    <View key={z.id} style={styles.itemRow}>
                        <View style={styles.info}>
                            <Text style={styles.title}>{z.name}</Text>
                            <Text style={styles.meta}>{z.occupied}/{z.capacity} Slots Active</Text>
                        </View>
                        <StatusBadge label={z.is_open ? 'OPEN' : 'CLOSED'} type={z.is_open ? 'success' : 'error'} />
                    </View>
                 ))
                }
            </DashboardSection>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  leadActionsRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 20, marginTop: -20, marginBottom: 16 },
  leadActionBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: theme.colors.primary, borderRadius: 10, paddingVertical: 10,
  },
  leadActionBtnText: { color: theme.colors.white, fontSize: 12, fontWeight: '700' },
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  mapCard: { height: 300, marginHorizontal: 20, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.border, marginBottom: 20 },
  map: { ...StyleSheet.absoluteFillObject },
  itemRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: theme.colors.border },
  info: { flex: 1 },
  title: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  meta: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
});

export default ParkingZoneMapScreen;
