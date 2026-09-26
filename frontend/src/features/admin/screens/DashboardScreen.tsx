import React from 'react';
import {
  View,
  StyleSheet,
} from 'react-native';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useGetDashboardStatsQuery, useGetBroadcastsQuery, useGetUserCountsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { StatCard } from '../../shared/components/StatCard';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { ActionRow } from '../../shared/components/ActionRow'; // I'll create this one too

const AdminDashboardScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { isAuthenticated, user } = useSelector((state: RootState) => state.auth);

  // This is a screen people sit and watch — pollingInterval (on top of the
  // focus/reconnect refetch every query already gets) keeps it current
  // without a manual pull, in ms.
  const { data: stats } = useGetDashboardStatsQuery(undefined, {
    skip: !isAuthenticated,
    pollingInterval: 60000,
  });
  const { data: userCounts } = useGetUserCountsQuery(undefined, {
    skip: !isAuthenticated
  });
  const { data: broadcastsData } = useGetBroadcastsQuery();

  const broadcastCount = broadcastsData?.length || 0;
  const totalUsers = stats?.total_users ?? userCounts?.total ?? 0;

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader 
        title="System Admin" 
        subtitle="Architecture & Governance" 
        icon="shield-checkmark"
        notificationCount={broadcastCount}
        userAvatar={user?.avatar}
      />

      <View style={styles.statsContainer}>
          <StatCard count={totalUsers} label="Total Users" color="#10B981" />
          <StatCard count={stats?.audits_last_7_days || 0} label="Recent Activity" color="#EF4444" />
      </View>


      <DashboardSection title="Hierarchy Management">
        <ActionGrid items={[
          { icon: "person-add", iconColor: "#3B82F6", title: "Users", subtitle: "Accounts", href: "/(app)/users" },
          { icon: "card", iconColor: "#EC4899", title: "VIP Registry", subtitle: "Members & Access", href: "/(app)/badgePass" },
          { icon: "star", iconColor: "#EC4899", title: "Add VIP", subtitle: "New VIP Entry", href: "/(app)/addVip" },
          { icon: "ribbon", iconColor: "#8B5CF6", title: "Roles", subtitle: "Permissions", href: "/(app)/roleAssignment" },
        ]} />
      </DashboardSection>

      <DashboardSection title="Operation Oversight">
        <ActionGrid items={[
          // H2: was pointed at the blank "new operation" form, with no way to
          // browse existing operations from the dashboard at all - now points
          // at the real operations list/hub (same screen already reachable
          // via the drawer), which has its own "New Operation" button.
          { icon: "flag", iconColor: "#EF4444", title: "Manage Ops", subtitle: "View & Schedule", href: "/(app)/operations" },
          { icon: "diamond", iconColor: "#F59E0B", title: "Gideon", subtitle: "Commanders", href: "/(app)/assignGideon" },
          { icon: "navigate", iconColor: "#3B82F6", title: "GPS Live", subtitle: "Tracking", href: "/(app)/tracking" },
          { icon: "business", iconColor: "#F59E0B", title: "Regional", subtitle: "Structure", href: "/(app)/manageStructure" },
          { icon: "id-card", iconColor: "#8A4A2F", title: "ID Management", subtitle: "Workforce IDs", href: "/(app)/idManagement" },
          { icon: "rocket", iconColor: "#6366F1", title: "Setup Wizard", subtitle: "First-time Onboarding", href: "/(app)/onboardingWizard" },
          { icon: "calendar", iconColor: "#10B981", title: "Shift Schedule", subtitle: "Create & manage shifts", href: "/(app)/shiftScheduler" },
        ]} />
      </DashboardSection>

      {/* Owner rule (2026-09-24): Admin has no business with transport's own
          operational screens - only with assigning transport roles to people
          (handled by the Roles tile above). The two transport-specific tiles
          that used to sit here (Transport Routes, Transport Fleet) were
          removed; Central Map/Vehicles/Analytics below are general-purpose,
          not transport-specific, so they stay. */}
      <DashboardSection title="Monitoring & Access">
        <ActionRow
          icon="map"
          iconColor="#8B5CF6"
          title="Central Map"
          subtitle="Live operations map"
          href="/(app)/centralMap"
        />
        <ActionRow
          icon="car"
          iconColor="#0EA5E9"
          title="Vehicles"
          subtitle="Access & entry logs"
          href="/(app)/vehicles"
        />
        <ActionRow
          icon="bar-chart"
          iconColor="#F59E0B"
          title="Analytics"
          subtitle="Reports & metrics"
          href="/(app)/analytics"
        />
      </DashboardSection>

      <DashboardSection title="Communication & Safety">
        <ActionRow 
          icon="chatbubbles" 
          iconColor="#10B981" 
          title="Broadcast Hub" 
          subtitle="Global announcements & alerts" 
          href="/(app)/broadcast" 
        />
        <ActionRow
          icon="warning"
          iconColor="#EF4444"
          title="Emergency Push"
          subtitle="Instant system-wide emergency alert"
          href="/(app)/emergencyPush"
        />
        <ActionRow
          icon="notifications"
          iconColor="#F59E0B"
          title="Alerts"
          subtitle="System alerts & notices"
          href="/(app)/alerts"
        />
      </DashboardSection>

      <DashboardSection title="Audit & Compliance">
        <ActionGrid items={[
          { icon: "server", iconColor: "#64748B", title: "System Logs", subtitle: "Audit Trail", href: "/(app)/auditLogs" },
          { icon: "school", iconColor: "#A855F7", title: "Training", subtitle: "SOPs/Docs", href: "/(app)/trainingCenter" },
          { icon: "time", iconColor: "#EF4444", title: "Incident History", subtitle: "Past Incidents", href: "/(app)/incidentHistory" },
          { icon: "document-text", iconColor: "#A855F7", title: "SOPs", subtitle: "Procedures", href: "/(app)/sops" },
          { icon: "search", iconColor: "#64748B", title: "Lost & Found", subtitle: "Item Registry", href: "/(app)/lost_and_found" },
          { icon: "bar-chart", iconColor: "#10B981", title: "Daily Summary", subtitle: "Roster & Attendance", href: "/(app)/dailySummary" },
        ]} />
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
});


export default AdminDashboardScreen;
