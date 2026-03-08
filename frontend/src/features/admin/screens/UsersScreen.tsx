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
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { User, Role, Unit, SubUnit } from '../../../types';
import { 
  apiGetAllUsers, 
  apiGetRoles, 
  apiGetUnits, 
  apiGetSubUnits,
  apiClient 
} from '../../../api/index';
import { Link, router, useFocusEffect } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';
import { Picker } from '@react-native-picker/picker';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { StatusBadge } from '../../shared/components/StatusBadge';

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


const UserListItem = ({ user, onPress, theme }: { user: User, onPress: () => void, theme: any }) => {
    const roleDisplay = user.role ? user.role.replace(/_/g, ' ') : 'No Role';
    const lastSeenText = formatLastSeen(user.last_login);
    return (
    <TouchableOpacity style={[styles.userListItem, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]} onPress={onPress}>
        <Image source={{ uri: user.avatar }} style={styles.userAvatar} />
        <View style={styles.userInfo}>
            <Text style={[styles.userName, { color: theme.colors.text }]}>{user.name}</Text>
            <Text style={[styles.userSubtitle, { color: theme.colors.textSecondary }]} numberOfLines={1}>
                {roleDisplay} • {user.subUnit ? user.subUnit.name : (user.unit ? user.unit.name : 'No Unit')}
            </Text>
            <View style={styles.userTags}>
                <StatusBadge label="Active" type="success" />
                <StatusBadge label={roleDisplay} />
            </View>
        </View>
        <View style={styles.lastSeenContainer}>
            <Text style={styles.lastSeenLabel}>Last seen</Text>
            <Text style={[styles.lastSeenValue, { color: theme.colors.textSecondary }]}>{lastSeenText}</Text>
        </View>
    </TouchableOpacity>
  );
};

const SubUnitRow = ({ subUnit, theme }: { subUnit: SubUnit, theme: any }) => {
    const [expanded, setExpanded] = useState(false);
    const [subUnitUsers, setSubUnitUsers] = useState<User[]>([]);
    const [isLoadingSubUnitUsers, setIsLoadingSubUnitUsers] = useState(false);

    const fetchSubUnitUsers = async () => {
        if (!expanded) return;
        setIsLoadingSubUnitUsers(true);
        try {
            const response = await apiClient.get(`/units/user/sub/${subUnit.id}`);
            const apiUsers = response?.data?.data?.users || [];
            const mappedUsers: User[] = apiUsers.map((apiUser: any) => ({
                id: apiUser.id?.toString() || '',
                name: apiUser.firstname && apiUser.lastname 
                    ? `${apiUser.firstname} ${apiUser.lastname}` 
                    : apiUser.user_name || 'Unknown',
                role: 'team_member' as const,
                roles: [],
                avatar: apiUser.photo || `https://i.pravatar.cc/150?u=${apiUser.id}`,
                details: apiUser.user_name,
                unit: undefined,
                subUnit: undefined,
            }));
            setSubUnitUsers(mappedUsers);
        } catch (error) {
            console.error('Error fetching sub-unit users:', error);
            setSubUnitUsers([]);
        } finally {
            setIsLoadingSubUnitUsers(false);
        }
    };

    useEffect(() => {
        if (expanded) fetchSubUnitUsers();
    }, [expanded]);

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
                            <UserListItem key={user.id} user={user} onPress={() => {}} theme={theme} />
                        ))
                    )}
                </View>
            )}
        </View>
    );
};

