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
  useLazyGetSpecialRoleAssignmentsQuery,
  useGetOperationsQuery,
  useCreateSpecialRoleAssignmentMutation,
  useDeleteSpecialRoleAssignmentMutation,
  useSetRosterLeadMutation,
  useUnsetRosterLeadMutation,
} from '../../../state/features/apiSlice';
import { RootState } from '../../../state/store';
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
  const [createAssignment] = useCreateSpecialRoleAssignmentMutation();
  const [deleteAssignment] = useDeleteSpecialRoleAssignmentMutation();
  const [setLead] = useSetRosterLeadMutation();
  const [unsetLead] = useUnsetRosterLeadMutation();

  const { data: allOperations = [] } = useGetOperationsQuery(undefined, { skip: !canManage });
  const [fetchSourceRoster, { isFetching: isLoadingSource }] = useLazyGetSpecialRoleAssignmentsQuery();

  const [showAddModal, setShowAddModal] = useState(false);
  // 'role' = pick a role (or copy from another operation), 'people' = tick many
  // people for that role, 'copyPick' = pick the operation to copy from,
  // 'copyPreview' = tick which of its people to copy.
  const [step, setStep] = useState<'role' | 'people' | 'copyPick' | 'copyPreview'>('role');
  const [selRole, setSelRole] = useState<string | null>(null);
  const [selUsers, setSelUsers] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState<{ done: number; total: number } | null>(null);
  const [copySource, setCopySource] = useState<{ id: number; title: string } | null>(null);
  const [copyItems, setCopyItems] = useState<{ key: string; role: string; userId: number; name: string; already: boolean }[]>([]);
  const [selCopy, setSelCopy] = useState<Set<string>>(new Set());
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
    setSelUsers(new Set());
    setStep('role');
    setSearch('');
    setAdding(null);
    setCopySource(null);
    setCopyItems([]);
    setSelCopy(new Set());
    setModalReady(false);
  };

  const userNameById = (id: number) => users.find((u) => Number(u.id) === id)?.name || `User #${id}`;

  // People already on this roster for the role being filled (they cannot be added twice).
  const alreadyForRole = useMemo(
    () => new Set(roster.filter((a) => a.role === selRole).map((a) => a.user_id)),
    [roster, selRole],
  );
  const selectableUsers = filteredUsers.filter((u) => !alreadyForRole.has(Number(u.id)));
  const allFilteredSelected = selectableUsers.length > 0 && selectableUsers.every((u) => selUsers.has(u.id));

  const toggleUser = (id: string) =>
    setSelUsers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleSelectAll = () =>
    setSelUsers((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) selectableUsers.forEach((u) => next.delete(u.id));
      else selectableUsers.forEach((u) => next.add(u.id));
      return next;
    });

  // Adds each person one after another with the normal single-add request, so
  // one failure never stops the rest, and reports exactly what happened.
  const addMany = async (items: { role: string; userId: number }[], alreadyCount = 0) => {
    let added = 0;
    const failed: string[] = [];
    setAdding({ done: 0, total: items.length });
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      try {
        await createAssignment({ role: it.role, user_id: it.userId, operation_id: parsedOpId }).unwrap();
        added++;
      } catch (e: any) {
        failed.push(`${userNameById(it.userId)} (${roleLabel(it.role)}): ${e?.data?.message || 'could not be added'}`);
      }
      setAdding({ done: i + 1, total: items.length });
    }
    setAdding(null);
    const lines = [`${added} added to the roster.`];
    if (alreadyCount > 0) lines.push(`${alreadyCount} already on the roster, skipped.`);
    if (failed.length > 0) lines.push(`${failed.length} could not be added:\n${failed.join('\n')}`);
    Alert.alert(failed.length > 0 ? 'Roster updated, with problems' : 'Roster updated ✓', lines.join('\n'));
    if (added > 0 || failed.length === 0) {
      setShowAddModal(false);
      resetModal();
    }
  };

  const handleConfirmAdd = async () => {
    if (!selRole || selUsers.size === 0) return;
    await addMany(Array.from(selUsers).map((id) => ({ role: selRole, userId: Number(id) })));
  };

  const openCopyPreview = async (source: { id: number; title: string }) => {
    try {
      const rows = (await fetchSourceRoster(source.id).unwrap()) as RosterEntry[];
      const onRosterNow = new Set(roster.map((a) => `${a.role}:${a.user_id}`));
      const activeIds = new Set(users.map((u) => Number(u.id)));
      const items = rows
        .filter((r) => ROSTER_ROLES.includes(r.role) && activeIds.has(r.user_id))
        .map((r) => ({
          key: `${r.role}:${r.user_id}`,
          role: r.role,
          userId: r.user_id,
          name: userNameById(r.user_id),
          already: onRosterNow.has(`${r.role}:${r.user_id}`),
        }));
      setCopySource(source);
      setCopyItems(items);
      setSelCopy(new Set(items.filter((i) => !i.already).map((i) => i.key)));
      setStep('copyPreview');
    } catch (e: any) {
      Alert.alert('Error', e?.data?.message || 'Could not load that operation\'s roster.');
    }
  };

  const handleConfirmCopy = async () => {
    const chosen = copyItems.filter((i) => selCopy.has(i.key) && !i.already);
    if (chosen.length === 0) return;
    await addMany(chosen.map((i) => ({ role: i.role, userId: i.userId })), copyItems.filter((i) => i.already).length);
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
            <Text style={styles.modalTitle}>
              {step === 'role' ? 'Select Role' : step === 'people' ? `Select ${roleLabel(selRole || '')}` : step === 'copyPick' ? 'Copy From Operation' : 'Choose People To Copy'}
            </Text>
            {step !== 'role' ? (
              <TouchableOpacity
                onPress={() => { setSelUsers(new Set()); setSearch(''); setStep(step === 'copyPreview' ? 'copyPick' : 'role'); }}
                accessibilityLabel="Back"
                accessibilityRole="button"
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Text style={styles.modalStep}>Back</Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.modalStep}> </Text>
            )}
          </View>

          {step === 'role' && (
            <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
              <TouchableOpacity
                style={[styles.roleRow, { borderBottomWidth: 0, backgroundColor: `${theme.colors.primary}12`, borderRadius: 12, marginBottom: 12 }]}
                onPress={() => setStep('copyPick')}
                disabled={!modalReady}
                accessibilityLabel="Copy roster from another operation"
                accessibilityRole="button"
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.roleRowName}>Copy roster from another operation</Text>
                  <Text style={styles.sectionHint}>Add the same people, in the same roles, in one tap.</Text>
                </View>
                <Ionicons name="copy-outline" size={20} color={theme.colors.primary} />
              </TouchableOpacity>
              <Text style={[styles.sectionHint, { marginBottom: 4 }]}>Or pick a role, then tick everyone to add:</Text>
              {ROSTER_ROLES.map((tag) => (
                <TouchableOpacity
                  key={tag}
                  style={[styles.roleRow, selRole === tag && styles.roleRowSelected]}
                  onPress={() => { setSelRole(tag); setStep('people'); }}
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

          {step === 'people' && (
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
              <View style={styles.selectBar}>
                <Text style={styles.sectionHint}>{selUsers.size} selected</Text>
                <TouchableOpacity onPress={toggleSelectAll} accessibilityRole="button" accessibilityLabel={allFilteredSelected ? 'Clear all' : 'Select all'} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                  <Text style={styles.selectAllText}>{allFilteredSelected ? 'Clear all' : 'Select all'}</Text>
                </TouchableOpacity>
              </View>
              <FlatList
                data={filteredUsers}
                keyExtractor={(item) => item.id}
                renderItem={({ item }) => {
                  const already = alreadyForRole.has(Number(item.id));
                  const checked = selUsers.has(item.id);
                  return (
                    <TouchableOpacity
                      style={[styles.roleRow, checked && styles.roleRowSelected, already && { opacity: 0.45 }]}
                      onPress={() => !already && toggleUser(item.id)}
                      disabled={already}
                      accessibilityLabel={already ? `${item.name}, already on the roster` : `Select ${item.name}`}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked, disabled: already }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.roleRowName}>{item.name}</Text>
                        {already && <Text style={styles.sectionHint}>Already added</Text>}
                      </View>
                      <Ionicons
                        name={already ? 'checkmark-done' : checked ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={checked || already ? theme.colors.success : theme.colors.textSecondary}
                      />
                    </TouchableOpacity>
                  );
                }}
                contentContainerStyle={{ paddingBottom: 100 }}
              />
              {selUsers.size > 0 && (
                <View style={styles.confirmFooter}>
                  <TouchableOpacity
                    style={[styles.confirmBtn, !!adding && { opacity: 0.6 }]}
                    onPress={handleConfirmAdd}
                    disabled={!!adding}
                    accessibilityLabel={`Add ${selUsers.size} people to the roster`}
                    accessibilityRole="button"
                  >
                    {adding ? (
                      <Text style={styles.confirmBtnText}>Adding {adding.done}/{adding.total}…</Text>
                    ) : (
                      <Text style={styles.confirmBtnText}>{selUsers.size === 1 ? 'Add 1 person' : `Add ${selUsers.size} people`}</Text>
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </>
          )}

          {step === 'copyPick' && (
            <FlatList
              data={allOperations.filter((op) => Number(op.id) !== parsedOpId)}
              keyExtractor={(item) => String(item.id)}
              ListHeaderComponent={<Text style={[styles.sectionHint, { padding: 16, paddingBottom: 4 }]}>Pick the operation whose people you want to copy here.</Text>}
              ListEmptyComponent={<Text style={[styles.emptyText, { padding: 24 }]}>There are no other operations to copy from.</Text>}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.roleRow}
                  onPress={() => openCopyPreview({ id: Number(item.id), title: item.title })}
                  disabled={isLoadingSource}
                  accessibilityLabel={`Copy roster from ${item.title}`}
                  accessibilityRole="button"
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.roleRowName}>{item.title}</Text>
                    <Text style={styles.sectionHint}>{item.date} · {item.status}</Text>
                  </View>
                  {isLoadingSource ? <ActivityIndicator size="small" color={theme.colors.primary} /> : <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />}
                </TouchableOpacity>
              )}
              contentContainerStyle={{ paddingBottom: 40 }}
            />
          )}

          {step === 'copyPreview' && (
            <>
              <Text style={[styles.sectionHint, { padding: 16, paddingBottom: 4 }]}>
                From “{copySource?.title}”. Team leads are not copied - set the star again after.
              </Text>
              <FlatList
                data={copyItems}
                keyExtractor={(item) => item.key}
                ListEmptyComponent={<Text style={[styles.emptyText, { padding: 24 }]}>That operation has nobody on its roster to copy.</Text>}
                renderItem={({ item }) => {
                  const checked = selCopy.has(item.key);
                  return (
                    <TouchableOpacity
                      style={[styles.roleRow, checked && styles.roleRowSelected, item.already && { opacity: 0.45 }]}
                      onPress={() => {
                        if (item.already) return;
                        setSelCopy((prev) => {
                          const next = new Set(prev);
                          if (next.has(item.key)) next.delete(item.key);
                          else next.add(item.key);
                          return next;
                        });
                      }}
                      disabled={item.already}
                      accessibilityLabel={item.already ? `${item.name}, ${roleLabel(item.role)}, already on the roster` : `${item.name}, ${roleLabel(item.role)}`}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked, disabled: item.already }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.roleRowName}>{item.name}</Text>
                        <Text style={styles.sectionHint}>{roleLabel(item.role)}{item.already ? ' · Already added' : ''}</Text>
                      </View>
                      <Ionicons
                        name={item.already ? 'checkmark-done' : checked ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={checked || item.already ? theme.colors.success : theme.colors.textSecondary}
                      />
                    </TouchableOpacity>
                  );
                }}
                contentContainerStyle={{ paddingBottom: 100 }}
              />
              {copyItems.some((i) => selCopy.has(i.key) && !i.already) && (
                <View style={styles.confirmFooter}>
                  <TouchableOpacity
                    style={[styles.confirmBtn, !!adding && { opacity: 0.6 }]}
                    onPress={handleConfirmCopy}
                    disabled={!!adding}
                    accessibilityLabel="Copy the selected people to this roster"
                    accessibilityRole="button"
                  >
                    {adding ? (
                      <Text style={styles.confirmBtnText}>Adding {adding.done}/{adding.total}…</Text>
                    ) : (
                      <Text style={styles.confirmBtnText}>
                        {(() => { const n = copyItems.filter((i) => selCopy.has(i.key) && !i.already).length; return n === 1 ? 'Copy 1 person' : `Copy ${n} people`; })()}
                      </Text>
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
  selectBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 6 },
  selectAllText: { fontSize: 13, fontWeight: '800', color: theme.colors.primary },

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
