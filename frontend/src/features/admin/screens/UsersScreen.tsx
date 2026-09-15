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
  Button,
  RefreshControl,
  FlatList,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { User, Role, Unit, SubUnit } from '../../../types';
import {
  useGetUsersQuery,
  useSearchUsersQuery,
  useGetRolesQuery,
  useGetUnitsQuery,
  useGetSubUnitsQuery,
  useDeleteUserMutation,
  useUpdateUserMutation,
  useAssignUnitsToUserMutation,
  useAssignSubUnitsToUserMutation,
  useRemoveUserFromUnitMutation,
  useRemoveUserFromSubUnitMutation,
  useGetUsersByUnitQuery,
  useGetUsersBySubUnitQuery
} from '../../../state/features/apiSlice';
import { Link, router, useFocusEffect } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { StatusBadge } from '../../shared/components/StatusBadge';

const ThemeDropdown = ({ items, selectedValue, onValueChange, placeholder, theme, disabled }: {
  items: { label: string; value: any }[];
  selectedValue: any;
  onValueChange: (v: any) => void;
  placeholder: string;
  theme: any;
  disabled?: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const selectedLabel = items.find(i => i.value === selectedValue)?.label || placeholder;
  return (
    <>
      <TouchableOpacity
        style={[styles.dropdownTrigger, {
          backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6',
          borderColor: theme.colors.border,
          opacity: disabled ? 0.5 : 1,
        }]}
        onPress={() => !disabled && setOpen(true)}
        activeOpacity={0.7}
      >
        <Text style={{ color: selectedValue != null ? theme.colors.text : theme.colors.textSecondary, fontSize: 15 }} numberOfLines={1}>
          {selectedLabel}
        </Text>
        <Ionicons name="chevron-down" size={18} color={theme.colors.textSecondary} />
      </TouchableOpacity>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <TouchableOpacity style={styles.dropdownOverlay} activeOpacity={1} onPress={() => setOpen(false)}>
          <View style={[styles.dropdownMenu, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
            <FlatList
              data={items}
              keyExtractor={(_, i) => i.toString()}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[styles.dropdownItem, {
                    backgroundColor: item.value === selectedValue ? (theme.isDark ? 'rgba(74,92,255,0.15)' : 'rgba(74,92,255,0.08)') : 'transparent',
                  }]}
                  onPress={() => { onValueChange(item.value); setOpen(false); }}
                  activeOpacity={0.6}
                >
                  <Text style={{ color: theme.colors.text, fontSize: 15 }}>{item.label}</Text>
                  {item.value === selectedValue && <Ionicons name="checkmark" size={20} color={theme.colors.primary} />}
                </TouchableOpacity>
              )}
              style={{ maxHeight: 300 }}
            />
          </View>
        </TouchableOpacity>
      </Modal>
    </>
  );
};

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


