import React, { useMemo } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import { Link } from 'expo-router';
import { 
  useGetBroadcastsQuery,
  useGetUsersByUnitQuery,
  useGetUsersLocationsQuery,
  useGetAssignedIncidentsQuery,
  useGetUserInfoQuery
} from '../../../state/features/apiSlice';


// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { ActionRow } from '../../shared/components/ActionRow';

const UnitHeadCommandScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);
  const { data: broadcastsData } = useGetBroadcastsQuery();
  const { data: unitUsers } = useGetUsersByUnitQuery(user?.unit?.id || 0);
  const { data: usersLocations } = useGetUsersLocationsQuery();
  const { data: userInfo } = useGetUserInfoQuery();
  const { data: assignedIncidents } = useGetAssignedIncidentsQuery(user?.id || '');
  
  const broadcastCount = Array.isArray(broadcastsData) ? broadcastsData.length : 0;

  const initialRegion = {
    latitude: userInfo?.current_location?.latitude || 9.0765,
    longitude: userInfo?.current_location?.longitude || 38.7578,
    latitudeDelta: 0.01,
    longitudeDelta: 0.01,
  };

  const teamLocations = (usersLocations || [])
    .filter(location => unitUsers?.some(user => user.id === location.id))
    .map(location => ({
      id: location.id,
      lat: location.current_location?.latitude || 9.0295,
      lon: location.current_location?.longitude || 38.7605,
      name: location.name
    }));

  const activeTeamCount = usersLocations?.filter(location => 
    unitUsers?.some(user => user.id === location.id) && location.current_location
  ).length || 0;
  
  const totalTeamCount = unitUsers?.length || 0;
  const activeAlertsCount = assignedIncidents?.filter(incident => 
    incident.status === 'Open' || incident.status === 'Pending'
  ).length || 0;

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader 
        title="Unit Head" 
        subtitle="Tactical Oversight" 
        icon="shield-checkmark"
        notificationCount={broadcastCount}
        userAvatar={user?.avatar}
      />

      <View style={styles.statsContainer}>
          <StatCard count={`${activeTeamCount}/${totalTeamCount}`} label="Active Team" color="#3B82F6" />
          <StatCard count={activeAlertsCount.toString()} label="Active Alerts" color="#EF4444" />
          <StatCard count={(unitUsers?.length || 0).toString()} label="Total Force" color="#10B981" />
      </View>

      <DashboardSection title="Quick Access" containerStyle={{ marginTop: 8 }}>
        <ActionGrid items={[
            { icon: "people", iconColor: "#3B82F6", title: "My Team", subtitle: "Personnel", href: "/(app)/team" },
            { icon: "calendar", iconColor: "#10B981", title: "Shifts", subtitle: "Schedules", href: "/(app)/shiftScheduler" },
            { icon: "document-text", iconColor: "#EF4444", title: "Reports", subtitle: "Incident Log", href: "/(app)/reports" },
            { icon: "chatbubbles", iconColor: "#8B5CF6", title: "Team Chat", subtitle: "Voice/Text", href: "/(app)/teamCommunication" },
        ]} />
      </DashboardSection>

      <DashboardSection title="Team Presence">
        <View style={styles.listCard}>
            {unitUsers?.slice(0, 4).map((teamMember) => {
                const location = usersLocations?.find(loc => loc.id === teamMember.id);
                const lastUpdate = location?.current_location?.updated_at ? new Date(location.current_location.updated_at) : null;
                const mins = lastUpdate ? (new Date().getTime() - lastUpdate.getTime()) / (1000 * 60) : Infinity;
                
                let statusColor = theme.colors.textSecondary;
                if (location?.current_location && mins <= 5) statusColor = theme.colors.success;
                else if (location?.current_location && mins <= 30) statusColor = theme.colors.warning;
                
                return (
                    <View key={teamMember.id} style={styles.teamListItem}>
                        <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
                        <Text style={styles.teamListText}>{teamMember.name}</Text>
                        <Text style={styles.teamListTime}>{mins < 60 ? `${Math.round(mins)}m` : 'Offline'}</Text>
                    </View>
                );
            })}
            <Link href="/(app)/team" asChild>
                <TouchableOpacity style={styles.viewMoreBtn}>
                    <Text style={styles.viewMoreText}>View All Team Members</Text>
                </TouchableOpacity>
            </Link>
        </View>
      </DashboardSection>

      <DashboardSection title="Team Locations">
        <View style={styles.mapCard}>
            <MapView
                provider={PROVIDER_GOOGLE}
                style={styles.map}
                initialRegion={initialRegion}
                mapType="hybrid"
            >
                {teamLocations.map(member => (
                    <Marker
                        key={member.id}
                        coordinate={{ latitude: member.lat, longitude: member.lon }}
                        title={member.name}
                    />
                ))}
            </MapView>
        </View>
      </DashboardSection>
      
      <DashboardSection title="Operational Performance">
        <ActionRow icon="analytics" iconColor="#F59E0B" title="Unit Performance" subtitle="Daily metrics & KPIs" href="/(app)/unitPerformance" />
        <ActionRow icon="school" iconColor="#10B981" title="Training & SOPs" subtitle="Standard Operating Procedures" href="/(app)/trainingCenter" />
      </DashboardSection>

      <DashboardSection title="Administrative">
        <ActionRow icon="document-text" iconColor="#3B82F6" title="Daily Summary" subtitle="Consolidated unit reports" href="/(app)/dailySummary" />
        <ActionRow icon="call" iconColor="#EF4444" title="Emergency Channels" subtitle="Direct command access" href="/(app)/emergencyPush" />
      </DashboardSection>

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsContainer: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 16 },
  listCard: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 8, borderWidth: 1, borderColor: theme.colors.border },
  teamListItem: { flexDirection: 'row', alignItems: 'center', padding: 12, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  statusDot: { width: 8, height: 8, borderRadius: 4, marginRight: 12 },
  teamListText: { flex: 1, fontSize: 14, fontWeight: '600', color: theme.colors.text },
  teamListTime: { color: theme.colors.textSecondary, fontSize: 12 },
  viewMoreBtn: { paddingVertical: 12, alignItems: 'center' },
  viewMoreText: { color: theme.colors.primary, fontWeight: '700', fontSize: 14 },
  mapCard: { height: 200, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.border },
  map: { ...StyleSheet.absoluteFillObject },
});

export default UnitHeadCommandScreen;
