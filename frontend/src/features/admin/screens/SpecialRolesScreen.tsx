import { useGetActiveUsersQuery } from '../../../state/hooks/useGetActiveUsersQuery';
import React, { useState, useMemo } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, Modal,
  ActivityIndicator, Alert, Platform, FlatList, TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import {
  useGetOperationsQuery,
  useGetSpecialRoleAssignmentsQuery,
  useCreateSpecialRoleAssignmentMutation,
  useDeleteSpecialRoleAssignmentMutation,
} from '../../../state/features/apiSlice';
import { User } from '../../../types';
import { useAppTheme } from '../../../theme/useAppTheme';
import { theme as staticTheme } from '../../../theme/theme';
import type { AppTheme } from '../../../theme/theme';

// ─── Roster role definitions ─────────────────────────────────────────────────
// The main roles Admin can put someone in for an operation. While that
// operation is active, the person holds this role in the app; it ends with the
// operation. (The old specialist tags — QRF, Medical, K9, ... — were retired.)
// This array is module-level (built once, not per-render), so it can't call
// useAppTheme(). Roles whose color happens to match a semantic token
// (warning/error/info/success) reference `staticTheme` directly — those four
// tokens are identical in light and dark mode, so this is safe. The rest are
// a hand-picked distinguishing palette across 9 roles with no matching token;
// left as literals with a comment rather than force them onto four semantic
// colors that would blur role identity with alert/status meaning.
const SPECIAL_ROLES = [
  // no theme token for this cyan — one of nine distinct role-identity colors
  { id: 'surveillance', label: 'Surveillance', fullName: 'Surveillance', icon: 'eye-outline' as const, color: '#06B6D4', description: 'Camera monitoring and surveillance logging' },
  // no theme token for this violet — one of nine distinct role-identity colors
  { id: 'access_control', label: 'Access Control', fullName: 'Access Control', icon: 'shield-checkmark-outline' as const, color: '#8B5CF6', description: 'Gates, badges, VIP passes and visitor entry' },
  { id: 'traffic_unit', label: 'Traffic Unit', fullName: 'Traffic Unit', icon: 'car-outline' as const, color: staticTheme.colors.warning, description: 'Vehicle entry, parking and traffic control' },
  // no theme token for this orange — one of nine distinct role-identity colors
  { id: 'crowd_control', label: 'Crowd Control', fullName: 'Crowd Control', icon: 'people-outline' as const, color: '#F97316', description: 'Crowd management and barrier control' },
  { id: 'quick_response', label: 'Quick Response', fullName: 'Quick Response (QRF)', icon: 'flash-outline' as const, color: staticTheme.colors.error, description: 'Rapid response to critical incidents' },
  { id: 'transport_lead', label: 'Transport Lead', fullName: 'Transport Lead', icon: 'bus-outline' as const, color: staticTheme.colors.info, description: 'Runs the transport programme' },
  // no theme token for this sky blue — one of nine distinct role-identity colors
  { id: 'transport_dispatcher', label: 'Transport Dispatcher', fullName: 'Transport Dispatcher', icon: 'radio-outline' as const, color: '#0EA5E9', description: 'Dispatches vehicles and routes' },
  { id: 'transport_coordinator', label: 'Transport Coordinator', fullName: 'Transport Coordinator', icon: 'map-outline' as const, color: staticTheme.colors.success, description: 'Coordinates routes and schedules' },
  // no theme token for this lime — one of nine distinct role-identity colors
  { id: 'transport_conductor', label: 'Transport Conductor', fullName: 'Transport Conductor', icon: 'person-outline' as const, color: '#84CC16', description: 'On the vehicle, reports its status' },
] as const;

type SpecialRoleId = typeof SPECIAL_ROLES[number]['id'];

interface RoleAssignment {
  id: number;
  role: SpecialRoleId;
  user_id: number;
  user?: { firstname?: string; lastname?: string; user_name?: string };
  operation_id: number;
  operation?: { name?: string };
}