const UserListItem = ({ user, onPress, onEdit, onDelete, theme }: { user: User, onPress: () => void, onEdit: () => void, onDelete: () => void, theme: any }) => {
    const isUnitHead = user.roles.includes('unit_head');
    const unitName = user.subUnit ? user.subUnit.name : (user.unit ? user.unit.name : 'No Unit');
    const roleDisplay = isUnitHead ? `Unit Head - ${unitName}` : (user.role ? user.role.replace(/_/g, ' ') : 'No Role');
    const lastSeenText = formatLastSeen(user.last_login);
    return (
    <View style={[styles.userListItemContainer, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
        <TouchableOpacity style={styles.userListItem} onPress={onPress}>
            <Image source={{ uri: user.avatar }} style={styles.userAvatar} />
            <View style={styles.userInfo}>
                <Text style={[styles.userName, { color: theme.colors.text }]}>{user.name}</Text>
                <Text style={[styles.userSubtitle, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                    {roleDisplay}
                </Text>
                <View style={styles.userTags}>
                    <StatusBadge label="Active" type="success" />
                    <StatusBadge label={isUnitHead ? "Unit Head" : (user.role ? user.role.replace(/_/g, ' ') : 'No Role')} type={isUnitHead ? "warning" : "info"} />
                </View>
            </View>
            <View style={styles.lastSeenContainer}>
                <Text style={styles.lastSeenLabel}>Last seen</Text>
                <Text style={[styles.lastSeenValue, { color: theme.colors.textSecondary }]}>{lastSeenText}</Text>
            </View>
        </TouchableOpacity>
        <View style={[styles.userListActions, { borderTopColor: theme.colors.border }]}>
            <TouchableOpacity style={styles.actionButton} onPress={onEdit}>
                <Ionicons name="create" size={18} color="#3B82F6" />
                <Text style={[styles.actionButtonText, { color: '#3B82F6' }]}>Edit</Text>
            </TouchableOpacity>
            <View style={[styles.actionDivider, { backgroundColor: theme.colors.border }]} />
            <TouchableOpacity style={styles.actionButton} onPress={onDelete}>
                <Ionicons name="trash" size={18} color="#EF4444" />
                <Text style={[styles.actionButtonText, { color: '#EF4444' }]}>Delete</Text>
            </TouchableOpacity>
        </View>
    </View>
  );
};

const SubUnitRow = ({ subUnit, theme, onPressUser, onEditUser, onDeleteUser }: { subUnit: SubUnit, theme: any, onPressUser: (user: User) => void, onEditUser: (user: User) => void, onDeleteUser: (user: User) => void }) => {
    const [expanded, setExpanded] = useState(false);
    const { data: subUnitUsersData, isLoading: isLoadingSubUnitUsers } = useGetUsersBySubUnitQuery(subUnit.id, {
        skip: !expanded,
    });

    const subUnitUsers = useMemo(() => {
        if (!subUnitUsersData) return [];
        return subUnitUsersData.users || [];
    }, [subUnitUsersData]);

    return (
        <View style={[styles.expandableContainer, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
            <TouchableOpacity style={styles.expandableRow} onPress={() => setExpanded(!expanded)}>
                <View style={[styles.iconBox, { backgroundColor: '#3B82F6' }]}>
                    <Ionicons name="git-network" size={20} color="#FFFFFF" />
                </View>
                <View style={styles.expandableInfo}>
                    <Text style={[styles.expandableTitle, { color: theme.colors.text }]}>{subUnit.name}</Text>
                    <Text style={[styles.expandableSubtitle, { color: theme.colors.textSecondary }]}>{subUnit.description}</Text>
                </View>
                <View style={styles.expandableEnd}>
                    <Text style={[styles.countText, { color: theme.colors.text }]}>{subUnit.user_count}</Text>
                    <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={18} color={theme.colors.textSecondary} />
                </View>
            </TouchableOpacity>
            {expanded && (
                <View style={[styles.expandedContent, { borderTopColor: theme.colors.border, backgroundColor: theme.isDark ? 'rgba(0,0,0,0.1)' : '#F9FAFB' }]}>
                    {isLoadingSubUnitUsers ? (
                        <ActivityIndicator style={{ padding: 10 }} />
                    ) : (
                        subUnitUsers.map(user => (
                            <UserListItem key={user.id} user={user} onPress={() => onPressUser(user)} onEdit={() => onEditUser(user)} onDelete={() => onDeleteUser(user)} theme={theme} />
                        ))
                    )}
                </View>
            )}
        </View>
    );
};

const UnitRow = ({ unit, subUnits, theme, onPressUser, onEditUser, onDeleteUser }: { unit: Unit; subUnits: SubUnit[]; theme: any, onPressUser: (user: User) => void, onEditUser: (user: User) => void, onDeleteUser: (user: User) => void }) => {
    const [expanded, setExpanded] = useState(false);
    const { data: unitUsersData, isLoading: isLoadingUnitUsers } = useGetUsersByUnitQuery(unit.id, {
        skip: !expanded,
    });

    const unitUsers = useMemo(() => {
        return unitUsersData || [];
    }, [unitUsersData]);

    const unitSubUnits = subUnits.filter(su => su.unit_id === unit.id);

    return (
        <View style={[styles.expandableContainer, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
            <TouchableOpacity style={styles.expandableRow} onPress={() => setExpanded(!expanded)}>
                <View style={[styles.iconBox, { backgroundColor: '#10B981' }]}>
                    <Ionicons name="business" size={20} color="#FFFFFF" />
                </View>
                <View style={styles.expandableInfo}>
                    <Text style={[styles.expandableTitle, { color: theme.colors.text }]}>{unit.name}</Text>
                    <Text style={[styles.expandableSubtitle, { color: theme.colors.textSecondary }]}>{unit.description}</Text>
                </View>
                <View style={styles.expandableEnd}>
                    <Text style={[styles.countText, { color: theme.colors.text }]}>{unit.user_count}</Text>
                    <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={18} color={theme.colors.textSecondary} />
                </View>
            </TouchableOpacity>
            {expanded && (
                <View style={[styles.expandedContent, { borderTopColor: theme.colors.border, backgroundColor: theme.isDark ? 'rgba(0,0,0,0.1)' : '#F9FAFB' }]}>
                    {isLoadingUnitUsers ? (
                        <ActivityIndicator style={{ padding: 10 }} />
                    ) : (
                        <>
                            {unitUsers.map(user => (
                                <UserListItem key={user.id} user={user} onPress={() => onPressUser(user)} onEdit={() => onEditUser(user)} onDelete={() => onDeleteUser(user)} theme={theme} />
                            ))}
                            {unitSubUnits.map(subUnit => (
                                <SubUnitRow key={subUnit.id} subUnit={subUnit} theme={theme} onPressUser={onPressUser} onEditUser={onEditUser} onDeleteUser={onDeleteUser} />
                            ))}
                        </>
                    )}
                </View>
            )}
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
  const { data: searchResult, isLoading: isLoadingSearch, isFetching: isFetchingSearch, error: searchError } = useSearchUsersQuery({ page, limit: PAGE_SIZE, search: debouncedSearch || undefined });

  const pageUsers = searchResult?.users ?? [];
  const totalUserCount = searchResult?.total ?? 0;
  const totalUserPages = Math.max(1, Math.ceil(totalUserCount / PAGE_SIZE));

  // getUsers (unpaginated, full list) is kept only for the roll-ups below
  // (role counts, unit/sub-unit hierarchy) that genuinely need every user at
  // once — the browsable/searchable list above uses the paginated endpoint.
  const { data: usersData, isLoading: isLoadingUsers, refetch: refetchUsers } = useGetUsersQuery();
  const { data: rolesData } = useGetRolesQuery();
  const { data: unitsData } = useGetUnitsQuery();
  const { data: subUnitsData } = useGetSubUnitsQuery();

  const [deleteUser, { isLoading: isDeletingUser }] = useDeleteUserMutation();
  const [updateUser, { isLoading: isUpdatingUser }] = useUpdateUserMutation();
  const [assignUnitsToUser, { isLoading: isAssigningUnits }] = useAssignUnitsToUserMutation();
  const [assignSubUnitsToUser, { isLoading: isAssigningSubUnits }] = useAssignSubUnitsToUserMutation();
  const [removeUserFromUnit] = useRemoveUserFromUnitMutation();
  const [removeUserFromSubUnit] = useRemoveUserFromSubUnitMutation();

  const allUsers = useMemo((): User[] => {
    if (!usersData) return [];
    // If usersData is the standard envelope { data: { users: [...] } }
    const users = (usersData as any).data?.users || usersData;
    return Array.isArray(users) ? users : [];
  }, [usersData]);

  const allRoles = useMemo(() => rolesData || [], [rolesData]);
  const units = useMemo(() => unitsData || [], [unitsData]);
  const subUnits = useMemo(() => subUnitsData || [], [subUnitsData]);
  
  const [isRefreshing, setIsRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    setIsRefreshing(true);
    await refetchUsers();
    setIsRefreshing(false);
  }, [refetchUsers]);

  const [isModalVisible, setModalVisible] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<number | null>(null);
  const [selectedSubUnitId, setSelectedSubUnitId] = useState<number | null>(null);

  const [isEditModalVisible, setEditModalVisible] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editFirstname, setEditFirstname] = useState('');
  const [editLastname, setEditLastname] = useState('');
  const [editContact, setEditContact] = useState('');
  const [editPhoto, setEditPhoto] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRank, setEditRank] = useState('');
  const [editStatus, setEditStatus] = useState<'active' | 'inactive' | 'suspended'>('active');
  const [isEditingUser, setIsEditingUser] = useState(false);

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

  const handleOpenModal = (user: User) => {
      setSelectedUser(user);
      setSelectedUnitId(user.unit?.id || null);
      setSelectedSubUnitId(user.subUnit?.id || null);
      setModalVisible(true);
  };

  const handleAssign = async () => {
      if (!selectedUser || !isAuthenticated) return;
      const userId = parseInt(selectedUser.id, 10);
      const currentUnitId = selectedUser.unit?.id ?? null;
      const currentSubUnitId = selectedUser.subUnit?.id ?? null;
      try {
          if (selectedUnitId !== currentUnitId) {
              if (selectedUnitId !== null) {
                  await assignUnitsToUser({ user_id: userId, units: [selectedUnitId] }).unwrap();
              } else if (currentUnitId !== null) {
                  await removeUserFromUnit({ userId, unitId: currentUnitId }).unwrap();
              }
          }
          if (selectedSubUnitId !== currentSubUnitId) {
              if (selectedSubUnitId !== null) {
                  await assignSubUnitsToUser({ user_id: userId, units: [selectedSubUnitId] }).unwrap();
              } else if (currentSubUnitId !== null) {
                  await removeUserFromSubUnit({ userId, subUnitId: currentSubUnitId }).unwrap();
              }
          }
          Alert.alert("Success", "Units updated.");
          setModalVisible(false);
      } catch (error: any) {
          Alert.alert("Error", error?.data?.message || "Failed to update units.");
      }
  };

  const availableSubUnits = useMemo(() => {
       if (!selectedUnitId) return [];
       return subUnits.filter(su => su.unit_id === selectedUnitId);
   }, [selectedUnitId, subUnits]);

  const handleOpenEditModal = (user: User) => {
      setEditingUser(user);
      setEditFirstname(user.firstname || user.name.split(' ')[0] || '');
      setEditLastname(user.lastname || user.name.split(' ')[1] || '');
      setEditContact(user.details || '');
      setEditPhoto(user.avatar || '');
      setEditEmail(user.email || '');
      setEditRank(user.rank || '');
      setEditStatus(user.status || 'active');
      setEditModalVisible(true);
  };

  const handleEditUser = async () => {
      if (!editingUser || !isAuthenticated) return;
      try {
          await updateUser({
              id: parseInt(editingUser.id, 10),
              userData: {
                  firstname: editFirstname,
                  lastname: editLastname,
                  contact: editContact,
                  photo: editPhoto,
                  email: editEmail || undefined,
                  rank: editRank || undefined,
                  status: editStatus,
              }
          }).unwrap();
          Alert.alert("Success", "User updated successfully.");
          setEditModalVisible(false);
      } catch (error) {
          const message = error instanceof Error ? error.message : "Failed to update user.";
          Alert.alert("Error", message);
      }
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
                      } catch (error) {
                          const message = error instanceof Error ? error.message : "Failed to delete user.";
                          Alert.alert("Error", message);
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
        <Link href="/(app)/addUser" asChild>
            <TouchableOpacity style={[styles.addButton, { backgroundColor: theme.colors.primary }]}>
                <Ionicons name="add" size={24} color="#FFFFFF" />
            </TouchableOpacity>
        </Link>
      </View>

      <DashboardSection title="Administrative Actions">
        <ActionGrid items={[
            { icon: "person-add", iconColor: "#3B82F6", title: "Add User", subtitle: "Single entry", href: "/(app)/addUser" },
            { icon: "cloud-upload", iconColor: "#8B5CF6", title: "Bulk Import", subtitle: "CSV upload", href: "/(app)/bulkOperations" },
            { icon: "shield-checkmark", iconColor: "#EF4444", title: "Audit", subtitle: "View logs", href: "/(app)/auditLogs" },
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
                 onPress={() => handleOpenModal(user)}
                 onEdit={() => handleOpenEditModal(user)}
                 onDelete={() => handleDeleteUser(user)}
                 theme={theme}
               />
            ))
          )
         }
        {totalUserCount > 0 && (
            <View style={styles.pageRow}>
                <TouchableOpacity style={[styles.pageBtn, page <= 1 && styles.pageBtnDisabled]} onPress={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1}>
                    <Ionicons name="chevron-back" size={16} color={page <= 1 ? theme.colors.textSecondary : theme.colors.primary} />
                    <Text style={[styles.seeMoreText, { color: page <= 1 ? theme.colors.textSecondary : theme.colors.primary }]}>Prev</Text>
                </TouchableOpacity>
                <Text style={{ color: theme.colors.textSecondary, fontSize: 12 }}>{isFetchingSearch ? 'Loading…' : `Page ${page} of ${totalUserPages}`}</Text>
                <TouchableOpacity style={[styles.pageBtn, page >= totalUserPages && styles.pageBtnDisabled]} onPress={() => setPage(p => Math.min(totalUserPages, p + 1))} disabled={page >= totalUserPages}>
                    <Text style={[styles.seeMoreText, { color: page >= totalUserPages ? theme.colors.textSecondary : theme.colors.primary }]}>Next</Text>
                    <Ionicons name="chevron-forward" size={16} color={page >= totalUserPages ? theme.colors.textSecondary : theme.colors.primary} />
                </TouchableOpacity>
            </View>
        )}
      </DashboardSection>

      <DashboardSection title="Unit & Sub-Unit Structure">
        {units.map(unit => (
            <UnitRow key={unit.id} unit={unit} subUnits={subUnits} theme={theme} onPressUser={handleOpenModal} onEditUser={handleOpenEditModal} onDeleteUser={handleDeleteUser} />
        ))}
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

      <Modal animationType="slide" transparent={true} visible={isModalVisible} onRequestClose={() => setModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: theme.colors.card }]}>
            <Text style={[styles.modalTitle, { color: theme.colors.text }]}>Assign Units</Text>
            <Text style={[styles.modalUser, { color: theme.colors.textSecondary }]}>{selectedUser?.name}</Text>

            <Text style={[styles.fieldLabel, { color: theme.colors.text }]}>Primary Unit</Text>
            <ThemeDropdown
              items={[{ label: '-- No Unit --', value: null }, ...units.map(u => ({ label: u.name, value: u.id }))]}
              selectedValue={selectedUnitId}
              onValueChange={(v) => { setSelectedUnitId(v); setSelectedSubUnitId(null); }}
              placeholder="-- No Unit --"
              theme={theme}
            />

            <Text style={[styles.fieldLabel, { color: theme.colors.text }]}>Sub-Unit</Text>
            <ThemeDropdown
              items={[{ label: '-- No Sub-Unit --', value: null }, ...availableSubUnits.map(su => ({ label: su.name, value: su.id }))]}
              selectedValue={selectedSubUnitId}
              onValueChange={setSelectedSubUnitId}
              placeholder="-- No Sub-Unit --"
              theme={theme}
              disabled={availableSubUnits.length === 0}
            />

            <View style={styles.modalButtons}>
              <TouchableOpacity style={[styles.cancelBtn, { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6' }]} onPress={() => setModalVisible(false)}>
                <Text style={[styles.cancelBtnText, { color: theme.colors.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.saveBtn, { backgroundColor: theme.colors.primary }]} onPress={handleAssign}>
                <Text style={styles.saveBtnText}>{isAssigningUnits || isAssigningSubUnits ? "Saving..." : "Save Changes"}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
       </Modal>

      <Modal animationType="slide" transparent={true} visible={isEditModalVisible} onRequestClose={() => setEditModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: theme.colors.card, maxHeight: '85%' }]}>
            <Text style={[styles.modalTitle, { color: theme.colors.text }]}>Edit User</Text>
            <Text style={[styles.modalUser, { color: theme.colors.textSecondary }]}>{editingUser?.name}</Text>

            <ScrollView showsVerticalScrollIndicator={false}>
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
                >
                  <Text style={{ color: editStatus === s ? '#FFFFFF' : theme.colors.textSecondary, fontWeight: '700', fontSize: 12, textTransform: 'capitalize' }}>{s}</Text>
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
            </ScrollView>

            <View style={styles.modalButtons}>
              <TouchableOpacity style={[styles.cancelBtn, { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6' }]} onPress={() => setEditModalVisible(false)}>
                <Text style={[styles.cancelBtnText, { color: theme.colors.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.saveBtn, { backgroundColor: theme.colors.primary }]} onPress={handleEditUser}>
                <Text style={styles.saveBtnText}>{isUpdatingUser ? "Saving..." : "Save Changes"}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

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
  saveBtnText: { fontWeight: '700', color: '#FFFFFF' },

  userListItemContainer: { borderRadius: 16, marginBottom: 12, overflow: 'hidden', borderWidth: 1 },
  userListActions: { flexDirection: 'row', paddingVertical: 8, paddingHorizontal: 12, borderTopWidth: 1 },
  actionButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8 },
  actionButtonText: { fontSize: 13, fontWeight: '600' },
  actionDivider: { width: 1, height: 20 },

  textInput: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 12, fontSize: 15 },
});

export default UsersScreen;
