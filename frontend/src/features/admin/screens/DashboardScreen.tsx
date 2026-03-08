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
import { getAdminDashboardStats } from '../../../api';
import { useAppTheme } from '../../../theme/useAppTheme';
import { useGetBroadcastsQuery, useGetLockdownStatusQuery } from '../../../state/features/apiSlice';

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
  const [stats, setStats] = useState({ activeUsers: 0, operations: 0, incidents: 0 });
  const [loading, setLoading] = useState(true);
  const { token, user } = useSelector((state: RootState) => state.auth);
  const { data: broadcastsData } = useGetBroadcastsQuery();
  const { data: lockdownData } = useGetLockdownStatusQuery();
  const broadcastCount = broadcastsData?.length || 0;
  const isLockdown = lockdownData?.lockdown ?? false;

  useEffect(() => {
    const fetchStats = async () => {
      if (token) {
        try {
          const fetchedStats = await getAdminDashboardStats();
          setStats(fetchedStats);
        } catch (error) {
          Alert.alert("Error", "Could not fetch dashboard stats.");
          console.error(error);
        } finally {
          setLoading(false);
        }
      } else {
        setLoading(false);
      }
    };

    fetchStats();
  }, [token]);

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
        {loading ? (
          <ActivityIndicator color={theme.colors.primary} />
        ) : (
          <>
            <StatCard count={stats.activeUsers} label="Active Users" color="#10B981" />
            <StatCard count={stats.operations} label="Operations" color="#F59E0B" />
            <StatCard count={stats.incidents} label="Incidents" color="#EF4444" />
          </>
        )}
      </View>

      <DashboardSection title="Hierarchy Management">
        <ActionGrid items={[
          { icon: "person-add", iconColor: "#3B82F6", title: "Users", subtitle: "Accounts", href: "/(app)/users" },
          { icon: "ribbon", iconColor: "#8B5CF6", title: "Roles", subtitle: "Permissions", href: "/(app)/roleAssignment" },
          { icon: "shield-checkmark", iconColor: "#EF4444", title: "Unit Heads", subtitle: "Leadership", href: "/(app)/unitHeadAssignment" },
          { icon: "people", iconColor: "#10B981", title: "Units", subtitle: "Structure", href: "/(app)/addUnit" },
        ]} />
      </DashboardSection>

      <DashboardSection title="Operation Oversight">
        <ActionGrid items={[
          { icon: "flag", iconColor: "#EF4444", title: "New Op", subtitle: "Setup Zone", href: "/(app)/addOperation" },
          { icon: "diamond", iconColor: "#F59E0B", title: "Gideon", subtitle: "Commanders", href: "/(app)/assignGideon" },
          { icon: "navigate", iconColor: "#3B82F6", title: "GPS Live", subtitle: "Tracking", href: "/(app)/tracking" },
          { icon: "business", iconColor: "#F59E0B", title: "Regional", subtitle: "Structure", href: "/(app)/manageStructure" },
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
