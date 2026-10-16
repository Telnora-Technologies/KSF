import React, { useState, useMemo, useRef} from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Modal,
  ScrollView,
  SafeAreaView,
  RefreshControl,
  TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  useGetUsersQuery,
  useGetRolesQuery,
  useUpdateUserRolesMutation,
} from '../../../state/features/apiSlice';
import { User } from '../../../types';
import { formatRoleName, getRoleIdsFromUserRoles, grantableRoleLabel, sortGrantableRoles } from '../../../utils/roleUtils';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import { TourTarget } from '../../tutor/TourTarget';
import { TutorModalHost } from '../../tutor/TutorModalHost';
import { financeApi } from '../../finance/financeApi';

// Wraps a child in a tutor marker only when an id is given (used for "the first one on the list").
const MaybeTour = ({ id, children }: { id?: string; children: React.ReactElement }) => (id ? <TourTarget id={id}>{children}</TourTarget> : children);

const RoleAssignment: React.FC = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { data: users = [], isLoading: usersLoading, error: usersError, refetch: refetchUsers } = useGetUsersQuery()
  const { data: roles = [], isLoading: rolesLoading } = useGetRolesQuery()
  // Admin and Monitoring/M&E are the only two permanent, organization-wide
  // roles left — every operational role (access_control, surveillance,
  // crowd_control, quick_response, traffic_unit, transport, gideon) is
  // granted only through an operation's roster or its own dedicated
  // assignment screen now, not from this generic picker. Unit Head, the
  // last role that used to be granted this same way, was fully retired
  // (C2c).
  // The four Transport roles are permanent account roles too (a person keeps
  // them across programs and is then added to each program's team).
  // Finance is a protected seat: it is never a plain toggle. The Admin only sends a proposal (see the "Finance seat" row below);
  // a person who already holds it keeps it in the list that is saved, so the server does not read the save as a removal.
  const financeRoleId = useMemo(() => roles.find(r => r.name === 'finance')?.id ?? -1, [roles]);
  const assignableRoles = useMemo(
    () => sortGrantableRoles(roles).filter(r => r.name !== 'finance'),
    [roles]
  );
  const [updateUserRoles] = useUpdateUserRolesMutation()
  const loading = usersLoading || rolesLoading
  const [selectedUser, setSelectedUser] = useState<User | null>(null)
  const [modalVisible, setModalVisible] = useState(false)
  const [userRoles, setUserRoles] = useState<number[]>([])
  // False while the list of roles in the pop-up still has more below what is on screen.
  const [rolesAtEnd, setRolesAtEnd] = useState(false)
  // Heights of the visible window and of the whole list: when everything fits (tall screen), there is nothing to scroll to.
  const rolesBox = useRef({ view: 0, content: 0 })
  const checkRolesFit = () => {
    const { view, content } = rolesBox.current
    if (view > 0 && content > 0 && content <= view + 1) setRolesAtEnd(true)
  }
  const [refreshing, setRefreshing] = useState(false)
  // The Finance seat proposal: a short reason, then the server's own sentence is shown.
  const [seatAsking, setSeatAsking] = useState(false)
  const [seatReason, setSeatReason] = useState('')
  const [seatBusy, setSeatBusy] = useState(false)
  const [seatError, setSeatError] = useState('')
  const holdsFinance = !!selectedUser && financeRoleId !== -1 && getRoleIdsFromUserRoles(selectedUser.roles, roles).includes(financeRoleId)

  const sendSeatProposal = async () => {
    if (!selectedUser || seatBusy) return;
    const reason = seatReason.trim();
    if (reason.length < 3) { setSeatError('Please write a short reason, at least 3 letters.'); return; }
    setSeatBusy(true); setSeatError('');
    try {
      const message = await financeApi.adminProposeSeat(parseInt(selectedUser.id), holdsFinance ? 'remove' : 'add', reason);
      setSeatAsking(false); setSeatReason('');
      Alert.alert('Finance seat', message);
      refetchUsers();
    } catch (e: any) {
      setSeatError(e?.message || 'That did not work. Please try again.');
    } finally {
      setSeatBusy(false);
    }
  };

  const openModal = (user: User) => {
    setSelectedUser(user);
    const roleIds = getRoleIdsFromUserRoles(user.roles, roles);
    setUserRoles(roleIds);
    setRolesAtEnd(false);
    rolesBox.current = { view: 0, content: 0 };
    setSeatAsking(false); setSeatReason(''); setSeatError('');
    setModalVisible(true);
  };

  const closeModal = () => {
    setModalVisible(false);
    setSelectedUser(null);
    setUserRoles([]);
  };

  const toggleRole = (roleId: number) => {
    setUserRoles(prev =>
      prev.includes(roleId)
        ? prev.filter(id => id !== roleId)
        : [...prev, roleId]
    );
  };

  const onRefresh = React.useCallback(async () => {
    setRefreshing(true);
    await refetchUsers();
    setRefreshing(false);
  }, [refetchUsers]);

  const doSave = async () => {
    if (!selectedUser) return;
    try {
      await updateUserRoles({ userId: parseInt(selectedUser!.id), roles: userRoles }).unwrap()
      Alert.alert('Success', 'Roles updated successfully');
      closeModal();
      refetchUsers();
    } catch (error: any) {
      const errorMessage = error?.data?.message || error?.message || 'Failed to update roles';
      Alert.alert('Error', errorMessage);
    }
  };

  const performSave = () => {
    if (!selectedUser) return;
    const originalRoleIds = getRoleIdsFromUserRoles(selectedUser.roles, roles);
    const gainedAdmin = userRoles.includes(assignableRoles.find(r => r.name === 'admin')?.id ?? -1)
      && !originalRoleIds.includes(assignableRoles.find(r => r.name === 'admin')?.id ?? -1);
    const message = gainedAdmin
      ? `Give ${selectedUser.name} the Admin role? They will get full system access, including the ability to change other people's roles and status.`
      : `Save the role changes for ${selectedUser.name}?`;
    Alert.alert('Confirm role change', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Save', onPress: doSave },
    ]);
  };

  const renderUser = ({ item }: { item: User }) => (
    <MaybeTour id={users[0]?.id === item.id ? 'role.user_row' : undefined}>
    <TouchableOpacity
      style={styles.userItem}
      onPress={() => openModal(item)}
      accessibilityLabel={`Manage roles for ${item.name}`}
      accessibilityRole="button"
    >
      <Text style={styles.userName}>{item.name}</Text>
      <Text style={styles.userRoles}>Roles:</Text>
      <View style={styles.roleCardsContainer}>
        {item.roles.map((role, index) => (
          <View key={index} style={styles.roleCard}>
            <Text style={styles.roleCardText}>{formatRoleName(role)}</Text>
          </View>
        ))}
      </View>
    </TouchableOpacity>
    </MaybeTour>
  );

  const renderEmptyList = () => (
    <View style={styles.emptyContainer}>
      <Ionicons name={usersError ? "cloud-offline-outline" : "people-outline"} size={64} color={theme.colors.textSecondary} />
      <Text style={styles.emptyText}>{usersError ? "Failed to load users" : "No users found"}</Text>
      <Text style={styles.emptySubtext}>Pull down to refresh</Text>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>Role Assignment</Text>
      <FlatList
        data={users}
        keyExtractor={(item) => item.id}
        renderItem={renderUser}
        ListEmptyComponent={renderEmptyList}
        contentContainerStyle={users.length === 0 ? styles.emptyListContent : styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        }
      />
      <Modal visible={modalVisible} animationType="slide" transparent onRequestClose={closeModal}>
        <TutorModalHost>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <Text style={styles.modalTitle}>
              Manage Roles for {selectedUser?.name}
            </Text>
            <Text style={styles.modalSubtitle}>
              Admin, Monitoring/M&E, Finance, Secretariat, Inventory and the four Transport roles are granted here. Every
              other role comes from an operation&apos;s roster instead.
            </Text>
            <TourTarget id="role.list"><ScrollView
              style={styles.modalScroll}
              persistentScrollbar
              showsVerticalScrollIndicator
              scrollEventThrottle={64}
              onScroll={(e) => {
                const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent
                setRolesAtEnd(layoutMeasurement.height + contentOffset.y >= contentSize.height - 12)
              }}
              onLayout={(e) => { rolesBox.current.view = e.nativeEvent.layout.height; checkRolesFit() }}
              onContentSizeChange={(_w, h) => { if (h < 1) setRolesAtEnd(true); rolesBox.current.content = h; checkRolesFit() }}
            >
              {assignableRoles.map(role => (
                <TouchableOpacity
                  key={role.id}
                  style={[
                    styles.roleItem,
                    userRoles.includes(role.id) && styles.roleItemSelected
                  ]}
                  onPress={() => toggleRole(role.id)}
                  accessibilityLabel={`Toggle ${grantableRoleLabel(role.name)} role`}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: userRoles.includes(role.id) }}
                >
                  <Text style={styles.roleName}>{grantableRoleLabel(role.name)}</Text>
                  <View style={[
                    styles.checkbox,
                    userRoles.includes(role.id) && styles.checkboxSelected
                  ]}>
                    <Text style={styles.checkboxText}>
                      {userRoles.includes(role.id) ? '✓' : ''}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView></TourTarget>
            <View style={styles.seatBox}>
              <Text style={styles.seatTitle}>Finance seat</Text>
              <Text style={styles.seatText}>{holdsFinance ? 'This person holds the Finance seat.' : 'This person does not hold the Finance seat.'} A change needs the approval of the Finance holders.</Text>
              {seatAsking ? (
                <View style={{ gap: theme.spacing.xs }}>
                  <TextInput
                    style={styles.seatInput}
                    value={seatReason}
                    onChangeText={setSeatReason}
                    placeholder="Why? A short reason"
                    placeholderTextColor={theme.colors.textSecondary}
                    maxLength={255}
                    multiline
                    accessibilityLabel="Reason for the Finance seat proposal"
                  />
                  {seatError ? <Text style={styles.seatError} accessibilityRole="alert">{seatError}</Text> : null}
                  <View style={styles.modalButtons}>
                    <TouchableOpacity style={[styles.button, styles.saveButton, seatBusy && { opacity: 0.6 }]} disabled={seatBusy} onPress={sendSeatProposal} accessibilityRole="button" accessibilityLabel="Send the proposal">
                      {seatBusy ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.buttonText}>Send</Text>}
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.button, styles.cancelButton]} disabled={seatBusy} onPress={() => { setSeatAsking(false); setSeatError(''); }} accessibilityRole="button" accessibilityLabel="Cancel the proposal">
                      <Text style={styles.cancelButtonText}>Cancel</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <TouchableOpacity
                  style={[styles.button, styles.cancelButton, { minHeight: 44, justifyContent: 'center' }]}
                  onPress={() => { setSeatAsking(true); setSeatError(''); }}
                  accessibilityRole="button"
                  accessibilityLabel={holdsFinance ? 'Propose removing from Finance seat' : 'Propose adding to Finance seat'}
                >
                  <Text style={styles.cancelButtonText}>{holdsFinance ? 'Propose removing from Finance seat' : 'Propose adding to Finance seat'}</Text>
                </TouchableOpacity>
              )}
            </View>
            {assignableRoles.length > 4 && !rolesAtEnd ? (
              <Text style={styles.scrollHint} accessibilityLabel="Scroll down for more roles">▼  Scroll for more roles ({assignableRoles.length} in all)</Text>
            ) : null}
            <View style={styles.modalButtons}>
              <TourTarget id="role.save" style={{ flex: 1 }}>
              <TouchableOpacity
                style={[styles.button, styles.saveButton]}
                onPress={performSave}
                accessibilityLabel="Save role changes"
                accessibilityRole="button"
              >
                <Text style={styles.buttonText}>Save</Text>
              </TouchableOpacity>
              </TourTarget>
              <TouchableOpacity
                style={[styles.button, styles.cancelButton]}
                onPress={closeModal}
                accessibilityLabel="Cancel"
                accessibilityRole="button"
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
        </TutorModalHost>
      </Modal>
    </SafeAreaView>
  );
};

