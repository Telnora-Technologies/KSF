import React, { useState , useMemo} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  ActivityIndicator,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  useGetBroadcastsQuery,
  useGetVehiclesQuery,
  useGetCurrentlyParkedTrafficQuery,
  useRecordTrafficParkingMutation,
  useUpdateParkingStatusMutation,
} from '@/src/state/features/apiSlice';
import { TrafficSubZone } from '@/src/types';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';

const SUB_ZONES: TrafficSubZone[] = ['A', 'B', 'C', 'OVERFLOW', 'DROP_OFF'];

const LiveVehicleEntryScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { data: broadcasts } = useGetBroadcastsQuery();
    const { data: vehicles, isLoading } = useGetVehiclesQuery();
    const { data: parkedVehicles, isLoading: isLoadingParked } = useGetCurrentlyParkedTrafficQuery();
    const [recordParking, { isLoading: isRecording }] = useRecordTrafficParkingMutation();
    const [updateStatus] = useUpdateParkingStatusMutation();
    const [searchPlate, setSearchPlate] = useState('');

    const [showLogForm, setShowLogForm] = useState(false);
    const [logPlate, setLogPlate] = useState('');
    const [logSubZone, setLogSubZone] = useState<TrafficSubZone>('A');

    const pending = vehicles?.filter((v: any) => (v.status || 'pending') === 'pending').length || 0;
    const approved = vehicles?.filter((v: any) => v.status === 'cleared').length || 0;

    const filteredVehicles = useMemo(() => {
        if (!vehicles) return [];
        const query = searchPlate.trim().toLowerCase();
        if (!query) return vehicles;
        return vehicles.filter((v: any) => v.plate_number?.toLowerCase().includes(query));
    }, [vehicles, searchPlate]);

    const handleLogVehicle = async () => {
        try {
            await recordParking({
                sub_zone: logSubZone,
                plate_number: logPlate.trim() || undefined,
            }).unwrap();
            setLogPlate('');
            setShowLogForm(false);
        } catch (error: any) {
            Alert.alert('Error', error?.data?.message || 'Could not log this vehicle.');
        }
    };

    const handleMarkExited = async (id: number) => {
        try {
            await updateStatus({ id, status: 'EXITED' }).unwrap();
        } catch (error: any) {
            Alert.alert('Error', error?.data?.message || 'Could not mark this vehicle as exited.');
        }
    };

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Vehicle Entry" subtitle="Force Access Log" icon="car" showBackButton notificationCount={broadcasts?.length} />

            <View style={styles.statsRow}>
                <StatCard count={pending} label="Awaiting" color={theme.colors.warning} />
                <StatCard count={approved} label="Cleared" color={theme.colors.success} />
                <StatCard count={vehicles?.length || 0} label="Total Logs" color={theme.colors.info} />
            </View>

            <DashboardSection title="Parking Check-In / Out">
                {!showLogForm ? (
                    <TouchableOpacity
                        style={styles.logButton}
                        onPress={() => setShowLogForm(true)}
                        accessibilityLabel="Log a vehicle into parking"
                        accessibilityRole="button"
                    >
                        <Ionicons name="add-circle" size={18} color={theme.colors.white} />
                        <Text style={styles.logButtonText}>Log Vehicle</Text>
                    </TouchableOpacity>
                ) : (
                    <View style={styles.logForm}>
                        <TextInput
                            style={styles.logInput}
                            placeholder="Plate number (optional)"
                            value={logPlate}
                            onChangeText={setLogPlate}
                            placeholderTextColor={theme.colors.textSecondary}
                            autoCapitalize="characters"
                        />
                        <View style={styles.subZoneRow}>
                            {SUB_ZONES.map((zone) => (
                                <TouchableOpacity
                                    key={zone}
                                    style={[styles.subZoneChip, logSubZone === zone && styles.subZoneChipActive]}
                                    onPress={() => setLogSubZone(zone)}
                                    accessibilityLabel={`Sub-zone ${zone}`}
                                    accessibilityRole="button"
                                >
                                    <Text style={[styles.subZoneChipText, logSubZone === zone && styles.subZoneChipTextActive]}>
                                        {zone === 'DROP_OFF' ? 'Drop-off' : zone}
                                    </Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                        <View style={styles.logFormFooter}>
                            <TouchableOpacity
                                style={styles.cancelButton}
                                onPress={() => { setShowLogForm(false); setLogPlate(''); }}
                                disabled={isRecording}
                                accessibilityLabel="Cancel"
                                accessibilityRole="button"
                            >
                                <Text style={styles.cancelButtonText}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.confirmButton, isRecording && styles.disabledButton]}
                                onPress={handleLogVehicle}
                                disabled={isRecording}
                                accessibilityLabel="Confirm log vehicle"
                                accessibilityRole="button"
                            >
                                {isRecording ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.confirmButtonText}>Log Arrival</Text>}
                            </TouchableOpacity>
                        </View>
                    </View>
                )}

                {isLoadingParked ? <ActivityIndicator color={theme.colors.primary} /> :
                 (parkedVehicles || []).length === 0 ? (
                    <Text style={styles.emptyText}>No vehicles currently parked</Text>
                 ) :
                 parkedVehicles!.map((p) => (
                    <View key={p.id} style={styles.parkedCard}>
                        <View style={styles.plateBox}>
                            <Text style={styles.plateText}>{p.plate_number || '—'}</Text>
                        </View>
                        <View style={styles.info}>
                            <Text style={styles.owner}>Zone {p.sub_zone === 'DROP_OFF' ? 'Drop-off' : p.sub_zone}</Text>
                            <Text style={styles.meta}>{p.handled_by} • {new Date(p.time_in).toLocaleTimeString()}</Text>
                        </View>
                        <TouchableOpacity
                            style={styles.exitButton}
                            onPress={() => handleMarkExited(p.id)}
                            accessibilityLabel="Mark vehicle exited"
                            accessibilityRole="button"
                        >
                            <Text style={styles.exitButtonText}>Exit</Text>
                        </TouchableOpacity>
                    </View>
                 ))
                }
            </DashboardSection>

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
  logButton: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: theme.colors.primary, borderRadius: 10, paddingVertical: 12, marginBottom: 14,
  },
  logButtonText: { color: theme.colors.white, fontWeight: '700', fontSize: 14 },
  logForm: {
    backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border,
    padding: 14, marginBottom: 14,
  },
  logInput: {
    borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10,
    fontSize: 15, color: theme.colors.text, backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F9FAFB',
    marginBottom: 12,
  },
  subZoneRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  subZoneChip: {
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: theme.colors.border,
    backgroundColor: theme.colors.card,
  },
  subZoneChipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  subZoneChipText: { fontSize: 12, fontWeight: '600', color: theme.colors.text },
  subZoneChipTextActive: { color: theme.colors.white },
  logFormFooter: { flexDirection: 'row', gap: 10 },
  cancelButton: {
    flex: 1, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card,
    borderRadius: 8, paddingVertical: 12, alignItems: 'center', justifyContent: 'center',
  },
  cancelButtonText: { color: theme.colors.text, fontWeight: '600', fontSize: 14 },
  confirmButton: { flex: 1, backgroundColor: theme.colors.primary, borderRadius: 8, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  disabledButton: { opacity: 0.7 },
  confirmButtonText: { color: theme.colors.white, fontWeight: '700', fontSize: 14 },
  parkedCard: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 12, borderRadius: 16,
    marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border,
  },
  exitButton: {
    backgroundColor: theme.colors.error, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 8,
  },
  exitButtonText: { color: theme.colors.white, fontWeight: '700', fontSize: 12 },
});

export default LiveVehicleEntryScreen;
