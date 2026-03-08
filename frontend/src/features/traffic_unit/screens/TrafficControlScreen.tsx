import React, { useMemo, useState } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    Image,
    ActivityIndicator,
    Modal,
    TextInput,
    ScrollView,
    Alert
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { Vehicle, VehicleOwner } from '../../../types';
import { router } from 'expo-router';
import {
    useGetBroadcastsQuery,
    useGetParkingZonesQuery,
    useGetIncidentsQuery,
    useGetVehiclesQuery,
    useLazyCheckPlateQuery,
    useAssignParkingZoneMutation
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { ActionRow } from '../../shared/components/ActionRow';
import { StatusBadge } from '../../shared/components/StatusBadge';

const TrafficControlScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const [isSearchModalVisible, setIsSearchModalVisible] = useState(false);

    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: parkingZonesData } = useGetParkingZonesQuery();
    const { data: incidentsData } = useGetIncidentsQuery();

    const broadcastCount = broadcasts?.length || 0;
    const activeAlerts = incidentsData?.filter(inc => inc.status.toLowerCase() === 'open').length || 0;
    const totalOccupied = parkingZonesData?.reduce((acc, z) => acc + (z.occupied || 0), 0) || 0;
    const totalCapacity = parkingZonesData?.reduce((acc, z) => acc + (z.capacity || 0), 0) || 0;

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Traffic Unit" subtitle="Flow & Parking" icon="car" notificationCount={broadcastCount} userAvatar={user?.avatar} />

            <View style={styles.statsContainer}>
                <StatCard count={totalOccupied} label="Vehicles In" color="#3B82F6" />
                <StatCard count={Math.max(0, totalCapacity - totalOccupied)} label="Slots Left" color="#10B981" />
                <StatCard count={activeAlerts} label="Alerts" color="#EF4444" />
            </View>

            <DashboardSection title="Operations">
                <ActionGrid items={[
                    { icon: "search", iconColor: "#3B82F6", title: "Assignment", subtitle: "Slot Search", href: "#", onPress: () => setIsSearchModalVisible(true) },
                    { icon: "car-sport", iconColor: "#9333EA", title: "VIP Vehicles", subtitle: "Entry & Exit", href: "/(app)/vipVehicles" },
                    { icon: "map", iconColor: "#10B981", title: "Live Map", subtitle: "Parking Zones", href: "/(app)/map" },
                    { icon: "warning", iconColor: "#EF4444", title: "Incidents", subtitle: "Report Traffic", href: "/(app)/reports" },
                    { icon: "list", iconColor: "#F59E0B", title: "History", subtitle: "Traffic Logs", href: "/(app)/incidentHistory" },
                ]} />
            </DashboardSection>

            <DashboardSection title="Parking Zones">
                {parkingZonesData?.map((z, i) => (
                    <View key={i} style={styles.zoneRow}>
                        <View style={styles.zoneInfo}>
                            <Text style={styles.zoneName}>{z.name}</Text>
                            <Text style={styles.zoneDetails}>{z.occupied}/{z.capacity} slots filled</Text>
                        </View>
                        <StatusBadge label={z.is_open ? 'OPEN' : 'CLOSED'} type={z.is_open ? 'success' : 'error'} />
                    </View>
                ))}
            </DashboardSection>

            <DashboardSection title="VIP Control">
                <ActionRow icon="star" iconColor="#F59E0B" title="VIP Vehicles" subtitle="VIP vehicle database & tracking" href="/(app)/badgePass" />
                <ActionRow icon="person-add" iconColor="#3B82F6" title="Add VIP Vehicle" subtitle="Register new VIP entry" href="/(app)/addVip" />
            </DashboardSection>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsContainer: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 16 },
  zoneRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border },
  zoneInfo: { flex: 1 },
  zoneName: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  zoneDetails: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  modalSearch: { flexDirection: 'row', padding: 20, gap: 10, marginTop: -30 },
  modalInput: { flex: 1, backgroundColor: theme.colors.card, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: theme.colors.border, color: theme.colors.text },
  searchBtn: { backgroundColor: theme.colors.primary, borderRadius: 12, width: 48, justifyContent: 'center', alignItems: 'center' },
  resultCard: { backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, marginBottom: 12, borderWidth: 1, borderColor: theme.colors.border, flexDirection: 'row', alignItems: 'center' },
  resultInfo: { flex: 1, marginLeft: 12 },
  resultTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  resultText: { fontSize: 13, color: theme.colors.textSecondary },
  assignBtn: { backgroundColor: theme.colors.success, padding: 12, borderRadius: 8, marginTop: 12, alignItems: 'center' },
  assignBtnText: { color: '#FFFFFF', fontWeight: '700' },
});

export default TrafficControlScreen;
