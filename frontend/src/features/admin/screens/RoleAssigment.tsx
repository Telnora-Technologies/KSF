import React, { useState , useMemo} from 'react';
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
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  useGetUsersQuery,
  useGetRolesQuery,
  useUpdateUserRolesMutation,
} from '../../../state/features/apiSlice';
import { User, Role } from '../../../types';
import { formatRoleName, getRoleIdsFromUserRoles } from '../../../utils/roleUtils';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';

const RoleAssignment: React.FC = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { data: users = [], isLoading: usersLoading, refetch: refetchUsers } = useGetUsersQuery()
  const { data: roles = [], isLoading: rolesLoading } = useGetRolesQuery()
  // Admin and Monitoring/M&E are the only two permanent, organization-wide
  // roles left — every operational role (access_control, surveillance,
  // crowd_control, quick_response, traffic_unit, transport, gideon,
  // unit_head) is granted only through an operation's roster or its own
  // dedicated assignment screen now, not from this generic picker.
  const assignableRoles = useMemo(
    () => roles.filter(r => r.name === 'admin' || r.name === 'monitoring_evaluation'),
    [roles]
  );
  const [updateUserRoles] = useUpdateUserRolesMutation()
  const loading = usersLoading || rolesLoading
  const [selectedUser, setSelectedUser] = useState<User | null>(null)
  const [modalVisible, setModalVisible] = useState(false)
  const [userRoles, setUserRoles] = useState<number[]>([])
  const [refreshing, setRefreshing] = useState(false)

  const openModal = (user: User) => {
    setSelectedUser(user);
    const roleIds = getRoleIdsFromUserRoles(user.roles, roles);
    setUserRoles(roleIds);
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

  // Find user with gideon role
  const currentGideonUser = useMemo(() => {
    return users.find(user => user.roles.includes('gideon'));
  }, [users]);

  // Find gideon role id
  const gideonRoleId = useMemo(() => {
    const gideonRole = roles.find(r => r.name.toLowerCase() === 'gideon');
    return gideonRole?.id;
  }, [roles]);

  const saveRoles = async () => {
    if (!selectedUser) return;

    // Check if Gideon role is being assigned
    const isAssigningGideon = gideonRoleId && userRoles.includes(gideonRoleId);
    const isCurrentUserGideon = selectedUser.roles.includes('gideon');

    if (isAssigningGideon && !isCurrentUserGideon && currentGideonUser) {
      // Show warning about Gideon transfer
      Alert.alert(
        'Transfer Gideon Role?',
        `This will transfer the Gideon role from ${currentGideonUser.name} to ${selectedUser.name}.\n\n` +
        `Only one person can hold the Gideon role at a time. ${currentGideonUser.name} will automatically lose this role.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Transfer',
            style: 'default',
            onPress: async () => await performSave(),
          },
        ]
      );
    } else {
      await performSave();
    }
  };

  const performSave = async () => {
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

  const renderUser = ({ item }: { item: User }) => (
    <TouchableOpacity style={styles.userItem} onPress={() => openModal(item)}>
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
  );

  const renderEmptyList = () => (
    <View style={styles.emptyContainer}>
      <Ionicons name="people-outline" size={64} color={theme.colors.textSecondary} />
      <Text style={styles.emptyText}>No users found</Text>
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
      
      {currentGideonUser && (
        <View style={styles.gideonBanner}>
          <Ionicons name="shield-checkmark" size={20} color={theme.colors.warning} />
          <Text style={styles.gideonBannerText}>
            Current Gideon: {currentGideonUser.name}
          </Text>
        </View>
      )}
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
      <Modal visible={modalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <Text style={styles.modalTitle}>
              Manage Roles for {selectedUser?.name}
            </Text>
            <Text style={styles.modalSubtitle}>
              Only Admin and Monitoring/M&E are granted here — every other role comes from an
              operation's roster instead.
            </Text>
            <ScrollView style={styles.modalScroll}>
              {assignableRoles.map(role => (
                <TouchableOpacity
                  key={role.id}
                  style={[
                    styles.roleItem,
                    userRoles.includes(role.id) && styles.roleItemSelected
                  ]}
                  onPress={() => toggleRole(role.id)}
                >
                  <Text style={styles.roleName}>{formatRoleName(role.name)}</Text>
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
            </ScrollView>
            <View style={styles.modalButtons}>
              <TouchableOpacity style={[styles.button, styles.saveButton]} onPress={saveRoles}>
                <Text style={styles.buttonText}>Save</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.button, styles.cancelButton]} onPress={closeModal}>
                <Text style={styles.buttonText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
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
  gideonBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.warning + '20',
    borderRadius: theme.borderRadius.s,
    padding: theme.spacing.m,
    marginBottom: theme.spacing.m,
    borderWidth: 1,
    borderColor: theme.colors.warning,
  },
  gideonBannerText: {
    fontSize: theme.textVariants.body.fontSize,
    color: theme.colors.text,
    marginLeft: theme.spacing.s,
    fontWeight: '600',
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
    flex: 1,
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
    marginBottom: theme.spacing.m,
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
    backgroundColor: theme.colors.foreground,
  },
  buttonText: {
    color: theme.colors.white,
    fontSize: 16,
    fontWeight: '600',
  },
});

export default RoleAssignment;
