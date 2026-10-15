import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { router } from 'expo-router';
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps';
import {
  useGetBroadcastsQuery,
  useGetQRFAssignedIncidentsQuery,
  useGetQRFEscalationQueueQuery,
  useGetClosedTodayIncidentsQuery,
  useGetUserInfoQuery,
  useAcceptIncidentMutation,
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import { Incident } from '../../../types';

import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { TourTarget } from '../../tutor/TourTarget';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { ShiftCheckInCard } from '../../shared/components/ShiftCheckInCard';
import { AttendanceCard } from '../../shared/components/AttendanceCard';

const QRFDashboardScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);
  const { data: broadcasts } = useGetBroadcastsQuery();
  // This is a screen people sit and watch for a new job — pollingInterval (on
  // top of the focus/reconnect refetch every query already gets) keeps the
  // queue and the assigned list current without a manual pull, in ms.
  const { data: incidents, isLoading: incidentsLoading } = useGetQRFAssignedIncidentsQuery(undefined, { pollingInterval: 30000, skipPollingIfUnfocused: true});
  const { data: queue, isLoading: queueLoading } = useGetQRFEscalationQueueQuery(undefined, { pollingInterval: 30000, skipPollingIfUnfocused: true});
  const { data: closedToday } = useGetClosedTodayIncidentsQuery();
  const { data: userInfo } = useGetUserInfoQuery();
  const [acceptIncident, { isLoading: isAccepting }] = useAcceptIncidentMutation();

  const broadcastCount = broadcasts?.length || 0;
  const closedTodayCount = closedToday?.length || 0;
  const queueItems = queue || [];

  // G4: "qrf" was missing here - a QRF member's own self-filed report (e.g.
  // the Camera Grid's own panic-alert button) always fell through to the
  // generic 'Unknown Unit' fallback below, no matter what the alert was
  // actually about, since its report_type is genuinely "qrf" and nothing
  // ever handed that back a real label.
  const REPORT_TYPE_LABELS: Record<string, string> = {
    access_control: 'Access Control',
    surveillance: 'Surveillance',
    crowd_control: 'Crowd Control',
    traffic: 'Traffic',
    qrf: 'Quick Response',
  };

  const handleAccept = async (incidentId: number) => {
    try {
      await acceptIncident(incidentId).unwrap();
      Alert.alert('Accepted', 'Incident claimed and added to your assignments.');
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Failed to accept incident.');
    }
  };

    const initialRegion = {
        latitude: userInfo?.current_location?.latitude || 9.0596301,
        longitude: userInfo?.current_location?.longitude || 7.4855197,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
    };

  const assignedIncidents = incidents?.slice(0, 5) || [];

  const getSeverityColor = (severity: string) => {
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
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  const handleIncidentPress = (incident: Incident) => {
    router.push({
      pathname: '/(app)/qrfIncidentDetail',
      params: { id: incident.id.toString() },
    });
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader
        title="QRF Operations"
        subtitle="Rapid Response Center"
        icon="shield-checkmark"
        notificationCount={broadcastCount}
        userAvatar={user?.avatar}
      />

      <View style={styles.statsContainer}>
        <StatCard count={incidents?.length ?? 0} label="Active Tasks" color={theme.colors.error} />
        <StatCard count={closedTodayCount} label="Closed Today" color={theme.colors.success} />
      </View>

      <View style={styles.emergencyRow}>
        <TouchableOpacity
          style={styles.sosButton}
          onPress={() => router.push('/(app)/emergencyPush')}
          accessibilityLabel="SOS, send emergency alert"
          accessibilityRole="button"
        >
          <Ionicons name="alert-circle" size={24} color={theme.colors.white} />
          <Text style={styles.buttonText}>SOS</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.backupButton}
          onPress={() => router.push('/(app)/emergencyPush')}
          accessibilityLabel="Request backup"
          accessibilityRole="button"
        >
          <Ionicons name="people" size={24} color={theme.colors.white} />
          <Text style={styles.buttonText}>BACKUP</Text>
        </TouchableOpacity>
      </View>

      <AttendanceCard />

      <ShiftCheckInCard />

      <TourTarget id="qrf.queue">
      <DashboardSection title="QRF Escalation Queue">
        {queueLoading ? (
          <ActivityIndicator color={theme.colors.primary} style={styles.loader} />
        ) : queueItems.length > 0 ? (
          queueItems.map((inc) => (
            <View key={inc.id} style={styles.incidentCard}>
              <View style={[styles.severityIndicator, { backgroundColor: getSeverityColor(inc.severity) }]} />
              <View style={styles.incidentInfo}>
                <View style={styles.incidentHeader}>
                  <Text style={styles.incidentTitle} numberOfLines={1}>{inc.type}</Text>
                  <StatusBadge
                    label={REPORT_TYPE_LABELS[inc.report_type || ''] || 'Unknown Unit'}
                    type="warning"
                  />
                </View>
                <Text style={styles.incidentSubtitle} numberOfLines={1}>{inc.description}</Text>
                <View style={styles.incidentMeta}>
                  <View style={styles.metaItem}>
                    <Ionicons name="time-outline" size={12} color={theme.colors.textSecondary} />
                    <Text style={styles.metaText}>{formatDate(inc.created_at)}</Text>
                  </View>
                </View>
              </View>
              <TouchableOpacity
                style={styles.acceptBtn}
                onPress={() => handleAccept(inc.id)}
                disabled={isAccepting}
                accessibilityLabel={`Accept incident ${inc.type}`}
                accessibilityRole="button"
              >
                <Text style={styles.acceptBtnText}>ACCEPT</Text>
              </TouchableOpacity>
            </View>
          ))
        ) : (
          <Text style={styles.emptyText}>No escalated incidents waiting</Text>
        )}
      </DashboardSection>
      </TourTarget>

      <TourTarget id="qrf.assignments">
      <DashboardSection
        title="Critical Assignments"
        actionText="View All"
        onActionPress={() => router.push('/(app)/incidentHistory')}
      >
        {incidentsLoading ? (
          <ActivityIndicator color={theme.colors.primary} style={styles.loader} />
        ) : assignedIncidents.length > 0 ? (
          assignedIncidents.map((inc) => (
            <TouchableOpacity
              key={inc.id}
              style={styles.incidentCard}
              onPress={() => handleIncidentPress(inc)}
              accessibilityLabel={`View incident ${inc.type}, ${inc.status}`}
              accessibilityRole="button"
            >
              <View style={[styles.severityIndicator, { backgroundColor: getSeverityColor(inc.severity) }]} />
              <View style={styles.incidentInfo}>
                <View style={styles.incidentHeader}>
                  <Text style={styles.incidentTitle} numberOfLines={1}>{inc.type}</Text>
                  <StatusBadge
                    label={inc.status.toUpperCase()}
                    type={inc.severity === 'critical' ? 'error' : 'warning'}
                  />
                </View>
                <Text style={styles.incidentSubtitle} numberOfLines={1}>{inc.description}</Text>
                <View style={styles.incidentMeta}>
                  <View style={styles.metaItem}>
                    <Ionicons name="time-outline" size={12} color={theme.colors.textSecondary} />
                    <Text style={styles.metaText}>{formatDate(inc.created_at)}</Text>
                  </View>
                  {inc.incident_location?.address && (
                    <View style={styles.metaItem}>
                      <Ionicons name="location-outline" size={12} color={theme.colors.textSecondary} />
                      <Text style={styles.metaText} numberOfLines={1}>{inc.incident_location.address}</Text>
                    </View>
                  )}
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          ))
        ) : (
          <Text style={styles.emptyText}>No assigned incidents</Text>
        )}
      </DashboardSection>
      </TourTarget>

      <DashboardSection title="Tactical Map">
        <View style={styles.mapContainer}>
          <MapView
            provider={PROVIDER_GOOGLE}
            style={styles.map}
            initialRegion={initialRegion}
            mapType="hybrid"
          >
            {assignedIncidents.filter(inc => !!inc.incident_location?.latitude && !!inc.incident_location?.longitude).map(inc => (
              <Marker
                key={inc.id}
                coordinate={{
                  latitude: inc.incident_location?.latitude || 9.0596301,
                  longitude: inc.incident_location?.longitude || 7.4855197,
                }}
                title={inc.type}
                pinColor={inc.severity === 'critical' ? 'red' : inc.severity === 'moderate' ? 'orange' : 'green'}
              />
            ))}
          </MapView>
        </View>
      </DashboardSection>

      <DashboardSection title="Quick Links">
        <ActionGrid items={[
          { icon: "document-text", iconColor: theme.colors.success, title: "Report", subtitle: "Field Entry", href: "/(app)/reports", tourId: "incident.report_button" },
          { icon: "notifications", iconColor: theme.colors.warning, title: "Broadcasts", subtitle: "Alerts Feed", href: "/(app)/notifications" },
          { icon: "settings", iconColor: theme.colors.textSecondary, title: "Config", subtitle: "App settings", href: "/(app)/settings" },
          { icon: "star", iconColor: theme.colors.warning, title: "My Team", subtitle: "Lead duties", href: "/(app)/myLeadership", tourId: "team.my_team" },
          { icon: "map", iconColor: "#8B5CF6", title: "Central Map", subtitle: "Live operations map", href: "/(app)/centralMap", tourId: "qrf.map_tile" }, // #8B5CF6 (violet) has no matching theme token and isn't a status color - left as a deliberate decorative accent
          { icon: "time", iconColor: theme.colors.error, title: "Incident History", subtitle: "Past Incidents", href: "/(app)/qrfIncidentHistory", tourId: "qrf.history_tile" },
        ]} />
      </DashboardSection>

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsContainer: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 16 },
  emergencyRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginBottom: 20 },
  sosButton: { flex: 1, backgroundColor: theme.colors.error, padding: 16, borderRadius: 12, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8, elevation: 4 },
  backupButton: { flex: 1, backgroundColor: theme.colors.warning, padding: 16, borderRadius: 12, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8, elevation: 4 },
  buttonText: { color: theme.colors.white, fontWeight: '900', fontSize: 16 },
  incidentCard: { backgroundColor: theme.colors.card, padding: 12, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border, flexDirection: 'row', alignItems: 'center' },
  severityIndicator: { width: 4, height: '100%', borderRadius: 2, marginRight: 12, minHeight: 50 },
  incidentInfo: { flex: 1, marginRight: 8 },
  incidentHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  incidentTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text, flex: 1 },
  incidentSubtitle: { fontSize: 12, color: theme.colors.textSecondary, marginBottom: 6 },
  incidentMeta: { flexDirection: 'row', gap: 12, flexWrap: 'wrap' },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 11, color: theme.colors.textSecondary },
  mapContainer: { height: 220, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.border },
  map: { ...StyleSheet.absoluteFillObject },
  emptyText: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },
  loader: { padding: 20 },
  acceptBtn: { backgroundColor: theme.colors.success, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  acceptBtnText: { color: theme.colors.white, fontWeight: '800', fontSize: 12 },
});

export default QRFDashboardScreen;
