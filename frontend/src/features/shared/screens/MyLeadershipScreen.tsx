import React, { useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Alert, ScrollView, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSelector } from 'react-redux';
import type { RootState } from '../../../state/store';
import {
  useGetMyLeadershipDashboardQuery,
  useGetMyTeammatesQuery,
  useGetOversightTeamsQuery,
  useEscalateIncidentToQRFMutation,
  useUpdateIncidentStatusMutation,
} from '../../../state/features/apiSlice';
import { LeadershipGroup, OversightTeams } from '../../../types';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';

// Shared Components
import { ScreenContainer } from '../components/ScreenContainer';
import { AppHeader } from '../components/AppHeader';
import { StatusBadge } from '../components/StatusBadge';
import { OnlineDot, useOnlineIds } from '../components/OnlineDot';
import { TourTarget } from '../../tutor/TourTarget';

// Mirrors OperationRosterScreen's ROLE_LABELS so the same names read
// consistently wherever a roster role appears.
const ROLE_LABELS: Record<string, string> = {
  monitoring_evaluation: 'M&E',
  surveillance: 'Surveillance',
  access_control: 'Access Control',
  traffic_unit: 'Traffic Unit',
  crowd_control: 'Crowd Control',
  quick_response: 'Quick Response (QRF)',
  gideon: 'Gideon',
  team_member: 'Team member',
  transport_lead: 'Transport Lead',
  transport_dispatcher: 'Transport Dispatcher',
  transport_coordinator: 'Transport Coordinator',
  transport_conductor: 'Transport Conductor',
};

const roleLabel = (role: string) => ROLE_LABELS[role] || role;

const severityType = (severity: string): 'success' | 'warning' | 'error' | 'neutral' => {
  if (severity === 'critical') return 'error';
  if (severity === 'moderate') return 'warning';
  return 'neutral';
};

const statusType = (status: string): 'success' | 'warning' | 'error' | 'neutral' => {
  if (status === 'Closed') return 'success';
  if (status === 'Open' || status === 'Pending') return 'warning';
  return 'neutral';
};

