import React, { useState, useCallback, useMemo } from 'react'
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { User, TransportRoute, TransportProgram } from '../../../types'
import { router } from 'expo-router'

import {
  useGetTransportRoutesByProgramQuery,
  useGetTransportProgramsQuery,
  useCreateTransportRouteMutation,
  useDeleteTransportRouteMutation,
  useUpdateTransportRouteMutation,
} from '../../../state/features/apiSlice'
import { useTheme } from '../../../theme/ThemeContext';
import type { AppTheme } from '../../../theme/theme';


// --- Types ---
interface RouteStats {
  totalRoutes: number
  activeRoutes: number
  completedRoutes: number
  totalPassengers: number
}

// --- Reusable Components ---

const Header = ({ user }: { user: User | null }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.header}>
    <TouchableOpacity style={styles.menuButton}>
      <Ionicons name="menu" size={24} color="#FFFFFF" />
    </TouchableOpacity>
    <Text style={styles.headerTitle}>Route Management</Text>
    <View style={styles.headerRight}>
      <TouchableOpacity
        style={styles.notificationButton}
        onPress={() => router.push('/(app)/notifications')}
      >
        <Ionicons name="notifications-outline" size={24} color="#FFFFFF" />
      </TouchableOpacity>
      <TouchableOpacity style={styles.profileButton}>
        <Ionicons name="person-circle" size={36} color="#FFFFFF" />
      </TouchableOpacity>
    </View>
  </View>
  );
}

const StatusBadge = ({ status }: { status: string }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const statusConfig: { [key: string]: { bg: string; color: string; label: string } } = {
    planned: { bg: '#E5E7EB', color: theme.colors.text, label: 'PLANNED' },
    active: { bg: '#DBEAFE', color: '#1E40AF', label: 'ACTIVE' },
    pickup_done: { bg: '#FEF3C7', color: '#92400E', label: 'PICKUP DONE' },
    return: { bg: '#DCFCE7', color: '#166534', label: 'RETURN' },
    completed: { bg: '#DCFCE7', color: '#166534', label: 'COMPLETED' },
  }

  const config = statusConfig[status] || statusConfig.planned

  return (
    <View style={[styles.statusBadge, { backgroundColor: config.bg }]}>
      <Text style={[styles.statusBadgeText, { color: config.color }]}>{config.label}</Text>
    </View>
  )
}

const StatsCard = ({ stats }: { stats: RouteStats }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.statsCard}>
    <View style={styles.statItem}>
      <Text style={styles.statValue}>{stats.totalRoutes}</Text>
      <Text style={styles.statLabel}>Total Routes</Text>
    </View>
    <View style={styles.statDivider} />
    <View style={styles.statItem}>
      <Text style={[styles.statValue, { color: '#1E40AF' }]}>{stats.activeRoutes}</Text>
      <Text style={styles.statLabel}>Active</Text>
    </View>
    <View style={styles.statDivider} />
    <View style={styles.statItem}>
      <Text style={[styles.statValue, { color: '#166534' }]}>{stats.completedRoutes}</Text>
      <Text style={styles.statLabel}>Completed</Text>
    </View>
    <View style={styles.statDivider} />
    <View style={styles.statItem}>
      <Text style={styles.statValue}>{stats.totalPassengers}</Text>
      <Text style={styles.statLabel}>Passengers</Text>
    </View>
  </View>
  );
}

const RouteCard = ({
  route,
  onPress,
  onEdit,
  onDelete,
}: {
  route: TransportRoute
  onPress: () => void
  onEdit: () => void
  onDelete: () => void
}) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.routeCard}>
    <TouchableOpacity style={styles.routeCardContent} onPress={onPress}>
      <View style={styles.routeHeader}>
        <View>
          <Text style={styles.routeName}>{route.name}</Text>
          <Text style={styles.routeCode}>KSF-{String(route.id).padStart(4, '0')}</Text>
        </View>
        <StatusBadge status={route.status} />
      </View>

      <View style={styles.routeDetails}>
        <View style={styles.routeDetailItem}>
          <Ionicons name="location-outline" size={16} color={theme.colors.textSecondary} />
          <Text style={styles.routeDetailText} numberOfLines={1}>
            {route.meeting_point_address}
          </Text>
        </View>
        <View style={styles.routeDetailItem}>
          <Ionicons name="time-outline" size={16} color={theme.colors.textSecondary} />
          <Text style={styles.routeDetailText}>{route.pickup_time_window || 'N/A'}</Text>
        </View>
        <View style={styles.routeDetailItem}>
          <Ionicons name="people-outline" size={16} color={theme.colors.textSecondary} />
          <Text style={styles.routeDetailText}>{route.expected_attendance} expected</Text>
        </View>
      </View>
    </TouchableOpacity>

    <View style={styles.routeActions}>
      <TouchableOpacity style={styles.actionButton} onPress={onEdit}>
        <Ionicons name="create-outline" size={18} color="#3B82F6" />
        <Text style={styles.actionButtonText}>Edit</Text>
      </TouchableOpacity>
      <TouchableOpacity style={[styles.actionButton, styles.deleteButton]} onPress={onDelete}>
        <Ionicons name="trash-outline" size={18} color="#DC2626" />
        <Text style={[styles.actionButtonText, styles.deleteButtonText]}>Delete</Text>
      </TouchableOpacity>
    </View>
  </View>
  );
}