const UnitRow = ({ unit, subUnits, theme }: { unit: Unit; subUnits: SubUnit[]; theme: any }) => {
    const [expanded, setExpanded] = useState(false);
    const [unitUsers, setUnitUsers] = useState<User[]>([]);
    const [isLoadingUnitUsers, setIsLoadingUnitUsers] = useState(false);

    const fetchUnitUsers = async () => {
        if (!expanded) return;
        setIsLoadingUnitUsers(true);
        try {
            const response = await apiClient.get(`/units/user/${unit.id}`);
            const apiUsers = response?.data?.data?.users || [];
            const mappedUsers: User[] = apiUsers.map((apiUser: any) => ({
                id: apiUser.id?.toString() || '',
                name: apiUser.firstname && apiUser.lastname 
                    ? `${apiUser.firstname} ${apiUser.lastname}` 
                    : apiUser.user_name || 'Unknown',
                role: 'team_member' as const,
                roles: [],
                avatar: apiUser.photo || `https://i.pravatar.cc/150?u=${apiUser.id}`,
                details: apiUser.user_name,
                unit: undefined,
                subUnit: undefined,
            }));
            setUnitUsers(mappedUsers);
        } catch (error) {
            console.error('Error fetching unit users:', error);
            setUnitUsers([]);
        } finally {
            setIsLoadingUnitUsers(false);
        }
    };

    useEffect(() => {
        if (expanded) fetchUnitUsers();
    }, [expanded]);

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
                                <UserListItem key={user.id} user={user} onPress={() => {}} theme={theme} />
                            ))}
                            {unitSubUnits.map(subUnit => (
                                <SubUnitRow key={subUnit.id} subUnit={subUnit} theme={theme} />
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
  const [visibleUsers, setVisibleUsers] = useState(10);
  const { token, user } = useSelector((state: RootState) => state.auth);

  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [allRoles, setAllRoles] = useState<Role[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [subUnits, setSubUnits] = useState<SubUnit[]>([]);
  
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchAllData = async () => {
    setIsLoadingUsers(true);
    try {
      const [users, roles, fetchedUnits, fetchedSubUnits] = await Promise.all([
        apiGetAllUsers(),
        apiGetRoles(),
        apiGetUnits(),
        apiGetSubUnits(),
      ]);
      setAllUsers(users);
      setAllRoles(roles);
      setUnits(fetchedUnits);
      setSubUnits(fetchedSubUnits);
    } catch (error) {
      console.error('Error fetching data:', error);
    } finally {
      setIsLoadingUsers(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => { fetchAllData(); }, []);

  useFocusEffect(useCallback(() => { fetchAllData(); }, []));

  const [isModalVisible, setModalVisible] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<number | null>(null);
  const [selectedSubUnitId, setSelectedSubUnitId] = useState<number | null>(null);
  const [isAttachingUnit, setIsAttachingUnit] = useState(false);

  const roles = useMemo(() => allRoles.filter(role => role.name !== 'admin'), [allRoles]);

  const filteredUsers = useMemo(() => {
    const usersToFilter = searchText
      ? allUsers.filter(user => user.name.toLowerCase().includes(searchText.toLowerCase()))
      : allUsers;
    return usersToFilter.slice(0, visibleUsers);
  }, [allUsers, searchText, visibleUsers]);

  const roleCounts = useMemo(() => {
      const counts: { [key: string]: number } = {};
      for (const user of allUsers) {
          user.roles.forEach(role => {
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
      if (!selectedUser || !token) return;
      setIsAttachingUnit(true);
      try {
          if (selectedUnitId !== null && selectedUnitId !== selectedUser.unit?.id) {
              await apiClient.patch(`/units`, { user_id: parseInt(selectedUser.id, 10), units: [selectedUnitId] });
          }
          if (selectedSubUnitId !== null && selectedSubUnitId !== selectedUser.subUnit?.id) {
              await apiClient.patch(`/units/subunits`, { user_id: parseInt(selectedUser.id, 10), units: [selectedSubUnitId] });
          }
          Alert.alert("Success", "Units updated.");
          setModalVisible(false);
          await fetchAllData();
      } catch (error) {
          Alert.alert("Error", "Failed to update units.");
      } finally {
          setIsAttachingUnit(false);
      }
  };

  const availableSubUnits = useMemo(() => {
      if (!selectedUnitId) return [];
      return subUnits.filter(su => su.unit_id === selectedUnitId);
  }, [selectedUnitId, subUnits]);

  return (
    <ScreenContainer edges={['top']} scrollViewProps={{ refreshControl: <RefreshControl refreshing={isRefreshing} onRefresh={fetchAllData} /> }}>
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
            { icon: "grid", iconColor: "#F59E0B", title: "Role Matrix", subtitle: "Mapping", href: "/(app)/idManagement" },
            { icon: "shield-checkmark", iconColor: "#EF4444", title: "Audit", subtitle: "View logs", href: "/(app)/auditLogs" },
        ]} />
      </DashboardSection>

      <DashboardSection title="Active Users" actionText={`${allUsers.length} total`}>
        {isLoadingUsers ? <ActivityIndicator color={theme.colors.primary} /> : 
         filteredUsers.map(user => (
            <UserListItem key={user.id} user={user} onPress={() => handleOpenModal(user)} theme={theme} />
         ))
        }
        {allUsers.length > visibleUsers && (
            <TouchableOpacity style={styles.seeMoreButton} onPress={() => setVisibleUsers(allUsers.length)}>
                <Text style={[styles.seeMoreText, { color: theme.colors.primary }]}>See More Users</Text>
            </TouchableOpacity>
        )}
      </DashboardSection>

      <DashboardSection title="Unit & Sub-Unit Structure">
        {units.map(unit => (
            <UnitRow key={unit.id} unit={unit} subUnits={subUnits} theme={theme} />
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
            <View style={[styles.pickerBox, { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6', borderColor: theme.colors.border }]}>
                <Picker selectedValue={selectedUnitId} onValueChange={setSelectedUnitId} dropdownIconColor={theme.colors.text}>
                    <Picker.Item label="-- No Unit --" value={null} color={theme.colors.text} />
                    {units.map(unit => <Picker.Item key={unit.id} label={unit.name} value={unit.id} color={theme.colors.text} />)}
                </Picker>
            </View>

            <Text style={[styles.fieldLabel, { color: theme.colors.text }]}>Sub-Unit</Text>
            <View style={[styles.pickerBox, availableSubUnits.length === 0 && { opacity: 0.5 }, { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6', borderColor: theme.colors.border }]}>
                <Picker selectedValue={selectedSubUnitId} onValueChange={setSelectedSubUnitId} enabled={availableSubUnits.length > 0} dropdownIconColor={theme.colors.text}>
                    <Picker.Item label="-- No Sub-Unit --" value={null} color={theme.colors.text} />
                    {availableSubUnits.map(su => <Picker.Item key={su.id} label={su.name} value={su.id} color={theme.colors.text} />)}
                </Picker>
            </View>

            <View style={styles.modalButtons}>
              <TouchableOpacity style={[styles.cancelBtn, { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6' }]} onPress={() => setModalVisible(false)}>
                <Text style={[styles.cancelBtnText, { color: theme.colors.textSecondary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.saveBtn, { backgroundColor: theme.colors.primary }]} onPress={handleAssign}>
                <Text style={styles.saveBtnText}>{isAttachingUnit ? "Saving..." : "Save Changes"}</Text>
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
  modalButtons: { flexDirection: 'row', gap: 12, marginTop: 32 },
  cancelBtn: { flex: 1, paddingVertical: 14, alignItems: 'center', borderRadius: 12 },
  cancelBtnText: { fontWeight: '700' },
  saveBtn: { flex: 2, paddingVertical: 14, alignItems: 'center', borderRadius: 12 },
  saveBtnText: { fontWeight: '700', color: '#FFFFFF' },
});

export default UsersScreen;
