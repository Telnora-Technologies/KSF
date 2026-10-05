import React from 'react';
import { View, Text, StyleSheet, Image, ActivityIndicator, TouchableOpacity, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { router } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';
import { 
    useGetUsersQuery, 
    useGetUsersLocationsQuery, 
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
import { FALLBACK_AVATAR_URL } from '../../../utils/userAvatar';

const CommandCenterScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);
  
  const { data: usersData, isLoading: isLoadingUsers } = useGetUsersQuery();
  const { data: usersLocations } = useGetUsersLocationsQuery();
  const { data: incidentsData, isLoading: isLoadingIncidents } = useGetIncidentsQuery();
  
  const teamMembers = React.useMemo(() => {
    if (!usersData) return [];
    return usersData.slice(0, 10).map((apiUser) => {
      const locationUser = usersLocations?.find(u => u.id === apiUser.id);
      let status: 'success' | 'warning' | 'error' = 'success';
      let label = 'Available';
      
      if (locationUser?.current_location) {
        const lastUpdate = new Date(locationUser.current_location.updated_at || '');
        const now = new Date();
        const diffMinutes = (now.getTime() - lastUpdate.getTime()) / (1000 * 60);
        if (diffMinutes < 10) { status = 'error'; label = 'On Scene'; }
        else if (diffMinutes < 30) { status = 'warning'; label = 'En Route'; }
      }
      return {
        id: apiUser.id,
        name: apiUser.name,
        role: apiUser.role?.replace(/_/g, ' ').toUpperCase() || 'Member',
        avatar: apiUser.avatar || FALLBACK_AVATAR_URL,
        status,
        label,
      };
    });
  }, [usersData, usersLocations]);

  const teamStats = React.useMemo(() => {
    const available = teamMembers.filter(m => m.label === 'Available').length;
    const onScene = teamMembers.filter(m => m.label === 'On Scene').length;
    return { available, onScene };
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

      <View style={styles.statsContainer}>
        <StatCard count={teamStats.available} label="Ready" color={theme.colors.success} />
        <StatCard count={teamStats.onScene} label="In Field" color={theme.colors.error} />
        <StatCard count={crowdControlIncidents.length} label="Reports" color={theme.colors.info} />
      </View>

      <AttendanceCard />

      <ShiftCheckInCard />

      <DashboardSection title="Quick Actions">
        <ActionGrid items={[
          { icon: "document-text", iconColor: theme.colors.info, title: "Reports", subtitle: "Incident filing", href: "/(app)/reports" },
          // '#8B5CF6' (purple) has no matching theme token — decorative icon color, left as a literal
          { icon: "list", iconColor: "#8B5CF6", title: "Incident Log", subtitle: "Manage & resolve", href: "/(app)/logging" },
          { icon: "map", iconColor: theme.colors.warning, title: "Live Map", subtitle: "Unit locations", href: "/(app)/map" },
          { icon: "notifications", iconColor: theme.colors.error, title: "Alerts", subtitle: "Unit wide", href: "/(app)/alerts" },
          { icon: "star", iconColor: theme.colors.warning, title: "My Team", subtitle: "Lead duties", href: "/(app)/myLeadership" },
          { icon: "warning", iconColor: theme.colors.error, title: "Emergency Push", subtitle: "Instant emergency alert", href: "/(app)/emergencyPush" },
          { icon: "chatbubbles", iconColor: theme.colors.success, title: "Broadcast", subtitle: "Force alert", href: "/(app)/broadcast" },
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
        <TouchableOpacity
            style={styles.seeAllButton}
            onPress={() => router.push('/(app)/team')}
            accessibilityLabel="See all personnel"
            accessibilityRole="button"
        >
            <Text style={styles.seeAllText}>See All Personnel</Text>
        </TouchableOpacity>
      </DashboardSection>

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