const AddRouteModal = ({
  visible,
  onClose,
  onSubmit,
  programId,
}: {
  visible: boolean
  onClose: () => void
  onSubmit: (data: { name: string; meeting_point_address: string; expected_attendance: string; pickup_time_window: string }) => void
  programId: number
}) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [attendance, setAttendance] = useState('')
  const [timeWindow, setTimeWindow] = useState('')

  const handleSubmit = () => {
    if (!name.trim() || !address.trim() || !attendance.trim()) {
      Alert.alert('Error', 'Please fill in all required fields')
      return
    }
    onSubmit({
      name: name.trim(),
      meeting_point_address: address.trim(),
      expected_attendance: attendance,
      pickup_time_window: timeWindow.trim(),
    })
    setName('')
    setAddress('')
    setAttendance('')
    setTimeWindow('')
    onClose()
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Add New Route</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.modalBody}>
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Route Name *</Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g., Zone A - North Route"
                placeholderTextColor="#9CA3AF"
                value={name}
                onChangeText={setName}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Meeting Point Address *</Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g., 123 North Street, City"
                placeholderTextColor="#9CA3AF"
                value={address}
                onChangeText={setAddress}
                multiline
                numberOfLines={2}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Expected Attendance *</Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g., 50"
                placeholderTextColor="#9CA3AF"
                value={attendance}
                onChangeText={setAttendance}
                keyboardType="number-pad"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Pickup Time Window</Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g., 08:00 - 08:30"
                placeholderTextColor="#9CA3AF"
                value={timeWindow}
                onChangeText={setTimeWindow}
              />
            </View>
          </ScrollView>

          <View style={styles.modalFooter}>
            <TouchableOpacity style={styles.cancelButton} onPress={onClose}>
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.submitButton} onPress={handleSubmit}>
              <Text style={styles.submitButtonText}>Create Route</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  )
}

const LoadingState = () => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.loadingContainer}>
    <ActivityIndicator size="large" color={theme.colors.primary} />
    <Text style={styles.loadingText}>Loading routes...</Text>
  </View>
  );
}

const ErrorState = ({ onRetry }: { onRetry: () => void }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.errorContainer}>
    <Ionicons name="alert-circle" size={48} color="#DC2626" />
    <Text style={styles.errorText}>Failed to load routes</Text>
    <TouchableOpacity style={styles.retryButton} onPress={onRetry}>
      <Text style={styles.retryButtonText}>Retry</Text>
    </TouchableOpacity>
  </View>
  );
}

