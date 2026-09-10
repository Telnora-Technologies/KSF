import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { useGetUsersLocationsQuery, useGetUserInfoQuery, useGetGeofenceZonesQuery, useGetUnacknowledgedGeofenceAlertsQuery, useAcknowledgeGeofenceAlertMutation } from '../../../state/features/apiSlice';
import * as Location from 'expo-location';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { ActionRow } from '../../shared/components/ActionRow';
import { StatusBadge } from '../../shared/components/StatusBadge';

const TrackingScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [activeFilter, setActiveFilter] = useState('All Units');
  const { user: authUser } = useSelector((state: RootState) => state.auth);

  const { data: usersData, isLoading: loading } = useGetUsersLocationsQuery(undefined, { pollingInterval: 10000 });
  const { data: userInfo } = useGetUserInfoQuery();
  const { data: geofenceZones } = useGetGeofenceZonesQuery();
  const { data: alerts } = useGetUnacknowledgedGeofenceAlertsQuery(undefined, { pollingInterval: 10000 });
  const [acknowledgeGeofenceAlert, { isLoading: isAcknowledging }] = useAcknowledgeGeofenceAlertMutation();

  const handleNotify = async () => {
    if (!alerts || alerts.length === 0) return;
    try {
      await acknowledgeGeofenceAlert(alerts[0].id).unwrap();
      Alert.alert('Acknowledged', 'This perimeter breach has been acknowledged and the unit notified.');
    } catch (error) {
      Alert.alert('Error', 'Failed to acknowledge alert. Please try again.');
    }
  };

  const [currentLocation, setCurrentLocation] = useState<{ latitude: number, longitude: number } | null>(null);

  useEffect(() => {
    (async () => {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return;
      try {
        let location = await Location.getCurrentPositionAsync({});
        setCurrentLocation({ latitude: location.coords.latitude, longitude: location.coords.longitude });
      } catch (e) {}
    })();
  }, []);

  const teamMembers = useMemo(() => {
    if (!usersData) return [];
    return usersData
      .filter(u => u.current_location)
      .map((u) => {
        const lastUpdate = new Date(u.current_location!.updated_at).getTime();
        const diff = (new Date().getTime() - lastUpdate) / (1000 * 60);
        let status = diff > 15 ? 'Idle' : 'Active';
        if (alerts?.some(a => a.user_id === Number(u.id))) status = 'Alert';
        return { ...u, status, lastSeen: diff < 1 ? 'Just now' : `${Math.floor(diff)}m ago` };
      });
  }, [usersData, alerts]);

  const initialRegion = useMemo(() => {
    if (currentLocation) return { ...currentLocation, latitudeDelta: 0.01, longitudeDelta: 0.01 };
    const userLoc = userInfo?.current_location;
    return { latitude: userLoc?.latitude || 9.0596301, longitude: userLoc?.longitude || 7.4855197, latitudeDelta: 0.01, longitudeDelta: 0.01 };
  }, [userInfo, currentLocation]);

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

      <DashboardSection title="Geofence Status">
        {alerts && alerts.length > 0 ? (
            <View style={styles.alertBox}>
                <Ionicons name="warning" size={24} color="#FFFFFF" />
                <View style={{ flex: 1 }}>
                    <Text style={styles.alertTitle}>{alerts.length} Perimeter Breaches</Text>
                    <Text style={styles.alertText}>{alerts[0].user?.firstname} {alerts[0].event_type} {alerts[0].geofence?.name}</Text>
                </View>
                <TouchableOpacity style={styles.notifyBtn} onPress={handleNotify} disabled={isAcknowledging}>
                    <Text style={styles.notifyText}>{isAcknowledging ? '...' : 'NOTIFY'}</Text>
                </TouchableOpacity>
            </View>
        ) : (
            <View style={[styles.safeBox, { backgroundColor: theme.isDark ? 'rgba(16, 185, 129, 0.1)' : '#ECFDF5', borderColor: theme.colors.success }]}>
                <Ionicons name="checkmark-circle" size={24} color={theme.colors.success} />
                <Text style={[styles.safeText, { color: theme.isDark ? theme.colors.success : '#065F46' }]}>All units within assigned sectors</Text>
            </View>
        )}
      </DashboardSection>

      <DashboardSection title="Active Personnel">
        {loading ? <ActivityIndicator color={theme.colors.primary} /> : 
         teamMembers.slice(0, 5).map(m => (
            <View key={m.id} style={[styles.memberRow, { borderBottomColor: theme.colors.border }]}>
                <Image source={{ uri: m.avatar }} style={styles.avatar} />
                <View style={styles.memberInfo}>
                    <Text style={[styles.memberName, { color: theme.colors.text }]}>{m.name}</Text>
                    <Text style={[styles.memberRole, { color: theme.colors.textSecondary }]}>{m.role.replace(/_/g, ' ')} • {m.lastSeen}</Text>
                </View>
                <StatusBadge label={m.status} type={m.status === 'Alert' ? 'error' : m.status === 'Active' ? 'success' : 'warning'} />
            </View>
         ))
        }
      </DashboardSection>

      <DashboardSection title="Tracking Commands">
        <ActionGrid items={[
            { icon: "reload", iconColor: "#3B82F6", title: "History", subtitle: "Replay path", href: "#", onPress: () => Alert.alert('Not Available Yet', 'Location history playback is not built yet — only current positions are tracked.') },
            { icon: "download", iconColor: "#10B981", title: "Export", subtitle: "CSV data", href: "#", onPress: () => Alert.alert('Not Available Yet', 'Data export is not built yet.') },
            { icon: "megaphone", iconColor: "#EF4444", title: "Alert Unit", subtitle: "Broadcast", href: "/(app)/broadcast" },
            { icon: "settings", iconColor: "#6B7280", title: "Setup", subtitle: "Geofences", href: "/(app)/geofencing" },
        ]} />
      </DashboardSection>

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  liveBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, marginTop: -20, marginBottom: 12 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#10B981' },
  liveText: { fontSize: 10, fontWeight: '900', color: '#10B981', letterSpacing: 1 },
  mapCard: { height: 300, marginHorizontal: 20, borderRadius: 16, overflow: 'hidden', borderWidth: 1, marginBottom: 20 },
  map: { ...StyleSheet.absoluteFillObject },
  markerAvatar: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: '#FFFFFF' },
  alertBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#EF4444', padding: 16, borderRadius: 12, gap: 12 },
  alertTitle: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  alertText: { color: '#FFFFFF', fontSize: 12, opacity: 0.9 },
  notifyBtn: { backgroundColor: 'rgba(255,255,255,0.2)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  notifyText: { color: '#FFFFFF', fontWeight: '800', fontSize: 11 },
  safeBox: { flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 12, gap: 10, borderWidth: 1 },
  safeText: { fontWeight: '700', fontSize: 13 },
  memberRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1 },
  avatar: { width: 44, height: 44, borderRadius: 22, marginRight: 12 },
  memberInfo: { flex: 1 },
  memberName: { fontSize: 15, fontWeight: '700' },
  memberRole: { fontSize: 12, textTransform: 'capitalize', marginTop: 2 },
});

export default TrackingScreen;
