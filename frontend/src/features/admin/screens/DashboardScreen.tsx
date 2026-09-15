import React, { useEffect, useMemo, useState } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useGetDashboardStatsQuery, useGetBroadcastsQuery, useGetLockdownStatusQuery, useGetUserCountsQuery, useGetUnitsQuery } from '../../../state/features/apiSlice';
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

  const { data: stats, isLoading: loadingStats } = useGetDashboardStatsQuery(undefined, {
    skip: !isAuthenticated
  });
  const { data: userCounts } = useGetUserCountsQuery(undefined, {
    skip: !isAuthenticated
  });
  const { data: units = [] } = useGetUnitsQuery(undefined, {
    skip: !isAuthenticated
  });
  const { data: broadcastsData } = useGetBroadcastsQuery();
  const { data: lockdownData } = useGetLockdownStatusQuery();
  
  const broadcastCount = broadcastsData?.length || 0;
  const isLockdown = lockdownData?.lockdown ?? false;
  const totalUsers = stats?.total_users ?? userCounts?.total ?? 0;
  
  const loading = loadingStats;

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
          <StatCard count={units.length} label="Units" color="#3B82F6" />
          <StatCard count={stats?.audits_last_7_days || 0} label="Recent Activity" color="#EF4444" />
      </View>


      <DashboardSection title="Hierarchy Management">
        <ActionGrid items={[
          { icon: "person-add", iconColor: "#3B82F6", title: "Users", subtitle: "Accounts", href: "/(app)/users" },
          { icon: "card", iconColor: "#EC4899", title: "VIP Registry", subtitle: "Members & Access", href: "/(app)/badgePass" },
          { icon: "ribbon", iconColor: "#8B5CF6", title: "Roles", subtitle: "Permissions", href: "/(app)/roleAssignment" },
          { icon: "shield-checkmark", iconColor: "#EF4444", title: "Unit Heads", subtitle: "Leadership", href: "/(app)/unitHeadAssignment" },
          { icon: "people", iconColor: "#10B981", title: "Units", subtitle: "Structure", href: "/(app)/addUnit" },
          { icon: "ribbon", iconColor: "#8B5CF6", title: "Role Heads", subtitle: "Function Leads", href: "/(app)/roleHeadAssignment" },
        ]} />
      </DashboardSection>

      <DashboardSection title="Operation Oversight">
        <ActionGrid items={[
          { icon: "flag", iconColor: "#EF4444", title: "Manage Ops", subtitle: "Create & Schedule", href: "/(app)/addOperation" },
          { icon: "diamond", iconColor: "#F59E0B", title: "Gideon", subtitle: "Commanders", href: "/(app)/assignGideon" },
          { icon: "navigate", iconColor: "#3B82F6", title: "GPS Live", subtitle: "Tracking", href: "/(app)/tracking" },
          { icon: "business", iconColor: "#F59E0B", title: "Regional", subtitle: "Structure", href: "/(app)/manageStructure" },
          { icon: "id-card", iconColor: "#8A4A2F", title: "ID Management", subtitle: "Workforce IDs", href: "/(app)/idManagement" },
          { icon: "rocket", iconColor: "#6366F1", title: "Setup Wizard", subtitle: "First-time Onboarding", href: "/(app)/onboardingWizard" },
        ]} />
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
          icon={isLockdown ? 'lock-closed' : 'lock-open'} 
          iconColor={isLockdown ? '#DC2626' : '#10B981'} 
          title={isLockdown ? 'Lockdown Active' : 'Lockdown Mode'} 
          subtitle={isLockdown ? 'Emergency system control active' : 'Toggle system-wide lockdown status'} 
          href="/(app)/lockdown" 
        />
      </DashboardSection>

      <DashboardSection title="Audit & Compliance">
        <ActionGrid items={[
          { icon: "server", iconColor: "#64748B", title: "System Logs", subtitle: "Audit Trail", href: "/(app)/auditLogs" },
          { icon: "school", iconColor: "#A855F7", title: "Training", subtitle: "SOPs/Docs", href: "/(app)/trainingCenter" },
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
