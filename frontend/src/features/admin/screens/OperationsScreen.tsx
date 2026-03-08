import React, { useState, useEffect, useCallback, useMemo} from 'react';
import { useFocusEffect } from 'expo-router';
import { 
  View, 
  Text, 
  StyleSheet, 
  ActivityIndicator, 
  Alert,
} from 'react-native';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { Operation } from '../../../api/data';
import { apiGetAllOperations } from '../../../api';
import { useGetUnitsQuery, useGetIncidentsQuery, useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { ActionRow } from '../../shared/components/ActionRow';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';

const OperationsScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [operations, setOperations] = useState<Operation[]>([]);
  const [loading, setLoading] = useState(true);
  const { token, user } = useSelector((state: RootState) => state.auth);
  
  const { data: units } = useGetUnitsQuery();
  const { data: incidents } = useGetIncidentsQuery();
  const { data: broadcasts } = useGetBroadcastsQuery();

  useEffect(() => {
    const fetchOperations = async () => {
      if (token) {
        try {
          const fetchedOperations = await apiGetAllOperations();
          setOperations(fetchedOperations);
        } catch (error) {
          Alert.alert("Error", "Failed to fetch operations.");
        } finally {
          setLoading(false);
        }
      }
    };

    fetchOperations();
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      if (token) {
        apiGetAllOperations()
          .then(setOperations)
          .catch(() => {});
      }
    }, [token])
  );

  const activeOperations = operations.filter(op => op.status === 'Active');
  const broadcastCount = broadcasts?.length || 0;

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader 
        title="Operations Control" 
        subtitle="Force-wide Oversight" 
        icon="layers" 
        showBackButton
        notificationCount={broadcastCount}
        userAvatar={user?.avatar}
      />

      <View style={styles.statsContainer}>
          <StatCard count={activeOperations.length} label="Live Ops" color="#10B981" />
          <StatCard count={operations.length} label="Total Ops" color="#3B82F6" />
          <StatCard count={incidents?.length || 0} label="Active Alerts" color="#EF4444" />
      </View>

      <DashboardSection title="Core Command">
          <ActionGrid items={[
              { icon: "add", iconColor: "#EF4444", title: "New Operation", subtitle: "Create & Setup", href: "/(app)/addOperation" },
              { icon: "diamond", iconColor: "#F59E0B", title: "Assign Gideon", subtitle: "Appoint Leader", href: "/(app)/assignGideon" },
              { icon: "navigate", iconColor: "#3B82F6", title: "Tracking", subtitle: "Live Positions", href: "/(app)/tracking" },
              { icon: "shield", iconColor: "#10B981", title: "Security", subtitle: "Force Rules", href: "/(app)/rule_engine" },
          ]} />
      </DashboardSection>

      <DashboardSection title="Active Operations">
          {loading ? (
              <ActivityIndicator color={theme.colors.primary} />
          ) : operations.length > 0 ? (
              operations.map(op => (
                  <View key={op.id} style={styles.opCard}>
                      <View style={styles.opInfo}>
                          <Text style={styles.opId}>OP-{op.id}</Text>
                          <Text style={styles.opTitle}>{op.title}</Text>
                          <Text style={styles.opDetails}>{op.personnel} Personnel Assigned</Text>
                      </View>
                      <StatusBadge label={op.status.toUpperCase()} type={op.status === 'Active' ? 'success' : 'info'} />
                  </View>
              ))
          ) : (
              <Text style={styles.emptyText}>No operations found</Text>
          )}
      </DashboardSection>

      <DashboardSection title="Resource Management">
          <ActionRow icon="albums" iconColor="#3B82F6" title="Templates" subtitle="Pre-configured force setups" href="/(app)/bulkOperations" />
          <ActionRow icon="people" iconColor="#10B981" title="Unit Deployment" subtitle="Assigned force zones" href="/(app)/manageStructure" />
          <ActionRow icon="star" iconColor="#8B5CF6" title="Special Roles" subtitle="Expert assignments" href="/(app)/roleAssignment" />
      </DashboardSection>

      <DashboardSection title="Safety & Systems">
          <ActionRow icon="location" iconColor="#8B5CF6" title="Geofencing" subtitle="Perimeter management" href="/(app)/geofencing" />
          <ActionRow icon="megaphone" iconColor="#EF4444" title="Emergency Push" subtitle="Instant force-wide alert" href="/(app)/emergencyPush" />
          <ActionRow icon="lock-closed" iconColor="#6B7280" title="System Lockdown" subtitle="Global access control" href="/(app)/lockdown" />
      </DashboardSection>

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsContainer: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 16 },
  opCard: { backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border, flexDirection: 'row', alignItems: 'center' },
  opInfo: { flex: 1, marginRight: 12 },
  opId: { fontSize: 11, fontWeight: '800', color: theme.colors.textSecondary, marginBottom: 2 },
  opTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  opDetails: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4 },
  emptyText: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },
});


export default OperationsScreen;
