import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Image,
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { User } from '../../../types';
import {
  useGetUsersQuery,
  useSearchUsersQuery,
  useGetRolesQuery,
  useDeleteUserMutation,
  useResetUserPasswordMutation,
  useUpdateUserMutation,
} from '../../../state/features/apiSlice';
import { Link } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { StatusBadge } from '../../shared/components/StatusBadge';
import TempPasswordModal from '../components/TempPasswordModal';
import CheckInPhoneSection from '../components/CheckInPhoneSection';
import { TourTarget } from '../../tutor/TourTarget';
import type { TempPasswordInfo } from '../../../utils/tempPasswordShare';

const formatLastSeen = (lastLogin: string | undefined): string => {
    if (!lastLogin) return 'Unknown';
    const now = new Date();
    const loginDate = new Date(lastLogin);
    const diffMs = now.getTime() - loginDate.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays}d ago`;
    return loginDate.toLocaleDateString();
};


const UserListItem = ({ user, onPress, onEdit, onDelete, theme }: { user: User, onPress?: () => void, onEdit: () => void, onDelete: () => void, theme: any }) => {
    // Nobody may delete their own account (the server refuses it too), so the
    // Delete button is not shown on your own row.
    const currentUserId = useSelector((state: RootState) => state.auth.user?.id);
    const isSelf = String(user.id) === String(currentUserId);
    const roleDisplay = user.role ? user.role.replace(/_/g, ' ') : 'No Role';
    const lastSeenText = formatLastSeen(user.last_login);
    return (
    <View style={[styles.userListItemContainer, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
        <TouchableOpacity
            style={styles.userListItem}
            onPress={onPress}
            accessibilityLabel={`View ${user.name}`}
            accessibilityRole="button"
        >
            <Image source={{ uri: user.avatar }} style={styles.userAvatar} />
            <View style={styles.userInfo}>
                <Text style={[styles.userName, { color: theme.colors.text }]}>{user.name}</Text>
                <Text style={[styles.userSubtitle, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                    {roleDisplay}
                </Text>
                <View style={styles.userTags}>
                    {user.status === 'active' && <StatusBadge label="Active" type="success" />}
                    {user.status === 'inactive' && <StatusBadge label="Inactive" type="neutral" />}
                    {user.status === 'suspended' && <StatusBadge label="Suspended" type="error" />}
                    <StatusBadge label={user.role ? user.role.replace(/_/g, ' ') : 'No Role'} type="info" />
                </View>
            </View>
            <View style={styles.lastSeenContainer}>
                <Text style={[styles.lastSeenLabel, { color: theme.colors.textSecondary }]}>Last seen</Text>
                <Text style={[styles.lastSeenValue, { color: theme.colors.textSecondary }]}>{lastSeenText}</Text>
            </View>
        </TouchableOpacity>
        <View style={[styles.userListActions, { borderTopColor: theme.colors.border }]}>
            <TouchableOpacity
                style={styles.actionButton}
                onPress={onEdit}
                accessibilityLabel={`Edit ${user.name}`}
                accessibilityRole="button"
            >
                <Ionicons name="create" size={18} color={theme.colors.info} />
                <Text style={[styles.actionButtonText, { color: theme.colors.info }]}>Edit</Text>
            </TouchableOpacity>
            {!isSelf && (
                <>
                    <View style={[styles.actionDivider, { backgroundColor: theme.colors.border }]} />
                    <TouchableOpacity
                        style={styles.actionButton}
                        onPress={onDelete}
                        accessibilityLabel={`Delete ${user.name}`}
                        accessibilityRole="button"
                    >
                        <Ionicons name="trash" size={18} color={theme.colors.error} />
                        <Text style={[styles.actionButtonText, { color: theme.colors.error }]}>Delete</Text>
                    </TouchableOpacity>
                </>
            )}
        </View>
    </View>
  );
};

const UsersScreen = () => {
  const theme = useAppTheme();
  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const PAGE_SIZE = 20;
  const [page, setPage] = useState(1);
  const { isAuthenticated, user } = useSelector((state: RootState) => state.auth);

  // Debounce so typing doesn't fire a request per keystroke.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchText.trim()), 350);
    return () => clearTimeout(t);
  }, [searchText]);

  // A new search term always restarts at page 1 — otherwise a shorter
  // result set could leave `page` pointing past its own last page.
  useEffect(() => { setPage(1); }, [debouncedSearch]);

  // Showing one page at a time (rather than accumulating "Load More" pages)
  // keeps this correct across refetches: a mutation (delete/edit) invalidates
  // the 'Users' tag and RTK Query re-fetches whatever `page` currently is —
  // with a growing accumulated list, that refetch would re-append the same
  // page's rows on top of what was already shown.
  const { data: searchResult, isLoading: isLoadingSearch, isFetching: isFetchingSearch, error: searchError, refetch: refetchSearchUsers } = useSearchUsersQuery({ page, limit: PAGE_SIZE, search: debouncedSearch || undefined });

  const pageUsers = searchResult?.users ?? [];
  const totalUserCount = searchResult?.total ?? 0;
  const totalUserPages = Math.max(1, Math.ceil(totalUserCount / PAGE_SIZE));
  // After deleting the last user on the last page, step back instead of showing an empty page.
  useEffect(() => { if (page > totalUserPages) setPage(totalUserPages); }, [page, totalUserPages]);

  // getUsers (unpaginated, full list) is kept only for the roll-ups below
  // (role counts, unit/sub-unit hierarchy) that genuinely need every user at
  // once — the browsable/searchable list above uses the paginated endpoint.
  const { data: usersData, refetch: refetchUsers } = useGetUsersQuery();
  const { data: rolesData } = useGetRolesQuery();

  const [deleteUser] = useDeleteUserMutation();
  const [resetUserPassword, { isLoading: isResettingPassword, reset: forgetResetResult }] = useResetUserPasswordMutation();
  // The temporary password, held in memory only while the window showing it is open.
  const [tempShown, setTempShown] = useState<{ personName: string; info: TempPasswordInfo } | null>(null);
  const [updateUser, { isLoading: isUpdatingUser }] = useUpdateUserMutation();

  const allUsers = useMemo((): User[] => {
    if (!usersData) return [];
    // If usersData is the standard envelope { data: { users: [...] } }
    const users = (usersData as any).data?.users || usersData;
    return Array.isArray(users) ? users : [];
  }, [usersData]);

  const allRoles = useMemo(() => rolesData || [], [rolesData]);

  const [isRefreshing, setIsRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setIsRefreshing(true);
    // refetchUsers only reloads the unpaginated roll-up list (role counts,
    // unit/sub-unit hierarchy) - it was the only thing pull-to-refresh
    // reloaded, so the actual visible/searched/paged list never refreshed.
    // Refetch both.
    await Promise.all([refetchUsers(), refetchSearchUsers()]);
    setIsRefreshing(false);
  }, [refetchUsers, refetchSearchUsers]);

  const [isEditModalVisible, setEditModalVisible] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editFirstname, setEditFirstname] = useState('');
  const [editLastname, setEditLastname] = useState('');
  const [editContact, setEditContact] = useState('');
  const [editPhoto, setEditPhoto] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRank, setEditRank] = useState('');
  const [editStatus, setEditStatus] = useState<'active' | 'inactive' | 'suspended' | ''>('');

  const roles = useMemo(() => allRoles.filter(role => role.name !== 'admin'), [allRoles]);

  const roleCounts = useMemo(() => {
      const counts: { [key: string]: number } = {};
      for (const user of allUsers) {
          user.roles.forEach((role: string) => {
              counts[role] = (counts[role] || 0) + 1;
          });
      }
      return counts;
  }, [allUsers]);

  const handleOpenEditModal = (user: User) => {
      setEditingUser(user);
      setEditFirstname(user.firstname || user.name.split(' ')[0] || '');
      setEditLastname(user.lastname || user.name.split(' ')[1] || '');
      setEditContact(user.contact || '');
      setEditPhoto(user.photo || '');
      setEditEmail(user.email || '');
      setEditRank(user.rank || '');
      // Rows opened from a unit list carry no status; leave it blank rather
      // than defaulting to 'active', which could silently reactivate someone.
      setEditStatus(user.status || '');
      setEditModalVisible(true);
  };

  const handleEditUser = async () => {
      if (!editingUser || !isAuthenticated) return;
      // Send only what was actually changed, so untouched boxes can never
      // overwrite real values with placeholders.
      const initial = {
          firstname: editingUser.firstname || editingUser.name.split(' ')[0] || '',
          lastname: editingUser.lastname || editingUser.name.split(' ')[1] || '',
          contact: editingUser.contact || '',
          photo: editingUser.photo || '',
          email: editingUser.email || '',
          rank: editingUser.rank || '',
          status: editingUser.status || '',
      };
      const changes: Parameters<typeof updateUser>[0]['userData'] = {};
      if (editFirstname !== initial.firstname) changes.firstname = editFirstname;
      if (editLastname !== initial.lastname) changes.lastname = editLastname;
      if (editContact !== initial.contact) changes.contact = editContact;
      if (editPhoto !== initial.photo) changes.photo = editPhoto;
      if (editEmail !== initial.email) changes.email = editEmail;
      if (editRank !== initial.rank) changes.rank = editRank;
      if (editStatus && editStatus !== initial.status) changes.status = editStatus;

      // The server ignores a blank value (it cannot clear a field), so saying
      // "updated" after blanking one would be false. Say so up front instead.
      const wouldClear = (['lastname', 'contact', 'photo', 'email', 'rank'] as const).filter(
          (k) => changes[k] !== undefined && changes[k] === '' && initial[k] !== '',
      );
      if (wouldClear.length > 0) {
          Alert.alert('Cannot clear a field', 'Phone, email, rank, photo and last name cannot be emptied once set - type a new value instead.');
          return;
      }

      if (Object.keys(changes).length === 0) {
          Alert.alert("No changes", "Nothing was changed.");
          return;
      }

      const saveChanges = async () => {
          try {
              await updateUser({
                  id: parseInt(editingUser.id, 10),
                  userData: changes,
              }).unwrap();
              Alert.alert("Success", "User updated successfully.");
              setEditModalVisible(false);
          } catch (error) {
              const message = (error as any)?.data?.message || (error as Error)?.message || "Failed to update user.";
              Alert.alert("Error", message);
          }
      };

      // A status change can take effect immediately (a Suspended/Inactive
      // account can lose access right away) - confirm it specifically,
      // rather than letting it slip through as one line among other,
      // harmless edits like a phone number.
      if (changes.status) {
          const statusLabel = changes.status.charAt(0).toUpperCase() + changes.status.slice(1);
          Alert.alert(
              "Confirm status change",
              `Set ${editingUser.name}'s status to ${statusLabel}? They may lose access immediately.`,
              [
                  { text: "Cancel", style: "cancel" },
                  { text: "Confirm", onPress: saveChanges },
              ]
          );
          return;
      }
      await saveChanges();
  };

  // For someone who has forgotten their password. The server makes a temporary
  // one, shown here once; the person must choose their own at next sign-in.
  const handleResetPassword = (target: User) => {
      Alert.alert(
          "Reset password",
          `Reset the password for ${target.name}? They will be signed out everywhere, and you will get a temporary password to give them. They must choose their own when they sign in.`,
          [
              { text: "Cancel", style: "cancel" },
              {
                  text: "Reset",
                  style: "destructive",
                  onPress: async () => {
                      try {
                          const result = await resetUserPassword(parseInt(target.id, 10)).unwrap();
                          // Shown in a window where it can be copied or shared, once. The copy the
                          // request keeps in memory is dropped straight away.
                          setTempShown({
                              personName: target.name,
                              info: { firstName: target.firstname || target.name, userName: target.details, password: result.temp_password },
                          });
                          forgetResetResult();
                      } catch (error: any) {
                          Alert.alert("Error", error?.data?.message || "Failed to reset the password.");
                      }
                  },
              },
          ]
      );
  };

  const handleDeleteUser = (user: User) => {
      Alert.alert(
          "Delete User",
          `Are you sure you want to delete ${user.name}? This action cannot be undone.`,
          [
              { text: "Cancel", onPress: () => {}, style: "cancel" },
              {
                  text: "Delete",
                  onPress: async () => {
                      try {
                          await deleteUser(parseInt(user.id, 10)).unwrap();
                          Alert.alert("Success", "User deleted successfully.");
                      } catch (error: any) {
                          // Show the server's own reason (e.g. "you cannot delete
                          // the last active Admin"), not a generic failure.
                          const message = error?.data?.message || (error instanceof Error ? error.message : "Failed to delete user.");
                          Alert.alert("Could not delete", message);
                      }
                  },
                  style: "destructive",
              },
          ]
      );
  };

   return (
    <ScreenContainer edges={['top']} scrollViewProps={{ refreshControl: <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} /> }}>
      <AppHeader title="User Management" subtitle="Accounts & Permissions" icon="people" userAvatar={user?.avatar} showBackButton />

      <View style={styles.searchContainer}>
        <TourTarget id="users.search" style={{ flex: 1 }}>
        <View style={[styles.searchBar, { backgroundColor: theme.colors.card }]}>
            <Ionicons name="search" size={20} color={theme.colors.textSecondary} />
            <TextInput
                style={[styles.searchInput, { color: theme.colors.text }]}
                placeholder="Search users..."
                placeholderTextColor={theme.colors.textSecondary}
                value={searchText}
                onChangeText={setSearchText}
            />
        </View>
        </TourTarget>
        <Link href="/(app)/addUser" asChild>
            <TouchableOpacity
                style={[styles.addButton, { backgroundColor: theme.colors.primary }]}
                accessibilityLabel="Add user"
                accessibilityRole="button"
            >
                <Ionicons name="add" size={24} color={theme.colors.white} />
            </TouchableOpacity>
        </Link>
      </View>

      <DashboardSection title="Administrative Actions">
        <ActionGrid items={[
            { icon: "person-add", iconColor: theme.colors.info, title: "Add User", subtitle: "Single entry", href: "/(app)/addUser", tourId: "users.add_button" },
            // No theme token for this purple accent - kept literal so "Bulk Import" stays visually distinct from the other action tiles.
            { icon: "cloud-upload", iconColor: "#8B5CF6", title: "Bulk Import", subtitle: "CSV upload", href: "/(app)/bulkOperations" },
            { icon: "shield-checkmark", iconColor: theme.colors.error, title: "Audit", subtitle: "View logs", href: "/(app)/auditLogs", tourId: "users.audit_tile" },
            { icon: "pulse", iconColor: theme.colors.success, title: "Live Status", subtitle: "Who's online now", href: "/(app)/personnelStatus", tourId: "users.live_status" },
        ]} />
      </DashboardSection>

       <DashboardSection title="Active Users" actionText={`${totalUserCount} total`}>
         {isLoadingSearch ? <ActivityIndicator color={theme.colors.primary} /> :
          searchError ? (
            <Text style={{ color: theme.colors.textSecondary, padding: 12 }}>Failed to load users. Pull down to retry.</Text>
          ) : pageUsers.length === 0 ? (
            <Text style={{ color: theme.colors.textSecondary, padding: 12 }}>
              {debouncedSearch ? `No users match "${debouncedSearch}".` : 'No users yet.'}
            </Text>
          ) : (
            pageUsers.map((user: User) => (
               <UserListItem
                 key={user.id}
                 user={user}
                 onEdit={() => handleOpenEditModal(user)}
                 onDelete={() => handleDeleteUser(user)}
                 theme={theme}
               />
            ))
          )
         }
        {totalUserCount > 0 && (
            <View style={styles.pageRow}>
                <TouchableOpacity
                    style={[styles.pageBtn, page <= 1 && styles.pageBtnDisabled]}
                    onPress={() => setPage(p => Math.max(1, p - 1))}
                    disabled={page <= 1}
                    accessibilityLabel="Previous page"
                    accessibilityRole="button"
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                    <Ionicons name="chevron-back" size={16} color={page <= 1 ? theme.colors.textSecondary : theme.colors.primary} />
                    <Text style={[styles.seeMoreText, { color: page <= 1 ? theme.colors.textSecondary : theme.colors.primary }]}>Prev</Text>
                </TouchableOpacity>
                <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>{isFetchingSearch ? 'Loading…' : `Page ${page} of ${totalUserPages}`}</Text>
                <TouchableOpacity
                    style={[styles.pageBtn, page >= totalUserPages && styles.pageBtnDisabled]}
                    onPress={() => setPage(p => Math.min(totalUserPages, p + 1))}
                    disabled={page >= totalUserPages}
                    accessibilityLabel="Next page"
                    accessibilityRole="button"
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                    <Text style={[styles.seeMoreText, { color: page >= totalUserPages ? theme.colors.textSecondary : theme.colors.primary }]}>Next</Text>
                    <Ionicons name="chevron-forward" size={16} color={page >= totalUserPages ? theme.colors.textSecondary : theme.colors.primary} />
                </TouchableOpacity>
            </View>
        )}
      </DashboardSection>

      <DashboardSection title="Roles Overview">
        <View style={styles.rolesGrid}>
            {roles.map(role => (
                <View key={role.id} style={[styles.roleCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
                    <Text style={[styles.roleName, { color: theme.colors.text }]}>{role.name.replace(/_/g, ' ')}</Text>
                    <StatusBadge label={`${roleCounts[role.name.toLowerCase().replace(/\s+/g, '_')] || 0} Users`} type="info" />
                </View>
            ))}
        </View>
      </DashboardSection>

      <Modal animationType="slide" transparent={true} visible={isEditModalVisible} onRequestClose={() => setEditModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: theme.colors.card, maxHeight: '85%' }]}>
            <Text style={[styles.modalTitle, { color: theme.colors.text }]}>Edit User</Text>
            <Text style={[styles.modalUser, { color: theme.colors.textSecondary }]}>{editingUser?.name}</Text>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Text style={[styles.fieldLabel, { color: theme.colors.text }]}>First Name</Text>
            <TextInput
              style={[styles.textInput, { color: theme.colors.text, borderColor: theme.colors.border }]}
              placeholder="First name"
              placeholderTextColor={theme.colors.textSecondary}
              value={editFirstname}
              onChangeText={setEditFirstname}
            />

            <Text style={[styles.fieldLabel, { color: theme.colors.text }]}>Last Name</Text>
            <TextInput
              style={[styles.textInput, { color: theme.colors.text, borderColor: theme.colors.border }]}
              placeholder="Last name"
              placeholderTextColor={theme.colors.textSecondary}
              value={editLastname}
              onChangeText={setEditLastname}
            />

            <Text style={[styles.fieldLabel, { color: theme.colors.text }]}>Phone Number</Text>
            <TextInput
              style={[styles.textInput, { color: theme.colors.text, borderColor: theme.colors.border }]}
              placeholder="e.g. +234 801 234 5678"
              placeholderTextColor={theme.colors.textSecondary}
              keyboardType="phone-pad"
              value={editContact}
              onChangeText={setEditContact}
            />

            <Text style={[styles.fieldLabel, { color: theme.colors.text }]}>Email</Text>
            <TextInput
              style={[styles.textInput, { color: theme.colors.text, borderColor: theme.colors.border }]}
              placeholder="e.g. j.doe@example.com"
              placeholderTextColor={theme.colors.textSecondary}
              autoCapitalize="none"
              keyboardType="email-address"
              value={editEmail}
              onChangeText={setEditEmail}
            />

            <Text style={[styles.fieldLabel, { color: theme.colors.text }]}>Rank / Position (optional)</Text>
            <TextInput
              style={[styles.textInput, { color: theme.colors.text, borderColor: theme.colors.border }]}
              placeholder="e.g. Sergeant, Team Lead"
              placeholderTextColor={theme.colors.textSecondary}
              value={editRank}
              onChangeText={setEditRank}
            />

            <Text style={[styles.fieldLabel, { color: theme.colors.text }]}>Status</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['active', 'inactive', 'suspended'] as const).map(s => (
                <TouchableOpacity
                  key={s}
                  style={{
                    flex: 1,
                    paddingVertical: 10,
                    borderRadius: 10,
                    borderWidth: 1,
                    alignItems: 'center',
                    backgroundColor: editStatus === s ? theme.colors.primary : 'transparent',
                    borderColor: editStatus === s ? theme.colors.primary : theme.colors.border,
                  }}
                  onPress={() => setEditStatus(s)}
                  accessibilityLabel={`Set status to ${s}`}
                  accessibilityRole="button"
                >
                  <Text style={{ color: editStatus === s ? theme.colors.white : theme.colors.textSecondary, fontWeight: '700', fontSize: 12, textTransform: 'capitalize' }}>{s}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={[styles.fieldLabel, { color: theme.colors.text }]}>Photo URL</Text>
            <TextInput
              style={[styles.textInput, { color: theme.colors.text, borderColor: theme.colors.border }]}
              placeholder="Photo URL"
              placeholderTextColor={theme.colors.textSecondary}
              value={editPhoto}
              onChangeText={setEditPhoto}
            />

            {editingUser && editingUser.id !== user?.id && (
              <>
                <Text style={[styles.fieldLabel, { color: theme.colors.text }]}>Password</Text>
                <TouchableOpacity
                  style={{ paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.error, alignItems: 'center', opacity: isResettingPassword ? 0.6 : 1 }}
                  onPress={() => handleResetPassword(editingUser)}
                  disabled={isResettingPassword}
                  accessibilityLabel={`Reset password for ${editingUser.name}`}
                  accessibilityRole="button"
                >
                  <Text style={{ color: theme.colors.error, fontWeight: '700' }}>{isResettingPassword ? 'Resetting...' : 'Reset password'}</Text>
                </TouchableOpacity>
              </>
            )}

            {editingUser && (
              <CheckInPhoneSection userId={parseInt(editingUser.id, 10)} firstName={editingUser.firstname || editingUser.name.split(' ')[0] || editingUser.name} />
            )}
            </ScrollView>

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.cancelBtn, { backgroundColor: `${theme.colors.textSecondary}20` }]}
                onPress={() => setEditModalVisible(false)}
                accessibilityLabel="Cancel"
                accessibilityRole="button"
              >
                <Text style={[styles.cancelBtnText, { color: theme.colors.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: theme.colors.primary }]}
                onPress={handleEditUser}
                accessibilityLabel="Save changes"
                accessibilityRole="button"
              >
                <Text style={[styles.saveBtnText, { color: theme.colors.white }]}>{isUpdatingUser ? "Saving..." : "Save Changes"}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* The temporary password after "Reset password": copyable, shareable, shown once. */}
      <TempPasswordModal
        visible={!!tempShown}
        personName={tempShown?.personName ?? ''}
        info={tempShown?.info ?? null}
        onClose={() => setTempShown(null)}
      />
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  searchContainer: { flexDirection: 'row', padding: 20, gap: 12, marginTop: -30, marginBottom: 8 },
  searchBar: { flex: 1, flexDirection: 'row', alignItems: 'center', borderRadius: 12, paddingHorizontal: 12, height: 48, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 4, elevation: 2 },
  searchInput: { flex: 1, marginLeft: 10, fontSize: 15 },
  addButton: { width: 48, height: 48, borderRadius: 12, justifyContent: 'center', alignItems: 'center', shadowColor: '#4A5CFF', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 6, elevation: 4 },
  
  userListItem: { padding: 12, borderRadius: 16, flexDirection: 'row', alignItems: 'center', marginBottom: 12, borderWidth: 1 },
  userAvatar: { width: 48, height: 48, borderRadius: 24, marginRight: 12 },
  // `styles` here is a static StyleSheet (not a theme-aware createStyles
  // factory, unlike other screens), and statusDot is not referenced by any
  // JSX in this file, so there is no live theme to read - left literal.
  statusDot: {
    width: 13,
    height: 13,
    borderRadius: 7,
    position: 'absolute',
    right: 0,
    bottom: 0,
    borderWidth: 2,
    borderColor: '#1E1E1E',
  },
  userInfo: { flex: 1 },
  userName: { fontSize: 16, fontWeight: '700' },
  userSubtitle: { fontSize: 12, marginTop: 2, textTransform: 'capitalize' },
  userTags: { flexDirection: 'row', gap: 6, marginTop: 8 },
  lastSeenContainer: { alignItems: 'flex-end' },
  // Static StyleSheet (no theme in scope here); every usage overrides this
  // with the live theme.colors.textSecondary via an inline style, so this
  // literal is never actually rendered.
  lastSeenLabel: { fontSize: 10, color: '#9CA3AF' },
  lastSeenValue: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  
  seeMoreButton: { padding: 12, alignItems: 'center' },
  seeMoreText: { fontWeight: '700', fontSize: 14 },
  pageRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, paddingHorizontal: 4 },
  pageBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 8 },
  pageBtnDisabled: { opacity: 0.5 },
  
  expandableContainer: { borderRadius: 12, marginBottom: 12, overflow: 'hidden', borderWidth: 1 },
  expandableRow: { flexDirection: 'row', alignItems: 'center', padding: 16 },
  iconBox: { width: 40, height: 40, borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  expandableInfo: { flex: 1 },
  expandableTitle: { fontSize: 15, fontWeight: '700' },
  expandableSubtitle: { fontSize: 12, marginTop: 2 },
  expandableEnd: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  countText: { fontSize: 14, fontWeight: '800' },
  expandedContent: { padding: 12, borderTopWidth: 1 },
  
  rolesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  roleCard: { width: '48%', padding: 16, borderRadius: 12, borderWidth: 1, alignItems: 'flex-start' },
  roleName: { fontSize: 14, fontWeight: '700', marginBottom: 8, textTransform: 'capitalize' },
  
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalContent: { width: '100%', borderRadius: 24, padding: 24 },
  modalTitle: { fontSize: 20, fontWeight: '800', textAlign: 'center' },
  modalUser: { fontSize: 14, textAlign: 'center', marginTop: 4, marginBottom: 20 },
  fieldLabel: { fontSize: 14, fontWeight: '700', marginBottom: 8, marginTop: 12 },
  pickerBox: { borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  dropdownTrigger: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderRadius: 12, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 0 },
  dropdownOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 30 },
  dropdownMenu: { borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  dropdownItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 },
  modalButtons: { flexDirection: 'row', gap: 12, marginTop: 32 },
  cancelBtn: { flex: 1, paddingVertical: 14, alignItems: 'center', borderRadius: 12 },
  cancelBtnText: { fontWeight: '700' },
  saveBtn: { flex: 2, paddingVertical: 14, alignItems: 'center', borderRadius: 12 },
  // Static StyleSheet (no theme in scope here); its one usage overrides this
  // with the live theme.colors.white via an inline style, so this literal is
  // never actually rendered.
  saveBtnText: { fontWeight: '700', color: '#FFFFFF' },

  userListItemContainer: { borderRadius: 16, marginBottom: 12, overflow: 'hidden', borderWidth: 1 },
  userListActions: { flexDirection: 'row', paddingVertical: 8, paddingHorizontal: 12, borderTopWidth: 1 },
  actionButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8 },
  actionButtonText: { fontSize: 13, fontWeight: '600' },
  actionDivider: { width: 1, height: 20 },

  textInput: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 12, fontSize: 15 },
});

export default UsersScreen;
