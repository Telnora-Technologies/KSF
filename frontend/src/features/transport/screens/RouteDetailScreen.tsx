import React, { useMemo } from 'react'
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  Modal,
  TextInput,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { router, useLocalSearchParams } from 'expo-router'

import {
  useGetTransportRouteByIdQuery,
  useGetVehicleAssignmentsByRouteQuery,
  useUpdateVehicleAssignmentStatusMutation,
} from '../../../state/features/apiSlice'
import { VehicleAssignment, CoordinatorDataLog, VehicleStatus } from '../../../types'
import { useTheme } from '../../../theme/ThemeContext';
import type { AppTheme } from '../../../theme/theme';


// --- Types ---
interface RouteStop {
  id: string
  name: string
  time: string
  status: 'completed' | 'current' | 'upcoming'
  passengers?: number
}

// --- Reusable Components ---

const Header = ({ routeName, routeCode }: { routeName: string; routeCode: string }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.header}>
    <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
      <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
    </TouchableOpacity>
    <View style={styles.headerContent}>
      <Text style={styles.headerTitle}>{routeName}</Text>
      <Text style={styles.headerSubtitle}>{routeCode}</Text>
    </View>
    <TouchableOpacity style={styles.moreButton}>
      <Ionicons name="ellipsis-vertical" size={24} color="#FFFFFF" />
    </TouchableOpacity>
  </View>
  );
}

const StatusCard = ({
  status,
  eta,
  passengers,
  capacity,
  expectedAttendance,
}: {
  status: string
  eta: string
  passengers: number
  capacity: number
  expectedAttendance: number
}) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.statusCard}>
    <View style={styles.statusRow}>
      <View style={styles.statusItem}>
        <Text style={styles.statusLabel}>Status</Text>
        <View style={styles.statusBadge}>
          <View style={styles.statusDot} />
          <Text style={styles.statusText}>{status}</Text>
        </View>
      </View>
      <View style={styles.statusItem}>
        <Text style={styles.statusLabel}>ETA</Text>
        <Text style={styles.statusValue}>{eta}</Text>
      </View>
    </View>
    <View style={styles.capacityRow}>
      <Text style={styles.capacityLabel}>Capacity</Text>
      <View style={styles.capacityBar}>
        <View
          style={[
            styles.capacityFill,
            { width: `${Math.min((passengers / capacity) * 100, 100)}%` },
          ]}
        />
      </View>
      <Text style={styles.capacityText}>
        {passengers}/{capacity}
      </Text>
    </View>
    <View style={styles.attendanceRow}>
      <Text style={styles.attendanceLabel}>Expected Attendance</Text>
      <Text style={styles.attendanceValue}>{expectedAttendance}</Text>
    </View>
  </View>
  );
}

const VehicleCard = ({
  vehicle,
  assignment,
  onUpdateStatus,
  canUpdateStatus,
}: {
  vehicle: VehicleAssignment['vehicle']
  assignment: VehicleAssignment
  onUpdateStatus: () => void
  canUpdateStatus: boolean
}) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  if (!vehicle) return null

  const statusConfig: { [key: string]: { label: string; color: string; bg: string } } = {
    'assigned': { label: 'Assigned', color: theme.colors.textSecondary, bg: '#F3F4F6' },
    'dispatched': { label: 'Dispatched', color: '#3B82F6', bg: '#DBEAFE' },
    'arrived_pickup': { label: 'At Pickup', color: '#10B981', bg: '#DCFCE7' },
    'loading': { label: 'Loading', color: '#F59E0B', bg: '#FEF3C7' },
    'departed_pickup': { label: 'En Route', color: '#3B82F6', bg: '#DBEAFE' },
    'arrived_venue': { label: 'At Venue', color: '#10B981', bg: '#DCFCE7' },
    'return_loading': { label: 'Return Loading', color: '#F59E0B', bg: '#FEF3C7' },
    'return_departed': { label: 'Return En Route', color: '#3B82F6', bg: '#DBEAFE' },
    'return_completed': { label: 'Completed', color: '#10B981', bg: '#DCFCE7' },
  }

  const config = statusConfig[assignment.status] || statusConfig['assigned']

  return (
    <View style={styles.vehicleCard}>
      <View style={styles.vehicleHeader}>
        <View style={styles.vehicleInfo}>
          <Text style={styles.vehicleName}>{vehicle.make} {vehicle.model}</Text>
          <Text style={styles.vehiclePlate}>{vehicle.plate_number}</Text>
        </View>
        <View style={[styles.vehicleStatusBadge, { backgroundColor: config.bg }]}>
          <Text style={[styles.vehicleStatusText, { color: config.color }]}>{config.label}</Text>
        </View>
      </View>
      <View style={styles.vehicleDetails}>
        <Text style={styles.vehicleDetailText}>
          <Ionicons name="people" size={14} color={theme.colors.textSecondary} /> Capacity: {vehicle.capacity} seats
        </Text>
        <Text style={styles.vehicleDetailText}>
          <Ionicons name="person" size={14} color={theme.colors.textSecondary} /> Driver: {vehicle.driver_name || 'Not Assigned'}
        </Text>
      </View>
      {canUpdateStatus && (
        <TouchableOpacity style={styles.updateStatusButton} onPress={onUpdateStatus}>
          <Ionicons name="refresh" size={16} color="#3B82F6" />
          <Text style={styles.updateStatusButtonText}>Update Status</Text>
        </TouchableOpacity>
      )}
    </View>
  )
}

