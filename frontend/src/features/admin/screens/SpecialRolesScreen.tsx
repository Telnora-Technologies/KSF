import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useGetSpecialRoleAssignmentsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import { theme as staticTheme } from '../../../theme/theme';
import type { AppTheme } from '../../../theme/theme';

// Roles Overview (read-only). Who holds which role, across ALL operations, with
// a count per role. People are added to or removed from an operation on that
// operation's own Roster screen (tick many people at once, copy another
// operation's roster, set the team lead) - this screen used to offer a slower
// one-at-a-time Assign/Remove of its own, which is gone.
//
// Module-level, so it can't call useAppTheme(). Roles whose color matches a
// semantic token reference `staticTheme` (those four tokens are identical in
// light and dark mode); the rest are a hand-picked distinguishing palette
// across 9 roles with no matching token.
const SPECIAL_ROLES = [
  { id: 'surveillance', label: 'Surveillance', fullName: 'Surveillance', icon: 'eye-outline' as const, color: '#06B6D4' },
  { id: 'access_control', label: 'Access Control', fullName: 'Access Control', icon: 'shield-checkmark-outline' as const, color: '#8B5CF6' },
  { id: 'traffic_unit', label: 'Traffic Unit', fullName: 'Traffic Unit', icon: 'car-outline' as const, color: staticTheme.colors.warning },
  { id: 'crowd_control', label: 'Crowd Control', fullName: 'Crowd Control', icon: 'people-outline' as const, color: '#F97316' },
  { id: 'quick_response', label: 'Quick Response', fullName: 'Quick Response (QRF)', icon: 'flash-outline' as const, color: staticTheme.colors.error },
  { id: 'transport_lead', label: 'Transport Lead', fullName: 'Transport Lead', icon: 'bus-outline' as const, color: staticTheme.colors.info },
  { id: 'transport_dispatcher', label: 'Transport Dispatcher', fullName: 'Transport Dispatcher', icon: 'radio-outline' as const, color: '#0EA5E9' },
  { id: 'transport_coordinator', label: 'Transport Coordinator', fullName: 'Transport Coordinator', icon: 'map-outline' as const, color: staticTheme.colors.success },
  { id: 'transport_conductor', label: 'Transport Conductor', fullName: 'Transport Conductor', icon: 'person-outline' as const, color: '#84CC16' },
] as const;

interface RoleAssignment {
  id: number;
  role: string;
  user_id: number;
  user?: { firstname?: string; lastname?: string; user_name?: string };
  operation_id: number;
  operation?: { name?: string; status?: string };
  is_lead?: boolean;
}

// A role this screen has no definition for (e.g. a retired specialist tag) still
// has to render, not silently drop the row.
const formatRoleLabel = (roleId: string) =>
  roleId.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

const AssignmentCard = ({ assignment, theme }: { assignment: RoleAssignment; theme: AppTheme }) => {
  const s = useMemo(() => createStyles(theme), [theme]);
  const knownRole = SPECIAL_ROLES.find((r) => r.id === assignment.role);
  const role = knownRole || { fullName: formatRoleLabel(assignment.role), icon: 'briefcase-outline' as const, color: theme.colors.textSecondary };
  const userName = assignment.user
    ? `${assignment.user.firstname ?? ''} ${assignment.user.lastname ?? ''}`.trim() || assignment.user.user_name
    : 'Unknown';
  return (
    <View style={[s.assignCard, { borderLeftColor: role.color }]}>
      <View style={[s.assignIcon, { backgroundColor: `${role.color}20` }]}>
        <Ionicons name={role.icon} size={18} color={role.color} />
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={s.assignRoleName}>{role.fullName}{assignment.is_lead ? ' · Team lead' : ''}</Text>
        <Text style={s.assignUserName}>{userName}</Text>
        <Text style={s.assignOpName} numberOfLines={1}>↳ {assignment.operation?.name || 'Unknown operation'}</Text>
      </View>
    </View>
  );
};

