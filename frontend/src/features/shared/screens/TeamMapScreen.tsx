import React, { useMemo } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import {
  useGetMyLeadershipDashboardQuery,
  useGetUsersLocationsQuery,
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';

// Shared Components
import { ScreenContainer } from '../components/ScreenContainer';
import { AppHeader } from '../components/AppHeader';

// The generic "see my team on a map" screen for any Team Lead, whatever
// their role - Admin and Gideon already have their own, richer map screens;
// this is the one crowd_control's own map already gave its leads
// (CrowdControlMapScreen), now available the same way to every other role
// that can hold a team lead title. The backend endpoint this reads from
// (admin/users/locations -> VisibleUserIds) already scopes a non-Admin,
// non-Gideon caller to themselves plus anyone they currently lead - the
// teamIds filter below is a belt-and-braces narrowing on top of that, not
// the only thing standing between this screen and seeing a stranger.
const TeamMapScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { data: groups = [], isLoading: isLoadingGroups } = useGetMyLeadershipDashboardQuery();
  const { data: usersLocations, isLoading: isLoadingLocations } = useGetUsersLocationsQuery();

  const teamIds = useMemo(
    () => new Set(groups.flatMap(g => g.members.map(m => m.user_id))),
    [groups]
  );

  const teamOnMap = useMemo(() => {
    if (!usersLocations) return [];
    return usersLocations
      .filter(u => teamIds.has(Number(u.id)) && u.current_location?.latitude)
      .map(u => ({
        id: u.id,
        name: u.name,
        lat: u.current_location!.latitude,
        lon: u.current_location!.longitude,
      }));
  }, [usersLocations, teamIds]);

  const isLoading = isLoadingGroups || isLoadingLocations;
  const noTeam = !isLoading && groups.length === 0;

  const initialRegion = {
    latitude: teamOnMap[0]?.lat || 9.0596301,
    longitude: teamOnMap[0]?.lon || 7.4855197,
    latitudeDelta: 0.05,
    longitudeDelta: 0.05,
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Team Map" subtitle="Where your team is right now" icon="map" showBackButton />

      {isLoading ? (
        <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 40 }} />
      ) : noTeam ? (
        <View style={styles.emptyState}>
          <Ionicons name="map-outline" size={32} color={theme.colors.textSecondary} />
          <Text style={styles.emptyText}>
            You aren&apos;t the team lead for any role on any operation right now.
          </Text>
        </View>
      ) : (
        <>
          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <Text style={styles.statValue}>{teamOnMap.length}</Text>
              <Text style={styles.statLabel}>On Map</Text>
            </View>
            <View style={styles.statItem}>
              <Text style={styles.statValue}>{teamIds.size}</Text>
              <Text style={styles.statLabel}>Team Size</Text>
            </View>
          </View>

          <View style={styles.mapContainer}>
            <MapView provider={PROVIDER_GOOGLE} style={styles.map} initialRegion={initialRegion}>
              {teamOnMap.map(member => (
                <Marker
                  key={member.id}
                  coordinate={{ latitude: member.lat, longitude: member.lon }}
                  title={member.name}
                  pinColor={theme.colors.info}
                />
              ))}
            </MapView>
          </View>

          {teamOnMap.length < teamIds.size && (
            <Text style={styles.noticeText}>
              {teamIds.size - teamOnMap.length} of your team {teamIds.size - teamOnMap.length === 1 ? 'member hasn\'t' : 'members haven\'t'} shared a location yet.
            </Text>
          )}
        </>
      )}
    </ScreenContainer>
  );
};

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    emptyState: { alignItems: 'center', marginTop: 60, paddingHorizontal: 32 },
    emptyText: { fontSize: 13, textAlign: 'center', color: theme.colors.textSecondary, marginTop: 8 },
    statsRow: { flexDirection: 'row', paddingHorizontal: 20, marginBottom: 16, gap: 12 },
    statItem: {
      flex: 1, backgroundColor: theme.colors.card, padding: 12, borderRadius: 12,
      alignItems: 'center', borderWidth: 1, borderColor: theme.colors.border,
    },
    statValue: { fontSize: 20, fontWeight: '800', color: theme.colors.text },
    statLabel: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
    mapContainer: { flex: 1, marginHorizontal: 20, borderRadius: 16, overflow: 'hidden' },
    map: { ...StyleSheet.absoluteFillObject },
    noticeText: {
      fontSize: 12, color: theme.colors.textSecondary, textAlign: 'center',
      paddingHorizontal: 20, paddingVertical: 12,
    },
  });

export default TeamMapScreen;
