import { useGetActiveUsersQuery } from '../../../state/hooks/useGetActiveUsersQuery';
import React, { useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, Modal,
  ActivityIndicator, Alert, FlatList, TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSelector } from 'react-redux';
import {
  useGetSpecialRoleAssignmentsQuery,
  useCreateSpecialRoleAssignmentMutation,
  useDeleteSpecialRoleAssignmentMutation,
  useSetRosterLeadMutation,
  useUnsetRosterLeadMutation,
} from '../../../state/features/apiSlice';
import { RootState } from '../../../state/store';
import { User } from '../../../types';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';

// Labels for every role that can appear on a roster row. Only ROSTER_ROLES can
// be added by Admin; the rest are shown when they already exist (roles
// recorded from reports, and the retired specialist tags).
const ROLE_LABELS: Record<string, string> = {
  gideon: 'Gideon',
  monitoring_evaluation: 'M&E',
  surveillance: 'Surveillance',
  access_control: 'Access Control',
  traffic_unit: 'Traffic Unit',
  crowd_control: 'Crowd Control',
  quick_response: 'Quick Response (QRF)',
  transport_lead: 'Transport Lead',
  transport_dispatcher: 'Transport Dispatcher',
  transport_coordinator: 'Transport Coordinator',
  transport_conductor: 'Transport Conductor',
  qrf: 'QRF (Specialist)',
  medical: 'Medical',
  k9: 'K9 Unit',
  vip_detail: 'VIP Detail',
  intel: 'Intelligence',
  crowd: 'Crowd Control (Specialist)',
  comms: 'Comms Officer',
  logistics: 'Logistics',
};

// The main roles Admin can put someone in. While this operation is active the
// person holds the role in the app; it ends with the operation.
const ROSTER_ROLES = [
  'surveillance', 'access_control', 'traffic_unit', 'crowd_control', 'quick_response',
  'transport_lead', 'transport_dispatcher', 'transport_coordinator', 'transport_conductor',
];

// Retired specialist tags — no longer addable and they give no role; existing
// rows are still listed so Admin can remove them.
const RETIRED_TAGS = ['qrf', 'medical', 'k9', 'vip_detail', 'intel', 'crowd', 'comms', 'logistics'];

// Transport already has its own real commanding role (transport_lead, a
// directly granted role with authority over every dispatcher/coordinator/
// conductor on the operation — see AuthMiddlewareTransportLead and
// isTransportLead in pkg/transport/api). The generic roster "team lead" star
// below only ever unlocks OTHER, unrelated features (broadcast/chat/incident
// scope, and the separate personnel shift-scheduling module) — nothing in
// the transport domain itself (routes, vehicles, transport duty shifts) ever
// reads it. Showing a star that looks like it grants transport authority but
// doesn't was confirmed misleading (tracker C17) and removed for these roles,
// rather than left to imply power it doesn't have.
const NO_LEAD_STAR_ROLES = ['transport_lead', 'transport_dispatcher', 'transport_coordinator', 'transport_conductor'];

const roleLabel = (role: string) => ROLE_LABELS[role] || role;

interface RosterEntry {
  id: number;
  role: string;
  user_id: number;
  user?: { firstname?: string; lastname?: string; user_name?: string };
  assigned_by_id: number;
  is_lead: boolean;
}