const createStyles = (theme: AppTheme) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
    padding: theme.spacing.m,
  },
  title: {
    fontSize: theme.textVariants.header.fontSize,
    fontWeight: theme.textVariants.header.fontWeight,
    color: theme.colors.text,
    marginBottom: theme.spacing.m,
  },
  listContent: {
    paddingBottom: theme.spacing.m,
  },
  emptyListContent: {
    flexGrow: 1,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: theme.spacing.xl * 2,
  },
  emptyText: {
    fontSize: theme.textVariants.title.fontSize,
    color: theme.colors.text,
    marginTop: theme.spacing.m,
  },
  emptySubtext: {
    fontSize: theme.textVariants.caption.fontSize,
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.s,
  },
  userItem: {
    backgroundColor: theme.colors.card,
    padding: theme.spacing.m,
    borderRadius: theme.borderRadius.m,
    marginBottom: theme.spacing.s,
  },
  userName: {
    fontSize: theme.textVariants.title.fontSize,
    fontWeight: theme.textVariants.title.fontWeight,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  userRoles: {
    fontSize: theme.textVariants.caption.fontSize,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.xs,
  },
  roleCardsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.xs,
  },
  roleCard: {
    backgroundColor: theme.colors.primaryDark,
    paddingHorizontal: theme.spacing.s,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.s,
  },
  roleCardText: {
    fontSize: 12,
    color: theme.colors.white,
    textTransform: 'capitalize',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: theme.colors.background,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    padding: theme.spacing.m,
  },
  modalContainer: {
    // Sized to its own content (title/roles/buttons), not flex: 1 - that
    // used to force this card to stretch to the full screen height even
    // though it only ever holds a couple of checkboxes, leaving a huge
    // empty gap and pushing Save/Cancel out of easy reach.
    maxHeight: '80%',
    borderRadius: 16,
    padding: 20,
    backgroundColor: theme.colors.card,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  modalSubtitle: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.m,
  },
  modalScroll: {
    marginBottom: theme.spacing.s,
    flexGrow: 0,
    flexShrink: 1,
  },
  seatBox: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.s,
    padding: theme.spacing.s,
    marginBottom: theme.spacing.s,
    gap: theme.spacing.xs,
  },
  seatTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: theme.colors.text,
  },
  seatText: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  seatInput: {
    minHeight: 64,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.s,
    padding: theme.spacing.s,
    color: theme.colors.text,
    textAlignVertical: 'top',
  },
  seatError: {
    color: theme.colors.error,
    fontWeight: '700',
    fontSize: 13,
  },
  scrollHint: {
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.primary,
    marginBottom: theme.spacing.s,
  },
  roleItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: theme.spacing.m,
    backgroundColor: theme.colors.card,
    borderRadius: theme.borderRadius.s,
    marginBottom: theme.spacing.xs,
  },
  roleItemSelected: {
    backgroundColor: theme.colors.primaryDark,
  },
  roleName: {
    fontSize: 16,
    color: theme.colors.text,
    textTransform: 'capitalize',
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: theme.colors.textSecondary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxSelected: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  checkboxText: {
    color: theme.colors.white,
    fontSize: 14,
    fontWeight: 'bold',
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: theme.spacing.m,
    gap: theme.spacing.m,
  },
  button: {
    flex: 1,
    paddingVertical: theme.spacing.s,
    paddingHorizontal: theme.spacing.m,
    borderRadius: theme.borderRadius.s,
    alignItems: 'center',
  },
  saveButton: {
    backgroundColor: theme.colors.primary,
  },
  cancelButton: {
    // Was theme.colors.foreground (pure white in light mode) with the same
    // white button TEXT as Save - a white-on-white button that's really
    // there and tappable, just invisible. Now a bordered, theme-aware
    // secondary button instead, matching the Cancel/Close pattern already
    // used elsewhere in this app (e.g. IdManagementScreen's modals).
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  buttonText: {
    color: theme.colors.white,
    fontSize: 16,
    fontWeight: '600',
  },
  cancelButtonText: {
    color: theme.colors.text,
    fontSize: 16,
    fontWeight: '600',
  },
});

export default RoleAssignment;
