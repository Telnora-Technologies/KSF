import React from 'react';
import {
    View,
    Text,
    StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import {
    useGetBroadcastsQuery,
    useGetParkingZonesQuery,
    useGetIncidentsQuery,
    useGetMyLeadershipDashboardQuery,
    useGetMyZoneAssignmentQuery,
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { RoleEscalationQueueSection } from '../../shared/components/RoleEscalationQueueSection';
import { EmergencyAlertButton } from '../../shared/components/EmergencyAlertButton';
import { AttendanceCard } from '../../shared/components/AttendanceCard';
import { TourTarget } from '../../tutor/TourTarget';

const TrafficControlScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);

    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: parkingZonesData } = useGetParkingZonesQuery();
    const { data: incidentsData } = useGetIncidentsQuery();
    const { data: leadershipGroups } = useGetMyLeadershipDashboardQuery();
    const { data: myZone } = useGetMyZoneAssignmentQuery();

    const broadcastCount = broadcasts?.length || 0;
    const activeAlerts = incidentsData?.filter(inc => (inc.status || '').toLowerCase() === 'open').length || 0;
    const totalOccupied = parkingZonesData?.reduce((acc, z) => acc + (z.occupied || 0), 0) || 0;
    const totalCapacity = parkingZonesData?.reduce((acc, z) => acc + (z.capacity || 0), 0) || 0;
    // Zone creation/assignment is Admin-or-Traffic-Team-Lead only (enforced
    // server-side); this just decides whether to show those two tiles at all.
    const isTrafficTeamLead = (leadershipGroups || []).some(g => g.role === 'traffic_unit');

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Traffic Unit" subtitle="Flow & Parking" icon="car" notificationCount={broadcastCount} userAvatar={user?.avatar} />

            <TourTarget id="traffic.stats">
            <View style={styles.statsContainer}>
                <StatCard count={totalOccupied} label="Vehicles In" color={theme.colors.info} />
                <StatCard count={Math.max(0, totalCapacity - totalOccupied)} label="Slots Left" color={theme.colors.success} />
                <StatCard count={activeAlerts} label="Alerts" color={theme.colors.error} />
            </View>
            </TourTarget>

            <AttendanceCard />

            <EmergencyAlertButton />

            {myZone ? (
                <View style={styles.myZoneCard}>
                    <Ionicons name="location" size={20} color={theme.colors.primary} />
                    <View style={{ flex: 1 }}>
                        <Text style={styles.myZoneTitle}>My Zone: {myZone.zone?.name || `Zone #${myZone.zone_id}`}</Text>
                        <Text style={styles.myZoneMeta}>{myZone.zone?.address}</Text>
                    </View>
                </View>
            ) : null}

            <DashboardSection title="Operations">
                <ActionGrid items={[
                    // '#9333EA' has no matching theme token — deliberately not themed
                    { icon: "car-sport", iconColor: "#9333EA", title: "VIP Vehicles", subtitle: "Entry & Exit", href: "/(app)/vipVehicles", tourId: "traffic.vip_tile" },
                    { icon: "map", iconColor: theme.colors.success, title: "Live Map", subtitle: "Parking Zones", href: "/(app)/map" },
                    { icon: "warning", iconColor: theme.colors.error, title: "Incidents", subtitle: "Report Traffic", href: "/(app)/reports" },
                    { icon: "list", iconColor: theme.colors.warning, title: "History", subtitle: "Traffic Logs", href: "/(app)/incidentHistory", tourId: "traffic.history_tile" },
                    { icon: "star", iconColor: theme.colors.warning, title: "My Team", subtitle: "Lead duties", href: "/(app)/myLeadership", tourId: "team.my_team" },
                    // '#0EA5E9' is a distinct cyan accent, close to but not the same as
                    // theme.colors.info ('#3B82F6') — no exact matching token, left as a literal
                    { icon: "car", iconColor: "#0EA5E9", title: "Vehicles", subtitle: "Access & entry logs", href: "/(app)/vehicles" },
                    ...(isTrafficTeamLead ? [
                        { icon: "add-circle" as const, iconColor: theme.colors.primary, title: "Create Zone", subtitle: "New parking zone", href: "/(app)/trafficCreateZone" },
                        { icon: "people" as const, iconColor: theme.colors.primary, title: "Assign Team", subtitle: "Officers to zones", href: "/(app)/trafficAssignZoneOfficers", tourId: "traffic.assign_tile" },
                    ] : []),
                ]} />
            </DashboardSection>

            <RoleEscalationQueueSection role="traffic" />

            <TourTarget id="traffic.parking_list">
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
            </TourTarget>

        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsContainer: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 16 },
  myZoneCard: {
    flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.colors.card,
    borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, padding: 14,
    marginHorizontal: 20, marginBottom: 16,
  },
  myZoneTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  myZoneMeta: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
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
  assignBtnText: { color: theme.colors.white, fontWeight: '700' },
});

export default TrafficControlScreen;
