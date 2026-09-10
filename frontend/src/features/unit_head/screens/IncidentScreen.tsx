import React, { useState, useMemo } from 'react';
import {
    View,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    Image,
    Alert,
    Modal,
    TextInput,
    ActivityIndicator,
    FlatList
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { User, Incident } from '../../../types';
import { router } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';
import { 
    useGetBroadcastsQuery, 
    useGetIncidentsByUnitQuery, 
    useGetAssignedIncidentsQuery,
    useReportIncidentMutation 
} from '../../../state/features/apiSlice';


// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { ActionRow } from '../../shared/components/ActionRow';

const UnitHeadIncidentScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);
  
  const { data: broadcasts } = useGetBroadcastsQuery();
  // Use unit-filtered incidents instead of all incidents
  const unitId = user?.unit?.id || 0;
  const { data: unitIncidents, isLoading: isLoadingUnit } = useGetIncidentsByUnitQuery(unitId, {
    skip: !unitId, // Skip query if no unit ID
  });
  const { data: assignedIncidents, isLoading: isLoadingAssigned } = useGetAssignedIncidentsQuery(user?.id || '');

  const allIncidents = useMemo(() => {
    const combined = [...(unitIncidents || []), ...(assignedIncidents || [])];
    const unique = Array.from(new Map(combined.map(i => [i.id, i])).values());
    return unique.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [unitIncidents, assignedIncidents]);

  const openIncidents = allIncidents.filter(i => i.status === 'Open');
  const resolvedIncidents = allIncidents.filter(i => i.status === 'Closed');

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Incident Oversight" subtitle="Force Crisis Review" icon="warning" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <View style={styles.statsRow}>
          <StatCard count={allIncidents.length} label="Total Logs" color="#3B82F6" />
          <StatCard count={openIncidents.length} label="Pending" color="#EF4444" />
          <StatCard count={resolvedIncidents.length} label="Resolved" color="#10B981" />
      </View>

      <DashboardSection title="Real-time Crisis Feed">
          {isLoadingUnit || isLoadingAssigned ? <ActivityIndicator color={theme.colors.primary} /> :
           allIncidents.slice(0, 10).map(inc => (
              <ActionRow 
                  key={inc.id}
                  icon="warning" 
                  iconColor={inc.severity === 'critical' ? "#EF4444" : "#F59E0B"} 
                  title={inc.type} 
                  subtitle={`${new Date(inc.created_at).toLocaleTimeString()} • ${inc.description}`}
                  href="/(app)/incidentHistory"
              />
          ))}
          {allIncidents.length === 0 && (
              <Text style={styles.empty}>No force incidents logged</Text>
          )}
      </DashboardSection>

      <View style={{ padding: 20 }}>
          <TouchableOpacity style={styles.createBtn} onPress={() => router.push('/(app)/reports')}>
              <Ionicons name="add" size={24} color="#FFFFFF" />
              <Text style={styles.createBtnText}>NEW INCIDENT REPORT</Text>
          </TouchableOpacity>
      </View>

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 20 },
  createBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: theme.colors.error, padding: 18, borderRadius: 16 },
  createBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 15, letterSpacing: 1 },
  empty: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },
});

export default UnitHeadIncidentScreen;
