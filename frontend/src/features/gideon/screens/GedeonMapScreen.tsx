import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  Modal,
  FlatList,
  ActivityIndicator,
  ScrollView,
  Alert
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { User, Unit, Zone } from '../../../types';
import { useAppTheme } from '../../../theme/useAppTheme';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { useGetUsersLocationsQuery, useGetUserInfoQuery, useGetUnitsQuery, useGetZonesQuery, useUpdateZoneRestrictionMutation, useGetBroadcastsQuery, useGetUsersQuery } from '../../../state/features/apiSlice';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { StatusBadge } from '../../shared/components/StatusBadge';

const GedeonMapScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);
  const [activeUnitFilter, setActiveUnitFilter] = useState<Unit | null>(null);
  const [isZoneModalVisible, setZoneModalVisible] = useState(false);

  const { data: usersData, isLoading: isLoadingUsers } = useGetUsersLocationsQuery();
  const { data: userInfo } = useGetUserInfoQuery();
  const { data: unitsData } = useGetUnitsQuery();
  const { data: zonesData } = useGetZonesQuery();
  const { data: broadcasts } = useGetBroadcastsQuery();
  const { data: allUsers } = useGetUsersQuery();
  const [updateZoneRestriction, { isLoading: isUpdatingZone }] = useUpdateZoneRestrictionMutation();

  const handleMarkZoneSafe = async (zoneId: number, zoneName: string) => {
    try {
      await updateZoneRestriction({ id: zoneId, restrict: false }).unwrap();
      setZoneModalVisible(false);
      Alert.alert('Zone Updated', `${zoneName} has been marked as safe.`);
    } catch (e: any) {
      Alert.alert('Error', e?.data?.message || 'Failed to update the zone. Please try again.');
    }
  };

  const initialRegion = useMemo(() => {
    const userLoc = userInfo?.current_location;
    return { latitude: userLoc?.latitude || 9.0596301, longitude: userLoc?.longitude || 7.4855197, latitudeDelta: 0.1, longitudeDelta: 0.1 };
  }, [userInfo]);

  const filteredPersonnel = useMemo(() => {
    if (!usersData) return [];
    return (usersData || []).map(u => {
      const full = (allUsers || []).find(au => au.id === u.id);
      return { ...u, unit: full?.unit || u.unit };
    }).filter(u => !activeUnitFilter || u.unit?.id === activeUnitFilter.id);
  }, [usersData, activeUnitFilter, allUsers]);

  const getUserStatus = (user: any) => {
    if (!user.last_login) return { label: 'UNKNOWN', type: 'warning' as const };
    
    const lastLogin = new Date(user.last_login);
    const now = new Date();
    const timeDiff = now.getTime() - lastLogin.getTime();
    const minutesDiff = timeDiff / (1000 * 60);
    
    // Consider user online if they logged in within the last 30 minutes
    if (minutesDiff <= 30) {
      return { label: 'ONLINE', type: 'success' as const };
    } else if (minutesDiff <= 120) { // Within 2 hours
      return { label: 'AWAY', type: 'warning' as const };
    } else {
      return { label: 'OFFLINE', type: 'error' as const };
    }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Tactical Map" subtitle="Force Live View" icon="navigate" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <View style={styles.filterBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
            <TouchableOpacity style={[styles.chip, !activeUnitFilter && styles.chipActive]} onPress={() => setActiveUnitFilter(null)}>
                <Text style={[styles.chipText, !activeUnitFilter && styles.chipTextActive]}>ALL UNITS</Text>
            </TouchableOpacity>
            {unitsData?.map(u => (
                <TouchableOpacity key={u.id} style={[styles.chip, activeUnitFilter?.id === u.id && styles.chipActive]} onPress={() => setActiveUnitFilter(u)}>
                    <Text style={[styles.chipText, activeUnitFilter?.id === u.id && styles.chipTextActive]}>{u.name}</Text>
                </TouchableOpacity>
            ))}
        </ScrollView>
      </View>

      <View style={styles.mapCard}>
        <MapView provider={PROVIDER_GOOGLE} style={styles.map} initialRegion={initialRegion} mapType="hybrid">
            {filteredPersonnel.map(p => p.current_location && (
                <Marker key={p.id} coordinate={{ latitude: p.current_location.latitude, longitude: p.current_location.longitude }} title={p.name}>
                    <Image source={{ uri: p.avatar }} style={styles.markerImg} />
                </Marker>
            ))}
        </MapView>
      </View>

      <DashboardSection title="Units in Sector">
        {isLoadingUsers ? <ActivityIndicator color={theme.colors.primary} /> :
         filteredPersonnel.slice(0, 5).map(p => {
            const status = getUserStatus(p);
            return (
              <View key={p.id} style={styles.personRow}>
                  <Image source={{ uri: p.avatar }} style={styles.personAvatar} />
                  <View style={styles.personInfo}>
                      <Text style={styles.personName}>{p.name}</Text>
                      <Text style={styles.personUnit}>{p.unit?.name || 'Assigned'}</Text>
                  </View>
                  <StatusBadge label={status.label} type={status.type} />
              </View>
            );
         })
        }
      </DashboardSection>

      <DashboardSection title="Field Controls">
        <ActionGrid items={[
            { icon: "megaphone", iconColor: "#3B82F6", title: "Broadcast", subtitle: "Unit Orders", href: "/(app)/broadcast" },
            { icon: "shield", iconColor: "#10B981", title: "Zones", subtitle: "Mark Safe", href: "#", onPress: () => setZoneModalVisible(true) },
            { icon: "warning", iconColor: "#EF4444", title: "Emergency", subtitle: "QRF Push", href: "/(app)/emergencyPush" },
            { icon: "list", iconColor: "#6B7280", title: "Events", subtitle: "Action Log", href: "/(app)/incidentHistory" },
        ]} />
      </DashboardSection>

      <Modal visible={isZoneModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
                <Text style={styles.modalTitle}>Mark Zone Safe</Text>
                {zonesData?.map(z => (
                    <TouchableOpacity
                      key={z.id}
                      style={styles.modalItem}
                      onPress={() => handleMarkZoneSafe(z.id, z.name)}
                      disabled={isUpdatingZone}
                    >
                        <Text style={styles.modalItemText}>{z.name}</Text>
                        {z.is_restricted === false && <Text style={styles.modalItemSafe}>Already safe</Text>}
                    </TouchableOpacity>
                ))}
                {isUpdatingZone && <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 12 }} />}
                <TouchableOpacity style={styles.closeBtn} onPress={() => setZoneModalVisible(false)}><Text style={styles.closeBtnText}>CLOSE</Text></TouchableOpacity>
            </View>
        </View>
      </Modal>

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  filterBar: { paddingHorizontal: 20, marginTop: -30, marginBottom: 12 },
  filterScroll: { gap: 10 },
  chip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 11, fontWeight: '800', color: theme.colors.textSecondary },
  chipTextActive: { color: '#FFFFFF' },
  mapCard: { height: 300, marginHorizontal: 20, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.border, marginBottom: 20 },
  map: { ...StyleSheet.absoluteFillObject },
  markerImg: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: '#FFFFFF' },
  personRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  personAvatar: { width: 44, height: 44, borderRadius: 22, marginRight: 12 },
  personInfo: { flex: 1 },
  personName: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  personUnit: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 30 },
  modalContent: { backgroundColor: theme.colors.card, borderRadius: 24, padding: 24 },
  modalTitle: { fontSize: 18, fontWeight: '800', marginBottom: 20, textAlign: 'center', color: theme.colors.text },
  modalItem: { paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  modalItemText: { fontSize: 16, fontWeight: '600', color: theme.colors.text },
  modalItemSafe: { fontSize: 12, color: theme.colors.success || '#16A34A', marginTop: 2 },
  closeBtn: { marginTop: 20, padding: 16, alignItems: 'center', backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6', borderRadius: 12 },
  closeBtnText: { fontWeight: '700', color: theme.colors.textSecondary },
});

export default GedeonMapScreen;
