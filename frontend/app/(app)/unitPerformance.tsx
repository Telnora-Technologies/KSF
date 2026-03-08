import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Image
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../src/state/store';
import { useAppTheme } from '../../src/theme/useAppTheme';
import {
  useGetUnitPerformanceQuery,
  useGetUsersByUnitQuery,
  useGetBroadcastsQuery
} from '../../src/state/features/apiSlice';

// Shared Components
import { ScreenContainer } from '../../src/features/shared/components/ScreenContainer';
import { AppHeader } from '../../src/features/shared/components/AppHeader';
import { DashboardSection } from '../../src/features/shared/components/DashboardSection';
import { StatCard } from '../../src/features/shared/components/StatCard';
import { StatusBadge } from '../../src/features/shared/components/StatusBadge';

const UnitPerformanceScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);
  const unitId = user?.unit?.id || 0;
  
  const { data: broadcasts } = useGetBroadcastsQuery();
  const { data: perf, isLoading: isLoadingPerf } = useGetUnitPerformanceQuery(unitId);
  const { data: members, isLoading: isLoadingMembers } = useGetUsersByUnitQuery(unitId);

  if (isLoadingPerf || isLoadingMembers) {
    return (
      <ScreenContainer edges={['top']}>
        <AppHeader title="Performance" icon="analytics" showBackButton />
        <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 40 }} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Unit Performance" subtitle="Team Metrics & Analytics" icon="analytics" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <View style={styles.scoreContainer}>
        <View style={styles.scoreCircle}>
            <Text style={styles.scoreVal}>{perf?.performance_score || 0}%</Text>
            <Text style={styles.scoreLabel}>OVERALL</Text>
        </View>
      </View>

      <View style={styles.statsRow}>
          <StatCard count={perf?.incidents_handled || 0} label="Handled" color="#3B82F6" />
          <StatCard count={`${perf?.attendance_rate || 0}%`} label="Attendance" color="#10B981" />
          <StatCard count={perf?.active_members || 0} label="Active" color="#F59E0B" />
      </View>

      <DashboardSection title="Force Distribution">
          <View style={styles.perfCard}>
              <View style={styles.perfRow}>
                  <Text style={styles.perfName}>Deployment Target</Text>
                  <Text style={styles.perfVal}>95%</Text>
              </View>
              <View style={styles.barBg}><View style={[styles.barFill, { width: '90%', backgroundColor: '#10B981' }]} /></View>
              
              <View style={[styles.perfRow, { marginTop: 16 }]}>
                  <Text style={styles.perfName}>Response Efficiency</Text>
                  <Text style={styles.perfVal}>82%</Text>
              </View>
              <View style={styles.barBg}><View style={[styles.barFill, { width: '82%', backgroundColor: '#3B82F6' }]} /></View>
          </View>
      </DashboardSection>

      <DashboardSection title="Individual Readiness">
          {members?.slice(0, 5).map(m => (
              <View key={m.id} style={styles.memberCard}>
                  <Image source={{ uri: m.avatar }} style={styles.avatar} />
                  <View style={{ flex: 1 }}>
                      <Text style={styles.memberName}>{m.name}</Text>
                      <Text style={styles.memberRole}>{m.role?.replace(/_/g, ' ')}</Text>
                  </View>
                  <StatusBadge label="A+" type="success" />
              </View>
          ))}
      </DashboardSection>

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  scoreContainer: { alignItems: 'center', marginTop: -40, marginBottom: 24 },
  scoreCircle: { width: 120, height: 120, borderRadius: 60, backgroundColor: theme.colors.card, justifyContent: 'center', alignItems: 'center', borderWidth: 8, borderColor: theme.colors.primary, elevation: 4 },
  scoreVal: { fontSize: 28, fontWeight: '900', color: theme.colors.text },
  scoreLabel: { fontSize: 9, fontWeight: '800', color: theme.colors.textSecondary, letterSpacing: 1, marginTop: 2 },
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginBottom: 20 },
  perfCard: { backgroundColor: theme.colors.card, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border },
  perfRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  perfName: { fontSize: 13, fontWeight: '700', color: theme.colors.textSecondary },
  perfVal: { fontSize: 13, fontWeight: '800', color: theme.colors.text },
  barBg: { height: 6, backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6', borderRadius: 3, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
  memberCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 12, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: theme.colors.border },
  avatar: { width: 36, height: 36, borderRadius: 18, marginRight: 12 },
  memberName: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  memberRole: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2, textTransform: 'capitalize' },
});

export default UnitPerformanceScreen;