const DataLogItem = ({ log }: { log: CoordinatorDataLog }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.dataLogItem}>
    <View style={styles.dataLogHeader}>
      <Text style={styles.dataLogCount}>{log.confirmed_live_count} confirmed</Text>
      <Text style={styles.dataLogTime}>
        {new Date(log.submitted_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
      </Text>
    </View>
    <Text style={styles.dataLogStatus}>Status: {log.route_status}</Text>
    {log.notes && <Text style={styles.dataLogNotes}>{log.notes}</Text>}
  </View>
  );
}

const CoordinatorCard = ({ coordinator }: { coordinator: { firstname: string; lastname: string } | null }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.coordinatorCard}>
    <View style={styles.coordinatorIcon}>
      <Ionicons name="person" size={24} color={theme.colors.textSecondary} />
    </View>
    <View style={styles.coordinatorInfo}>
      <Text style={styles.coordinatorLabel}>Route Coordinator</Text>
      <Text style={styles.coordinatorName}>
        {coordinator ? `${coordinator.firstname} ${coordinator.lastname}` : 'Not Assigned'}
      </Text>
    </View>
  </View>
  );
}

const Section = ({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.section}>
    <Text style={styles.sectionTitle}>{title}</Text>
    {children}
  </View>
  );
}

interface VehicleStatusUpdateModalProps {
  visible: boolean
  assignment: VehicleAssignment | null
  onClose: () => void
  onUpdate: (status: VehicleStatus, notes: string) => void
  isLoading: boolean
}

