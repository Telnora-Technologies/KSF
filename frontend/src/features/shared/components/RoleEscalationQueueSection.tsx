import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useGetRoleEscalationQueueQuery, useAcceptIncidentMutation } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import { DashboardSection } from './DashboardSection';

const getSeverityColor = (theme: AppTheme, severity?: string) => {
  switch (severity?.toLowerCase()) {
    case 'critical':
      return theme.colors.error;
    case 'moderate':
      return theme.colors.warning;
    case 'minor':
      return theme.colors.success;
    default:
      return theme.colors.textSecondary;
  }
};

const formatDate = (dateString?: string) => {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/**
 * A shared queue of incidents Gideon has reassigned to this role — mirrors
 * QRF's own "Escalation Queue" section exactly. Anyone holding the role can
 * accept it; whoever accepts first claims it.
 */
export const RoleEscalationQueueSection: React.FC<{ role: string; title?: string }> = ({
  role,
  title = 'Escalation Queue',
}) => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { data: queue, isLoading } = useGetRoleEscalationQueueQuery(role);
  const [acceptIncident, { isLoading: isAccepting }] = useAcceptIncidentMutation();
  const queueItems = queue || [];

  const handleAccept = async (incidentId: number) => {
    try {
      await acceptIncident(incidentId).unwrap();
      Alert.alert('Accepted', 'Incident claimed and added to your assignments.');
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Failed to accept incident.');
    }
  };

  return (
    <DashboardSection title={title}>
      {isLoading ? (
        <ActivityIndicator color={theme.colors.primary} style={styles.loader} />
      ) : queueItems.length > 0 ? (
        queueItems.map((inc) => (
          <View key={inc.id} style={styles.incidentCard}>
            <View style={[styles.severityIndicator, { backgroundColor: getSeverityColor(theme, inc.severity) }]} />
            <View style={styles.incidentInfo}>
              <Text style={styles.incidentTitle} numberOfLines={1}>{inc.type}</Text>
              <Text style={styles.incidentSubtitle} numberOfLines={1}>{inc.description}</Text>
              <View style={styles.metaItem}>
                <Ionicons name="time-outline" size={12} color={theme.colors.textSecondary} />
                <Text style={styles.metaText}>{formatDate(inc.created_at)}</Text>
              </View>
            </View>
            <TouchableOpacity
              style={styles.acceptBtn}
              onPress={() => handleAccept(inc.id)}
              disabled={isAccepting}
              accessibilityLabel={`Accept incident: ${inc.type}`}
              accessibilityRole="button"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.acceptBtnText}>ACCEPT</Text>
            </TouchableOpacity>
          </View>
        ))
      ) : (
        <Text style={styles.emptyText}>No incidents waiting in your queue</Text>
      )}
    </DashboardSection>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  loader: { marginVertical: 12 },
  incidentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  severityIndicator: { width: 4, height: '100%', borderRadius: 2, marginRight: 10, minHeight: 36 },
  incidentInfo: { flex: 1 },
  incidentTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  incidentSubtitle: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  metaText: { fontSize: 11, color: theme.colors.textSecondary },
  acceptBtn: { backgroundColor: theme.colors.primary, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  acceptBtnText: { color: theme.colors.white, fontWeight: '800', fontSize: 12, letterSpacing: 0.5 },
  emptyText: { color: theme.colors.textSecondary, fontSize: 13, textAlign: 'center', paddingVertical: 12 },
});
