import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme, AppTheme } from '../../../theme/useAppTheme';
import { useGetIncidentsByTeamLeadQuery } from '../../../state/features/apiSlice';

// Shared Components
import { ScreenContainer } from '../components/ScreenContainer';
import { AppHeader } from '../components/AppHeader';
import { DashboardSection } from '../components/DashboardSection';
import { StatCard } from '../components/StatCard';
import { ActionRow } from '../components/ActionRow';

// C2c: the Team Lead equivalent of the Unit Head's own incident list
// (UnitHeadIncidentScreen) - everyone this person currently leads, on
// whichever operations they're leading right now. Deliberately read-only: a
// Team Lead's authority to actually close/escalate one of these incidents is
// already enforced per-incident on the existing incidentHistory screen
// (authorizeCloseIncident/EscalateIncidentToQRF already recognize a Team
// Lead) - this screen only needed to fix the missing VISIBILITY gap.
const TeamIncidentsScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { data: incidents = [], isLoading, isError } = useGetIncidentsByTeamLeadQuery();

  const openCount = incidents.filter((i) => i.status === 'Open' || i.status === 'In Progress' || i.status === 'Pending').length;
  const resolvedCount = incidents.filter((i) => i.status === 'Resolved' || i.status === 'Closed').length;

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Team Incidents" subtitle="Reports filed by people you lead" icon="warning" showBackButton />

      <View style={styles.statsRow}>
        <StatCard count={incidents.length} label="Total" color={theme.colors.info} />
        <StatCard count={openCount} label="Open" color={theme.colors.error} />
        <StatCard count={resolvedCount} label="Resolved" color={theme.colors.success} />
      </View>

      <DashboardSection title="Reports">
        {isLoading ? (
          <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 20 }} />
        ) : isError ? (
          <Text style={styles.empty}>Could not load your team incidents. Pull to refresh or try again later.</Text>
        ) : incidents.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="checkmark-done-circle-outline" size={32} color={theme.colors.textSecondary} />
            <Text style={styles.empty}>No incidents filed by anyone you currently lead.</Text>
          </View>
        ) : (
          incidents.map((inc) => (
            <ActionRow
              key={inc.id}
              icon={inc.status === 'Open' || inc.status === 'In Progress' || inc.status === 'Pending' ? 'alert-circle' : 'checkmark-circle'}
              iconColor={inc.status === 'Open' || inc.status === 'In Progress' || inc.status === 'Pending' ? theme.colors.error : theme.colors.success}
              title={inc.type}
              subtitle={`${inc.severity.toUpperCase()} • ${inc.creator?.firstname || 'Unknown'} ${inc.creator?.lastname || ''} • ${new Date(inc.created_at).toLocaleDateString()}`}
              href="/(app)/incidentHistory"
            />
          ))
        )}
      </DashboardSection>
    </ScreenContainer>
  );
};

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    statsRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginBottom: 8 },
    empty: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },
    emptyState: { alignItems: 'center', paddingVertical: 20 },
  });

export default TeamIncidentsScreen;
