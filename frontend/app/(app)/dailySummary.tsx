import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  ScrollView
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../src/state/store';
import { useAppTheme } from '../../src/theme/useAppTheme';
import {
  useGetIncidentsQuery,
  useGetBroadcastsQuery,
  useGetUsersByUnitQuery,
  useGetUsersLocationsQuery
} from '../../src/state/features/apiSlice';

// Shared Components
import { ScreenContainer } from '../../src/features/shared/components/ScreenContainer';
import { AppHeader } from '../../src/features/shared/components/AppHeader';
import { DashboardSection } from '../../src/features/shared/components/DashboardSection';
import { StatCard } from '../../src/features/shared/components/StatCard';
import { ActionRow } from '../../src/features/shared/components/ActionRow';
import { StatusBadge } from '../../src/features/shared/components/StatusBadge';

const DailySummaryScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);
  const unitId = user?.unit?.id || 0;
  
  const { data: incidents } = useGetIncidentsQuery();
  const { data: broadcasts } = useGetBroadcastsQuery();
  const { data: unitUsers } = useGetUsersByUnitQuery(unitId);
  const { data: userLocs } = useGetUsersLocationsQuery();

  const activeTeam = userLocs?.filter(loc => unitUsers?.some(u => u.id === loc.id) && loc.current_location).length || 0;
  const todayIncidents = incidents?.filter(inc => new Date(inc.created_at).toDateString() === new Date().toDateString()) || [];

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Daily Summary" subtitle="Force Unit Report" icon="document-text" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <View style={styles.statsRow}>
          <StatCard count={`${activeTeam}/${unitUsers?.length || 0}`} label="Deployed" color="#3B82F6" />
          <StatCard count={todayIncidents.length} label="New Alerts" color="#EF4444" />
          <StatCard count={broadcasts?.length || 0} label="Comms" color="#10B981" />
      </View>

      <DashboardSection title="Today's Force Feed">
          {todayIncidents.slice(0, 5).map(inc => (
              <ActionRow 
                  key={inc.id}
                  icon="warning" 
                  iconColor={inc.severity === 'critical' ? "#EF4444" : "#F59E0B"} 
                  title={inc.type} 
                  subtitle={`${new Date(inc.created_at).toLocaleTimeString()} • ${inc.description}`}
                  href="/(app)/incidentHistory"
              />
          ))}
          {todayIncidents.length === 0 && (
              <View style={styles.emptyBox}>
                  <Ionicons name="checkmark-circle" size={32} color="#10B981" />
                  <Text style={styles.emptyText}>No incidents reported today</Text>
              </View>
          )}
      </DashboardSection>

      <DashboardSection title="Unit Comms History">
          {broadcasts?.slice(0, 3).map((bc: any, i: number) => (
              <View key={i} style={styles.bcRow}>
                  <View style={styles.bcMain}>
                      <Text style={styles.bcTitle}>{bc.title}</Text>
                      <Text style={styles.bcMsg} numberOfLines={1}>{bc.message}</Text>
                  </View>
                  <Text style={styles.bcTime}>{new Date(bc.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
              </View>
          ))}
      </DashboardSection>

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  emptyBox: { alignItems: 'center', padding: 24, backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, gap: 8 },
  emptyText: { color: theme.colors.textSecondary, fontWeight: '700', fontSize: 13 },
  bcRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, marginBottom: 8, borderWidth: 1, borderColor: theme.colors.border },
  bcMain: { flex: 1, marginRight: 12 },
  bcTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
  bcMsg: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  bcTime: { fontSize: 10, fontWeight: '700', color: '#9CA3AF' },
});

export default DailySummaryScreen;
