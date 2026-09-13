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
    useGetZonesQuery,
    useGetIncidentsQuery,
    useGetUsersLocationsQuery,
    useGetUsersByUnitQuery,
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
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'incidents' | 'zones' | 'team'>('all');
  
  const { data: zonesData, isLoading: isLoadingZones, refetch: refetchZones } = useGetZonesQuery();
  const { data: incidentsData, isLoading: isLoadingIncidents, refetch: refetchIncidents } = useGetIncidentsQuery();
  const { data: unitUsers } = useGetUsersByUnitQuery(user?.unit?.id || 0);
  const { data: usersLocations } = useGetUsersLocationsQuery();

  // Crowd Control's own active incidents only (not closed)
  const activeIncidents = useMemo(() => {
    if (!incidentsData) return [];
    return incidentsData.filter(inc => inc.status !== 'Closed' && inc.report_type === 'crowd_control');
  }, [incidentsData]);

  // Map zones with colors (zones don't have coordinates, use default spread pattern)
  const mapZones = useMemo(() => {
    if (!zonesData) return [];
    const colors = ['#8B5CF6', '#3B82F6', '#10B981', '#F97316', '#EF4444'];
    const baseLatitude = user?.current_location?.latitude || -8.9394354;
    const baseLongitude = user?.current_location?.longitude || 33.424936;
    return zonesData.map((zone, index) => ({
      id: zone.id,
      lat: baseLatitude + (index * 0.002),
      lon: baseLongitude + (index * 0.002),
      title: zone.name,
      color: colors[index % colors.length],
    }));
  }, [zonesData, user?.current_location]);

  // Team members with locations
  const teamOnMap = useMemo(() => {
    if (!unitUsers || !usersLocations) return [];
    return unitUsers
      .map(u => {
        const loc = usersLocations.find(l => l.id === u.id);
        if (!loc?.current_location?.latitude) return null;
        return {
          id: u.id,
          name: u.name,
          lat: loc.current_location.latitude,
          lon: loc.current_location.longitude,
          avatar: u.avatar,
        };
      })
      .filter(Boolean);
  }, [unitUsers, usersLocations]);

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
      case 'critical': return '#EF4444';
      case 'moderate': return '#F59E0B';
      default: return '#10B981';
    }
  };

  const handleRefresh = () => {
    refetchZones();
    refetchIncidents();
  };

  const filters = [
    { key: 'all', label: 'All', icon: 'layers' },
    { key: 'incidents', label: 'Incidents', icon: 'warning' },
    { key: 'zones', label: 'Zones', icon: 'location' },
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

      {/* Filter Chips */}
      <View style={styles.filterContainer}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
          {filters.map(f => (
            <TouchableOpacity
              key={f.key}
              style={[styles.filterChip, selectedFilter === f.key && styles.filterChipActive]}
              onPress={() => setSelectedFilter(f.key)}
            >
              <Ionicons name={f.icon as any} size={16} color={selectedFilter === f.key ? '#FFF' : theme.colors.text} />
              <Text style={[styles.filterText, selectedFilter === f.key && styles.filterTextActive]}>{f.label}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity style={styles.refreshBtn} onPress={handleRefresh}>
            <Ionicons name="refresh" size={20} color={theme.colors.primary} />
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* Stats Row */}
      <View style={styles.statsRow}>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{activeIncidents.length}</Text>
          <Text style={styles.statLabel}>Active</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{mapZones.length}</Text>
          <Text style={styles.statLabel}>Zones</Text>
        </View>
        <View style={styles.statItem}>
          <Text style={styles.statValue}>{teamOnMap.length}</Text>
          <Text style={styles.statLabel}>On Map</Text>
        </View>
      </View>

      {/* Map */}
      <View style={styles.mapContainer}>
        {(isLoadingZones || isLoadingIncidents) ? (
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
            {/* Zone Markers */}
            {(selectedFilter === 'all' || selectedFilter === 'zones') && mapZones.map(zone => (
              <Marker
                key={`zone-${zone.id}`}
                coordinate={{ latitude: zone.lat, longitude: zone.lon }}
                title={zone.title}
                pinColor={zone.color}
              />
            ))}

            {/* Incident Markers */}
            {(selectedFilter === 'all' || selectedFilter === 'incidents') && incidentMarkers.map(inc => (
              <Marker
                key={`incident-${inc.id}`}
                coordinate={{ latitude: inc.lat, longitude: inc.lon }}
                title={inc.title}
                description={`${inc.severity?.toUpperCase()} - ${inc.status}`}
                pinColor={getSeverityColor(inc.severity)}
              />
            ))}

            {/* Team Markers */}
            {(selectedFilter === 'all' || selectedFilter === 'team') && teamOnMap.map(member => (
              <Marker
                key={`team-${member!.id}`}
                coordinate={{ latitude: member!.lat, longitude: member!.lon }}
                title={member!.name}
                pinColor="#3B82F6"
              />
            ))}
          </MapView>
        )}
      </View>

      {/* Legend */}
      <DashboardSection title="Map Legend">
        <View style={styles.legendContainer}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#EF4444' }]} />
            <Text style={styles.legendText}>Critical Incident</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#F59E0B' }]} />
            <Text style={styles.legendText}>Moderate Incident</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#10B981' }]} />
            <Text style={styles.legendText}>Minor Incident</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#3B82F6' }]} />
            <Text style={styles.legendText}>Team Member</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: '#8B5CF6' }]} />
            <Text style={styles.legendText}>Zone Marker</Text>
          </View>
        </View>
      </DashboardSection>

      {/* Active Incidents List */}
      {activeIncidents.length > 0 && (
        <DashboardSection title="Active Incidents">
          {activeIncidents.slice(0, 3).map(inc => (
            <TouchableOpacity key={inc.id} style={styles.incidentCard} onPress={() => router.push(`/(app)/incidentHistory`)}>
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
  filterTextActive: { color: '#FFFFFF' },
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
