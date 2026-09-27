import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useGetClosedTodayIncidentsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import { ClosedTodayIncident } from '../../../types';

import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { StatusBadge } from '../../shared/components/StatusBadge';

const ClosedTodayScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const router = useRouter();
  const { data: incidents, isLoading } = useGetClosedTodayIncidentsQuery();

  const formatDateTime = (dateString?: string) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    return date.toLocaleString('en-US', {
      hour: '2-digit', minute: '2-digit'
    });
  };

  const formatDuration = (durationStr?: string) => {
    if (!durationStr) return 'N/A';
    try {
      const duration = durationStr.replace('h', 'h ').replace('m', 'm').replace('s', 's');
      return duration || 'N/A';
    } catch {
      return durationStr;
    }
  };

  const getSeverityColor = (severity?: string) => {
    switch (severity?.toLowerCase()) {
      case 'critical': return theme.colors.error;
      case 'moderate': return theme.colors.warning;
      case 'minor': return theme.colors.success;
      default: return theme.colors.textSecondary;
    }
  };

  const renderIncident = ({ item }: { item: ClosedTodayIncident }) => {
    const { incident, response_duration } = item;
    return (
      <TouchableOpacity
        style={styles.incidentCard}
        onPress={() => router.push({
          pathname: '/(app)/qrfIncidentDetail',
          params: { id: incident.id.toString() },
        })}
        accessibilityLabel={`View closed incident: ${incident.type}, ${incident.resolution_type || 'closed'}`}
        accessibilityRole="button"
      >
        <View style={[styles.severityIndicator, { backgroundColor: getSeverityColor(incident.severity) }]} />
        <View style={styles.incidentInfo}>
          <View style={styles.incidentHeader}>
            <Text style={styles.incidentTitle} numberOfLines={1}>{incident.type}</Text>
            <StatusBadge label={incident.resolution_type || 'CLOSED'} type="success" />
          </View>
          <Text style={styles.incidentSubtitle} numberOfLines={1}>{incident.description}</Text>
          <View style={styles.incidentMeta}>
            <View style={styles.metaItem}>
              <Ionicons name="time-outline" size={12} color={theme.colors.textSecondary} />
              <Text style={styles.metaText}>Closed: {formatDateTime(incident.time_resolved)}</Text>
            </View>
            <View style={styles.metaItem}>
              <Ionicons name="speedometer-outline" size={12} color={theme.colors.textSecondary} />
              <Text style={styles.metaText}>Response: {formatDuration(response_duration)}</Text>
            </View>
          </View>
          {incident.name_of_responder && (
            <View style={styles.metaItem}>
              <Ionicons name="person-outline" size={12} color={theme.colors.textSecondary} />
              <Text style={styles.metaText}>Responder: {incident.name_of_responder}</Text>
            </View>
          )}
        </View>
        <Ionicons name="chevron-forward" size={20} color={theme.colors.textSecondary} />
      </TouchableOpacity>
    );
  };

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backButton}
          accessibilityLabel="Go back"
          accessibilityRole="button"
        >
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Closed Today</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.summaryBanner}>
        <Ionicons name="checkmark-done-circle" size={24} color={theme.colors.success} />
        <Text style={styles.summaryText}>
          {incidents?.length || 0} incidents closed today
        </Text>
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      ) : incidents && incidents.length > 0 ? (
        <FlatList
          data={incidents}
          renderItem={renderIncident}
          keyExtractor={(item) => item.incident.id.toString()}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          style={{ flex: 1 }}
        />
      ) : (
        <View style={styles.emptyContainer}>
          <Ionicons name="document-text-outline" size={64} color={theme.colors.textSecondary} />
          <Text style={styles.emptyText}>No incidents closed today</Text>
          <Text style={styles.emptySubtext}>Completed incidents will appear here</Text>
        </View>
      )}
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  backButton: { padding: 8 },
  headerTitle: { fontSize: 18, fontWeight: '700', color: theme.colors.text },
  // Success-tinted banner background paired with the success text below it -
  // follows this app's existing token+alpha convention (see typeButtonSelected
  // in IncidentTaggingScreen) since there's no dedicated pastel-tint token.
  summaryBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.success + '20', padding: 16, gap: 12, marginHorizontal: 16, marginTop: 16, borderRadius: 12 },
  summaryText: { color: theme.colors.success, fontWeight: '600', fontSize: 16 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listContent: { padding: 16 },
  incidentCard: { backgroundColor: theme.colors.card, padding: 12, borderRadius: 12, marginBottom: 12, borderWidth: 1, borderColor: theme.colors.border, flexDirection: 'row', alignItems: 'center' },
  severityIndicator: { width: 4, height: '100%', borderRadius: 2, marginRight: 12, minHeight: 60 },
  incidentInfo: { flex: 1, marginRight: 8 },
  incidentHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  incidentTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text, flex: 1 },
  incidentSubtitle: { fontSize: 12, color: theme.colors.textSecondary, marginBottom: 6 },
  incidentMeta: { flexDirection: 'row', gap: 16, flexWrap: 'wrap' },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 11, color: theme.colors.textSecondary },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  emptyText: { fontSize: 18, fontWeight: '600', color: theme.colors.text, marginTop: 16 },
  emptySubtext: { fontSize: 14, color: theme.colors.textSecondary, marginTop: 4 },
});

export default ClosedTodayScreen;
