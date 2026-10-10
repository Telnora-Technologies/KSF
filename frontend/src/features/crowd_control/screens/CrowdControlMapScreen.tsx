import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { router } from 'expo-router';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import {
    useGetIncidentsQuery,
    useGetUsersLocationsQuery,
    useGetMyLeadershipDashboardQuery,
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatusBadge } from '../../shared/components/StatusBadge';

const CrowdControlMapScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'incidents' | 'team'>('all');

  const { data: incidentsData, isLoading: isLoadingIncidents, refetch: refetchIncidents } = useGetIncidentsQuery();
  const { data: leadershipGroups } = useGetMyLeadershipDashboardQuery();
  const { data: usersLocations } = useGetUsersLocationsQuery();
  // Only a team lead sees the team and the operation's reports on this map. An ordinary member
  // sees only their own position: no other people, no incident pins, no report counts.
  const isTeamLead = (leadershipGroups || []).length > 0;

  // Crowd Control's own active incidents only (not closed)
  const activeIncidents = useMemo(() => {
    if (!incidentsData) return [];
    return incidentsData.filter(inc => inc.status !== 'Closed' && inc.report_type === 'crowd_control');
  }, [incidentsData]);

  // Team members (whichever operation+role group this person currently
  // leads, if any) with locations.
  const teamOnMap = useMemo(() => {
    if (!leadershipGroups || !usersLocations) return [];
    const teamIds = new Set(leadershipGroups.flatMap(g => g.members.map(m => m.user_id)));
    return usersLocations
      .filter(u => teamIds.has(Number(u.id)))
      .map(u => {
        if (!u.current_location?.latitude) return null;
        return {
          id: u.id,
          name: u.name,
          lat: u.current_location.latitude,
          lon: u.current_location.longitude,
          avatar: u.avatar,
        };
      })
      .filter(Boolean);
  }, [leadershipGroups, usersLocations]);

  // Incident markers
  const incidentMarkers = useMemo(() => {
    return activeIncidents
      .filter(inc => inc.incident_location?.latitude && inc.incident_location?.longitude)
      .map(inc => ({
        id: inc.id,
        lat: inc.incident_location.latitude,
        lon: inc.incident_location.longitude,
        title: inc.type || 'Incident',
        severity: inc.severity,
        status: inc.status,
      }));
  }, [activeIncidents]);

  const initialRegion = {
    latitude: user?.current_location?.latitude || 9.0596301,
    longitude: user?.current_location?.longitude || 7.4855197,
    latitudeDelta: 0.01,
    longitudeDelta: 0.01,
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'critical': return theme.colors.error;
      case 'moderate': return theme.colors.warning;
      default: return theme.colors.success;
    }
  };

  const handleRefresh = () => {
    refetchIncidents();
  };

  const filters = [
    { key: 'all', label: 'All', icon: 'layers' },
    { key: 'incidents', label: 'Incidents', icon: 'warning' },
    { key: 'team', label: 'Team', icon: 'people' },
  ] as const;

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader 
        title="Field Map" 
        subtitle="Crowd Control View" 
        icon="map" 
        showBackButton 
        userAvatar={user?.avatar}
      />

      {/* Filter Chips (team leads only) */}
      {isTeamLead && (
      <View style={styles.filterContainer}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
          {filters.map(f => (
            <TouchableOpacity
              key={f.key}
              style={[styles.filterChip, selectedFilter === f.key && styles.filterChipActive]}
              onPress={() => setSelectedFilter(f.key)}
              accessibilityLabel={`Filter: ${f.label}${selectedFilter === f.key ? ', selected' : ''}`}
              accessibilityRole="button"
            >
              <Ionicons name={f.icon as any} size={16} color={selectedFilter === f.key ? theme.colors.white : theme.colors.text} />
              <Text style={[styles.filterText, selectedFilter === f.key && styles.filterTextActive]}>{f.label}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            style={styles.refreshBtn}
            onPress={handleRefresh}
            accessibilityLabel="Refresh map data"
            accessibilityRole="button"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="refresh" size={20} color={theme.colors.primary} />
          </TouchableOpacity>
        </ScrollView>
      </View>
      )}

      {/* Stats Row (team leads only) */}
      {isTeamLead ? (
      <View style={styles.statsRow}>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{activeIncidents.length}</Text>
          <Text style={styles.statLabel}>Active</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{teamOnMap.length}</Text>
          <Text style={styles.statLabel}>On Map</Text>
        </View>
      </View>
      ) : (
        <View style={styles.statsRow}>
          <Text style={styles.legendText}>You can see your own position here. Your team lead sees the team.</Text>
        </View>
      )}

      {/* Map */}
      <View style={styles.mapContainer}>
        {isLoadingIncidents ? (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
            <Text style={styles.loadingText}>Loading map data...</Text>
          </View>
        ) : (
          <MapView
            provider={PROVIDER_GOOGLE}
            style={styles.map}
            initialRegion={initialRegion}
            mapType="hybrid"
          >
            {/* Incident Markers */}
            {isTeamLead && (selectedFilter === 'all' || selectedFilter === 'incidents') && incidentMarkers.map(inc => (
              <Marker
                key={`incident-${inc.id}`}
                coordinate={{ latitude: inc.lat, longitude: inc.lon }}
                title={inc.title}
                description={`${inc.severity?.toUpperCase()} - ${inc.status}`}
                pinColor={getSeverityColor(inc.severity)}
              />
            ))}

            {/* Team Markers */}
            {!isTeamLead && user?.current_location?.latitude && user?.current_location?.longitude ? (
              <Marker
                key="me"
                coordinate={{ latitude: user.current_location.latitude, longitude: user.current_location.longitude }}
                title="You"
                pinColor={theme.colors.info}
              />
            ) : null}
            {isTeamLead && (selectedFilter === 'all' || selectedFilter === 'team') && teamOnMap.map(member => (
              <Marker
                key={`team-${member!.id}`}
                coordinate={{ latitude: member!.lat, longitude: member!.lon }}
                title={member!.name}
                pinColor={theme.colors.info}
              />
            ))}
          </MapView>
        )}
      </View>

      {/* Legend (team leads only) */}
      {isTeamLead && (
      <DashboardSection title="Map Legend">
        <View style={styles.legendContainer}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: theme.colors.error }]} />
            <Text style={styles.legendText}>Critical Incident</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: theme.colors.warning }]} />
            <Text style={styles.legendText}>Moderate Incident</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: theme.colors.success }]} />
            <Text style={styles.legendText}>Minor Incident</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: theme.colors.info }]} />
            <Text style={styles.legendText}>Team Member</Text>
          </View>
        </View>
      </DashboardSection>
      )}

      {/* Active Incidents List (team leads only) */}
      {isTeamLead && activeIncidents.length > 0 && (
        <DashboardSection title="Active Incidents">
          {activeIncidents.slice(0, 3).map(inc => (
            <TouchableOpacity
              key={inc.id}
              style={styles.incidentCard}
              onPress={() => router.push(`/(app)/incidentHistory`)}
              accessibilityLabel={`${inc.type || 'Incident'} at ${inc.incident_location?.address || 'unknown location'}, ${inc.status}`}
              accessibilityRole="button"
            >
              <View style={[styles.incidentSeverity, { backgroundColor: getSeverityColor(inc.severity) }]} />
              <View style={styles.incidentInfo}>
                <Text style={styles.incidentType}>{inc.type}</Text>
                <Text style={styles.incidentLocation}>{inc.incident_location?.address || 'Unknown location'}</Text>
              </View>
              <StatusBadge label={inc.status} type={inc.severity === 'critical' ? 'error' : 'warning'} />
            </TouchableOpacity>
          ))}
        </DashboardSection>
      )}

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  filterContainer: { paddingHorizontal: 20, marginTop: -20, marginBottom: 16 },
  filterScroll: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  filterChipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  filterText: { fontSize: 13, fontWeight: '600', color: theme.colors.text },
  filterTextActive: { color: theme.colors.white },
  refreshBtn: { padding: 8, marginLeft: 8 },

  statsRow: { flexDirection: 'row', paddingHorizontal: 20, marginBottom: 16, gap: 12 },
  statItem: { flex: 1, backgroundColor: theme.colors.card, padding: 12, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: theme.colors.border },
  statValue: { fontSize: 20, fontWeight: '800', color: theme.colors.text },
  statLabel: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },

  mapContainer: { height: 280, marginHorizontal: 20, borderRadius: 16, overflow: 'hidden', marginBottom: 16 },
  map: { ...StyleSheet.absoluteFillObject },
  loadingOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.colors.card },
  loadingText: { marginTop: 12, color: theme.colors.textSecondary },

  legendContainer: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6, width: '45%' },
  legendDot: { width: 12, height: 12, borderRadius: 6 },
  legendText: { fontSize: 12, color: theme.colors.textSecondary },

  incidentCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 12, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: theme.colors.border },
  incidentSeverity: { width: 4, height: 40, borderRadius: 2, marginRight: 12 },
  incidentInfo: { flex: 1 },
  incidentType: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  incidentLocation: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
});

export default CrowdControlMapScreen;
