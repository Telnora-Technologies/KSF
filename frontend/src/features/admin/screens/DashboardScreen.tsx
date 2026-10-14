import React from 'react';
import {
  View,
  StyleSheet,
} from 'react-native';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useGetDashboardStatsQuery, useGetBroadcastsQuery, useGetUserCountsQuery, useGetSecDocumentsQuery, useGetFindingsSummaryQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { StatCard } from '../../shared/components/StatCard';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { ActionRow } from '../../shared/components/ActionRow'; // I'll create this one too
import { GuideCard, AssistantCard } from '../../shared/components/AttendanceCard';
import { SecretariatForYouCard } from '../../shared/components/SecretariatForYouCard';
import { TourTarget } from '../../tutor/TourTarget';

const AdminDashboardScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { isAuthenticated, user } = useSelector((state: RootState) => state.auth);

  // This is a screen people sit and watch — pollingInterval (on top of the
  // focus/reconnect refetch every query already gets) keeps it current
  // without a manual pull, in ms.
  const { data: stats } = useGetDashboardStatsQuery(undefined, {
    skip: !isAuthenticated,
    pollingInterval: 60000, skipPollingIfUnfocused: true,
  });
  const { data: userCounts } = useGetUserCountsQuery(undefined, {
    skip: !isAuthenticated
  });
  const { data: broadcastsData } = useGetBroadcastsQuery();
  // The Secretariat entry: letters the Secretary has sent up for the Admin to approve.
  const { data: awaitingLetters } = useGetSecDocumentsQuery({ status: 'awaiting' }, { skip: !isAuthenticated, pollingInterval: 120000, skipPollingIfUnfocused: true });
  const lettersWaiting = awaitingLetters?.length ?? 0;

  // The Problems entry: what the system found by itself (open ones need attention).
  const { data: findingsSummary } = useGetFindingsSummaryQuery(undefined, { skip: !isAuthenticated, pollingInterval: 120000, skipPollingIfUnfocused: true });
  const needAttention = findingsSummary?.open ?? 0;
  const criticalCount = findingsSummary?.critical ?? 0;
  const jobsStopped = findingsSummary ? !findingsSummary.jobs_ok : false;
  const problemsSubtitle = !findingsSummary
    ? 'What the system found by itself'
    : [
        needAttention > 0 ? `${needAttention} need${needAttention === 1 ? 's' : ''} attention${criticalCount > 0 ? ` (${criticalCount} critical)` : ''}` : 'All clear',
        jobsStopped ? 'A background job has stopped' : '',
      ].filter(Boolean).join(' - ');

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
          <StatCard count={totalUsers} label="Total Users" color={theme.colors.success} />
      </View>

      <GuideCard withAssistant={false} />
      <AssistantCard />
      <SecretariatForYouCard />

      <TourTarget id="dashboard.problems_card" inset={{ left: 20, right: 20, bottom: 24 }}>
      <DashboardSection title="Problems">
        <ActionRow
          tourId="admin.problems_tile"
          icon={needAttention > 0 || jobsStopped ? 'warning' : 'checkmark-circle'}
          iconColor={criticalCount > 0 || jobsStopped ? theme.colors.error : needAttention > 0 ? theme.colors.warning : theme.colors.success}
          title="Problems"
          subtitle={problemsSubtitle}
          href="/(app)/findings"
        />
      </DashboardSection>
      </TourTarget>

      <DashboardSection title="Secretariat">
        <ActionRow
          icon="documents"
          iconColor={lettersWaiting > 0 ? theme.colors.warning : theme.colors.info}
          title="Secretariat"
          subtitle={lettersWaiting > 0 ? `${lettersWaiting} letter${lettersWaiting === 1 ? '' : 's'} waiting for your approval` : 'Meetings, minutes, actions, letters and notices'}
          href="/(app)/secHome"
        />
      </DashboardSection>

      <DashboardSection title="Hierarchy Management">
        <ActionGrid items={[
          { icon: "person-add", iconColor: theme.colors.info, title: "Users", subtitle: "Accounts", href: "/(app)/users", tourId: "admin.users_tile" },
          { icon: "card", iconColor: "#EC4899", title: "Manage VIPs", subtitle: "Directory & Vehicles", href: "/(app)/badgePass" }, // decorative accent color, no semantic theme mapping
          { icon: "bar-chart", iconColor: "#EC4899", title: "VIP Report", subtitle: "Visit Frequency", href: "/(app)/vipReport" }, // decorative accent color, no semantic theme mapping
          { icon: "ribbon", iconColor: "#8B5CF6", title: "Roles", subtitle: "Permissions", href: "/(app)/roleAssignment" }, // decorative accent color, distinct from any theme token
        ]} />
      </DashboardSection>

      <DashboardSection title="Operation Oversight">
        <ActionGrid items={[
          // H2: was pointed at the blank "new operation" form, with no way to
          // browse existing operations from the dashboard at all - now points
          // at the real operations list/hub (same screen already reachable
          // via the drawer), which has its own "New Operation" button.
          { icon: "flag", iconColor: theme.colors.error, title: "Manage Ops", subtitle: "View & Schedule", href: "/(app)/operations", tourId: "admin.operations_tile" },
          { icon: "clipboard", iconColor: theme.colors.info, title: "Operation records", subtitle: "Everything that happened, with downloads", href: "/(app)/operationRecords" },
          { icon: "diamond", iconColor: theme.colors.warning, title: "Gideon", subtitle: "Commanders", href: "/(app)/assignGideon" },
          { icon: "navigate", iconColor: theme.colors.info, title: "GPS Live", subtitle: "Tracking", href: "/(app)/tracking" },
          { icon: "business", iconColor: theme.colors.warning, title: "Regional", subtitle: "Structure", href: "/(app)/manageStructure" },
          { icon: "id-card", iconColor: "#8A4A2F", title: "ID Management", subtitle: "Workforce IDs", href: "/(app)/idManagement" }, // decorative accent (brown), no semantic theme mapping
          { icon: "rocket", iconColor: "#6366F1", title: "Setup Wizard", subtitle: "First-time Onboarding", href: "/(app)/onboardingWizard" }, // decorative accent (indigo), no semantic theme mapping
          { icon: "calendar", iconColor: theme.colors.success, title: "Shift Schedule", subtitle: "Create & manage shifts", href: "/(app)/shiftScheduler" },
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
          iconColor="#8B5CF6" // decorative accent, no semantic theme mapping
          title="Central Map"
          subtitle="Live operations map"
          href="/(app)/centralMap"
        />
        <ActionRow
          icon="car"
          iconColor="#0EA5E9" // decorative accent (sky blue), kept distinct from theme.colors.info
          title="Vehicles"
          subtitle="Access & entry logs"
          href="/(app)/vehicles"
        />
        <ActionRow
          icon="bar-chart"
          iconColor={theme.colors.warning}
          title="Analytics"
          subtitle="Reports & metrics"
          href="/(app)/analytics"
        />
        <ActionRow
          icon="stats-chart"
          iconColor={theme.colors.info}
          title="Insights"
          subtitle="Charts, trends & forecasts"
          href="/(app)/insights"
        />
      </DashboardSection>

      <DashboardSection title="Communication & Safety">
        <ActionRow
          tourId="admin.broadcast_tile"
          icon="chatbubbles"
          iconColor={theme.colors.success}
          title="Broadcast Hub"
          subtitle="Global announcements & alerts"
          href="/(app)/broadcast"
        />
        <ActionRow
          icon="warning"
          iconColor={theme.colors.error}
          title="Emergency Push"
          subtitle="Instant system-wide emergency alert"
          href="/(app)/emergencyPush"
        />
        <ActionRow
          icon="notifications"
          iconColor={theme.colors.warning}
          title="Alerts"
          subtitle="System alerts & notices"
          href="/(app)/alerts"
        />
      </DashboardSection>

      <DashboardSection title="Audit & Compliance">
        <ActionGrid items={[
          { icon: "server", iconColor: "#64748B", title: "System Logs", subtitle: "Audit Trail", href: "/(app)/auditLogs" }, // decorative accent (slate), no semantic theme mapping
          { icon: "school", iconColor: "#A855F7", title: "Training", subtitle: "SOPs/Docs", href: "/(app)/trainingCenter" }, // decorative accent (purple), no semantic theme mapping
          { icon: "time", iconColor: theme.colors.error, title: "Incident History", subtitle: "Past Incidents", href: "/(app)/incidentHistory" },
          { icon: "document-text", iconColor: "#A855F7", title: "SOPs", subtitle: "Procedures", href: "/(app)/sops" }, // decorative accent (purple), no semantic theme mapping
          { icon: "search", iconColor: "#64748B", title: "Lost & Found", subtitle: "Item Registry", href: "/(app)/lost_and_found" }, // decorative accent (slate), no semantic theme mapping
          { icon: "bar-chart", iconColor: theme.colors.success, title: "Daily Analytics", subtitle: "Attendance, incidents & trends", href: "/(app)/dailySummary" },
          { icon: "log-in", iconColor: theme.colors.success, title: "Check-ins", subtitle: "Who checked in, and where", href: "/(app)/attendance" },
          { icon: "map", iconColor: theme.colors.info, title: "Operation Map", subtitle: "Venue, people and incidents", href: "/(app)/operationMap" },
          { icon: "clipboard", iconColor: theme.colors.info, title: "Routine Checks", subtitle: "Status reports from the field", href: "/(app)/routineCheck" },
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
