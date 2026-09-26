import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { User } from '../../../types';
import { router } from 'expo-router';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import {
    useGetParkingZonesQuery,
    useGetVehiclesQuery,
    useAssignParkingZoneMutation,
    useSetParkingZoneOpenMutation,
    useUpdateParkingZoneCapacityMutation,
    useGetUserInfoQuery
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/useAppTheme';


const Header = ({ user, styles, theme }: { user: User | null, styles: any, theme: AppTheme }) => (
    <View style={styles.header}>
        <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
            accessibilityLabel="Go back"
            accessibilityRole="button"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
            <Ionicons name="arrow-back" size={24} color={theme.colors.white} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Parking Zone Map</Text>
        <View style={styles.headerRight}>
            {/* No handler wired up yet - this icon isn't a functioning
                control, so it doesn't get a spoken label. */}
            <TouchableOpacity>
                <Ionicons name="apps-outline" size={24} color={theme.colors.white} />
            </TouchableOpacity>
            <Image source={{ uri: user?.avatar }} style={styles.headerAvatar} />
        </View>
    </View>
);

const StatCard = ({ count, label, color, isLoading, styles }: { count: string, label: string, color: string, isLoading?: boolean, styles: any }) => (
    <View style={[styles.statCard, { borderTopColor: color }]}>
        {isLoading ? (
            <ActivityIndicator size="small" color={color} />
        ) : (
            <Text style={styles.statCount}>{count}</Text>
        )}
        <Text style={styles.statLabel}>{label}</Text>
    </View>
);

const PendingAssignmentCard = ({ item, onAssign, isAssigning, styles, theme }: { item: any, onAssign: (vehicleId: number) => void, isAssigning: boolean, styles: any, theme: AppTheme }) => (
    <View style={[styles.pendingCard, { borderLeftColor: item.color }]}>
        <View>
            <Text style={styles.pendingTitle}>{item.title}</Text>
            <Text style={styles.pendingSubtitle}>{item.subtitle}</Text>
            <Text style={styles.pendingTime}>{item.time}</Text>
        </View>
        <TouchableOpacity
            style={styles.assignButton}
            onPress={() => onAssign(item.vehicleId)}
            disabled={isAssigning}
            accessibilityLabel={`Assign ${item.title}`}
            accessibilityRole="button"
        >
            {isAssigning ? <ActivityIndicator size="small" color={theme.colors.white} /> : <Text style={styles.assignButtonText}>Assign</Text>}
        </TouchableOpacity>
    </View>
);

const ZoneManagementCard = ({ item, onPress, isLoading, styles }: { item: any, onPress: (action: string) => void, isLoading?: boolean, styles: any }) => (
    <TouchableOpacity
        style={[styles.zoneActionCard, { backgroundColor: item.bgColor }]}
        onPress={() => onPress(item.action)}
        disabled={isLoading}
        accessibilityLabel={item.title}
        accessibilityRole="button"
    >
        {isLoading ? <ActivityIndicator size="small" color={item.color} /> : <Ionicons name={item.icon as any} size={28} color={item.color} />}
        <Text style={[styles.zoneActionText, { color: item.color }]}>{item.title}</Text>
    </TouchableOpacity>
);

const ParkingZoneMapScreen = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
    const { user } = useSelector((state: RootState) => state.auth);
    const [selectedZoneId, setSelectedZoneId] = useState<number | null>(null);
    const [actionLoading, setActionLoading] = useState<string | null>(null);
    // Alert.prompt is iOS-only and throws on Android — a custom modal works
    // on both platforms.
    const [capacityModalVisible, setCapacityModalVisible] = useState(false);
    const [capacityInput, setCapacityInput] = useState('');
    
    const { data: parkingZonesData, isLoading: isLoadingZones, refetch: refetchZones } = useGetParkingZonesQuery();
    const { data: vehiclesData, isLoading: isLoadingVehicles } = useGetVehiclesQuery();
    const { data: userInfo } = useGetUserInfoQuery();
    const [assignParkingZone, { isLoading: isAssigning }] = useAssignParkingZoneMutation();
    const [setParkingZoneOpen] = useSetParkingZoneOpenMutation();
    const [updateParkingZoneCapacity] = useUpdateParkingZoneCapacityMutation();

    const userLocation = userInfo?.current_location;

    const pendingAssignments = React.useMemo(() => {
        if (!vehiclesData) return [];
        return vehiclesData.slice(0, 5).map((vehicle, index) => ({
            id: vehicle.id,
            vehicleId: vehicle.id,
            title: `${vehicle.plate_number} • ${vehicle.owner?.name || 'Unknown Owner'}`,
            subtitle: 'Waiting for assignment',
            time: `Entry: ${new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`,
            color: theme.colors.warning
        }));
    }, [vehiclesData, theme]);

    const zoneActions = [
        { title: 'Close Zone', icon: 'close-circle-outline', color: theme.colors.error, bgColor: theme.colors.error + '20', action: 'close' },
        { title: 'Open Zone', icon: 'checkmark-circle-outline', color: theme.colors.success, bgColor: theme.colors.success + '20', action: 'open' },
        // '#7C3AED'/'#F3E8FF' are a fixed purple accent pair for the QR action -
        // no table entry matches this hue, and it's a one-off decorative accent
        // (not a status color), so left as literals.
        { title: 'Generate QR', icon: 'qr-code-outline', color: '#7C3AED', bgColor: '#F3E8FF', action: 'qr' },
        { title: 'Capacity Alert', icon: 'warning-outline', color: theme.colors.warning, bgColor: theme.colors.warning + '20', action: 'capacity' },
    ];

    const initialRegion = { 
        latitude: userLocation?.latitude || 9.0596301, 
        longitude: userLocation?.longitude || 7.4855197, 
        latitudeDelta: 0.005, 
        longitudeDelta: 0.005 
    };

    const parkingZones = React.useMemo(() => {
        if (!parkingZonesData) return [];
        // A categorical palette so each of the four zone types gets a visually
        // distinct map-pin/stat-card color. '#8B5CF6' (violet) and '#F97316'
        // (orange) have no matching semantic token and are one-off decorative
        // accents; '#3B82F6' and '#10B981' happen to coincide with the
        // info/success tokens, so those two are themed.
        const colors = ['#8B5CF6', theme.colors.info, theme.colors.success, '#F97316'];
        return parkingZonesData.map((zone, index) => {
            const color = colors[index % colors.length];
            const zoneName = zone.name.toLowerCase().includes('vip') ? 'VIP' :
                           zone.name.toLowerCase().includes('staff') ? 'Staff' :
                           zone.name.toLowerCase().includes('general') ? 'General' : 'Delivery';
            return {
                id: zone.id,
                lat: zone.location?.latitude || 9.0596301 + (index * 0.001),
                lon: zone.location?.longitude || 7.4855197 + (index * 0.001),
                title: zone.name,
                description: `${zone.occupied || 0}/${zone.capacity || 10} spots filled`,
                color,
                occupied: zone.occupied || 0,
                capacity: zone.capacity || 10,
                zoneName,
                isOpen: zone.is_open !== false
            };
        });
    }, [parkingZonesData, theme]);

    const handleAssignVehicle = async (vehicleId: number) => {
        const zoneId = selectedZoneId || parkingZones[0]?.id;
        if (!zoneId) {
            Alert.alert('Error', 'No parking zones available');
            return;
        }
        try {
            await assignParkingZone({ zone_id: zoneId, vehicle_id: vehicleId }).unwrap();
            Alert.alert('Success', 'Vehicle assigned to parking zone');
            refetchZones();
        } catch (err: any) {
            Alert.alert('Error', err?.data?.message || 'Failed to assign vehicle');
        }
    };

    const handleZoneAction = async (action: string) => {
        const zoneId = selectedZoneId || parkingZones[0]?.id;
        if (!zoneId) {
            Alert.alert('Select Zone', 'Please select a parking zone first by tapping on the map marker', [{ text: 'OK' }]);
            return;
        }
        setActionLoading(action);
        try {
            switch (action) {
                case 'close':
                    await setParkingZoneOpen({ zoneId, payload: { open: false } }).unwrap();
                    Alert.alert('Success', 'Zone closed successfully');
                    break;
                case 'open':
                    await setParkingZoneOpen({ zoneId, payload: { open: true } }).unwrap();
                    Alert.alert('Success', 'Zone opened successfully');
                    break;
                case 'qr':
                    Alert.alert('Generate QR', 'QR code generation feature coming soon');
                    break;
                case 'capacity':
                    setCapacityInput('');
                    setCapacityModalVisible(true);
                    setActionLoading(null);
                    return;
            }
            refetchZones();
        } catch (err: any) {
            Alert.alert('Error', err?.data?.message || 'Action failed');
        } finally {
            setActionLoading(null);
        }
    };

    const handleCapacitySubmit = async () => {
        const zoneId = selectedZoneId || parkingZones[0]?.id;
        const newCapacity = parseInt(capacityInput || '0', 10);
        if (!zoneId || newCapacity <= 0) {
            setCapacityModalVisible(false);
            return;
        }
        setCapacityModalVisible(false);
        setActionLoading('capacity');
        try {
            await updateParkingZoneCapacity({ zoneId, payload: { capacity: newCapacity } }).unwrap();
            Alert.alert('Success', 'Capacity updated');
            refetchZones();
        } catch (err: any) {
            Alert.alert('Error', err?.data?.message || 'Failed to update capacity');
        } finally {
            setActionLoading(null);
        }
    };

    return (
        <SafeAreaView style={styles.safeArea}>
            <Header user={user} styles={styles} theme={theme} />
            <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
                <View style={styles.statsContainer}>
                    {isLoadingZones ? (
                        <ActivityIndicator size="large" color={theme.colors.info} style={{ flex: 1 }} />
                    ) : parkingZones.length > 0 ? (
                        parkingZones.slice(0, 4).map((zone) => <StatCard key={zone.id} count={`${zone.occupied}/${zone.capacity}`} label={zone.zoneName} color={zone.color} styles={styles} />)
                    ) : (
                        <Text style={{ flex: 1, textAlign: 'center', color: theme.colors.textSecondary }}>No parking zones available</Text>
                    )}
                </View>

                <View style={styles.section}>
                    <View style={styles.card}>
                        <View style={styles.sectionHeader}>
                            <Text style={styles.sectionTitle}>Interactive Venue Map</Text>
                            <View style={{flexDirection: 'row', gap: 8}}>
                                <TouchableOpacity style={styles.mapButtonSecondary} accessibilityLabel="Zoom" accessibilityRole="button"><Text style={styles.mapButtonSecondaryText}>Zoom</Text></TouchableOpacity>
                                <TouchableOpacity style={styles.mapButtonPrimary} onPress={() => refetchZones()} accessibilityLabel="Refresh map" accessibilityRole="button"><Text style={styles.mapButtonPrimaryText}>Refresh</Text></TouchableOpacity>
                            </View>
                        </View>
                        {selectedZoneId && (
                            <View style={styles.selectedZoneBanner}>
                                <Text style={styles.selectedZoneText}>Selected: {parkingZones.find(z => z.id === selectedZoneId)?.title || 'Unknown'}</Text>
                                <TouchableOpacity
                                    onPress={() => setSelectedZoneId(null)}
                                    accessibilityLabel="Clear selected zone"
                                    accessibilityRole="button"
                                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                                >
                                    <Ionicons name="close-circle" size={20} color={theme.colors.info} />
                                </TouchableOpacity>
                            </View>
                        )}
                        <View style={styles.mapPlaceholder}>
                            <MapView provider={PROVIDER_GOOGLE} style={styles.map} initialRegion={initialRegion} mapType="hybrid">
                                {!isLoadingZones && parkingZones.map(zone => (
                                    <Marker key={zone.id} coordinate={{ latitude: zone.lat, longitude: zone.lon }} title={zone.title} description={zone.description} pinColor={selectedZoneId === zone.id ? theme.colors.error : zone.color} onPress={() => setSelectedZoneId(zone.id)} />
                                ))}
                            </MapView>
                        </View>
                    </View>
                </View>
                
                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Pending Vehicle Assignments</Text>
                    <View style={styles.card}>
                        {isLoadingVehicles ? (
                            <ActivityIndicator size="large" color={theme.colors.info} style={{ padding: 20 }} />
                        ) : pendingAssignments.length > 0 ? (
                            pendingAssignments.map((item) => <PendingAssignmentCard key={item.id} item={item} onAssign={handleAssignVehicle} isAssigning={isAssigning} styles={styles} theme={theme} />)
                        ) : (
                            <Text style={{ textAlign: 'center', color: theme.colors.textSecondary, padding: 16 }}>No pending assignments</Text>
                        )}
                    </View>
                </View>

                <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Zone Management</Text>
                    <View style={styles.zoneActionsGrid}>
                        {zoneActions.map((item, index) => <ZoneManagementCard key={index} item={item} onPress={handleZoneAction} isLoading={actionLoading === item.action} styles={styles} />)}
                    </View>
                </View>
            </ScrollView>

            <Modal visible={capacityModalVisible} transparent animationType="fade" onRequestClose={() => setCapacityModalVisible(false)}>
                <View style={styles.capacityModalOverlay}>
                    <View style={styles.capacityModalCard}>
                        <Text style={styles.capacityModalTitle}>Update Capacity</Text>
                        <Text style={styles.capacityModalSubtitle}>Enter new capacity:</Text>
                        <TextInput
                            style={styles.capacityModalInput}
                            value={capacityInput}
                            onChangeText={setCapacityInput}
                            keyboardType="number-pad"
                            autoFocus
                            placeholder="0"
                            placeholderTextColor={theme.colors.textSecondary}
                        />
                        <View style={styles.capacityModalActions}>
                            <TouchableOpacity
                                style={styles.capacityModalCancelBtn}
                                onPress={() => setCapacityModalVisible(false)}
                                accessibilityLabel="Cancel"
                                accessibilityRole="button"
                            >
                                <Text style={styles.capacityModalCancelText}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={styles.capacityModalUpdateBtn}
                                onPress={handleCapacitySubmit}
                                accessibilityLabel="Update capacity"
                                accessibilityRole="button"
                            >
                                <Text style={styles.capacityModalUpdateText}>Update</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
};

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.background },
  container: { backgroundColor: theme.colors.background, paddingBottom: 30 },
  header: { backgroundColor: theme.colors.background, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, justifyContent: 'space-between' },
  backButton: { padding: 8 },
  // Header background follows theme.colors.background (adaptive), so the
  // title must use an adaptive text token too - was fixed white, invisible
  // against the light-mode background.
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: theme.colors.text },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  headerAvatar: { width: 40, height: 40, borderRadius: 20 },
  statsContainer: { flexDirection: 'row', gap: 12, padding: 16 },
  statCard: { flex: 1, backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, borderTopWidth: 4 },
  statCount: { fontSize: 24, fontWeight: 'bold', color: theme.colors.text },
  statLabel: { color: theme.colors.textSecondary, marginTop: 2 },
  section: { marginTop: 0, paddingHorizontal: 16 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: theme.colors.text, marginBottom: 12 },
  card: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 16 },
  mapButtonSecondary: { backgroundColor: theme.colors.card, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 },
  mapButtonSecondaryText: { color: theme.colors.text, fontWeight: '600' },
  mapButtonPrimary: { backgroundColor: theme.colors.info, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 },
  mapButtonPrimaryText: { color: theme.colors.white, fontWeight: '600' },
  // Fixed light-blue banner + dark-blue text, same fixed-contrast pattern as
  // other status badges in this app - intentionally not theme-adaptive.
  selectedZoneBanner: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#DBEAFE', padding: 8, borderRadius: 8, marginBottom: 8 },
  selectedZoneText: { color: '#1E40AF', fontWeight: '600' },
  mapPlaceholder: { height: 200, borderRadius: 8, overflow: 'hidden' },
  map: { ...StyleSheet.absoluteFillObject },
  // This sits on the adaptive `card` background, so the subtle off-white
  // panel fill needs a dark-mode counterpart too - follows the same
  // theme.isDark branch already used for `input`/`dropdown` in
  // IncidentLoggingScreen for the identical "light sub-panel" case.
  pendingCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#FAFAFA', borderRadius: 8, padding: 12, marginBottom: 8, borderLeftWidth: 4 },
  pendingTitle: { fontWeight: 'bold', color: theme.colors.text },
  pendingSubtitle: { color: theme.colors.textSecondary, marginVertical: 2 },
  pendingTime: { fontSize: 12, color: theme.colors.textSecondary },
  assignButton: { backgroundColor: theme.colors.info, paddingVertical: 8, paddingHorizontal: 16, borderRadius: 8 },
  assignButtonText: { color: theme.colors.white, fontWeight: 'bold' },
  zoneActionsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  zoneActionCard: { width: '48%', borderRadius: 12, padding: 20, alignItems: 'center', marginBottom: 12, gap: 8 },
  zoneActionText: { fontSize: 14, fontWeight: 'bold' },
  capacityModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  capacityModalCard: { width: '100%', backgroundColor: theme.colors.card, borderRadius: 16, padding: 20 },
  capacityModalTitle: { fontSize: 18, fontWeight: 'bold', color: theme.colors.text, marginBottom: 4 },
  capacityModalSubtitle: { fontSize: 13, color: theme.colors.textSecondary, marginBottom: 12 },
  capacityModalInput: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, padding: 12, fontSize: 16, color: theme.colors.text, marginBottom: 16 },
  capacityModalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12 },
  capacityModalCancelBtn: { paddingVertical: 10, paddingHorizontal: 16 },
  capacityModalCancelText: { color: theme.colors.textSecondary, fontWeight: '600' },
  capacityModalUpdateBtn: { backgroundColor: theme.colors.info, paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8 },
  capacityModalUpdateText: { color: theme.colors.white, fontWeight: '700' },
});

export default ParkingZoneMapScreen;