// --- Main Screen Component ---
const TransportRoutesManagementScreen = () => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useSelector((state: RootState) => state.auth)
  const [refreshing, setRefreshing] = useState(false)
  const [showAddModal, setShowAddModal] = useState(false)

  const { data: programs } = useGetTransportProgramsQuery({ status: 'pickup_active' })
  const activeProgram = programs?.[0]
  const programId = activeProgram?.id || 0

  // Check if user can manage routes (lead or admin only)
  const canManageRoutes = React.useMemo(() => {
    if (!user?.role) return false
    return ['transport_lead', 'admin', 'gideon'].includes(user.role)
  }, [user?.role])

  const {
    data: routes = [],
    isLoading: isLoadingRoutes,
    isError: isRoutesError,
    refetch: refetchRoutes,
  } = useGetTransportRoutesByProgramQuery(programId, {
    skip: !activeProgram,
  })

  const [createRoute, { isLoading: isCreating }] = useCreateTransportRouteMutation()
  const [deleteRoute, { isLoading: isDeleting }] = useDeleteTransportRouteMutation()
  const [updateRoute, { isLoading: isUpdating }] = useUpdateTransportRouteMutation()

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    await refetchRoutes()
    setRefreshing(false)
  }, [refetchRoutes])

  const handleCreateRoute = async (data: {
    name: string
    meeting_point_address: string
    expected_attendance: string
    pickup_time_window: string
  }) => {
    try {
      await createRoute({
        name: data.name,
        program_id: programId,
        meeting_point_address: data.meeting_point_address,
        expected_attendance: parseInt(data.expected_attendance, 10) || 0,
        pickup_time_window: data.pickup_time_window,
      }).unwrap()
      Alert.alert('Success', 'Route created successfully')
    } catch (error) {
      Alert.alert('Error', 'Failed to create route')
    }
  }

  const handleDeleteRoute = (routeId: number, routeName: string) => {
    Alert.alert(
      'Delete Route',
      `Are you sure you want to delete "${routeName}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteRoute(routeId).unwrap()
              Alert.alert('Success', 'Route deleted successfully')
            } catch (error) {
              Alert.alert('Error', 'Failed to delete route')
            }
          },
        },
      ]
    )
  }

  const handleEditRoute = (route: TransportRoute) => {
    // Navigate to route detail for editing
    router.push({
      pathname: '/(app)/transportRouteDetail',
      params: { routeId: route.id.toString() },
    })
  }

  const stats: RouteStats = {
    totalRoutes: routes.length,
    activeRoutes: routes.filter((r) => r.status === 'active').length,
    completedRoutes: routes.filter((r) => r.status === 'completed').length,
    totalPassengers: routes.reduce((sum, r) => sum + r.expected_attendance, 0),
  }

  if (isLoadingRoutes) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Header user={user} />
        <LoadingState />
      </SafeAreaView>
    )
  }

  if (isRoutesError) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Header user={user} />
        <ErrorState onRetry={onRefresh} />
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <Header user={user} />
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Program Info */}
        <View style={styles.programCard}>
          <Text style={styles.programName}>{activeProgram?.name || 'No Active Program'}</Text>
          <Text style={styles.programVenue}>{activeProgram?.venue_name || 'Create a program first'}</Text>
        </View>

        {/* Stats */}
        <StatsCard stats={stats} />

        {/* Section Header */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>All Routes</Text>
          <Text style={styles.routeCount}>{routes.length} routes</Text>
        </View>

        {/* Routes List */}
        <View style={styles.routesList}>
          {routes.length > 0 ? (
            routes.map((route) => (
              <RouteCard
                key={route.id}
                route={route}
                onPress={() =>
                  router.push({
                    pathname: '/(app)/transportRouteDetail',
                    params: { routeId: route.id.toString() },
                  })
                }
                onEdit={() => handleEditRoute(route)}
                onDelete={() => handleDeleteRoute(route.id, route.name)}
              />
            ))
          ) : (
            <View style={styles.emptyCard}>
              <Ionicons name="bus-outline" size={48} color="#9CA3AF" />
              <Text style={styles.emptyText}>No routes found</Text>
              <Text style={styles.emptySubtext}>Create your first route to get started</Text>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Add Button */}
      {canManageRoutes && (
        <TouchableOpacity style={styles.fab} onPress={() => setShowAddModal(true)}>
          <Ionicons name="add" size={28} color="#FFFFFF" />
        </TouchableOpacity>
      )}

      {/* Add Route Modal */}
      <AddRouteModal
        visible={showAddModal}
        onClose={() => setShowAddModal(false)}
        onSubmit={handleCreateRoute}
        programId={programId}
      />
    </SafeAreaView>
  )
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    backgroundColor: theme.colors.background,
    paddingBottom: 100,
  },
  header: {
    backgroundColor: theme.colors.background,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  menuButton: {
    padding: 4,
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginLeft: 12,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  notificationButton: {
    padding: 4,
  },
  profileButton: {
    position: 'relative',
  },
  programCard: {
    backgroundColor: theme.colors.card,
    margin: 16,
    marginBottom: 8,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  programName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: 4,
  },
  programVenue: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
  statsCard: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 16,
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statDivider: {
    width: 1,
    backgroundColor: '#E5E7EB',
  },
  statValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  statLabel: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 4,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  routeCount: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
  routesList: {
    marginHorizontal: 16,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  routeCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  routeCardContent: {
    padding: 16,
  },
  routeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  routeName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: 2,
  },
  routeCode: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  routeDetails: {
    gap: 8,
  },
  routeDetailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  routeDetailText: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    flex: 1,
  },
  routeActions: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
  },
  actionButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#3B82F6',
  },
  deleteButton: {
    borderLeftWidth: 1,
    borderLeftColor: '#F3F4F6',
  },
  deleteButtonText: {
    color: '#DC2626',
  },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 100,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#3B82F6',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: theme.colors.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  modalBody: {
    padding: 20,
  },
  inputGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 8,
  },
  textInput: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 8,
    padding: 12,
    fontSize: 15,
    color: theme.colors.text,
    backgroundColor: '#F9FAFB',
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 12,
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 8,
    backgroundColor: theme.colors.card,
    alignItems: 'center',
  },
  cancelButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.text,
  },
  submitButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 8,
    backgroundColor: '#3B82F6',
    alignItems: 'center',
  },
  submitButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: theme.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: theme.colors.textSecondary,
  },
  errorContainer: {
    flex: 1,
    backgroundColor: theme.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  errorText: {
    marginTop: 16,
    fontSize: 16,
    color: theme.colors.text,
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 24,
    backgroundColor: '#3B82F6',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  emptyCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 40,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  emptyText: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.text,
    marginTop: 12,
  },
  emptySubtext: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: 4,
  },
})

export default TransportRoutesManagementScreen
