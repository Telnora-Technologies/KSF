import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';
import { User, Incident } from '../../../types';
import { router } from 'expo-router';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import {
  useGetBroadcastsQuery,
  useGetIncidentsQuery,
  useGetUsersLocationsQuery, 
  useGetUserInfoQuery,
  useGetUsersQuery,
  useGetOperationsQuery
} from '../../../state/features/apiSlice';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { TourTarget } from '../../tutor/TourTarget';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionRow } from '../../shared/components/ActionRow';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { AttendanceCard } from '../../shared/components/AttendanceCard';
import { OnlineDot, useOnlineIds } from '../../shared/components/OnlineDot';

const GideonCommandScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);
  const onlineIds = useOnlineIds();

  // API Hooks
  const { data: broadcasts } = useGetBroadcastsQuery();
  const { data: incidents, isLoading: isLoadingIncidents } = useGetIncidentsQuery();
  const { data: users, isLoading: isLoadingUsers } = useGetUsersLocationsQuery();
  const { data: userInfo } = useGetUserInfoQuery();
  const { data: allUsers, isLoading: isLoadingAllUsers } = useGetUsersQuery();
  const { data: operations } = useGetOperationsQuery();

  // "See All Members" used to open /team, an empty placeholder for a Gideon.
  // It now opens the read-only roster of the active operation they command,
  // or the full tracking list when no such operation can be found.
  const myOperation = useMemo(
    () => (operations ?? []).find(op => op.gideon_id === Number(user?.id) && op.status === 'Active'),
    [operations, user?.id]
  );
  const openAllMembers = () => {
    if (myOperation) {
      router.push({ pathname: '/(app)/operationRoster' as any, params: { opId: myOperation.id, opTitle: myOperation.title } });
    } else {
      router.push('/(app)/tracking');
    }
  };

  const broadcastCount = broadcasts?.length || 0;

  const activeIncidents = incidents
      ?.filter((incident: Incident) => incident.status === 'Open')
      .map((incident: Incident) => ({
          title: incident.type,
          details: `By: ${incident.creator?.firstname || 'System'} • ${incident.description}`,
          severity: incident.severity === 'critical' ? 'error' as const : incident.severity === 'moderate' ? 'warning' as const : 'success' as const,
          tag: incident.severity.toUpperCase(),
      })) || [];

  // Reports this Gideon wrote themselves, any status, grouped by operation.
  const myReportGroups = useMemo(() => {
    const mine = (incidents ?? []).filter((inc: Incident) => inc.creator_id === Number(user?.id));
    const groups = new Map<string, Incident[]>();
    mine.forEach((inc) => {
      const key = inc.operation?.name || 'No operation';
      groups.set(key, [...(groups.get(key) ?? []), inc]);
    });
    return Array.from(groups.entries()).map(([operation, reports]) => ({
      operation,
      reports: [...reports].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()),
    }));
  }, [incidents, user?.id]);

  const teamMembers = useMemo(() => {
    if (!users || users.length === 0) return [];
    return users.map((user: User) => {
      const fullUserInfo = allUsers?.find(u => u.id === user.id);
      return {
        id: user.id,
        name: user.name,
        role: fullUserInfo?.role || user.role || 'Personnel',
        avatar: user.avatar,
      };
    });
  }, [users, allUsers]);

  const teamLocations = useMemo(() => {
    if (!users) return [];
    return users
      .filter(user => user.current_location)
      .map((user, index) => ({
        id: `${index}`,
        lat: user.current_location!.latitude,
        lon: user.current_location!.longitude,
        name: user.name,
      }));
  }, [users]);

  const initialRegion = useMemo(() => {
    const userLocation = userInfo?.current_location;
    return {
      latitude: userLocation?.latitude || 9.0596301,
      longitude: userLocation?.longitude || 7.4855197,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    };
  }, [userInfo]);

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader 
        title="Gideon Command" 
        subtitle="Operational Center" 
        icon="diamond"
        notificationCount={broadcastCount}
        userAvatar={user?.avatar}
      />

      <View style={styles.statsContainer}>
        <StatCard count={teamMembers.length} label="Personnel" color={theme.colors.info} />
        <StatCard count={activeIncidents.length} label="Incidents" color={theme.colors.error} />
      </View>

      <AttendanceCard />

      <DashboardSection title="Quick Actions">
        <ActionRow
          tourId="gideon.report_row"
          icon="document-attach"
          iconColor={theme.colors.info}
          title="Send Operation Report"
          subtitle="Compile incidents + summary, send to Admin"
          href="/(app)/sendOperationReport"
        />
        <ActionRow
          icon="star"
          // Decorative accent only (VIP star) - the theme has no purple token,
          // and this hue has no semantic meaning elsewhere in the app, so it's
          // left as a literal rather than force-mapped to an unrelated token.
          iconColor="#8B5CF6"
          title="VIP Directory"
          subtitle="View VIPs, presence, and visit history (read-only)"
          href="/(app)/badgePass"
        />
        <ActionRow
          icon="calendar"
          iconColor={theme.colors.success}
          title="Shift Schedule"
          subtitle="View who's on duty (read-only)"
          href="/(app)/shiftScheduler"
        />
        <ActionRow
          icon="map"
          // Decorative accent only - see VIP Directory comment above; same
          // purple with no semantic token in this theme.
          iconColor="#8B5CF6"
          title="Central Map"
          subtitle="Live operations map"
          href="/(app)/centralMap"
        />
        <ActionRow
          tourId="gideon.incidents_row"
          icon="document-text"
          iconColor={theme.colors.error}
          title="Reports"
          subtitle="Incident management"
          href="/(app)/reports"
        />
        <ActionRow
          tourId="gideon.escalations_row"
          icon="git-branch"
          iconColor={theme.colors.warning}
          title="Escalations"
          subtitle="Escalate to Admin or reassign to a unit"
          href="/(app)/gideonEscalation"
        />
        <ActionRow
          icon="notifications"
          iconColor={theme.colors.warning}
          title="Alerts"
          subtitle="System alerts & notices"
          href="/(app)/alerts"
        />
      </DashboardSection>

      <DashboardSection title="Live Operations Map">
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
          <View style={styles.mapFooter}>
            <View style={styles.liveIndicator}>
                <View style={styles.liveDot} />
                <Text style={styles.liveText}>LIVE SYNC ACTIVE</Text>
            </View>
            <TouchableOpacity
              onPress={() => router.push('/(app)/tracking')}
              accessibilityLabel="View full map"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
                <Text style={styles.mapLink}>FULL MAP</Text>
            </TouchableOpacity>
          </View>
        </View>
      </DashboardSection>

      <DashboardSection title="Active Incidents" actionText="Full History" onActionPress={() => router.push('/(app)/incidentHistory')}>
        {isLoadingIncidents ? <ActivityIndicator color={theme.colors.primary} /> :
         activeIncidents.length > 0 ?
         activeIncidents.map((inc, index) => (
           <TouchableOpacity
             key={index}
             style={styles.incidentCard}
             onPress={() => router.push('/(app)/incidentHistory')}
             accessibilityLabel={`View details for incident: ${inc.title}`}
             accessibilityRole="button"
           >
             <View style={styles.incidentContent}>
                <Text style={styles.incidentTitle}>{inc.title}</Text>
                <Text style={styles.incidentDetails}>{inc.details}</Text>
             </View>
             <StatusBadge label={inc.tag} type={inc.severity} />
           </TouchableOpacity>
         )) :
         <Text style={styles.emptyText}>No active incidents.</Text>
        }
      </DashboardSection>

      <DashboardSection title="My Reports" actionText="Full History" onActionPress={() => router.push('/(app)/incidentHistory')}>
        {isLoadingIncidents ? <ActivityIndicator color={theme.colors.primary} /> :
         myReportGroups.length > 0 ?
         myReportGroups.map((group) => (
           <View key={group.operation}>
             <Text style={styles.memberRole}>{group.operation} · {group.reports.length} {group.reports.length === 1 ? 'report' : 'reports'}</Text>
             {group.reports.slice(0, 5).map((inc) => (
               <TouchableOpacity
                 key={inc.id}
                 style={styles.incidentCard}
                 onPress={() => router.push('/(app)/incidentHistory')}
                 accessibilityLabel={`View your report: ${inc.type}`}
                 accessibilityRole="button"
               >
                 <View style={styles.incidentContent}>
                   <Text style={styles.incidentTitle}>{inc.type}</Text>
                   <Text style={styles.incidentDetails} numberOfLines={2}>{new Date(inc.created_at).toLocaleString()} • {inc.description}</Text>
                 </View>
                 <StatusBadge label={inc.status} type={inc.status === 'Closed' || inc.status === 'Resolved' ? 'success' : inc.status === 'Open' ? 'error' : 'warning'} />
               </TouchableOpacity>
             ))}
           </View>
         )) :
         <Text style={styles.emptyText}>You haven&apos;t sent any reports yet.</Text>
        }
      </DashboardSection>

      <TourTarget id="gideon.team_list">
      <DashboardSection title="Team Coordination">
        {(isLoadingUsers || isLoadingAllUsers) ? <ActivityIndicator color={theme.colors.primary} /> :
         teamMembers.slice(0, 5).map((member, index) => (
           <View key={index} style={styles.memberRow}>
             <Image source={{ uri: member.avatar }} style={styles.memberAvatar} />
             <View style={styles.memberInfo}>
               <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                 <Text style={styles.memberName}>{member.name}</Text>
                 <OnlineDot online={onlineIds.has(Number(member.id))} size={8} userId={Number(member.id)} />
               </View>
               <Text style={styles.memberRole}>{member.role}</Text>
             </View>
             <TouchableOpacity
               style={styles.contactButton}
               onPress={() => router.push({ pathname: '/(app)/chat', params: { startUserId: member.id } })}
               accessibilityLabel={`Message ${member.name}`}
               accessibilityRole="button"
               hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
             >
                <Ionicons name="chatbubble-ellipses-outline" size={20} color={theme.colors.primary} />
             </TouchableOpacity>
           </View>
         ))
        }
        {teamMembers.length > 5 && (
            <TourTarget id="gideon.see_all_button">
            <TouchableOpacity
              style={styles.seeAllButton}
              onPress={openAllMembers}
              accessibilityLabel={`See all ${teamMembers.length} members`}
              accessibilityRole="button"
            >
                <Text style={styles.seeAllText}>See All {teamMembers.length} Members</Text>
            </TouchableOpacity>
            </TourTarget>
        )}
      </DashboardSection>
      </TourTarget>

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsContainer: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    marginTop: -24,
    gap: 12,
    marginBottom: 24,
  },
  mapCard: { 
    height: 220, 
    borderRadius: theme.borderRadius.m, 
    overflow: 'hidden', 
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  map: { ...StyleSheet.absoluteFillObject },
  mapFooter: { 
    position: 'absolute', 
    bottom: 0, 
    left: 0, 
    right: 0, 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center',
    padding: 12, 
    backgroundColor: theme.isDark ? 'rgba(28, 31, 36, 0.9)' : 'rgba(255,255,255,0.9)' 
  },
  liveIndicator: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.success },
  liveText: { fontSize: 10, color: theme.colors.text, fontWeight: '800' },
  mapLink: { fontSize: 12, color: theme.colors.primary, fontWeight: '700' },
  
  incidentCard: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.borderRadius.m,
    padding: 16,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  incidentContent: { flex: 1, marginRight: 12 },
  incidentTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  incidentDetails: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4 },
  
  unitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  unitInfo: { flex: 1, marginRight: 12 },
  unitName: { fontSize: 15, fontWeight: '600', color: theme.colors.text },
  unitDetails: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  memberAvatar: { width: 44, height: 44, borderRadius: 22, marginRight: 12 },
  memberInfo: { flex: 1 },
  memberName: { fontSize: 15, fontWeight: '600', color: theme.colors.text },
  memberRole: { fontSize: 12, color: theme.colors.textSecondary },
  contactButton: { padding: 8 },
  
  seeAllButton: { paddingVertical: 12, alignItems: 'center' },
  seeAllText: { color: theme.colors.primary, fontWeight: '700', fontSize: 14 },
  
  emptyText: { textAlign: 'center', color: theme.colors.textSecondary, fontStyle: 'italic', paddingVertical: 16 },
});

export default GideonCommandScreen;
