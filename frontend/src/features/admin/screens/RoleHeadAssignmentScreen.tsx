import React, { useState, useMemo, useCallback } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  RefreshControl,
  Image,
  Modal,
  TextInput,
  Alert,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { User, Role } from '../../../types'
import {
  useGetRolesQuery,
  useGetUsersQuery,
  useAssignRoleHeadMutation,
  useRemoveRoleHeadMutation,
  useGetBroadcastsQuery,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';

// Org-wide roles aren't tied to a single operational function the way
// Access Control / Traffic Unit / etc. are, so "head of Admin" isn't a
// meaningful per-role headship — mirrors backend's FunctionalRoles list.
// Transport's dispatcher/coordinator/conductor roles are excluded too:
// Transport is one unit headed by Transport Lead, not one head per role.
const NON_FUNCTIONAL_ROLES = [
  'gideon',
  'admin',
  'unit_head',
  'team_member',
  'transport_dispatcher',
  'transport_coordinator',
  'transport_conductor',
];

const RoleHeadAssignmentScreen: React.FC = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user: currentUser } = useSelector((state: RootState) => state.auth)
  const { data: roles = [], isLoading: rolesLoading, refetch: refetchRoles } = useGetRolesQuery()
  const { data: users = [], isLoading: usersLoading, refetch: refetchUsers } = useGetUsersQuery()
  const { data: broadcasts } = useGetBroadcastsQuery();
  const [assignRoleHead, { isLoading: isAssigning }] = useAssignRoleHeadMutation()
  const [removeRoleHead] = useRemoveRoleHeadMutation()

  const [selectedRole, setSelectedRole] = useState<Role | null>(null)
  const [selectedUser, setSelectedUser] = useState<User | null>(null)
  const [userModalVisible, setUserModalVisible] = useState(false)
  const [confirmModalVisible, setConfirmModalVisible] = useState(false)
  const [removeConfirmModalVisible, setRemoveConfirmModalVisible] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  const loading = rolesLoading || usersLoading

  const functionalRoles = useMemo(
    () => roles.filter(r => !NON_FUNCTIONAL_ROLES.includes(r.name)),
    [roles]
  )

  // Only people who already hold this role are eligible to head it — the
  // backend enforces this too, but filtering here avoids a round-trip error.
  const eligibleUsers = useMemo(() => {
    if (!selectedRole) return []
    let result = users.filter(u => u.roles?.includes(selectedRole.name as any))
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase()
      result = result.filter(u => u.name.toLowerCase().includes(query))
    }
    return result
  }, [users, selectedRole, searchQuery])

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.all([refetchRoles(), refetchUsers()])
    setRefreshing(false)
  }, [refetchRoles, refetchUsers])

  const handleAssignRoleHead = (role: Role) => {
    setSelectedRole(role)
    setSearchQuery('')
    setUserModalVisible(true)
  }

  const handleUserSelect = (user: User) => {
    setSelectedUser(user)
    setUserModalVisible(false)
    setConfirmModalVisible(true)
  }

  const confirmAssignRoleHead = async () => {
    if (!selectedRole || !selectedUser) return
    try {
      await assignRoleHead({ role_id: selectedRole.id, user_id: parseInt(selectedUser.id) }).unwrap()
      Alert.alert('Success', 'Role head assigned');
      setConfirmModalVisible(false); setSelectedRole(null); setSelectedUser(null);
      refetchRoles();
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Could not assign role head.');
    }
  }

  const confirmRemoveRoleHead = async () => {
    if (!selectedRole) return
    try {
      await removeRoleHead(selectedRole.id).unwrap()
      setRemoveConfirmModalVisible(false); setSelectedRole(null);
      refetchRoles();
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Could not remove role head.');
    }
  }

  const displayName = (name: string) => name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())

  const renderRoleItem = ({ item }: { item: Role }) => (
    <View style={styles.roleCard}>
        <View style={styles.roleTop}>
            <View style={styles.iconContainer}>
                <Ionicons name="ribbon" size={22} color="#8B5CF6" />
            </View>
            <View style={styles.roleInfo}>
                <Text style={styles.roleName}>{displayName(item.name)}</Text>
            </View>
        </View>

        <View style={styles.headBox}>
            {item.head ? (
                <View style={styles.headInfo}>
                    <Image source={{ uri: item.head.photo }} style={styles.headAvatar} />
                    <View>
                        <Text style={styles.headLabel}>CURRENT HEAD</Text>
                        <Text style={styles.headName}>{item.head.firstname} {item.head.lastname}</Text>
                    </View>
                </View>
            ) : (
                <Text style={styles.noHeadText}>No head assigned</Text>
            )}
        </View>

        <View style={styles.cardActions}>
            <TouchableOpacity style={styles.assignBtn} onPress={() => handleAssignRoleHead(item)}>
                <Text style={styles.assignBtnText}>{item.head ? 'Change' : 'Assign'}</Text>
            </TouchableOpacity>
            {item.head && (
                <TouchableOpacity style={styles.removeBtn} onPress={() => { setSelectedRole(item); setRemoveConfirmModalVisible(true); }}>
                    <Ionicons name="trash-outline" size={20} color="#EF4444" />
                </TouchableOpacity>
            )}
        </View>
    </View>
  )

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Role Heads" subtitle="Functional Role Leadership" icon="ribbon" showBackButton userAvatar={currentUser?.avatar} notificationCount={broadcasts?.length} />

      <FlatList
        data={functionalRoles}
        keyExtractor={(item) => item.id.toString()}
        renderItem={renderRoleItem}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={!loading ? <Text style={styles.noHeadText}>No functional roles found.</Text> : null}
      />

      <Modal visible={userModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>Select New Head</Text>
                  <Text style={styles.modalSubtitle}>People holding {selectedRole ? displayName(selectedRole.name) : ''}</Text>
                </View>
                <TouchableOpacity onPress={() => setUserModalVisible(false)}><Ionicons name="close" size={24} color={theme.colors.text} /></TouchableOpacity>
            </View>
            <TextInput style={styles.modalSearch} placeholder="Search personnel..." value={searchQuery} onChangeText={setSearchQuery} placeholderTextColor={theme.colors.textSecondary} />
            {eligibleUsers.length === 0 ? (
              <Text style={styles.noHeadText}>Nobody holds this role yet — assign the role to someone first.</Text>
            ) : (
              <FlatList
                  data={eligibleUsers}
                  keyExtractor={(item) => item.id}
                  renderItem={({ item }) => (
                      <TouchableOpacity style={styles.userRow} onPress={() => handleUserSelect(item)}>
                          <Image source={{ uri: item.avatar }} style={styles.userAvatar} />
                          <View style={{ flex: 1 }}>
                              <Text style={styles.userName}>{item.name}</Text>
                              <Text style={styles.userRole}>{item.role?.replace(/_/g, ' ')}</Text>
                          </View>
                          <Ionicons name="chevron-forward" size={18} color="#D1D5DB" />
                      </TouchableOpacity>
                  )}
                  contentContainerStyle={{ paddingBottom: 40 }}
              />
            )}
          </View>
        </View>
      </Modal>

      <Modal visible={confirmModalVisible} transparent animationType="fade">
          <View style={styles.confirmOverlay}>
              <View style={styles.confirmBox}>
                  <Ionicons name="help-circle" size={48} color="#3B82F6" />
                  <Text style={styles.confirmTitle}>Confirm Assignment</Text>
                  <Text style={styles.confirmText}>Assign {selectedUser?.name} as the head of {selectedRole ? displayName(selectedRole.name) : ''}?</Text>
                  <View style={styles.confirmActions}>
                      <TouchableOpacity style={styles.cCancel} onPress={() => setConfirmModalVisible(false)}><Text style={styles.cCancelText}>CANCEL</Text></TouchableOpacity>
                      <TouchableOpacity style={styles.cConfirm} onPress={confirmAssignRoleHead} disabled={isAssigning}><Text style={styles.cConfirmText}>CONFIRM</Text></TouchableOpacity>
                  </View>
              </View>
          </View>
      </Modal>

      <Modal visible={removeConfirmModalVisible} transparent animationType="fade">
          <View style={styles.confirmOverlay}>
              <View style={styles.confirmBox}>
                  <Ionicons name="warning" size={48} color="#EF4444" />
                  <Text style={styles.confirmTitle}>Remove Head?</Text>
                  <Text style={styles.confirmText}>Remove {selectedRole?.head?.firstname} as head of {selectedRole ? displayName(selectedRole.name) : ''}?</Text>
                  <View style={styles.confirmActions}>
                      <TouchableOpacity style={styles.cCancel} onPress={() => setRemoveConfirmModalVisible(false)}><Text style={styles.cCancelText}>CANCEL</Text></TouchableOpacity>
                      <TouchableOpacity style={[styles.cConfirm, { backgroundColor: '#EF4444' }]} onPress={confirmRemoveRoleHead}><Text style={styles.cConfirmText}>REMOVE</Text></TouchableOpacity>
                  </View>
              </View>
          </View>
      </Modal>
    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  list: { padding: 20, paddingBottom: 100 },
  roleCard: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: theme.colors.border },
  roleTop: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  iconContainer: { width: 40, height: 40, borderRadius: 10, backgroundColor: theme.isDark ? 'rgba(139, 92, 246, 0.1)' : '#F5F0FF', justifyContent: 'center', alignItems: 'center' },
  roleInfo: { flex: 1 },
  roleName: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  headBox: { backgroundColor: theme.isDark ? 'rgba(0,0,0,0.1)' : '#F9FAFB', borderRadius: 12, padding: 12, marginBottom: 16 },
  headInfo: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headAvatar: { width: 36, height: 36, borderRadius: 18 },
  headLabel: { fontSize: 9, fontWeight: '800', color: theme.colors.textSecondary, letterSpacing: 0.5 },
  headName: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  noHeadText: { textAlign: 'center', color: theme.colors.textSecondary, fontSize: 13, fontStyle: 'italic', padding: 16 },
  cardActions: { flexDirection: 'row', gap: 10 },
  assignBtn: { flex: 1, backgroundColor: theme.colors.primary, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  assignBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  removeBtn: { width: 48, height: 48, borderRadius: 10, backgroundColor: theme.isDark ? 'rgba(239, 68, 68, 0.1)' : '#FEE2E2', justifyContent: 'center', alignItems: 'center' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: theme.colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, height: '80%', padding: 24 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
  modalSubtitle: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2, textTransform: 'capitalize' },
  modalSearch: { backgroundColor: theme.isDark ? 'rgba(0,0,0,0.1)' : '#F3F4F6', borderRadius: 12, padding: 12, marginBottom: 20, color: theme.colors.text },
  userRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  userAvatar: { width: 44, height: 44, borderRadius: 22, marginRight: 12 },
  userName: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  userRole: { fontSize: 12, color: theme.colors.textSecondary, textTransform: 'capitalize' },
  confirmOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', alignItems: 'center', padding: 30 },
  confirmBox: { backgroundColor: theme.colors.card, borderRadius: 24, padding: 24, alignItems: 'center', width: '100%' },
  confirmTitle: { fontSize: 20, fontWeight: '800', marginTop: 16, color: theme.colors.text },
  confirmText: { textAlign: 'center', color: theme.colors.textSecondary, marginTop: 12, lineHeight: 20, textTransform: 'capitalize' },
  confirmActions: { flexDirection: 'row', gap: 12, marginTop: 32 },
  cCancel: { flex: 1, paddingVertical: 14, alignItems: 'center', borderRadius: 12, backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6' },
  cCancelText: { fontWeight: '700', color: theme.colors.textSecondary },
  cConfirm: { flex: 2, paddingVertical: 14, alignItems: 'center', borderRadius: 12, backgroundColor: theme.colors.primary },
  cConfirmText: { color: '#FFFFFF', fontWeight: '700' },
});

export default RoleHeadAssignmentScreen;
