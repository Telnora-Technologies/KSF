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
  ScrollView
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { User, Unit, Zone } from '../../../types';
import { useAppTheme } from '../../../theme/useAppTheme';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { useGetUsersLocationsQuery, useGetUserInfoQuery, useGetUnitsQuery, useGetZonesQuery, useUpdateZoneRestrictionMutation, useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { apiGetAllUsers } from '../../../api';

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
  const [updateZoneRestriction] = useUpdateZoneRestrictionMutation();
  const [allUsers, setAllUsers] = useState<User[]>([]);

  useEffect(() => {
    apiGetAllUsers().then(setAllUsers).catch(() => {});
  }, []);

  const initialRegion = useMemo(() => {
    const userLoc = userInfo?.current_location;
    return { latitude: userLoc?.latitude || 9.0765, longitude: userLoc?.longitude || 38.7578, latitudeDelta: 0.1, longitudeDelta: 0.1 };
  }, [userInfo]);

  const filteredPersonnel = useMemo(() => {
    if (!usersData) return [];
    return usersData.map(u => {
      const full = allUsers.find(au => au.id === u.id);
      return { ...u, unit: full?.unit || u.unit };
    }).filter(u => !activeUnitFilter || u.unit?.id === activeUnitFilter.id);
  }, [usersData, activeUnitFilter, allUsers]);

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
         filteredPersonnel.slice(0, 5).map(p => (
            <View key={p.id} style={styles.personRow}>
                <Image source={{ uri: p.avatar }} style={styles.personAvatar} />
                <View style={styles.personInfo}>
                    <Text style={styles.personName}>{p.name}</Text>
                    <Text style={styles.personUnit}>{p.unit?.name || 'Assigned'}</Text>
                </View>
                <StatusBadge label="ONLINE" type="success" />
            </View>
         ))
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
                <Text style={styles.modalTitle}>Select Zone</Text>
                {zonesData?.map(z => (
                    <TouchableOpacity key={z.id} style={styles.modalItem} onPress={() => setZoneModalVisible(false)}>
                        <Text style={styles.modalItemText}>{z.name}</Text>
                    </TouchableOpacity>
                ))}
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
  closeBtn: { marginTop: 20, padding: 16, alignItems: 'center', backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6', borderRadius: 12 },
  closeBtnText: { fontWeight: '700', color: theme.colors.textSecondary },
});

export default GedeonMapScreen;