export default function OperationRosterScreen() {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { opId, opTitle } = useLocalSearchParams<{ opId: string; opTitle: string }>();
  const parsedOpId = Number(opId || 0);
  const { selectedRole } = useSelector((state: RootState) => state.auth);
  // Roster management (add/remove/set lead) is Admin-only — Gideon can view
  // the roster but no longer manages it, even for operations they're
  // assigned to.
  const canManage = selectedRole === 'admin';

  const {
    data: assignments = [],
    isLoading,
    refetch,
  } = useGetSpecialRoleAssignmentsQuery(parsedOpId, { skip: !parsedOpId });
  const { data: users = [] } = useGetActiveUsersQuery(undefined, { skip: !canManage });
  const [createAssignment, { isLoading: isCreating }] = useCreateSpecialRoleAssignmentMutation();
  const [deleteAssignment] = useDeleteSpecialRoleAssignmentMutation();
  const [setLead] = useSetRosterLeadMutation();
  const [unsetLead] = useUnsetRosterLeadMutation();

  const [showAddModal, setShowAddModal] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [selRole, setSelRole] = useState<string | null>(null);
  const [selUser, setSelUser] = useState<User | null>(null);
  const [search, setSearch] = useState('');
  // Safety net, not a fix for a confirmed bug: true only once Android has
  // actually finished presenting the popup (Modal's own onShow, not a
  // guessed delay), so a tap that lands before it's fully up - e.g. a very
  // fast reopen right after the previous add - can't be read as a pick.
  const [modalReady, setModalReady] = useState(false);

  const roster = assignments as RosterEntry[];

  const grouped = useMemo(() => {
    const onRoster = roster.filter((a) => ROSTER_ROLES.includes(a.role));
    const retired = roster.filter((a) => RETIRED_TAGS.includes(a.role));
    const other = roster.filter((a) => !ROSTER_ROLES.includes(a.role) && !RETIRED_TAGS.includes(a.role));
    return { onRoster, retired, other };
  }, [roster]);

  const filteredUsers = useMemo(() => {
    if (!search.trim()) return users;
    const q = search.toLowerCase();
    return users.filter((u) => u.name.toLowerCase().includes(q));
  }, [users, search]);

  const resetModal = () => {
    setSelRole(null);
    setSelUser(null);
    setStep(1);
    setSearch('');
    setModalReady(false);
  };

  const handleConfirmAdd = async () => {
    if (!selRole || !selUser) return;
    try {
      await createAssignment({ role: selRole, user_id: Number(selUser.id), operation_id: parsedOpId }).unwrap();
      setShowAddModal(false);
      resetModal();
    } catch (e: any) {
      Alert.alert('Error', e?.data?.message || 'Failed to add this person to the roster.');
    }
  };

  const handleRemove = (entry: RosterEntry) => {
    Alert.alert('Remove from Roster', `Remove this ${roleLabel(entry.role)} entry?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteAssignment(entry.id).unwrap();
          } catch (e: any) {
            Alert.alert('Error', e?.data?.message || 'Failed to remove this entry.');
          }
        },
      },
    ]);
  };

  const handleToggleLead = async (entry: RosterEntry) => {
    try {
      if (entry.is_lead) {
        await unsetLead(entry.id).unwrap();
      } else {
        await setLead(entry.id).unwrap();
      }
    } catch (e: any) {
      Alert.alert('Error', e?.data?.message || 'Failed to update team lead.');
    }
  };

  const renderEntry = (entry: RosterEntry) => {
    const userName = entry.user
      ? `${entry.user.firstname ?? ''} ${entry.user.lastname ?? ''}`.trim() || entry.user.user_name
      : `User #${entry.user_id}`;
    return (
      <View key={entry.id} style={styles.entryCard}>
        <View style={styles.entryIcon}>
          <Ionicons name="person" size={16} color={theme.colors.primary} />
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.entryName}>{userName}</Text>
          <Text style={styles.entryRole}>
            {roleLabel(entry.role)}
            {entry.is_lead ? ' · Team lead' : ''}
          </Text>
        </View>
        {/* G10: this used to only exclude the 4 transport roles (C17) -
            it still let the star be set on rows that were never actually,
            deliberately rostered at all: the "Recorded from Reports" group
            (added automatically when someone's report was linked to this
            operation, not a real assignment) and the "Old Specialist Tags"
            group (retired, grant no role). Restricting to ROSTER_ROLES
            keeps it only on rows someone genuinely, deliberately put on
            this roster. */}
        {canManage && ROSTER_ROLES.includes(entry.role) && !NO_LEAD_STAR_ROLES.includes(entry.role) && (
          <TouchableOpacity
            onPress={() => handleToggleLead(entry)}
            style={styles.removeBtn}
            accessibilityLabel={entry.is_lead ? `Remove ${userName} as team lead` : `Make ${userName} team lead`}
            accessibilityRole="button"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons
              name={entry.is_lead ? 'star' : 'star-outline'}
              size={20}
              color={entry.is_lead ? theme.colors.warning : theme.colors.textSecondary}
            />
          </TouchableOpacity>
        )}
        {canManage && (
          <TouchableOpacity
            onPress={() => handleRemove(entry)}
            style={styles.removeBtn}
            accessibilityLabel={`Remove ${userName} from roster`}
            accessibilityRole="button"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="close-circle" size={20} color={theme.colors.error} />
          </TouchableOpacity>
        )}
      </View>
    );
  };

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
          <Text style={styles.title}>Operation Roster</Text>
          <Text style={styles.subtitle} numberOfLines={1}>{opTitle || `Operation #${opId}`}</Text>
        </View>
        <TouchableOpacity
          onPress={() => refetch()}
          style={styles.refreshBtn}
          accessibilityLabel="Refresh roster"
          accessibilityRole="button"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Ionicons name="refresh" size={20} color={theme.colors.primary} />
        </TouchableOpacity>
      </View>

      {isLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      ) : (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <Text style={styles.sectionTitle}>On the Roster · {grouped.onRoster.length}</Text>
          <Text style={styles.sectionHint}>
            These people hold their role in the app while this operation is active. Tap the star to make someone the team lead for their role.
          </Text>
          {grouped.onRoster.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="people-outline" size={28} color={theme.colors.textSecondary} />
              <Text style={styles.emptyText}>No one is on the roster for this operation yet.</Text>
            </View>
          ) : (
            grouped.onRoster.map(renderEntry)
          )}

          {grouped.other.length > 0 && (
            <>
              <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Recorded from Reports · {grouped.other.length}</Text>
              <Text style={styles.sectionHint}>Added automatically when their report was linked to this operation.</Text>
              {grouped.other.map(renderEntry)}
            </>
          )}

          {grouped.retired.length > 0 && (
            <>
              <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Old Specialist Tags · {grouped.retired.length}</Text>
              <Text style={styles.sectionHint}>These tags are retired and give no role. Remove them.</Text>
              {grouped.retired.map(renderEntry)}
            </>
          )}
        </ScrollView>
      )}

      {canManage && (
        <TouchableOpacity
          style={styles.fab}
          onPress={() => { resetModal(); setShowAddModal(true); }}
          activeOpacity={0.85}
          accessibilityLabel="Add to roster"
          accessibilityRole="button"
        >
          <Ionicons name="add" size={22} color={theme.colors.white} />
          <Text style={styles.fabText}>Add to Roster</Text>
        </TouchableOpacity>
      )}

      <Modal
        visible={showAddModal}
        animationType="slide"
        onRequestClose={() => setShowAddModal(false)}
        onShow={() => setModalReady(true)}
      >
        <SafeAreaView style={styles.modalSafe}>
          <View style={styles.modalHeader}>
            <TouchableOpacity
              onPress={() => { setShowAddModal(false); resetModal(); }}
              accessibilityLabel="Close"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="close" size={22} color={theme.colors.text} />
            </TouchableOpacity>
            <Text style={styles.modalTitle}>{step === 1 ? 'Select Role' : 'Select Personnel'}</Text>
            <Text style={styles.modalStep}>Step {step}/2</Text>
          </View>

          {step === 1 && (
            <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
              {ROSTER_ROLES.map((tag) => (
                <TouchableOpacity
                  key={tag}
                  style={[styles.roleRow, selRole === tag && styles.roleRowSelected]}
                  onPress={() => { setSelRole(tag); setStep(2); }}
                  disabled={!modalReady}
                  accessibilityLabel={roleLabel(tag)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: selRole === tag }}
                >
                  <Text style={styles.roleRowName}>{roleLabel(tag)}</Text>
                  <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}

          {step === 2 && (
            <>
              <View style={styles.searchBar}>
                <Ionicons name="search" size={15} color={theme.colors.textSecondary} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search personnel…"
                  placeholderTextColor={theme.colors.textSecondary}
                  value={search}
                  onChangeText={setSearch}
                />
              </View>
              <FlatList
                data={filteredUsers}
                keyExtractor={(item) => item.id}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={[styles.roleRow, selUser?.id === item.id && styles.roleRowSelected]}
                    onPress={() => setSelUser(item)}
                    accessibilityLabel={`Select ${item.name}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: selUser?.id === item.id }}
                  >
                    <Text style={styles.roleRowName}>{item.name}</Text>
                    {selUser?.id === item.id && <Ionicons name="checkmark-circle" size={18} color={theme.colors.success} />}
                  </TouchableOpacity>
                )}
                contentContainerStyle={{ paddingBottom: 100 }}
              />
              {selUser && (
                <View style={styles.confirmFooter}>
                  <TouchableOpacity
                    style={[styles.confirmBtn, isCreating && { opacity: 0.6 }]}
                    onPress={handleConfirmAdd}
                    disabled={isCreating}
                    accessibilityLabel="Add to roster"
                    accessibilityRole="button"
                  >
                    {isCreating ? <ActivityIndicator size="small" color={theme.colors.white} /> : (
                      <Text style={styles.confirmBtnText}>Add to Roster</Text>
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
  title: { fontSize: 20, fontWeight: '800', color: theme.colors.text },
  subtitle: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  refreshBtn: { padding: 8, borderRadius: 10, backgroundColor: `${theme.colors.primary}15` },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 100 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: theme.colors.text, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 },
  sectionHint: { fontSize: 12, color: theme.colors.textSecondary, marginBottom: 12 },

  emptyCard: {
    alignItems: 'center', paddingVertical: 28, paddingHorizontal: 20, gap: 8,
    backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border,
  },
  emptyText: { fontSize: 13, color: theme.colors.textSecondary, textAlign: 'center' },

  entryCard: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card,
    borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: theme.colors.border,
  },
  entryIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: `${theme.colors.primary}15`, alignItems: 'center', justifyContent: 'center' },
  entryName: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  entryRole: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  removeBtn: { padding: 4 },

  fab: {
    position: 'absolute', bottom: 20, right: 16, left: 16,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: theme.colors.primary, borderRadius: 14, paddingVertical: 14,
  },
  fabText: { color: theme.colors.white, fontWeight: '700', fontSize: 14 },

  modalSafe: { flex: 1, backgroundColor: theme.colors.background },
  modalHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: theme.colors.border,
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  modalStep: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary },

  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.colors.card,
    borderRadius: 12, margin: 16, paddingHorizontal: 14, paddingVertical: 10,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  searchInput: { flex: 1, fontSize: 14, color: theme.colors.text },

  roleRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: theme.colors.border,
  },
  roleRowSelected: { backgroundColor: `${theme.colors.primary}08` },
  roleRowName: { fontSize: 15, fontWeight: '600', color: theme.colors.text },

  confirmFooter: {
    position: 'absolute', bottom: 0, left: 0, right: 0, padding: 16,
    backgroundColor: theme.colors.card, borderTopWidth: 1, borderTopColor: theme.colors.border,
  },
  confirmBtn: { paddingVertical: 14, borderRadius: 12, backgroundColor: theme.colors.primary, alignItems: 'center' },
  confirmBtnText: { color: theme.colors.white, fontWeight: '700', fontSize: 15 },
});
