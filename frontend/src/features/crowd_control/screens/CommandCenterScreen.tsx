import React from 'react';
import { View, Text, StyleSheet, Image, ActivityIndicator, TouchableOpacity, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { router } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';
import { 
    useGetMyTeammatesQuery,
    useGetIncidentsQuery,
} from '../../../state/features/apiSlice';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { ShiftCheckInCard } from '../../shared/components/ShiftCheckInCard';
import { AttendanceCard } from '../../shared/components/AttendanceCard';
import { RoleEscalationQueueSection } from '../../shared/components/RoleEscalationQueueSection';
import { TourTarget } from '../../tutor/TourTarget';
import { FALLBACK_AVATAR_URL } from '../../../utils/userAvatar';
import { useOnlineIds } from '../../shared/components/OnlineDot';

const CommandCenterScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);
  
  // The person's own team(s) from the server's teammate list. This used to ask for the
  // whole user list (which Crowd Control is not allowed to read) and guess "On Scene"
  // from how recently a phone pinged, so the list was empty or wrong.
  const { data: teamGroups = [], isLoading: isLoadingUsers } = useGetMyTeammatesQuery(undefined, {
    pollingInterval: 60000,
    skipPollingIfUnfocused: true,
  });
  const { data: incidentsData, isLoading: isLoadingIncidents } = useGetIncidentsQuery();
  const onlineIds = useOnlineIds();

  const teamMembers = React.useMemo(() => {
    const seen = new Set<number>();
    const list: { id: number; name: string; role: string; avatar: string; status: 'success' | 'neutral'; label: string; isLead: boolean }[] = [];
    for (const group of teamGroups) {
      for (const member of group.members) {
        if (seen.has(member.user_id)) continue;
        seen.add(member.user_id);
        const isOnline = onlineIds.has(member.user_id);
        list.push({
          id: member.user_id,
          name: member.name || `User #${member.user_id}`,
          role: member.is_lead ? 'TEAM LEAD' : group.role.replace(/_/g, ' ').toUpperCase(),
          avatar: FALLBACK_AVATAR_URL,
          status: isOnline ? 'success' : 'neutral',
          label: isOnline ? 'Online' : 'Offline',
          isLead: member.is_lead,
        });
      }
    }
    // Leads first, then online people, then by name.
    return list.sort((a, b) => Number(b.isLead) - Number(a.isLead) || Number(b.label === 'Online') - Number(a.label === 'Online') || a.name.localeCompare(b.name));
  }, [teamGroups, onlineIds]);

  const teamStats = React.useMemo(() => {
    const online = teamMembers.filter((m) => m.label === 'Online').length;
    return { online, total: teamMembers.length };
  }, [teamMembers]);
  const crowdControlIncidents = React.useMemo(() => {
    if (!incidentsData) return [];
    return incidentsData.filter(inc => inc.report_type === 'crowd_control');
  }, [incidentsData]);

  const actionLogs = React.useMemo(() => {
    return crowdControlIncidents.slice(0, 5).map(incident => ({
        time: new Date(incident.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        title: incident.status === 'Closed' ? 'Incident Resolved' : 'Incident Logged',
        subtitle: incident.description || incident.type || 'Field report',
    }));
  }, [crowdControlIncidents]);

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader 
        title="Unit Command" 
        subtitle="Crowd Control Operations" 
        icon="people"
        userAvatar={user?.avatar}
      />

      <TourTarget id="cc.stats">
      <View style={styles.statsContainer}>
        <StatCard count={teamStats.online} label="Online" color={theme.colors.success} />
        <StatCard count={teamStats.total} label="Team" color={theme.colors.error} />
        <StatCard count={crowdControlIncidents.length} label="Reports" color={theme.colors.info} />
      </View>
      </TourTarget>

      <AttendanceCard />

      <ShiftCheckInCard />

      <DashboardSection title="Quick Actions">
        <ActionGrid items={[
          { icon: "document-text", iconColor: theme.colors.info, title: "Reports", subtitle: "Incident filing", href: "/(app)/reports" },
          // '#8B5CF6' (purple) has no matching theme token — decorative icon color, left as a literal
          { icon: "list", iconColor: "#8B5CF6", title: "Incident Log", subtitle: "Manage & resolve", href: "/(app)/logging", tourId: "cc.log_tile" },
          { icon: "map", iconColor: theme.colors.warning, title: "Live Map", subtitle: "Unit locations", href: "/(app)/map", tourId: "cc.map_tile" },
          { icon: "notifications", iconColor: theme.colors.error, title: "Alerts", subtitle: "Unit wide", href: "/(app)/alerts", tourId: "cc.alerts_tile" },
          { icon: "star", iconColor: theme.colors.warning, title: "My Team", subtitle: "Lead duties", href: "/(app)/myLeadership", tourId: "team.my_team" },
          { icon: "warning", iconColor: theme.colors.error, title: "Emergency Push", subtitle: "Instant emergency alert", href: "/(app)/emergencyPush" },
          { icon: "chatbubbles", iconColor: theme.colors.success, title: "Broadcast", subtitle: "Force alert", href: "/(app)/broadcast", tourId: "cc.force_alert_tile" },
        ]} />
      </DashboardSection>

      <DashboardSection title="Radio Transmission">
        <View style={styles.micCard}>
            <TouchableOpacity
                style={styles.micButton}
                onPress={() => Alert.alert('Not Available Yet', 'Radio/voice transmission is not built yet.')}
                accessibilityLabel="Hold to talk, unit channel"
                accessibilityRole="button"
            >
                <Ionicons name="mic" size={40} color={theme.colors.white}/>
            </TouchableOpacity>
            <Text style={styles.micText}>Hold to Talk - Unit Channel</Text>
        </View>
      </DashboardSection>

      <RoleEscalationQueueSection role="crowd_control" />

      <TourTarget id="cc.personnel">
      <DashboardSection title="Personnel Status">
        {isLoadingUsers ? (
            <ActivityIndicator size="large" color={theme.colors.primary} />
        ) : (
            teamMembers.slice(0, 5).map((m) => (
                <View key={m.id} style={styles.memberRow}>
                    <Image source={{ uri: m.avatar }} style={styles.avatar} />
                    <View style={styles.memberInfo}>
                        <Text style={styles.memberName}>{m.name}</Text>
                        <Text style={styles.memberRole}>{m.role}</Text>
                    </View>
                    <StatusBadge label={m.label} type={m.status} />
                </View>
            ))
        )}
        <TourTarget id="cc.see_all_button">
        <TouchableOpacity
            style={styles.seeAllButton}
            onPress={() => router.push('/(app)/team')}
            accessibilityLabel="See all personnel"
            accessibilityRole="button"
        >
            <Text style={styles.seeAllText}>See All Personnel</Text>
        </TouchableOpacity>
        </TourTarget>
      </DashboardSection>
      </TourTarget>

      <DashboardSection title="Recent Activity Log">
        {isLoadingIncidents ? (
            <ActivityIndicator size="small" color={theme.colors.primary} />
        ) : actionLogs.length > 0 ? (
            actionLogs.map((log, i) => (
                <View key={i} style={styles.logItem}>
                    <View style={styles.logTimeline}>
                        <View style={styles.logDot} />
                        {i < actionLogs.length - 1 && <View style={styles.logLine} />}
                    </View>
                    <View style={styles.logDetails}>
                        <Text style={styles.logTime}>{log.time}</Text>
                        <Text style={styles.logTitle}>{log.title}</Text>
                        <Text style={styles.logSubtitle} numberOfLines={2}>{log.subtitle}</Text>
                    </View>
                </View>
            ))
        ) : (
            <Text style={styles.emptyText}>No recent activity</Text>
        )}
      </DashboardSection>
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
  micCard: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.borderRadius.m,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  micButton: { 
    width: 80, 
    height: 80, 
    borderRadius: 40, 
    backgroundColor: theme.colors.error, 
    justifyContent: 'center', 
    alignItems: 'center',
    shadowColor: theme.colors.error,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 8,
  },
  micText: { marginTop: 16, fontWeight: '700', color: theme.colors.text },
  
  memberRow: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  avatar: { width: 44, height: 44, borderRadius: 22, marginRight: 12 },
  memberInfo: { flex: 1 },
  memberName: { fontSize: 15, fontWeight: '600', color: theme.colors.text },
  memberRole: { fontSize: 12, color: theme.colors.textSecondary },
  
  logItem: { flexDirection: 'row' },
  logTimeline: { alignItems: 'center', marginRight: 12 },
  logDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: theme.colors.primary },
  logLine: { flex: 1, width: 2, backgroundColor: theme.colors.border },
  logDetails: { flex: 1, paddingBottom: 16 },
  logTime: { fontWeight: '700', color: theme.colors.text, fontSize: 12 },
  logTitle: { fontWeight: '600', color: theme.colors.text, marginTop: 2 },
  logSubtitle: { color: theme.colors.textSecondary, fontSize: 13, marginTop: 2 },
  
  seeAllButton: { paddingVertical: 12, alignItems: 'center' },
  seeAllText: { color: theme.colors.primary, fontWeight: '700', fontSize: 14 },
  emptyText: { textAlign: 'center', color: theme.colors.textSecondary, padding: 16 },
});

export default CommandCenterScreen;