// ─── Assignment Card ──────────────────────────────────────────────────────────
// Fallback for roles this screen doesn't have a specialist definition for —
// standard operational roles (crowd_control, transport_lead, etc.) get
// auto-recorded onto an operation's roster from their reports (see
// EnsureOperationRosterEntry on the backend), not manually assigned here, so
// they won't match SPECIAL_ROLES. Render them generically instead of
// silently dropping the row.
const formatRoleLabel = (roleId: string) =>
  roleId.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

const AssignmentCard = ({
  assignment, onRemove, theme,
}: { assignment: RoleAssignment; onRemove: (a: RoleAssignment) => void; theme: AppTheme }) => {
  const s = useMemo(() => createStyles(theme), [theme]);
  const knownRole = SPECIAL_ROLES.find(r => r.id === assignment.role);
  const role = knownRole || {
    fullName: formatRoleLabel(assignment.role),
    icon: 'briefcase-outline' as const,
    color: theme.colors.textSecondary,
  };
  const userName = assignment.user ? `${assignment.user.firstname ?? ''} ${assignment.user.lastname ?? ''}`.trim() || assignment.user.user_name : 'Unknown';
  return (
    <View style={[s.assignCard, { borderLeftColor: role.color }]}>
      <View style={[s.assignIcon, { backgroundColor: `${role.color}20` }]}>
        <Ionicons name={role.icon} size={18} color={role.color} />
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={s.assignRoleName}>{role.fullName}</Text>
        <Text style={s.assignUserName}>{userName}</Text>
        <Text style={s.assignOpName} numberOfLines={1}>↳ {assignment.operation?.name || 'Unknown operation'}</Text>
      </View>
      <TouchableOpacity
        onPress={() => onRemove(assignment)}
        style={s.removeBtn}
        accessibilityLabel={`Remove ${role.fullName} assignment for ${userName}`}
        accessibilityRole="button"
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
      >
        <Ionicons name="close-circle" size={20} color={theme.colors.error} />
      </TouchableOpacity>
    </View>
  );
};

