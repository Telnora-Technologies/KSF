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
    useReportIncidentMutation,
    useUpdateIncidentStatusMutation,
    useEscalateIncidentToQRFMutation,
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
  const [updateIncidentStatus] = useUpdateIncidentStatusMutation();
  const [escalateToQRF, { isLoading: isEscalating }] = useEscalateIncidentToQRFMutation();

  const QRF_ESCALATABLE_TYPES = ['access_control', 'surveillance', 'crowd_control', 'traffic'];

  const handleEscalateToQRF = async (incidentId: number) => {
    try {
      await escalateToQRF(incidentId).unwrap();
      Alert.alert('Escalated', 'Incident sent to the QRF queue.');
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Failed to escalate to QRF.');
    }
  };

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
              inc.status === 'Open' ? (
                <View key={inc.id} style={styles.incidentCard}>
                  <View style={styles.cardTop}>
                    <View style={styles.cardMain}>
                      <Text style={styles.cardTitle}>{inc.type}</Text>
                      <Text style={styles.cardMeta}>{new Date(inc.created_at).toLocaleTimeString()}</Text>
                    </View>
                    <StatusBadge label={inc.severity} type={inc.severity === 'critical' ? 'error' : 'warning'} />
                  </View>
                  <Text style={styles.cardDesc} numberOfLines={2}>{inc.description}</Text>
                  <View style={styles.cardFooter}>
                    <TouchableOpacity style={styles.detailsBtn} onPress={() => router.push('/(app)/incidentHistory')}>
                      <Text style={styles.detailsBtnText}>DETAILS</Text>
                    </TouchableOpacity>
                    {QRF_ESCALATABLE_TYPES.includes(inc.report_type || '') && !inc.escalated_to_qrf && (
                      <TouchableOpacity
                        style={styles.escalateBtn}
                        onPress={() => handleEscalateToQRF(inc.id)}
                        disabled={isEscalating}
                      >
                        <Text style={styles.escalateBtnText}>ESCALATE TO QRF</Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      style={styles.resolveBtn}
                      onPress={() => updateIncidentStatus({ id: inc.id, payload: { status: 'Closed' } })}
                    >
                      <Text style={styles.resolveBtnText}>RESOLVE</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <ActionRow
                    key={inc.id}
                    icon="checkmark-circle"
                    iconColor="#10B981"
                    title={inc.type}
                    subtitle={`Resolved • ${inc.description}`}
                    href="/(app)/incidentHistory"
                />
              )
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
  incidentCard: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: theme.colors.border },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
  cardMain: { flex: 1, marginRight: 12 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  cardMeta: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 },
  cardDesc: { fontSize: 14, color: theme.colors.textSecondary, lineHeight: 20 },
  cardFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: theme.colors.border },
  detailsBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6, backgroundColor: theme.colors.foreground },
  detailsBtnText: { color: theme.colors.textSecondary, fontSize: 11, fontWeight: '800' },
  resolveBtn: { backgroundColor: theme.isDark ? 'rgba(16, 185, 129, 0.1)' : '#ECFDF5', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  resolveBtnText: { color: '#059669', fontSize: 11, fontWeight: '800' },
  escalateBtn: { backgroundColor: theme.isDark ? 'rgba(239, 68, 68, 0.1)' : '#FEF2F2', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  escalateBtnText: { color: '#DC2626', fontSize: 11, fontWeight: '800' },
});

export default UnitHeadIncidentScreen;
