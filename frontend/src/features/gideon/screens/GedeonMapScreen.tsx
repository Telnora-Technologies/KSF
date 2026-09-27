import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Image,
  ActivityIndicator,
} from 'react-native';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { useGetUsersLocationsQuery, useGetUserInfoQuery, useGetBroadcastsQuery } from '../../../state/features/apiSlice';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { StatusBadge } from '../../shared/components/StatusBadge';

const GedeonMapScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);

  const { data: usersData, isLoading: isLoadingUsers } = useGetUsersLocationsQuery();
  const { data: userInfo } = useGetUserInfoQuery();
  const { data: broadcasts } = useGetBroadcastsQuery();

  const initialRegion = useMemo(() => {
    const userLoc = userInfo?.current_location;
    return { latitude: userLoc?.latitude || 9.0596301, longitude: userLoc?.longitude || 7.4855197, latitudeDelta: 0.1, longitudeDelta: 0.1 };
  }, [userInfo]);

  const filteredPersonnel = usersData || [];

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

      <View style={styles.mapCard}>
        <MapView provider={PROVIDER_GOOGLE} style={styles.map} initialRegion={initialRegion} mapType="hybrid">
            {filteredPersonnel.map(p => p.current_location && (
                <Marker key={p.id} coordinate={{ latitude: p.current_location.latitude, longitude: p.current_location.longitude }} title={p.name}>
                    <Image source={{ uri: p.avatar }} style={styles.markerImg} />
                </Marker>
            ))}
        </MapView>
      </View>

      <DashboardSection title="Personnel in Sector">
        {isLoadingUsers ? <ActivityIndicator color={theme.colors.primary} /> :
         filteredPersonnel.slice(0, 5).map(p => {
            const status = getUserStatus(p);
            return (
              <View key={p.id} style={styles.personRow}>
                  <Image source={{ uri: p.avatar }} style={styles.personAvatar} />
                  <View style={styles.personInfo}>
                      <Text style={styles.personName}>{p.name}</Text>
                  </View>
                  <StatusBadge label={status.label} type={status.type} />
              </View>
            );
         })
        }
      </DashboardSection>

      <DashboardSection title="Field Controls">
        <ActionGrid items={[
            { icon: "megaphone", iconColor: theme.colors.info, title: "Broadcast", subtitle: "Unit Orders", href: "/(app)/broadcast" },
            { icon: "warning", iconColor: theme.colors.error, title: "Emergency", subtitle: "QRF Push", href: "/(app)/emergencyPush" },
            { icon: "list", iconColor: theme.colors.textSecondary, title: "Events", subtitle: "Action Log", href: "/(app)/incidentHistory" },
        ]} />
      </DashboardSection>

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  filterBar: { paddingHorizontal: 20, marginTop: -30, marginBottom: 12 },
  filterScroll: { gap: 10 },
  chip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 11, fontWeight: '800', color: theme.colors.textSecondary },
  chipTextActive: { color: theme.colors.white },
  mapCard: { height: 300, marginHorizontal: 20, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.border, marginBottom: 20 },
  map: { ...StyleSheet.absoluteFillObject },
  markerImg: { width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: theme.colors.white },
  personRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  personAvatar: { width: 44, height: 44, borderRadius: 22, marginRight: 12 },
  personInfo: { flex: 1 },
  personName: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  personUnit: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
});

export default GedeonMapScreen;