// ─── Main Screen ─────────────────────────────────────────────────────────────
export default function SpecialRolesScreen() {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const { data: users = [], isLoading: usersLoading } = useGetActiveUsersQuery();
  const { data: operations = [], isLoading: operationsLoading } = useGetOperationsQuery();
  const { data: assignments = [], isLoading: assignmentsLoading, error: assignmentsError } = useGetSpecialRoleAssignmentsQuery();
  const [createAssignment, { isLoading: isCreating }] = useCreateSpecialRoleAssignmentMutation();
  const [deleteAssignment] = useDeleteSpecialRoleAssignmentMutation();
  const loading = usersLoading || operationsLoading || assignmentsLoading;

  const [showAssignModal, setShowAssignModal] = useState(false);

  // Assign modal state
  const [selRole, setSelRole] = useState<SpecialRoleId | null>(null);
  const [selUser, setSelUser] = useState<User | null>(null);
  const [selOp, setSelOp] = useState<any | null>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [search, setSearch] = useState('');

  const filteredUsers = useMemo(() => {
    if (!search.trim()) return users;
    const q = search.toLowerCase();
    return users.filter(u => u.name.toLowerCase().includes(q));
  }, [users, search]);

  // An operation that has already ended (completed/archived/cancelled) is
  // left off this picker entirely — adding someone to an ended operation's
  // roster is refused by the backend now (C15). A still-active operation
  // with a future event date is unaffected: pre-assigning personnel to it is
  // intentional, not a bug, and it stays in this list exactly as before.
  const assignableOperations = useMemo(
    () => operations.filter((op) => !['Completed', 'Archived', 'Cancelled'].includes(op.status)),
    [operations]
  );

  const handleConfirmAssign = async () => {
    if (!selRole || !selUser || !selOp) {
      Alert.alert('Incomplete', 'Please complete all steps.');
      return;
    }
    try {
      await createAssignment({
        role: selRole,
        user_id: Number(selUser.id),
        operation_id: Number(selOp.id),
      }).unwrap();
      setShowAssignModal(false);
      resetModal();
      Alert.alert('Assigned', `${selUser.name} assigned as ${SPECIAL_ROLES.find(r => r.id === selRole)?.fullName} for ${selOp.title}.`);
    } catch (e: any) {
      Alert.alert('Error', e?.data?.message || 'Failed to save the assignment. Please try again.');
    }
  };

  const resetModal = () => {
    setSelRole(null);
    setSelUser(null);
    setSelOp(null);
    setStep(1);
    setSearch('');
  };

  const handleRemove = (a: RoleAssignment) => {
    const role = SPECIAL_ROLES.find(r => r.id === a.role);
    Alert.alert('Remove Assignment', `Remove this ${role?.fullName} assignment?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove', style: 'destructive', onPress: async () => {
          try {
            await deleteAssignment(a.id).unwrap();
          } catch (e: any) {
            Alert.alert('Error', e?.data?.message || 'Failed to remove the assignment.');
          }
        }
      },
    ]);
  };

  const roleStats = useMemo(() => {
    const counts: Record<string, number> = {};
    assignments.forEach((a: RoleAssignment) => { counts[a.role] = (counts[a.role] || 0) + 1; });
    return counts;
  }, [assignments]);

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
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
          <Text style={styles.title}>Special Roles</Text>
          <Text style={styles.subtitle}>Put people in a role for an operation</Text>
        </View>
        <TouchableOpacity
          style={styles.addBtn}
          onPress={() => { setShowAssignModal(true); setStep(1); }}
          activeOpacity={0.8}
          accessibilityLabel="Assign special role"
          accessibilityRole="button"
        >
          <Ionicons name="add" size={20} color={theme.colors.white} />
          <Text style={styles.addBtnText}>Assign</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.loadingText}>Loading data…</Text>
        </View>
      ) : (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

          {/* Role overview grid */}
          <Text style={styles.sectionTitle}>Role Overview</Text>
          <View style={styles.roleGrid}>
            {SPECIAL_ROLES.map(role => (
              <View key={role.id} style={[styles.roleChip, { borderColor: role.color }]}>
                <View style={[styles.roleChipIcon, { backgroundColor: `${role.color}20` }]}>
                  <Ionicons name={role.icon} size={14} color={role.color} />
                </View>
                <Text style={styles.roleChipLabel}>{role.label}</Text>
                <Text style={[styles.roleChipCount, { color: role.color }]}>{roleStats[role.id] || 0}</Text>
              </View>
            ))}
          </View>

          {/* Current assignments */}
          <Text style={styles.sectionTitle}>
            Active Assignments · {assignments.length}
          </Text>
          {assignmentsError ? (
            <View style={styles.emptyCard}>
              <Ionicons name="cloud-offline-outline" size={36} color={theme.colors.textSecondary} />
              <Text style={styles.emptyTitle}>Failed to load assignments</Text>
              <Text style={styles.emptySub}>Please try again shortly.</Text>
            </View>
          ) : assignments.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="shield-outline" size={36} color={theme.colors.textSecondary} />
              <Text style={styles.emptyTitle}>No special role assignments yet</Text>
              <Text style={styles.emptySub}>Tap &quot;Assign&quot; to put someone in a role for an operation. They hold that role while the operation is active.</Text>
            </View>
          ) : (
            assignments.map((a: RoleAssignment) => (
              <AssignmentCard key={a.id} assignment={a} onRemove={handleRemove} theme={theme} />
            ))
          )}
        </ScrollView>
      )}

      {/* Assignment modal */}
      <Modal visible={showAssignModal} animationType="slide" onRequestClose={() => setShowAssignModal(false)}>
        <SafeAreaView style={styles.modalSafe}>
          {/* Modal header */}
          <View style={styles.modalHeader}>
            <TouchableOpacity
              onPress={() => { setShowAssignModal(false); resetModal(); }}
              accessibilityLabel="Close assignment dialog"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="close" size={22} color={theme.colors.text} />
            </TouchableOpacity>
            <Text style={styles.modalTitle}>
              {step === 1 ? 'Select Role' : step === 2 ? 'Select Personnel' : 'Select Operation'}
            </Text>
            <Text style={styles.modalStep}>Step {step}/3</Text>
          </View>

          {/* Step progress */}
          <View style={styles.stepBar}>
            {[1, 2, 3].map(s => (
              <View key={s} style={[styles.stepDot, step >= s && styles.stepDotActive]} />
            ))}
          </View>

          {/* Step 1: Choose role */}
          {step === 1 && (
            <ScrollView contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
              <Text style={styles.modalInstruction}>Choose the role for this assignment:</Text>
              {SPECIAL_ROLES.map(role => (
                <TouchableOpacity
                  key={role.id}
                  style={[styles.roleRow, selRole === role.id && styles.roleRowSelected]}
                  onPress={() => { setSelRole(role.id); setStep(2); }}
                  activeOpacity={0.8}
                  accessibilityLabel={`Select role ${role.fullName}`}
                  accessibilityRole="button"
                >
                  <View style={[styles.roleRowIcon, { backgroundColor: `${role.color}20` }]}>
                    <Ionicons name={role.icon} size={20} color={role.color} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={styles.roleRowName}>{role.fullName}</Text>
                    <Text style={styles.roleRowDesc}>{role.description}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          {/* Step 2: Choose user */}
          {step === 2 && (
            <>
              <View style={styles.modalSearchBar}>
                <Ionicons name="search" size={15} color={theme.colors.textSecondary} />
                <TextInput
                  style={styles.modalSearchInput}
                  placeholder="Search personnel…"
                  placeholderTextColor={theme.colors.textSecondary}
                  value={search}
                  onChangeText={setSearch}
                />
              </View>
              <FlatList
                data={filteredUsers}
                keyExtractor={item => item.id}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={[styles.roleRow, selUser?.id === item.id && styles.roleRowSelected]}
                    onPress={() => { setSelUser(item); setStep(3); }}
                    activeOpacity={0.8}
                    accessibilityLabel={`Select personnel ${item.name}`}
                    accessibilityRole="button"
                  >
                    <View style={[styles.roleRowIcon, { backgroundColor: `${theme.colors.primary}15` }]}>
                      <Ionicons name="person" size={18} color={theme.colors.primary} />
                    </View>
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text style={styles.roleRowName}>{item.name}</Text>
                      <Text style={styles.roleRowDesc}>{(item as any).role || 'Personnel'}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
                  </TouchableOpacity>
                )}
                contentContainerStyle={{ paddingBottom: 40 }}
                ListEmptyComponent={<View style={{ padding: 32, alignItems: 'center' }}><Text style={{ color: theme.colors.textSecondary }}>No personnel found</Text></View>}
              />
            </>
          )}

          {/* Step 3: Choose operation */}
          {step === 3 && (
            <>
              <View style={styles.selectionSummary}>
                <View style={styles.selSumItem}>
                  <Ionicons name={SPECIAL_ROLES.find(r => r.id === selRole)?.icon || 'star'} size={14} color={theme.colors.primary} />
                  <Text style={styles.selSumText}>{SPECIAL_ROLES.find(r => r.id === selRole)?.fullName}</Text>
                </View>
                <View style={styles.selSumItem}>
                  <Ionicons name="person" size={14} color={theme.colors.primary} />
                  <Text style={styles.selSumText}>{selUser?.name}</Text>
                </View>
              </View>
              <FlatList
                data={assignableOperations}
                keyExtractor={item => item.id}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={[styles.roleRow, selOp?.id === item.id && styles.roleRowSelected]}
                    onPress={() => setSelOp(item)}
                    activeOpacity={0.8}
                    accessibilityLabel={`Select operation ${item.title}`}
                    accessibilityRole="button"
                  >
                    <View style={[styles.roleRowIcon, { backgroundColor: `${theme.colors.success}15` }]}>
                      <Ionicons name="layers" size={18} color={theme.colors.success} />
                    </View>
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text style={styles.roleRowName}>{item.title}</Text>
                      <Text style={styles.roleRowDesc}>OP-{item.id} · {item.status}</Text>
                    </View>
                    {selOp?.id === item.id && <Ionicons name="checkmark-circle" size={20} color={theme.colors.success} />}
                  </TouchableOpacity>
                )}
                contentContainerStyle={{ paddingBottom: 100 }}
                ListEmptyComponent={<View style={{ padding: 32, alignItems: 'center' }}><Text style={{ color: theme.colors.textSecondary }}>No active or upcoming operations to assign to</Text></View>}
              />
              {selOp && (
                <View style={styles.confirmFooter}>
                  <TouchableOpacity
                    style={[styles.confirmBtn, isCreating && { opacity: 0.6 }]}
                    onPress={handleConfirmAssign}
                    activeOpacity={0.85}
                    disabled={isCreating}
                    accessibilityLabel="Confirm assignment"
                    accessibilityRole="button"
                  >
                    {isCreating ? (
                      <ActivityIndicator size="small" color={theme.colors.white} />
                    ) : (
                      <>
                        <Ionicons name="checkmark-circle" size={18} color={theme.colors.white} />
                        <Text style={styles.confirmBtnText}>Confirm Assignment</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </>
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 },
  backBtn: { padding: 6 },
  title: { fontSize: 22, fontWeight: '800', color: theme.colors.text, letterSpacing: -0.4 },
  subtitle: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  addBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: theme.colors.primary, borderRadius: 10,
    paddingHorizontal: 12, paddingVertical: 8,
    ...Platform.select({ ios: { shadowColor: theme.colors.primary, shadowOpacity: 0.3, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } }, android: { elevation: 4 } }),
  },
  addBtnText: { fontSize: 13, fontWeight: '700', color: theme.colors.white },

  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingText: { marginTop: 12, fontSize: 14, color: theme.colors.textSecondary },

  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 32 },
  sectionTitle: {
    fontSize: 13, fontWeight: '700', color: theme.colors.text,
    textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 12, marginTop: 4,
  },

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
  removeBtn: { padding: 4 },

  emptyCard: {
    alignItems: 'center', paddingVertical: 48, paddingHorizontal: 32,
    backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, gap: 10,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  emptySub: { fontSize: 13, color: theme.colors.textSecondary, textAlign: 'center', lineHeight: 20 },

  // Modal
  modalSafe: { flex: 1, backgroundColor: theme.colors.background },
  modalHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: theme.colors.border,
  },
  modalTitle: { fontSize: 17, fontWeight: '800', color: theme.colors.text },
  modalStep: { fontSize: 13, fontWeight: '600', color: theme.colors.textSecondary },
  stepBar: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 12, justifyContent: 'center' },
  stepDot: { width: 32, height: 4, borderRadius: 2, backgroundColor: `${theme.colors.textSecondary}30` },
  stepDotActive: { backgroundColor: theme.colors.primary },
  modalContent: { padding: 16 },
  modalInstruction: { fontSize: 14, color: theme.colors.textSecondary, marginBottom: 14 },
  modalSearchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: theme.colors.card, borderRadius: 12,
    margin: 16, paddingHorizontal: 14, paddingVertical: Platform.OS === 'ios' ? 11 : 8,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  modalSearchInput: { flex: 1, fontSize: 14, color: theme.colors.text },

  roleRow: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: theme.colors.border,
  },
  roleRowSelected: { backgroundColor: `${theme.colors.primary}08` },
  roleRowIcon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  roleRowName: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  roleRowDesc: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },

  selectionSummary: {
    flexDirection: 'row', gap: 10, padding: 12, margin: 12,
    backgroundColor: `${theme.colors.primary}08`,
    borderRadius: 10, borderWidth: 1, borderColor: `${theme.colors.primary}20`,
  },
  selSumItem: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  selSumText: { fontSize: 13, fontWeight: '600', color: theme.colors.text },

  confirmFooter: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    padding: 16, backgroundColor: theme.colors.card,
    borderTopWidth: 1, borderTopColor: theme.colors.border,
  },
  confirmBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 14, borderRadius: 12, backgroundColor: theme.colors.primary,
    ...Platform.select({ ios: { shadowColor: theme.colors.primary, shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } }, android: { elevation: 6 } }),
  },
  confirmBtnText: { fontSize: 15, fontWeight: '700', color: theme.colors.white },
});