const VehicleStatusUpdateModal = ({
  visible,
  assignment,
  onClose,
  onUpdate,
  isLoading,
}: VehicleStatusUpdateModalProps) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [selectedStatus, setSelectedStatus] = React.useState<VehicleStatus | null>(null)
  const [notes, setNotes] = React.useState('')

  React.useEffect(() => {
    if (visible) {
      setSelectedStatus(null)
      setNotes('')
    }
  }, [visible])

  const currentStatus = assignment?.status || 'assigned'

  const getAvailableStatuses = (current: VehicleStatus): VehicleStatus[] => {
    const pickupFlow: VehicleStatus[] = ['assigned', 'dispatched', 'arrived_pickup', 'loading', 'departed_pickup', 'arrived_venue']
    const returnFlow: VehicleStatus[] = ['assigned', 'return_loading', 'return_departed', 'return_completed']

    if (pickupFlow.includes(current)) {
      const currentIndex = pickupFlow.indexOf(current)
      return pickupFlow.slice(currentIndex + 1)
    }

    if (returnFlow.includes(current)) {
      const currentIndex = returnFlow.indexOf(current)
      return returnFlow.slice(currentIndex + 1)
    }

    return []
  }

  const availableStatuses = getAvailableStatuses(currentStatus as VehicleStatus)

  const statusConfig: { [key in VehicleStatus]: { label: string; color: string } } = {
    'assigned': { label: 'Assigned', color: theme.colors.textSecondary },
    'dispatched': { label: 'Dispatched', color: '#3B82F6' },
    'arrived_pickup': { label: 'Arrived at Pickup', color: '#10B981' },
    'loading': { label: 'Loading Passengers', color: '#F59E0B' },
    'departed_pickup': { label: 'Departed Pickup', color: '#3B82F6' },
    'arrived_venue': { label: 'Arrived at Venue', color: '#10B981' },
    'return_loading': { label: 'Return Loading', color: '#F59E0B' },
    'return_departed': { label: 'Return Departed', color: '#3B82F6' },
    'return_completed': { label: 'Return Completed', color: '#10B981' },
  }

  const vehicleInfo = assignment?.vehicle

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Update Vehicle Status</Text>
            <TouchableOpacity onPress={onClose} style={styles.modalCloseButton}>
              <Ionicons name="close" size={24} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {vehicleInfo && (
            <View style={styles.modalVehicleInfo}>
              <Text style={styles.modalVehicleName}>
                {vehicleInfo.make} {vehicleInfo.model}
              </Text>
              <Text style={styles.modalVehiclePlate}>{vehicleInfo.plate_number}</Text>
              <View style={styles.currentStatusContainer}>
                <Text style={styles.currentStatusLabel}>Current Status:</Text>
                <View style={[styles.currentStatusBadge, { backgroundColor: statusConfig[currentStatus as VehicleStatus]?.color + '20' || '#F3F4F6' }]}>
                  <Text style={[styles.currentStatusText, { color: statusConfig[currentStatus as VehicleStatus]?.color || theme.colors.textSecondary }]}>
                    {statusConfig[currentStatus as VehicleStatus]?.label || currentStatus}
                  </Text>
                </View>
              </View>
            </View>
          )}

          <Text style={styles.statusSectionTitle}>Select New Status</Text>

          {availableStatuses.length === 0 ? (
            <View style={styles.noOptionsContainer}>
              <Ionicons name="checkmark-circle" size={48} color="#10B981" />
              <Text style={styles.noOptionsText}>Vehicle has completed all stages</Text>
            </View>
          ) : (
            <View style={styles.statusOptions}>
              {availableStatuses.map((status) => (
                <TouchableOpacity
                  key={status}
                  style={[
                    styles.statusOption,
                    selectedStatus === status && styles.statusOptionSelected,
                  ]}
                  onPress={() => setSelectedStatus(status)}
                >
                  <View style={styles.statusOptionContent}>
                    <View
                      style={[
                        styles.statusOptionDot,
                        { backgroundColor: statusConfig[status].color },
                      ]}
                    />
                    <Text style={styles.statusOptionText}>{statusConfig[status].label}</Text>
                  </View>
                  {selectedStatus === status && (
                    <Ionicons name="checkmark" size={20} color="#3B82F6" />
                  )}
                </TouchableOpacity>
              ))}
            </View>
          )}

          <Text style={styles.notesLabel}>Notes (Optional)</Text>
          <TextInput
            style={styles.notesInput}
            multiline
            numberOfLines={3}
            placeholder="Add any notes about this status update..."
            placeholderTextColor="#9CA3AF"
            value={notes}
            onChangeText={setNotes}
          />

          <View style={styles.modalActions}>
            <TouchableOpacity style={styles.cancelButton} onPress={onClose}>
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.updateButton,
                (!selectedStatus || isLoading) && styles.updateButtonDisabled,
              ]}
              onPress={() => selectedStatus && onUpdate(selectedStatus, notes)}
              disabled={!selectedStatus || isLoading}
            >
              {isLoading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="checkmark" size={18} color="#FFFFFF" />
                  <Text style={styles.updateButtonText}>Update Status</Text>
                </>
              )}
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
    <Text style={styles.loadingText}>Loading route details...</Text>
  </View>
  );
}

const ErrorState = ({ onRetry }: { onRetry: () => void }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.errorContainer}>
    <Ionicons name="alert-circle" size={48} color="#DC2626" />
    <Text style={styles.errorText}>Failed to load route details</Text>
    <TouchableOpacity style={styles.retryButton} onPress={onRetry}>
      <Text style={styles.retryButtonText}>Retry</Text>
    </TouchableOpacity>
  </View>
  );
}

// --- Helper Functions ---

const formatStatus = (status: string): string => {
  const statusMap: { [key: string]: string } = {
    'active': 'In Progress',
    'pickup_done': 'Pickup Complete',
    'loading': 'Loading Passengers',
    'return': 'Return Trip',
    'completed': 'Completed',
    'planned': 'Planned',
  }
  return statusMap[status] || status
}