export default function SpecialRolesScreen() {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { data: allAssignments = [], isLoading, error } = useGetSpecialRoleAssignmentsQuery();
  // Only people on operations that are running right now: a role is held while its operation is active,
  // so rows left over on finished, scheduled or cancelled operations are neither counted nor listed.
  const assignments = useMemo(
    () => allAssignments.filter((a: RoleAssignment) => String(a.operation?.status || '').toLowerCase() === 'active'),
    [allAssignments],
  );

  const roleStats = useMemo(() => {
    const counts: Record<string, number> = {};
    assignments.forEach((a: RoleAssignment) => { counts[a.role] = (counts[a.role] || 0) + 1; });
    return counts;
  }, [assignments]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backBtn}
          accessibilityLabel="Go back"
          accessibilityRole="button"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.title}>Roles Overview</Text>
          <Text style={styles.subtitle}>Who holds which role on the operations running now</Text>
        </View>
      </View>

      {isLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.loadingText}>Loading data…</Text>
        </View>
      ) : (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <TouchableOpacity
            style={styles.manageCard}
            onPress={() => router.push('/(app)/rosterPicker')}
            activeOpacity={0.85}
            accessibilityLabel="Manage a roster"
            accessibilityRole="button"
          >
            <Ionicons name="people" size={20} color={theme.colors.primary} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.manageTitle}>To add or remove people, open an operation&apos;s Roster</Text>
              <Text style={styles.manageSub}>Tick many people at once, or copy another operation&apos;s roster.</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
          </TouchableOpacity>

          <Text style={styles.sectionTitle}>Role Overview</Text>
          <View style={styles.roleGrid}>
            {SPECIAL_ROLES.map((role) => (
              <View key={role.id} style={[styles.roleChip, { borderColor: role.color }]}>
                <View style={[styles.roleChipIcon, { backgroundColor: `${role.color}20` }]}>
                  <Ionicons name={role.icon} size={14} color={role.color} />
                </View>
                <Text style={styles.roleChipLabel}>{role.label}</Text>
                <Text style={[styles.roleChipCount, { color: role.color }]}>{roleStats[role.id] || 0}</Text>
              </View>
            ))}
          </View>

          <Text style={styles.sectionTitle}>Active Assignments · {assignments.length}</Text>
          {error ? (
            <View style={styles.emptyCard}>
              <Ionicons name="cloud-offline-outline" size={36} color={theme.colors.textSecondary} />
              <Text style={styles.emptyTitle}>Failed to load assignments</Text>
              <Text style={styles.emptySub}>Please try again shortly.</Text>
            </View>
          ) : assignments.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="shield-outline" size={36} color={theme.colors.textSecondary} />
              <Text style={styles.emptyTitle}>No role assignments yet</Text>
              <Text style={styles.emptySub}>Open an operation&apos;s Roster to put people in roles. They hold a role while the operation is active.</Text>
            </View>
          ) : (
            assignments.map((a: RoleAssignment) => <AssignmentCard key={a.id} assignment={a} theme={theme} />)
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 },
  backBtn: { padding: 6 },
  title: { fontSize: 22, fontWeight: '800', color: theme.colors.text, letterSpacing: -0.4 },
  subtitle: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },

  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingText: { marginTop: 12, fontSize: 14, color: theme.colors.textSecondary },

  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 32 },
  sectionTitle: {
    fontSize: 13, fontWeight: '700', color: theme.colors.text,
    textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 12, marginTop: 4,
  },

  manageCard: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: `${theme.colors.primary}10`,
    borderRadius: 12, padding: 14, marginBottom: 20, borderWidth: 1, borderColor: `${theme.colors.primary}30`,
  },
  manageTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  manageSub: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },

  roleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 },
  roleChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 8,
    borderRadius: 10, borderWidth: 1.5, backgroundColor: theme.colors.card,
  },
  roleChipIcon: { width: 26, height: 26, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  roleChipLabel: { fontSize: 12, fontWeight: '700', color: theme.colors.text },
  roleChipCount: { fontSize: 16, fontWeight: '800', marginLeft: 4 },

  assignCard: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card,
    borderRadius: 12, padding: 14, marginBottom: 10,
    borderLeftWidth: 3, borderWidth: 1, borderColor: theme.colors.border,
  },
  assignIcon: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  assignRoleName: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  assignUserName: { fontSize: 14, fontWeight: '800', color: theme.colors.primary, marginTop: 2 },
  assignOpName: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },

  emptyCard: {
    alignItems: 'center', paddingVertical: 48, paddingHorizontal: 32,
    backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, gap: 10,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  emptySub: { fontSize: 13, color: theme.colors.textSecondary, textAlign: 'center', lineHeight: 20 },
});
