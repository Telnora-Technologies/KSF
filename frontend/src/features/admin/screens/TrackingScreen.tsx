import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  Share,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { useGetUsersLocationsQuery, useGetUserInfoQuery, useGetUserLocationHistoryQuery } from '../../../state/features/apiSlice';
import * as Location from 'expo-location';
import { toCSV } from '../../../utils/csv';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { OnlineDot, useOnlineIds } from '../../shared/components/OnlineDot';

const PERSONNEL_CSV_HEADERS = ['Name', 'Role', 'Status', 'Last Seen', 'Latitude', 'Longitude', 'Address'];

const TrackingScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user: authUser } = useSelector((state: RootState) => state.auth);
  const onlineIds = useOnlineIds();

  const { data: usersData, isLoading: loading } = useGetUsersLocationsQuery(undefined, { pollingInterval: 10000, skipPollingIfUnfocused: true});
  const { data: userInfo } = useGetUserInfoQuery();

  const [currentLocation, setCurrentLocation] = useState<{ latitude: number, longitude: number } | null>(null);
  const [historyMember, setHistoryMember] = useState<{ id: string; name: string } | null>(null);
  const [exporting, setExporting] = useState(false);

  const {
    data: history = [],
    isLoading: loadingHistory,
    isError: historyError,
  } = useGetUserLocationHistoryQuery(
    { userId: historyMember ? parseInt(historyMember.id, 10) : 0, limit: 100 },
    { skip: !historyMember }
  );

  useEffect(() => {
    (async () => {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return;
      try {
        let location = await Location.getCurrentPositionAsync({});
        setCurrentLocation({ latitude: location.coords.latitude, longitude: location.coords.longitude });
      } catch {}
    })();
  }, []);

  const teamMembers = useMemo(() => {
    if (!usersData) return [];
    return usersData
      .filter(u => u.current_location)
      .map((u) => {
        const lastUpdate = new Date(u.current_location!.updated_at).getTime();
        const diff = (new Date().getTime() - lastUpdate) / (1000 * 60);
        const status = diff > 15 ? 'Idle' : 'Active';
        return { ...u, status, lastSeen: diff < 1 ? 'Just now' : `${Math.floor(diff)}m ago` };
      });
  }, [usersData]);

  const initialRegion = useMemo(() => {
    if (currentLocation) return { ...currentLocation, latitudeDelta: 0.01, longitudeDelta: 0.01 };
    const userLoc = userInfo?.current_location;
    return { latitude: userLoc?.latitude || 9.0596301, longitude: userLoc?.longitude || 7.4855197, latitudeDelta: 0.01, longitudeDelta: 0.01 };
  }, [userInfo, currentLocation]);

  const handleOpenHistory = useCallback((member: { id: string; name: string } | null) => {
    if (!member) {
      Alert.alert('No Personnel Tracked', 'No one is currently reporting a location, so there is no history to show yet.');
      return;
    }
    setHistoryMember(member);
  }, []);

  const handleExport = useCallback(async () => {
    if (teamMembers.length === 0) {
      Alert.alert('No Data', 'There is no currently-tracked personnel data to export.');
      return;
    }
    setExporting(true);
    try {
      const rows = teamMembers.map(m => [
        m.name,
        m.role,
        m.status,
        m.lastSeen,
        String(m.current_location!.latitude),
        String(m.current_location!.longitude),
        m.current_location!.address || '',
      ]);
      const csvContent = toCSV(PERSONNEL_CSV_HEADERS, rows);
      await Share.share({ title: 'tracking-export.csv', message: csvContent });
    } catch (e: any) {
      if (e?.message !== 'The user did not share') Alert.alert('Export Failed', e?.message || 'Could not export tracking data.');
    } finally {
      setExporting(false);
    }
  }, [teamMembers]);

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="GPS Tracking" subtitle="Force Live Map" icon="navigate" showBackButton userAvatar={authUser?.avatar} />

      <View style={styles.liveBar}>
        <View style={styles.liveDot} />
        <Text style={styles.liveText}>LIVE TRACKING ACTIVE</Text>
      </View>

      <View style={[styles.mapCard, { borderColor: theme.colors.border }]}>
        <MapView provider={PROVIDER_GOOGLE} style={styles.map} initialRegion={initialRegion} mapType="hybrid">
            {teamMembers.map(m => (
                <Marker key={m.id} coordinate={{ latitude: m.current_location!.latitude, longitude: m.current_location!.longitude }} title={m.name}>
                    <Image source={{ uri: m.avatar }} style={styles.markerAvatar} />
                </Marker>
            ))}
        </MapView>
      </View>

      <DashboardSection title="Active Personnel">
        {loading ? <ActivityIndicator color={theme.colors.primary} /> :
         teamMembers.map(m => (
            <View key={m.id} style={[styles.memberRow, { borderBottomColor: theme.colors.border }]}>
                <Image source={{ uri: m.avatar }} style={styles.avatar} />
                <View style={styles.memberInfo}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Text style={[styles.memberName, { color: theme.colors.text }]}>{m.name}</Text>
                        <OnlineDot online={onlineIds.has(Number(m.id))} size={8} userId={Number(m.id)} />
                    </View>
                    <Text style={[styles.memberRole, { color: theme.colors.textSecondary }]}>{(m.role ? m.role.replace(/_/g, ' ') : 'No role')} • {m.lastSeen}</Text>
                </View>
                <StatusBadge label={m.status} type={m.status === 'Alert' ? 'error' : m.status === 'Active' ? 'success' : 'warning'} />
                <TouchableOpacity
                  style={styles.historyIconBtn}
                  onPress={() => handleOpenHistory({ id: m.id, name: m.name })}
                  accessibilityLabel={`View location history for ${m.name}`}
                >
                  <Ionicons name="time-outline" size={20} color={theme.colors.primary} />
                </TouchableOpacity>
            </View>
         ))
        }
      </DashboardSection>

      <DashboardSection title="Tracking Commands">
        <ActionGrid items={[
            { icon: "download", iconColor: theme.colors.success, title: exporting ? "Exporting…" : "Export", subtitle: "CSV data", href: "#", onPress: handleExport },
            { icon: "megaphone", iconColor: theme.colors.error, title: "Alert Unit", subtitle: "Broadcast", href: "/(app)/broadcast" },
        ]} />
      </DashboardSection>

      <Modal visible={!!historyMember} animationType="slide" onRequestClose={() => setHistoryMember(null)}>
        <View style={[styles.historyModal, { backgroundColor: theme.colors.background }]}>
          <View style={styles.historyHeader}>
            <Text style={[styles.historyTitle, { color: theme.colors.text }]} numberOfLines={1}>
              {historyMember?.name} — Location History
            </Text>
            <TouchableOpacity
              onPress={() => setHistoryMember(null)}
              accessibilityLabel="Close location history"
              accessibilityRole="button"
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text style={[styles.historyClose, { color: theme.colors.primary }]}>Close</Text>
            </TouchableOpacity>
          </View>
          <ScrollView style={styles.historyBody} contentContainerStyle={{ paddingBottom: 32 }}>
            {loadingHistory ? (
              <ActivityIndicator color={theme.colors.primary} style={{ marginVertical: 24 }} />
            ) : historyError ? (
              <Text style={[styles.historyEmpty, { color: theme.colors.error }]}>
                Could not load location history for this person. Try again later.
              </Text>
            ) : history.length === 0 ? (
              <Text style={[styles.historyEmpty, { color: theme.colors.textSecondary }]}>
                No location history recorded for this person yet.
              </Text>
            ) : (
              history.map(h => (
                <View key={h.id} style={[styles.historyRow, { borderBottomColor: theme.colors.border }]}>
                  <Text style={[styles.historyTime, { color: theme.colors.text }]}>
                    {new Date(h.created_at).toLocaleString()}
                  </Text>
                  <Text style={[styles.historyAddress, { color: theme.colors.textSecondary }]} numberOfLines={2}>
                    {h.address || `${h.latitude.toFixed(5)}, ${h.longitude.toFixed(5)}`}
                  </Text>
                </View>
              ))
            )}
          </ScrollView>
        </View>
      </Modal>

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  liveBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, marginTop: -20, marginBottom: 12 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.success },
  liveText: { fontSize: 10, fontWeight: '900', color: theme.colors.success, letterSpacing: 1 },
  mapCard: { height: 300, marginHorizontal: 20, borderRadius: 16, overflow: 'hidden', borderWidth: 1, marginBottom: 20 },
  map: { ...StyleSheet.absoluteFillObject },
  markerAvatar: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: theme.colors.white },
  memberRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1 },
  avatar: { width: 44, height: 44, borderRadius: 22, marginRight: 12 },
  memberInfo: { flex: 1 },
  memberName: { fontSize: 15, fontWeight: '700' },
  memberRole: { fontSize: 12, textTransform: 'capitalize', marginTop: 2 },
  historyIconBtn: { padding: 8, marginLeft: 4 },
  historyModal: { flex: 1 },
  historyHeader: { padding: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  historyTitle: { fontSize: 18, fontWeight: '800', flex: 1, marginRight: 12 },
  historyClose: { fontWeight: '700' },
  historyBody: { paddingHorizontal: 20 },
  historyEmpty: { fontSize: 14, textAlign: 'center', marginTop: 32 },
  historyRow: { paddingVertical: 12, borderBottomWidth: 1 },
  historyTime: { fontSize: 14, fontWeight: '700' },
  historyAddress: { fontSize: 13, marginTop: 4 },
});

export default TrackingScreen;