// One person on a team: a green/grey dot for whether their app is open right now,
// a star for the lead, and their name.
const MemberChip: React.FC<{ member: { user_id: number; name: string; is_lead: boolean }; styles: ReturnType<typeof createStyles>; theme: AppTheme }> = ({
  member,
  styles,
  theme,
}) => {
  const online = useOnlineIds();
  return (
    <View style={[styles.memberChip, { borderColor: theme.colors.border }]}>
      <OnlineDot online={online.has(member.user_id)} size={8} userId={member.user_id} />
      {member.is_lead && <Ionicons name="star" size={11} color={theme.colors.warning} style={{ marginRight: 4 }} />}
      <Text style={[styles.memberChipText, { color: theme.colors.text }]}>{member.name || `User #${member.user_id}`}</Text>
    </View>
  );
};
const GroupCard: React.FC<{ group: LeadershipGroup; styles: ReturnType<typeof createStyles>; theme: AppTheme }> = ({
  group,
  styles,
  theme,
}) => {
  const [escalateIncident, { isLoading: isEscalating }] = useEscalateIncidentToQRFMutation();
  const [updateStatus, { isLoading: isClosing }] = useUpdateIncidentStatusMutation();
  const [actingIncidentId, setActingIncidentId] = useState<number | null>(null);

  const handleEscalate = async (incidentId: number) => {
    setActingIncidentId(incidentId);
    try {
      await escalateIncident(incidentId).unwrap();
    } catch (e: any) {
      Alert.alert('Error', e?.data?.message || 'Failed to escalate this incident.');
    } finally {
      setActingIncidentId(null);
    }
  };

  const handleClose = async (incidentId: number) => {
    setActingIncidentId(incidentId);
    try {
      await updateStatus({ id: incidentId, payload: { status: 'Closed' } }).unwrap();
    } catch (e: any) {
      Alert.alert('Error', e?.data?.message || 'Failed to close this incident.');
    } finally {
      setActingIncidentId(null);
    }
  };

  return (
    <View style={[styles.card, { borderColor: theme.colors.border, backgroundColor: theme.colors.card }]}>
      <View style={styles.cardHeader}>
        <Ionicons name="flag" size={18} color={theme.colors.primary} />
        <View style={{ marginLeft: 10, flex: 1 }}>
          <Text style={[styles.opName, { color: theme.colors.text }]} numberOfLines={1}>
            {group.operation_name || `Operation #${group.operation_id}`}
          </Text>
          <Text style={[styles.roleLine, { color: theme.colors.textSecondary }]}>
            {roleLabel(group.role)} lead · {group.members.length} on the team
          </Text>
        </View>
      </View>

      <Text style={[styles.sectionLabel, { color: theme.colors.textSecondary }]}>Team</Text>
      <TourTarget id="team.members">
      <View style={styles.membersRow}>
        {group.members.map((m) => (
          <MemberChip key={m.user_id} member={m} styles={styles} theme={theme} />
        ))}
      </View>
      </TourTarget>

      <Text style={[styles.sectionLabel, { color: theme.colors.textSecondary, marginTop: 14 }]}>
        Incidents · {group.incidents.length}
      </Text>
      {group.incidents.length === 0 ? (
        <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>
          No one on this team has filed a report for this operation yet.
        </Text>
      ) : (
        group.incidents.map((inc) => {
          const isActing = actingIncidentId === inc.id && (isEscalating || isClosing);
          const isClosed = inc.status === 'Closed';
          return (
            <View key={inc.id} style={[styles.incidentRow, { borderColor: theme.colors.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.incidentDesc, { color: theme.colors.text }]} numberOfLines={2}>
                  {inc.description}
                </Text>
                <Text style={[styles.incidentMeta, { color: theme.colors.textSecondary }]}>
                  {inc.creator?.firstname ?? ''} {inc.creator?.lastname ?? ''} · {new Date(inc.created_at).toLocaleString()}
                </Text>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
                  <StatusBadge label={inc.severity} type={severityType(inc.severity)} />
                  <StatusBadge label={inc.status} type={statusType(inc.status)} />
                  {inc.escalated_to_qrf && <StatusBadge label="Escalated" type="neutral" />}
                </View>
              </View>
              {!isClosed && (
                <View style={{ gap: 6 }}>
                  {!inc.escalated_to_qrf && (
                    <Text
                      style={[styles.actionLink, { color: theme.colors.primary }]}
                      onPress={() => !isActing && handleEscalate(inc.id)}
                    >
                      {isActing ? '…' : 'Escalate'}
                    </Text>
                  )}
                  <Text
                    style={[styles.actionLink, { color: theme.colors.error }]}
                    onPress={() => !isActing && handleClose(inc.id)}
                  >
                    {isActing ? '…' : 'Close'}
                  </Text>
                </View>
              )}
            </View>
          );
        })
      )}
    </View>
  );
};

// A plain team member's view: who they are working with on each operation
// they are rostered on. Read-only - no scheduling, incidents or map links,
// those stay on the lead view.
const TeammateCard: React.FC<{ group: LeadershipGroup; styles: ReturnType<typeof createStyles>; theme: AppTheme }> = ({
  group,
  styles,
  theme,
}) => (
  <View style={[styles.card, { borderColor: theme.colors.border, backgroundColor: theme.colors.card }]}>
    <View style={styles.cardHeader}>
      <Ionicons name="people" size={18} color={theme.colors.primary} />
      <View style={{ marginLeft: 10, flex: 1 }}>
        <Text style={[styles.opName, { color: theme.colors.text }]} numberOfLines={1}>
          {group.operation_name || `Operation #${group.operation_id}`}
        </Text>
        <Text style={[styles.roleLine, { color: theme.colors.textSecondary }]}>
          {roleLabel(group.role)} · {group.members.length} on the team
        </Text>
      </View>
    </View>
    <Text style={[styles.sectionLabel, { color: theme.colors.textSecondary }]}>Team</Text>
    <TourTarget id="team.members">
    <View style={styles.membersRow}>
      {group.members.map((m) => (
        <MemberChip key={m.user_id} member={m} styles={styles} theme={theme} />
      ))}
    </View>
    </TourTarget>
  </View>
);

// M&E's overview: the M&E team itself, then every team on every running operation, grouped by
// operation. Names only and read-only; the Online dot / last seen follows each person.
const OversightView: React.FC<{ data: OversightTeams; styles: ReturnType<typeof createStyles>; theme: AppTheme }> = ({
  data,
  styles,
  theme,
}) => {
  const byOperation = new Map<number, { name: string; groups: OversightTeams['operation_groups'] }>();
  data.operation_groups.forEach((g) => {
    const entry = byOperation.get(g.operation_id) || { name: g.operation_name || `Operation #${g.operation_id}`, groups: [] };
    entry.groups.push(g);
    byOperation.set(g.operation_id, entry);
  });
  return (
    <>
      <TourTarget id="me.team_card"><View style={[styles.card, { borderColor: theme.colors.border, backgroundColor: theme.colors.card }]}>
        <View style={styles.cardHeader}>
          <Ionicons name="people" size={18} color={theme.colors.primary} />
          <View style={{ marginLeft: 10, flex: 1 }}>
            <Text style={[styles.opName, { color: theme.colors.text }]}>M&E team</Text>
            <Text style={[styles.roleLine, { color: theme.colors.textSecondary }]}>{data.monitoring_team.length} on the team</Text>
          </View>
        </View>
        <View style={styles.membersRow}>
          {data.monitoring_team.map((m) => (
            <MemberChip key={m.user_id} member={m} styles={styles} theme={theme} />
          ))}
          {data.monitoring_team.length === 0 && (
            <Text style={[styles.emptyText, { color: theme.colors.textSecondary }]}>No M&E accounts yet.</Text>
          )}
        </View>
      </View></TourTarget>
      {byOperation.size === 0 ? (
        <Text style={[styles.emptyText, { color: theme.colors.textSecondary, marginTop: 24 }]}>
          No teams on a running operation right now.
        </Text>
      ) : (
        [...byOperation.entries()].map(([opId, op]) => (
          <TourTarget key={opId} id="me.operation_teams"><View style={[styles.card, { borderColor: theme.colors.border, backgroundColor: theme.colors.card }]}>
            <View style={styles.cardHeader}>
              <Ionicons name="flag" size={18} color={theme.colors.primary} />
              <Text style={[styles.opName, { color: theme.colors.text, marginLeft: 10, flex: 1 }]} numberOfLines={1}>
                {op.name}
              </Text>
            </View>
            {op.groups.map((g, i) => (
              <View key={`-${i}`} style={{ marginTop: i === 0 ? 0 : 14 }}>
                <Text style={[styles.sectionLabel, { color: theme.colors.textSecondary }]}>
                  {roleLabel(g.role)} · {g.members.length}
                </Text>
                <View style={styles.membersRow}>
                  {g.members.map((m) => (
                    <MemberChip key={m.user_id} member={m} styles={styles} theme={theme} />
                  ))}
                </View>
              </View>
            ))}
          </View></TourTarget>
        ))
      )}
    </>
  );
};

const MyLeadershipScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);
  const isME = selectedRole === 'monitoring_evaluation';
  const { data: oversight, isError: oversightError } = useGetOversightTeamsQuery(undefined, { skip: !isME });
  const { data: groups = [], isLoading: isLoadingLead, isError } = useGetMyLeadershipDashboardQuery();
  const { data: teammateGroups = [], isLoading: isLoadingMates } = useGetMyTeammatesQuery();
  const isLoading = isLoadingLead || isLoadingMates;
  // Teams the person is on but does not lead.
  const memberOnlyGroups = teammateGroups.filter(
    (tg) => !groups.some((g) => g.operation_id === tg.operation_id && g.role === tg.role),
  );

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader
        title="My Team"
        subtitle={isME ? 'The M&E team and every team on a running operation' : 'Lead duties for this operation'}
        icon="star"
        showBackButton
      />

      {isME ? (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {oversight ? (
            <OversightView data={oversight} styles={styles} theme={theme} />
          ) : oversightError ? (
            <Text style={[styles.emptyText, { color: theme.colors.error, textAlign: 'center', marginTop: 40 }]}>
              Could not load the team overview. Try again later.
            </Text>
          ) : (
            <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 40 }} />
          )}
        </ScrollView>
      ) : isLoading ? (
        <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 40 }} />
      ) : isError ? (
        <Text style={[styles.emptyText, { color: theme.colors.error, textAlign: 'center', marginTop: 40 }]}>
          Could not load your leadership groups. Pull to refresh or try again later.
        </Text>
      ) : groups.length === 0 && memberOnlyGroups.length > 0 ? (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {memberOnlyGroups.map((g) => (
            <TeammateCard key={`${g.operation_id}-${g.role}`} group={g} styles={styles} theme={theme} />
          ))}
        </ScrollView>
      ) : groups.length === 0 ? (
        <View style={styles.emptyState}>
          <Ionicons name="star-outline" size={32} color={theme.colors.textSecondary} />
          <Text style={[styles.emptyText, { color: theme.colors.textSecondary, marginTop: 8 }]}>
            You aren&apos;t on a team for any operation right now.
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent} refreshControl={undefined}>
          {/* CreateShiftScreen already builds its own picker from every team this
              person leads (see its own useGetMyLeadershipDashboardQuery call), so
              one button here covers every group above — no per-group link needed. */}
          <TouchableOpacity
            style={[styles.scheduleButton, { backgroundColor: theme.colors.primary }]}
            onPress={() => router.push('/(app)/createShift')}
            accessibilityLabel="Schedule a Shift"
            accessibilityRole="button"
          >
            <Ionicons name="calendar" size={18} color={theme.colors.white} />
            <Text style={styles.scheduleButtonText}>Schedule a Shift</Text>
          </TouchableOpacity>
          {/* C2c: the Team Lead equivalent of a Unit Head's own incident
              list - everyone this person currently leads, same "one button
              covers every group" reasoning as Schedule a Shift above. */}
          <TouchableOpacity
            style={[styles.scheduleButton, { backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border, marginTop: 12 }]}
            onPress={() => router.push('/(app)/teamIncidents')}
            accessibilityLabel="View Team Incidents"
            accessibilityRole="button"
          >
            <Ionicons name="warning" size={18} color={theme.colors.text} />
            <Text style={[styles.scheduleButtonText, { color: theme.colors.text }]}>View Team Incidents</Text>
          </TouchableOpacity>
          {/* Same "one button covers every group" reasoning as the two above -
              owner decision: any Team Lead, whatever their role, should be
              able to see where their team currently is, not just Admin/Gideon
              or the one role (crowd_control) that happened to have its own
              map screen already. */}
          <TouchableOpacity
            style={[styles.scheduleButton, { backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border, marginTop: 12 }]}
            onPress={() => router.push('/(app)/teamMap')}
            accessibilityLabel="View Team Map"
            accessibilityRole="button"
          >
            <Ionicons name="map" size={18} color={theme.colors.text} />
            <Text style={[styles.scheduleButtonText, { color: theme.colors.text }]}>View Team Map</Text>
          </TouchableOpacity>
          {groups.map((g) => (
            <GroupCard key={`${g.operation_id}-${g.role}`} group={g} styles={styles} theme={theme} />
          ))}
          {memberOnlyGroups.map((g) => (
            <TeammateCard key={`m-${g.operation_id}-${g.role}`} group={g} styles={styles} theme={theme} />
          ))}
        </ScrollView>
      )}
    </ScreenContainer>
  );
};

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    scrollContent: { paddingHorizontal: 20, paddingBottom: 40 },
    scheduleButton: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
      borderRadius: 12, paddingVertical: 14, marginTop: 16,
    },
    scheduleButtonText: { color: theme.colors.white, fontWeight: '700', fontSize: 15 },
    emptyState: { alignItems: 'center', marginTop: 60, paddingHorizontal: 32 },
    emptyText: { fontSize: 13, textAlign: 'center' },
    card: { borderWidth: 1, borderRadius: 16, padding: 16, marginTop: 16 },
    cardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
    opName: { fontSize: 16, fontWeight: '800' },
    roleLine: { fontSize: 12, marginTop: 2 },
    sectionLabel: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
    membersRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
    memberChip: {
      flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 20,
      paddingHorizontal: 10, paddingVertical: 5,
    },
    memberChipText: { fontSize: 12, fontWeight: '600' },
    incidentRow: {
      flexDirection: 'row', borderTopWidth: 1, paddingTop: 10, marginTop: 10, gap: 12,
    },
    incidentDesc: { fontSize: 14, fontWeight: '700' },
    incidentMeta: { fontSize: 11, marginTop: 2 },
    actionLink: { fontSize: 12, fontWeight: '800', textAlign: 'right' },
  });

export default MyLeadershipScreen;