const getETA = (estimatedArrival?: string): string => {
  if (!estimatedArrival) return 'N/A'
  const date = new Date(estimatedArrival)
  if (isNaN(date.getTime())) return estimatedArrival
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

// --- Main Screen Component ---
const RouteDetailScreen = () => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useSelector((state: RootState) => state.auth)
  const { routeId } = useLocalSearchParams<{ routeId: string }>()
  const [refreshing, setRefreshing] = React.useState(false)
  const [isModalVisible, setIsModalVisible] = React.useState(false)
  const [selectedAssignment, setSelectedAssignment] = React.useState<VehicleAssignment | null>(null)

  const [updateVehicleStatus, { isLoading: isUpdatingStatus }] = useUpdateVehicleAssignmentStatusMutation()

  // Check if user can update vehicle status (dispatcher or lead only)
  const canUpdateVehicleStatus = React.useMemo(() => {
    if (!user?.role) return false
    return ['transport_dispatcher', 'transport_lead', 'admin', 'gideon'].includes(user.role)
  }, [user?.role])

  const parsedRouteId = routeId ? parseInt(routeId, 10) : 0

  const {
    data: routeData,
    isLoading: isLoadingRoute,
    isError: isRouteError,
    refetch: refetchRoute,
  } = useGetTransportRouteByIdQuery(parsedRouteId, {
    skip: !parsedRouteId,
  })

  const {
    data: assignments = [],
    isLoading: isLoadingAssignments,
    refetch: refetchAssignments,
  } = useGetVehicleAssignmentsByRouteQuery(
    { routeId: parsedRouteId },
    { skip: !parsedRouteId }
  )

  const onRefresh = React.useCallback(async () => {
    setRefreshing(true)
    await Promise.all([refetchRoute(), refetchAssignments()])
    setRefreshing(false)
  }, [refetchRoute, refetchAssignments])

  const handleUpdateReport = () => {
    router.push({
      pathname: '/(app)/transportUpdateReport',
      params: { routeId: parsedRouteId.toString() },
    })
  }

  const handleOpenStatusModal = (assignment: VehicleAssignment) => {
    setSelectedAssignment(assignment)
    setIsModalVisible(true)
  }

  const handleUpdateVehicleStatus = async (status: VehicleStatus, notes: string) => {
    if (!selectedAssignment) return

    try {
      await updateVehicleStatus({
        assignmentId: selectedAssignment.id,
        payload: {
          status,
          notes: notes || undefined,
        },
      }).unwrap()

      setIsModalVisible(false)
      setSelectedAssignment(null)
    } catch (error) {
      console.error('Failed to update vehicle status:', error)
      // Could add toast/alert here
    }
  }

  const isLoading = isLoadingRoute || isLoadingAssignments
  const isError = isRouteError

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Header routeName="Loading..." routeCode="" />
        <LoadingState />
      </SafeAreaView>
    )
  }

  if (isError || !routeData) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Header routeName="Error" routeCode="" />
        <ErrorState onRetry={() => { refetchRoute(); refetchAssignments(); }} />
      </SafeAreaView>
    )
  }

  const route = routeData.route
  const coordinator = routeData.coordinator
  const dataLogs = routeData.data_log_entries || []
  const totalCapacity = assignments.reduce((sum, a) => sum + (a.vehicle?.capacity || 0), 0)
  const confirmedCount = routeData.latest_confirmed_count || 0

  return (
    <SafeAreaView style={styles.safeArea}>
      <Header 
        routeName={route.name} 
        routeCode={`KSF-${String(route.id).padStart(4, '0')}`} 
      />
      <ScrollView 
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <StatusCard
          status={formatStatus(route.status)}
          eta={getETA(route.estimated_arrival)}
          passengers={confirmedCount}
          capacity={totalCapacity || route.expected_attendance}
          expectedAttendance={route.expected_attendance}
        />

        <Section title="Coordinator">
          <CoordinatorCard coordinator={coordinator} />
        </Section>

        <Section title="Assigned Vehicles">
          {assignments.length > 0 ? (
            assignments.map((assignment) => (
              <VehicleCard
                key={assignment.id}
                vehicle={assignment.vehicle}
                assignment={assignment}
                onUpdateStatus={() => handleOpenStatusModal(assignment)}
                canUpdateStatus={canUpdateVehicleStatus}
              />
            ))
          ) : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>No vehicles assigned</Text>
            </View>
          )}
        </Section>

        <Section title="Data Log History">
          {dataLogs.length > 0 ? (
            dataLogs.slice(0, 5).map((log) => (
              <DataLogItem key={log.id} log={log} />
            ))
          ) : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>No data submissions yet</Text>
            </View>
          )}
        </Section>

        <View style={styles.actionButtons}>
          <TouchableOpacity
            style={styles.updateButton}
            onPress={handleUpdateReport}
          >
            <Ionicons name="create-outline" size={20} color="#FFFFFF" />
            <Text style={styles.updateButtonText}>Send Update</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.trackButton}>
            <Ionicons name="navigate-outline" size={20} color="#3B82F6" />
            <Text style={styles.trackButtonText}>Track on Map</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <VehicleStatusUpdateModal
        visible={isModalVisible}
        assignment={selectedAssignment}
        onClose={() => {
          setIsModalVisible(false)
          setSelectedAssignment(null)
        }}
        onUpdate={handleUpdateVehicleStatus}
        isLoading={isUpdatingStatus}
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
    paddingBottom: 40,
  },
  header: {
    backgroundColor: theme.colors.background,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backButton: {
    padding: 4,
  },
  headerContent: {
    flex: 1,
    marginLeft: 12,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  headerSubtitle: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  moreButton: {
    padding: 4,
  },
  statusCard: {
    backgroundColor: theme.colors.card,
    margin: 16,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  statusItem: {},
  statusLabel: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginBottom: 4,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  statusText: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.text,
  },
  statusValue: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.text,
  },
  capacityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  capacityLabel: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  capacityBar: {
    flex: 1,
    height: 8,
    backgroundColor: '#E5E7EB',
    borderRadius: 4,
    overflow: 'hidden',
  },
  capacityFill: {
    height: '100%',
    backgroundColor: '#10B981',
    borderRadius: 4,
  },
  capacityText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
  },
  attendanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  attendanceLabel: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  attendanceValue: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.text,
  },
  section: {
    marginHorizontal: 16,
    marginTop: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 12,
  },
  vehicleCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  vehicleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  vehicleInfo: {},
  vehicleName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  vehiclePlate: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  vehicleStatusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  vehicleStatusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  vehicleDetails: {
    gap: 4,
  },
  vehicleDetailText: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  coordinatorCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  coordinatorIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.colors.card,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  coordinatorInfo: {},
  coordinatorLabel: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginBottom: 2,
  },
  coordinatorName: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.text,
  },
  dataLogItem: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  dataLogHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  dataLogCount: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
  },
  dataLogTime: {
    fontSize: 12,
    color: theme.colors.textSecondary,
  },
  dataLogStatus: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginBottom: 4,
  },
  dataLogNotes: {
    fontSize: 13,
    color: theme.colors.text,
    fontStyle: 'italic',
  },
  actionButtons: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 24,
    gap: 12,
  },
  updateButton: {
    flex: 1,
    backgroundColor: '#8B5CF6',
    paddingVertical: 14,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  updateButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  trackButton: {
    flex: 1,
    backgroundColor: theme.colors.card,
    paddingVertical: 14,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#3B82F6',
  },
  trackButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#3B82F6',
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
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  emptyText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
  updateStatusButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#3B82F6',
    backgroundColor: theme.colors.card,
  },
  updateStatusButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#3B82F6',
  },
  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: theme.colors.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  modalCloseButton: {
    padding: 4,
  },
  modalVehicleInfo: {
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
  },
  modalVehicleName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  modalVehiclePlate: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: 4,
  },
  currentStatusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    gap: 8,
  },
  currentStatusLabel: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
  currentStatusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  currentStatusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  statusSectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 12,
  },
  noOptionsContainer: {
    alignItems: 'center',
    paddingVertical: 32,
  },
  noOptionsText: {
    fontSize: 16,
    color: theme.colors.textSecondary,
    marginTop: 12,
  },
  statusOptions: {
    gap: 8,
    marginBottom: 20,
  },
  statusOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.card,
  },
  statusOptionSelected: {
    borderColor: '#3B82F6',
    backgroundColor: `${theme.colors.info}18`,
  },
  statusOptionContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  statusOptionDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  statusOptionText: {
    fontSize: 16,
    fontWeight: '500',
    color: theme.colors.text,
  },
  notesLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 8,
  },
  notesInput: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 12,
    padding: 12,
    fontSize: 14,
    color: theme.colors.text,
    backgroundColor: '#F9FAFB',
    minHeight: 80,
    textAlignVertical: 'top',
    marginBottom: 20,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.card,
    alignItems: 'center',
  },
  updateButtonDisabled: {
    backgroundColor: '#93C5FD',
    opacity: 0.6,
  },
  cancelButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
})

export default RouteDetailScreen
