import React, { useState, useMemo, useCallback } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  Image,
  Modal,
  TextInput,
  ScrollView,
  Alert,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { User, Unit } from '../../../types'
import {
  useGetUnitsQuery,
  useGetUsersQuery,
  useGetRolesQuery,
  useAssignUnitHeadMutation,
  useRemoveUnitHeadMutation,
  useUpdateUserRolesMutation,
  useGetUsersByUnitQuery,
  useGetBroadcastsQuery
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'
import { getRoleIdsFromUserRoles, findRoleIdByName } from '../../../utils/roleUtils'

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { StatusBadge } from '../../shared/components/StatusBadge';

const UnitHeadAssignmentScreen: React.FC = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user: currentUser } = useSelector((state: RootState) => state.auth)
  const { data: units = [], isLoading: unitsLoading, refetch: refetchUnits } = useGetUnitsQuery()
  const { data: users = [], isLoading: usersLoading, refetch: refetchUsers } = useGetUsersQuery()
  const { data: broadcasts } = useGetBroadcastsQuery();
  const [assignUnitHead, { isLoading: isAssigning }] = useAssignUnitHeadMutation()
  const [removeUnitHead, { isLoading: isRemoving }] = useRemoveUnitHeadMutation()
  const [updateUserRoles] = useUpdateUserRolesMutation()
  const { data: roles = [] } = useGetRolesQuery()

  const [selectedUnit, setSelectedUnit] = useState<Unit | null>(null)
  const [selectedUser, setSelectedUser] = useState<User | null>(null)
  const [userModalVisible, setUserModalVisible] = useState(false)
  const [confirmModalVisible, setConfirmModalVisible] = useState(false)
  const [removeConfirmModalVisible, setRemoveConfirmModalVisible] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [grantRoleFirst, setGrantRoleFirst] = useState(false)

  const loading = unitsLoading || usersLoading

  const { data: unitMembers = [], refetch: refetchUnitMembers } = useGetUsersByUnitQuery(
    selectedUnit?.id ?? 0,
    { skip: !selectedUnit }
  )

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await Promise.all([refetchUnits(), refetchUsers(), refetchUnitMembers()])
    setRefreshing(false)
  }, [refetchUnits, refetchUsers, refetchUnitMembers])

  const filteredUsers = useMemo(() => {
    // ONLY allow selecting users who are members of the unit
    let result = unitMembers
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase()
      result = result.filter(u => u.name.toLowerCase().includes(query))
    }
    return result
  }, [unitMembers, searchQuery])

  const handleAssignUnitHead = (unit: Unit) => {
    setSelectedUnit(unit)
    setSearchQuery('')
    setUserModalVisible(true)
  }

  const handleUserSelect = (user: User) => {
    setSelectedUser(user)
    setGrantRoleFirst(!user.roles.includes('unit_head'))
    setUserModalVisible(false)
    setConfirmModalVisible(true)
  }

  const confirmAssignUnitHead = async () => {
    if (!selectedUnit || !selectedUser) return
    try {
      if (grantRoleFirst) {
        const unitHeadRoleId = findRoleIdByName(roles, 'unit_head')
        if (unitHeadRoleId) {
          const currentRoleIds = getRoleIdsFromUserRoles(selectedUser.roles, roles)
          await updateUserRoles({ userId: parseInt(selectedUser.id), roles: [...new Set([...currentRoleIds, unitHeadRoleId])] }).unwrap()
        }
      }
      await assignUnitHead({ unit_id: selectedUnit.id, user_id: parseInt(selectedUser.id) }).unwrap()
      Alert.alert('Success', 'Unit head assigned');
      setConfirmModalVisible(false); setSelectedUnit(null); setSelectedUser(null);
      refetchUnits(); refetchUsers();
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Failed to assign unit head. Please try again.');
    }
  }

  const confirmRemoveUnitHead = async () => {
    if (!selectedUnit) return
    try {
      await removeUnitHead(selectedUnit.id).unwrap()
      Alert.alert('Success', 'Unit head removed');
      setRemoveConfirmModalVisible(false); setSelectedUnit(null);
      refetchUnits(); refetchUsers();
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Failed to remove unit head. Please try again.');
    }
  }

  const renderUnitItem = ({ item }: { item: Unit }) => (
    <View style={styles.unitCard}>
        <View style={styles.unitTop}>
            <View style={styles.iconContainer}>
                <Ionicons name="business" size={22} color="#3B82F6" />
            </View>
            <View style={styles.unitInfo}>
                <Text style={styles.unitName}>{item.name}</Text>
                <Text style={styles.unitDesc} numberOfLines={1}>{item.description}</Text>
            </View>
        </View>

        <View style={styles.headBox}>
            {item.unit_head ? (
                <View style={styles.headInfo}>
                    <Image source={{ uri: item.unit_head.photo }} style={styles.headAvatar} />
                    <View>
                        <Text style={styles.headLabel}>CURRENT HEAD</Text>
                        <Text style={styles.headName}>{item.unit_head.firstname} {item.unit_head.lastname}</Text>
                    </View>
                </View>
            ) : (
                <Text style={styles.noHeadText}>No unit head assigned</Text>
            )}
        </View>

        <View style={styles.cardActions}>
            <TouchableOpacity style={styles.assignBtn} onPress={() => handleAssignUnitHead(item)}>
                <Text style={styles.assignBtnText}>{item.unit_head ? 'Change' : 'Assign'}</Text>
            </TouchableOpacity>
            {item.unit_head && (
                <TouchableOpacity style={styles.removeBtn} onPress={() => { setSelectedUnit(item); setRemoveConfirmModalVisible(true); }}>
                    <Ionicons name="trash-outline" size={20} color="#EF4444" />
                </TouchableOpacity>
            )}
        </View>
    </View>
  )

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Force Hierarchy" subtitle="Unit Head Assignments" icon="shield-checkmark" showBackButton userAvatar={currentUser?.avatar} notificationCount={broadcasts?.length} />

      <View style={styles.searchBar}>
        <Ionicons name="search" size={20} color="#9CA3AF" />
        <TextInput style={styles.searchInput} placeholder="Search units..." placeholderTextColor="#9CA3AF" />
      </View>

      <FlatList
        data={units}
        keyExtractor={(item) => item.id.toString()}
        renderItem={renderUnitItem}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      />

      <Modal visible={userModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>Select New Head</Text>
                  <Text style={styles.modalSubtitle}>Personnel currently in {selectedUnit?.name}</Text>
                </View>
                <TouchableOpacity onPress={() => setUserModalVisible(false)}><Ionicons name="close" size={24} color={theme.colors.text} /></TouchableOpacity>
            </View>
            <TextInput style={styles.modalSearch} placeholder="Search personnel..." value={searchQuery} onChangeText={setSearchQuery} placeholderTextColor={theme.colors.textSecondary} />
            <FlatList
                data={filteredUsers}
                keyExtractor={(item) => item.id}
                renderItem={({ item }) => (
                    <TouchableOpacity style={styles.userRow} onPress={() => handleUserSelect(item)}>
                        <Image source={{ uri: item.avatar }} style={styles.userAvatar} />
                        <View style={{ flex: 1 }}>
                            <Text style={styles.userName}>{item.name}</Text>
                            <Text style={styles.userRole}>{item.role.replace(/_/g, ' ')}</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color="#D1D5DB" />
                    </TouchableOpacity>
                )}
                contentContainerStyle={{ paddingBottom: 40 }}
            />
          </View>
        </View>
      </Modal>

      <Modal visible={confirmModalVisible} transparent animationType="fade">
          <View style={styles.confirmOverlay}>
              <View style={styles.confirmBox}>
                  <Ionicons name="help-circle" size={48} color="#3B82F6" />
                  <Text style={styles.confirmTitle}>Confirm Assignment</Text>
                  <Text style={styles.confirmText}>Assign {selectedUser?.name} as the new head of {selectedUnit?.name}? This user will be designated as the specific lead for this unit.</Text>
                  <View style={styles.confirmActions}>
                      <TouchableOpacity style={styles.cCancel} onPress={() => setConfirmModalVisible(false)}><Text style={styles.cCancelText}>CANCEL</Text></TouchableOpacity>
                      <TouchableOpacity style={styles.cConfirm} onPress={confirmAssignUnitHead}><Text style={styles.cConfirmText}>CONFIRM</Text></TouchableOpacity>
                  </View>
              </View>
          </View>
      </Modal>

      <Modal visible={removeConfirmModalVisible} transparent animationType="fade">
          <View style={styles.confirmOverlay}>
              <View style={styles.confirmBox}>
                  <Ionicons name="warning" size={48} color="#EF4444" />
                  <Text style={styles.confirmTitle}>Remove Unit Head</Text>
                  <Text style={styles.confirmText}>Remove {selectedUnit?.unit_head?.firstname} {selectedUnit?.unit_head?.lastname} as the head of {selectedUnit?.name}?</Text>
                  <View style={styles.confirmActions}>
                      <TouchableOpacity style={styles.cCancel} onPress={() => { setRemoveConfirmModalVisible(false); setSelectedUnit(null); }}><Text style={styles.cCancelText}>CANCEL</Text></TouchableOpacity>
                      <TouchableOpacity style={styles.cConfirm} onPress={confirmRemoveUnitHead} disabled={isRemoving}>
                        {isRemoving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.cConfirmText}>REMOVE</Text>}
                      </TouchableOpacity>
                  </View>
              </View>
          </View>
      </Modal>
    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, margin: 20, marginTop: -30, paddingHorizontal: 16, height: 48, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, elevation: 2 },
  searchInput: { flex: 1, marginLeft: 12, fontSize: 15, color: theme.colors.text },
  list: { padding: 20, paddingBottom: 100 },
  unitCard: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: theme.colors.border },
  unitTop: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  iconContainer: { width: 40, height: 40, borderRadius: 10, backgroundColor: theme.isDark ? 'rgba(59, 130, 246, 0.1)' : '#F0F7FF', justifyContent: 'center', alignItems: 'center' },
  unitInfo: { flex: 1 },
  unitName: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  unitDesc: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  headBox: { backgroundColor: theme.isDark ? 'rgba(0,0,0,0.1)' : '#F9FAFB', borderRadius: 12, padding: 12, marginBottom: 16 },
  headInfo: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headAvatar: { width: 36, height: 36, borderRadius: 18 },
  headLabel: { fontSize: 9, fontWeight: '800', color: theme.colors.textSecondary, letterSpacing: 0.5 },
  headName: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  noHeadText: { textAlign: 'center', color: theme.colors.textSecondary, fontSize: 13, fontStyle: 'italic' },
  cardActions: { flexDirection: 'row', gap: 10 },
  assignBtn: { flex: 1, backgroundColor: theme.colors.primary, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  assignBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  removeBtn: { width: 48, height: 48, borderRadius: 10, backgroundColor: theme.isDark ? 'rgba(239, 68, 68, 0.1)' : '#FEE2E2', justifyContent: 'center', alignItems: 'center' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: theme.colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, height: '80%', padding: 24 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
  modalSubtitle: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  modalSearch: { backgroundColor: theme.isDark ? 'rgba(0,0,0,0.1)' : '#F3F4F6', borderRadius: 12, padding: 12, marginBottom: 20, color: theme.colors.text },
  userRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  userAvatar: { width: 44, height: 44, borderRadius: 22, marginRight: 12 },
  userName: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  userRole: { fontSize: 12, color: theme.colors.textSecondary, textTransform: 'capitalize' },
  confirmOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.8)', justifyContent: 'center', alignItems: 'center', padding: 30 },
  confirmBox: { backgroundColor: theme.colors.card, borderRadius: 24, padding: 24, alignItems: 'center', width: '100%' },
  confirmTitle: { fontSize: 20, fontWeight: '800', marginTop: 16, color: theme.colors.text },
  confirmText: { textAlign: 'center', color: theme.colors.textSecondary, marginTop: 12, lineHeight: 20 },
  confirmActions: { flexDirection: 'row', gap: 12, marginTop: 32 },
  cCancel: { flex: 1, paddingVertical: 14, alignItems: 'center', borderRadius: 12, backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6' },
  cCancelText: { fontWeight: '700', color: theme.colors.textSecondary },
  cConfirm: { flex: 2, paddingVertical: 14, alignItems: 'center', borderRadius: 12, backgroundColor: theme.colors.primary },
  cConfirmText: { color: '#FFFFFF', fontWeight: '700' },
});

export default UnitHeadAssignmentScreen;
