import React, { useState, useEffect} from 'react';
import { router } from 'expo-router';
import { 
  View, 
  Text, 
  StyleSheet, 
  ActivityIndicator, 
  Alert,
  TouchableOpacity,
  Modal,
  TextInput,
  Switch,
  ScrollView,
} from 'react-native';
import { VenuePinPicker, VenuePin, DEFAULT_VENUE_RADIUS } from '../components/VenuePinPicker';
import DateTimePicker from '@react-native-community/datetimepicker';
import { dateToEventDateString, dateToTimeOfDayString, timeOfDayStringToDate, eventDateStringToLocalDate } from '../../../utils/eventDate';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { Operation } from '../../../types';
import {
  useGetIncidentsQuery,
  useGetBroadcastsQuery,
  useGetOperationsQuery,
  useUpdateOperationMutation,
  useGetOperationPurgePreviewQuery,
  usePurgeOperationMutation,
  useSearchOperationsQuery,
  useArchiveOperationMutation,
  useCancelOperationMutation,
  useReactivateOperationMutation,
  useEndOperationNowMutation,
  useStartOperationNowMutation,
  useGetOperationReportsQuery,
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { ActionRow } from '../../shared/components/ActionRow';
import { StatCard } from '../../shared/components/StatCard';
import { StatusBadge } from '../../shared/components/StatusBadge';

const OperationsScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  
  const { data: operations = [] } = useGetOperationsQuery();

  const [updateOperation, { isLoading: saving }] = useUpdateOperationMutation();
  const [purgeOperation, { isLoading: purging }] = usePurgeOperationMutation();
  const [purgeOp, setPurgeOp] = useState<Operation | null>(null);
  const [purgeTyped, setPurgeTyped] = useState('');
  const { data: purgePreview, isFetching: loadingPurge, isError: purgeFailed } = useGetOperationPurgePreviewQuery(
    purgeOp ? parseInt(purgeOp.id, 10) : 0,
    { skip: !purgeOp, refetchOnMountOrArgChange: true }
  );
  const [archiveOperation, { isLoading: isArchiving }] = useArchiveOperationMutation();
  const [cancelOperation, { isLoading: isCancelling }] = useCancelOperationMutation();
  const [reactivateOperation, { isLoading: isReactivating }] = useReactivateOperationMutation();
  const [endOperationNow, { isLoading: isEndingNow }] = useEndOperationNowMutation();
  const [startOperationNow, { isLoading: isStartingNow }] = useStartOperationNowMutation();

  // The browsable operations list below is now server-searched and
  // server-paginated (same pattern as the Admin Users list) — it no longer
  // depends on the full useGetOperationsQuery() result, which is kept above
  // only to feed the "Live Ops"/"Total Ops" stat cards.
  const OPS_PAGE_SIZE = 20;
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState('');
  const [opsPage, setOpsPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearchTerm(searchTerm.trim()), 350);
    return () => clearTimeout(t);
  }, [searchTerm]);

  useEffect(() => {
    setOpsPage(1);
  }, [debouncedSearchTerm]);

  const { data: searchResult, isFetching: isFetchingOps, error: opsError } = useSearchOperationsQuery({
    name: debouncedSearchTerm || undefined,
    page: opsPage,
    limit: OPS_PAGE_SIZE,
  });
  const displayedOperations = searchResult?.operations || [];
  const opsTotalCount = searchResult?.total || 0;
  const opsTotalPages = Math.max(1, Math.ceil(opsTotalCount / OPS_PAGE_SIZE));
  // After deleting the last operation on the last page, step back instead of showing an empty page.
  useEffect(() => { if (opsPage > opsTotalPages) setOpsPage(opsTotalPages); }, [opsPage, opsTotalPages]);

  const [selectedOp, setSelectedOp] = useState<Operation | null>(null);
  const [showViewModal, setShowViewModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showReportsModal, setShowReportsModal] = useState(false);
  const { data: operationReports, isLoading: loadingReports } = useGetOperationReportsQuery(
    { operationId: selectedOp ? parseInt(selectedOp.id, 10) : 0 },
    { skip: !showReportsModal || !selectedOp }
  );
  const [editName, setEditName] = useState('');
  const [editVenue, setEditVenue] = useState('');
  const [editDate, setEditDate] = useState<Date>(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  // C14a: real start/end time, plus an optional end date for a multi-day event.
  const [editStartTime, setEditStartTime] = useState<Date | null>(null);
  const [editEndTime, setEditEndTime] = useState<Date | null>(null);
  const [showEditStartTimePicker, setShowEditStartTimePicker] = useState(false);
  const [showEditEndTimePicker, setShowEditEndTimePicker] = useState(false);
  const [editIsMultiDay, setEditIsMultiDay] = useState(false);
  const [editEndDate, setEditEndDate] = useState<Date | null>(null);
  const [showEditEndDatePicker, setShowEditEndDatePicker] = useState(false);
  // Venue pin being edited; hadPin remembers whether the saved operation had one,
  // so removing it sends an explicit "clear" (an edit that omits the pin keeps it).
  const [editPin, setEditPin] = useState<VenuePin | null>(null);
  const [hadPin, setHadPin] = useState(false);
  const { user } = useSelector((state: RootState) => state.auth);
  
  const { data: incidents } = useGetIncidentsQuery();
  const { data: broadcasts } = useGetBroadcastsQuery();

  const activeOperations = operations.filter(op => op.status === 'Active');
  const broadcastCount = broadcasts?.length || 0;

  const openView = (op: Operation) => {
    setSelectedOp(op);
    setShowViewModal(true);
  };

  const openReports = (op: Operation) => {
    setSelectedOp(op);
    setShowReportsModal(true);
  };

  const handleArchive = (op: Operation) => {
    Alert.alert('Archive Operation', `Archive "${op.title}"? It will move out of the active list.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Archive',
        onPress: async () => {
          try {
            await archiveOperation(parseInt(op.id, 10)).unwrap();
            Alert.alert('Archived', 'Operation archived successfully.');
          } catch (error) {
            Alert.alert('Error', (error as any).data?.message || 'Failed to archive operation.');
          }
        },
      },
    ]);
  };

  const handleCancel = (op: Operation) => {
    Alert.alert('Cancel Operation', `Cancel "${op.title}"? This marks it as cancelled and cannot be undone by editing status alone — use Reactivate to bring it back.`, [
      { text: 'Back', style: 'cancel' },
      {
        text: 'Cancel Operation',
        style: 'destructive',
        onPress: async () => {
          try {
            await cancelOperation(parseInt(op.id, 10)).unwrap();
            Alert.alert('Cancelled', 'Operation cancelled successfully.');
          } catch (error) {
            Alert.alert('Error', (error as any).data?.message || 'Failed to cancel operation.');
          }
        },
      },
    ]);
  };

  const handleReactivate = (op: Operation) => {
    Alert.alert('Reactivate Operation', `Reactivate "${op.title}"? It will move back to the active list.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Reactivate',
        onPress: async () => {
          try {
            await reactivateOperation(parseInt(op.id, 10)).unwrap();
            Alert.alert('Reactivated', 'Operation reactivated successfully.');
          } catch (error) {
            Alert.alert('Error', (error as any).data?.message || 'Failed to reactivate operation.');
          }
        },
      },
    ]);
  };

  const handleStartNow = (op: Operation) => {
    Alert.alert('Start Operation Now', `Start "${op.title}" right now, before its start time? Its roster and Gideon are told it has started.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Start Now',
        onPress: async () => {
          try {
            await startOperationNow(parseInt(op.id, 10)).unwrap();
            Alert.alert('Started', 'The operation is now running.');
          } catch (error) {
            Alert.alert('Error', (error as any).data?.message || 'Failed to start the operation.');
          }
        },
      },
    ]);
  };

  const handleEndNow = (op: Operation) => {
    Alert.alert('End Operation Now', `End "${op.title}" right now, instead of waiting for its scheduled end time? This marks it Completed.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'End Now',
        style: 'destructive',
        onPress: async () => {
          try {
            await endOperationNow(parseInt(op.id, 10)).unwrap();
            Alert.alert('Ended', 'Operation ended successfully.');
          } catch (error) {
            Alert.alert('Error', (error as any).data?.message || 'Failed to end operation.');
          }
        },
      },
    ]);
  };

  const openEdit = (op: Operation) => {
    setSelectedOp(op);
    setEditName(op.title || '');
    setEditVenue(op.venue || op.location || '');
    // event_date is a bare "YYYY-MM-DD"; build it at local noon so the picker
    // shows the same calendar day and toISOString() round-trips to that day.
    const m = op.event_date_raw ? /^(\d{4})-(\d{2})-(\d{2})/.exec(op.event_date_raw) : null;
    const dateVal = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : new Date();
    setEditDate(dateVal);
    setEditStartTime(timeOfDayStringToDate(op.start_time));
    setEditEndTime(timeOfDayStringToDate(op.end_time));
    const endDateVal = op.end_date ? eventDateStringToLocalDate(op.end_date) : null;
    setEditIsMultiDay(!!endDateVal);
    setEditEndDate(endDateVal);
    const hasPin = typeof op.venue_latitude === 'number' && typeof op.venue_longitude === 'number';
    setHadPin(hasPin);
    setEditPin(hasPin ? { latitude: op.venue_latitude as number, longitude: op.venue_longitude as number, radius: op.venue_radius_m || DEFAULT_VENUE_RADIUS } : null);
    setShowEditModal(true);
  };

  // Delete opens a dialog that lists exactly what goes with the operation and asks for its name.
  const handleDelete = (op: Operation) => {
    setPurgeTyped('');
    setPurgeOp(op);
  };

  const confirmPurge = async () => {
    if (!purgeOp || !purgePreview || purgeTyped.trim() !== purgePreview.operation_name) return;
    try {
      const res = await purgeOperation({ id: parseInt(purgeOp.id, 10), confirmName: purgeTyped.trim() }).unwrap();
      setPurgeOp(null);
      Alert.alert('Deleted', `The operation and ${res.total} records under it were deleted.`);
    } catch (error) {
      Alert.alert('Not deleted', (error as any).data?.message || 'Failed to delete the operation.');
    }
  };

  const handleUpdate = async () => {
    if (!selectedOp) return;
    if (!editName.trim() || !editVenue.trim() || !editStartTime || !editEndTime) {
      Alert.alert('Missing Info', 'Please fill all fields, including start and end time.');
      return;
    }
    if (editIsMultiDay && !editEndDate) {
      Alert.alert('Missing Info', 'Please pick an end date, or turn off "Multi-day event".');
      return;
    }
    try {
      await updateOperation({
        id: parseInt(selectedOp.id, 10),
        data: {
          // Field names match the Go model's json tags exactly — this used
          // to send {title, date, status_raw: 'pending'|'active'}, none of
          // which the backend recognizes or accepts (its Status enum has no
          // "pending" value at all), so every save failed validation.
          // operational_zone_id is intentionally omitted — Zones aren't part
          // of the APK 1 UI; the backend leaves an operation's existing zone
          // (if any) untouched when this field is absent from the update.
          name: editName.trim(),
          venue: editVenue.trim(),
          event_date: dateToEventDateString(editDate),
          start_time: dateToTimeOfDayString(editStartTime),
          end_time: dateToTimeOfDayString(editEndTime),
          end_date: editIsMultiDay && editEndDate ? dateToEventDateString(editEndDate) : null,
          status: selectedOp.status_raw,
          ...(editPin
            ? { venue_latitude: editPin.latitude, venue_longitude: editPin.longitude, venue_radius_m: editPin.radius }
            : hadPin ? { clear_venue_location: true } : {}),
        }
      }).unwrap();
      setShowEditModal(false);
      Alert.alert('Updated', 'Operation updated successfully.');
    } catch (error) {
      Alert.alert('Error', (error as any).data?.message || 'Failed to update operation.');
    }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader 
        title="Operations Control" 
        subtitle="Force-wide Oversight" 
        icon="layers" 
        showBackButton
        notificationCount={broadcastCount}
        userAvatar={user?.avatar}
      />

      <View style={styles.statsContainer}>
          <StatCard count={activeOperations.length} label="Live Ops" color={theme.colors.success} />
          <StatCard count={operations.length} label="Total Ops" color={theme.colors.info} />
          {/* An alert is an incident still open or in progress on a RUNNING operation (or on none): what is left
              over from an operation that has ended is history, not an alert. Tap it to open the list. */}
          <StatCard
            count={(incidents || []).filter((i: any) => {
              const st = String(i.status || '').toLowerCase();
              if (i.archived || (st !== 'open' && st !== 'in progress')) return false;
              const opId = i.operation_id ?? i.operation?.id;
              return !opId || activeOperations.some((op: any) => op.id === opId);
            }).length}
            label="Active Alerts"
            color={theme.colors.error}
            onPress={() => router.push('/(app)/incidentHistory' as any)}
          />
      </View>

      <DashboardSection title="Core Command">
          <ActionGrid items={[
              { icon: "add", iconColor: theme.colors.error, title: "New Operation", subtitle: "Create & Setup", href: "/(app)/addOperation", tourId: "operations.new_button" },
              { icon: "diamond", iconColor: theme.colors.warning, title: "Assign Gideon", subtitle: "Appoint Leader", href: "/(app)/assignGideon" },
              { icon: "navigate", iconColor: theme.colors.info, title: "Tracking", subtitle: "Live Positions", href: "/(app)/tracking" },
              { icon: "shield", iconColor: theme.colors.success, title: "Security", subtitle: "Force Rules", href: "/(app)/rule_engine" },
          ]} />
      </DashboardSection>

      <DashboardSection title="Active Operations">
          <TextInput
            style={styles.searchInput}
            placeholder="Search operations by name..."
            placeholderTextColor={theme.colors.textSecondary}
            value={searchTerm}
            onChangeText={setSearchTerm}
          />
          {isFetchingOps ? (
              <ActivityIndicator color={theme.colors.primary} />
          ) : opsError ? (
              <Text style={styles.emptyText}>Failed to load operations. Please try again shortly.</Text>
          ) : displayedOperations.length > 0 ? (
              displayedOperations.map(op => (
                  <View key={op.id} style={styles.opCard}>
                      <View style={styles.opInfo}>
                          <Text style={styles.opId}>OP-{op.id}</Text>
                          <Text style={styles.opTitle}>{op.title}</Text>
                          <Text style={styles.opDetails}>{op.personnel} Personnel Assigned</Text>
                          {op.status === 'Scheduled' ? (
                            <Text style={styles.opDetails}>Starts {op.date}{op.start_time ? ` at ${op.start_time}` : ''} (Nigerian time) - it starts by itself</Text>
                          ) : null}
                          <View style={styles.opActions}>
                            <TouchableOpacity
                              style={styles.actionBtn}
                              onPress={() => openView(op)}
                              accessibilityLabel={`View ${op.title}`}
                              accessibilityRole="button"
                              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                            >
                              <Text style={styles.actionText}>View</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.actionBtn}
                              onPress={() => openReports(op)}
                              accessibilityLabel={`Reports for ${op.title}`}
                              accessibilityRole="button"
                              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                            >
                              <Text style={styles.actionText}>Reports</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.actionBtn}
                              onPress={() => openEdit(op)}
                              accessibilityLabel={`Edit ${op.title}`}
                              accessibilityRole="button"
                              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                            >
                              <Text style={styles.actionText}>Edit</Text>
                            </TouchableOpacity>
                            {op.status !== 'Archived' && (
                              <TouchableOpacity
                                style={styles.actionBtn}
                                disabled={isArchiving}
                                onPress={() => handleArchive(op)}
                                accessibilityLabel={`Archive ${op.title}`}
                                accessibilityRole="button"
                                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                              >
                                <Text style={styles.actionText}>Archive</Text>
                              </TouchableOpacity>
                            )}
                            {op.status === 'Scheduled' && (
                              <TouchableOpacity
                                style={styles.actionBtn}
                                disabled={isStartingNow}
                                onPress={() => handleStartNow(op)}
                                accessibilityLabel={`Start ${op.title} now`}
                                accessibilityRole="button"
                                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                              >
                                <Text style={styles.actionText}>Start Now</Text>
                              </TouchableOpacity>
                            )}
                            {(op.status === 'Active' || op.status === 'Scheduled') && (
                              <TouchableOpacity
                                style={styles.actionBtn}
                                disabled={isCancelling}
                                onPress={() => handleCancel(op)}
                                accessibilityLabel={`Cancel ${op.title}`}
                                accessibilityRole="button"
                                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                              >
                                <Text style={styles.actionText}>Cancel</Text>
                              </TouchableOpacity>
                            )}
                            {op.status === 'Active' && (
                              <TouchableOpacity
                                style={styles.actionBtn}
                                disabled={isEndingNow}
                                onPress={() => handleEndNow(op)}
                                accessibilityLabel={`End ${op.title} now`}
                                accessibilityRole="button"
                                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                              >
                                <Text style={styles.actionText}>End Now</Text>
                              </TouchableOpacity>
                            )}
                            {(op.status === 'Archived' || op.status === 'Cancelled') && (
                              <TouchableOpacity
                                style={styles.actionBtn}
                                disabled={isReactivating}
                                onPress={() => handleReactivate(op)}
                                accessibilityLabel={`Reactivate ${op.title}`}
                                accessibilityRole="button"
                                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                              >
                                <Text style={styles.actionText}>Reactivate</Text>
                              </TouchableOpacity>
                            )}
                            <TouchableOpacity
                              style={styles.deleteActionBtn}
                              onPress={() => handleDelete(op)}
                              accessibilityLabel={`Delete ${op.title}`}
                              accessibilityRole="button"
                              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                            >
                              <Text style={styles.deleteActionText}>Delete</Text>
                            </TouchableOpacity>
                          </View>
                      </View>
                      <StatusBadge label={op.status.toUpperCase()} type={op.status === 'Active' ? 'success' : op.status === 'Scheduled' ? 'warning' : 'info'} />
                  </View>
              ))
          ) : (
              <Text style={styles.emptyText}>
                {debouncedSearchTerm ? `No operations match "${debouncedSearchTerm}"` : 'No operations found'}
              </Text>
          )}
          {opsTotalCount > 0 && (
              <View style={styles.pageRow}>
                  <TouchableOpacity
                    style={[styles.pageBtn, opsPage <= 1 && styles.pageBtnDisabled]}
                    onPress={() => setOpsPage(p => Math.max(1, p - 1))}
                    disabled={opsPage <= 1}
                    accessibilityLabel="Previous page"
                    accessibilityRole="button"
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  >
                      <Text style={{ color: theme.colors.text }}>Prev</Text>
                  </TouchableOpacity>
                  <Text style={{ color: theme.colors.textSecondary }}>
                      {isFetchingOps ? 'Loading…' : `Page ${opsPage} of ${opsTotalPages}`}
                  </Text>
                  <TouchableOpacity
                    style={[styles.pageBtn, opsPage >= opsTotalPages && styles.pageBtnDisabled]}
                    onPress={() => setOpsPage(p => Math.min(opsTotalPages, p + 1))}
                    disabled={opsPage >= opsTotalPages}
                    accessibilityLabel="Next page"
                    accessibilityRole="button"
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  >
                      <Text style={{ color: theme.colors.text }}>Next</Text>
                  </TouchableOpacity>
              </View>
          )}
      </DashboardSection>

      <DashboardSection title="Resource Management">
          {/* #8B5CF6 (purple) has no matching theme token — decorative icon color, left as a literal */}
          <ActionRow icon="star" iconColor="#8B5CF6" title="Roles Overview" subtitle="Who holds which role" href="/(app)/specialRoles" />
          <ActionRow tourId="operations.roster_row" icon="people" iconColor={theme.colors.info} title="Roster" subtitle="Pick an operation, view its roster" href="/(app)/rosterPicker" />
      </DashboardSection>

      <DashboardSection title="Operations Center">
          <ActionRow icon="list" iconColor={theme.colors.info} title="Operation Control" subtitle="Unified command list" href="/(app)/operationControl" />
          <ActionRow icon="time" iconColor={theme.colors.warning} title="Operation History" subtitle="Past operations & summaries" href="/(app)/operationHistory" />
          {/* #06B6D4 (cyan) has no matching theme token — decorative icon color, left as a literal */}
          <ActionRow icon="document-text" iconColor="#06B6D4" title="Reports" subtitle="Search & review operation reports" href="/(app)/reports" />
          {/* #8B5CF6 (purple) has no matching theme token — decorative icon color, left as a literal */}
          <ActionRow icon="scan" iconColor="#8B5CF6" title="Verification Logs" subtitle="Blacklist scan history" href="/(app)/verificationLogs" />
      </DashboardSection>

      <DashboardSection title="Safety & Systems">
          <ActionRow icon="megaphone" iconColor={theme.colors.error} title="Emergency Push" subtitle="Instant force-wide alert" href="/(app)/emergencyPush" />
      </DashboardSection>

      <DashboardSection title="Data Export">
          <ActionRow icon="download" iconColor={theme.colors.info} title="Export Operations" subtitle="CSV of operation data" href="/(app)/exportData" />
          <ActionRow icon="download" iconColor={theme.colors.success} title="Export Personnel" subtitle="CSV of user roster" href="/(app)/exportPersonnel" />
          <ActionRow icon="download" iconColor={theme.colors.error} title="Export Incidents" subtitle="CSV of incident reports" href="/(app)/exportIncidents" />
      </DashboardSection>

      <Modal visible={showViewModal} animationType="slide" onRequestClose={() => setShowViewModal(false)}>
        <View style={styles.modalWrap}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Operation Details</Text>
            <TouchableOpacity
              onPress={() => setShowViewModal(false)}
              accessibilityLabel="Close"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Text style={styles.modalClose}>Close</Text>
            </TouchableOpacity>
          </View>
          {selectedOp && (
            <View style={styles.modalBody}>
              <Text style={styles.detailLabel}>Title</Text>
              <Text style={styles.detailValue}>{selectedOp.title}</Text>

              <Text style={styles.detailLabel}>Venue</Text>
              <Text style={styles.detailValue}>{selectedOp.venue || selectedOp.location}</Text>

              <Text style={styles.detailLabel}>Date</Text>
              <Text style={styles.detailValue}>
                {selectedOp.date}{selectedOp.end_date ? ` – ${selectedOp.end_date}` : ''}
              </Text>

              <Text style={styles.detailLabel}>Time</Text>
              <Text style={styles.detailValue}>{selectedOp.time || 'Not set'}</Text>

              <Text style={styles.detailLabel}>Status</Text>
              <Text style={styles.detailValue}>{selectedOp.status}</Text>
            </View>
          )}
        </View>
      </Modal>

      <Modal visible={showEditModal} animationType="slide" onRequestClose={() => setShowEditModal(false)}>
        <View style={styles.modalWrap}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Edit Operation</Text>
            <TouchableOpacity
              onPress={() => setShowEditModal(false)}
              accessibilityLabel="Close"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Text style={styles.modalClose}>Close</Text>
            </TouchableOpacity>
          </View>
          <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
            <Text style={styles.detailLabel}>Title</Text>
            <TextInput style={styles.input} value={editName} onChangeText={setEditName} placeholder="Operation title" placeholderTextColor={theme.colors.textSecondary} />

            <Text style={styles.detailLabel}>Venue</Text>
            <TextInput style={styles.input} value={editVenue} onChangeText={setEditVenue} placeholder="Venue" placeholderTextColor={theme.colors.textSecondary} />

            <Text style={styles.detailLabel}>Date</Text>
            <TouchableOpacity
              style={styles.input}
              onPress={() => setShowDatePicker(true)}
              accessibilityLabel={editDate ? `Date, ${editDate.toDateString()}` : 'Select date'}
              accessibilityRole="button"
            >
              <Text style={{ color: editDate ? theme.colors.text : theme.colors.textSecondary }}>
                {editDate ? editDate.toDateString() : 'Select date'}
              </Text>
            </TouchableOpacity>

            <Text style={styles.detailLabel}>Start Time</Text>
            <TouchableOpacity
              style={styles.input}
              onPress={() => setShowEditStartTimePicker(true)}
              accessibilityLabel={editStartTime ? `Start time, ${dateToTimeOfDayString(editStartTime)}` : 'Select start time'}
              accessibilityRole="button"
            >
              <Text style={{ color: editStartTime ? theme.colors.text : theme.colors.textSecondary }}>
                {editStartTime ? dateToTimeOfDayString(editStartTime) : 'Select start time'}
              </Text>
            </TouchableOpacity>

            <Text style={styles.detailLabel}>End Time</Text>
            <TouchableOpacity
              style={styles.input}
              onPress={() => setShowEditEndTimePicker(true)}
              accessibilityLabel={editEndTime ? `End time, ${dateToTimeOfDayString(editEndTime)}` : 'Select end time'}
              accessibilityRole="button"
            >
              <Text style={{ color: editEndTime ? theme.colors.text : theme.colors.textSecondary }}>
                {editEndTime ? dateToTimeOfDayString(editEndTime) : 'Select end time'}
              </Text>
            </TouchableOpacity>

            <View style={styles.switchRow}>
              <Text style={styles.detailLabel}>Multi-day Event</Text>
              <Switch
                value={editIsMultiDay}
                onValueChange={(v) => { setEditIsMultiDay(v); if (!v) setEditEndDate(null); }}
                trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
              />
            </View>

            {editIsMultiDay && (
              <>
                <Text style={styles.detailLabel}>End Date</Text>
                <TouchableOpacity
                  style={styles.input}
                  onPress={() => setShowEditEndDatePicker(true)}
                  accessibilityLabel={editEndDate ? `End date, ${editEndDate.toDateString()}` : 'Select end date'}
                  accessibilityRole="button"
                >
                  <Text style={{ color: editEndDate ? theme.colors.text : theme.colors.textSecondary }}>
                    {editEndDate ? editEndDate.toDateString() : 'Select end date'}
                  </Text>
                </TouchableOpacity>
              </>
            )}

            <Text style={styles.detailLabel}>Venue Location (optional)</Text>
            <VenuePinPicker value={editPin} onChange={setEditPin} />

            <TouchableOpacity
              style={[styles.saveBtn, saving && { opacity: 0.6 }, { marginBottom: 40 }]}
              onPress={handleUpdate}
              disabled={saving}
              accessibilityLabel="Save changes"
              accessibilityRole="button"
            >
              {saving ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.saveBtnText}>SAVE CHANGES</Text>}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>

      <Modal visible={showReportsModal} animationType="slide" onRequestClose={() => setShowReportsModal(false)}>
        <View style={styles.modalWrap}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Reports — {selectedOp?.title}</Text>
            <TouchableOpacity
              onPress={() => setShowReportsModal(false)}
              accessibilityLabel="Close"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Text style={styles.modalClose}>Close</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.modalBody}>
            {loadingReports ? (
              <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 20 }} />
            ) : operationReports && operationReports.length > 0 ? (
              operationReports.map(report => (
                <View key={report.id} style={styles.reportCard}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={styles.opTitle}>{report.type}</Text>
                    <StatusBadge
                      label={report.severity.toUpperCase()}
                      type={report.severity === 'critical' || report.severity === 'high' ? 'error' : report.severity === 'medium' ? 'warning' : 'neutral'}
                    />
                  </View>
                  <Text style={styles.opDetails}>
                    {report.creator?.firstname} {report.creator?.lastname} · {new Date(report.created_at).toLocaleString()}
                  </Text>
                  <Text style={[styles.detailValue, { marginTop: 6 }]}>{report.description}</Text>
                  <Text style={[styles.opDetails, { marginTop: 6 }]}>Status: {report.status}</Text>
                </View>
              ))
            ) : (
              <Text style={styles.emptyText}>No reports submitted for this operation yet.</Text>
            )}
          </View>
        </View>
      </Modal>

      <Modal visible={!!purgeOp} animationType="slide" onRequestClose={() => setPurgeOp(null)}>
        <View style={styles.modalWrap}>
          <View style={styles.modalHeader}>
            <Text style={[styles.modalTitle, { color: theme.colors.error }]}>Delete permanently</Text>
            <TouchableOpacity onPress={() => setPurgeOp(null)} accessibilityLabel="Close" accessibilityRole="button" hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
              <Text style={styles.modalClose}>Close</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
            {loadingPurge ? (
              <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 20 }} />
            ) : purgeFailed || !purgePreview ? (
              <Text style={styles.emptyText}>I could not load what would be deleted. Close and try again.</Text>
            ) : (
              <>
                <Text style={styles.opTitle}>{purgePreview.operation_name}</Text>
                <Text style={[styles.opDetails, { marginBottom: 12 }]}>
                  This deletes the operation and everything recorded under it. It cannot be undone. To just hide it, use Archive instead.
                </Text>
                {purgePreview.counts.map((c) => (
                  <View key={c.label} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}>
                    <Text style={styles.detailValue}>{c.label}</Text>
                    <Text style={[styles.detailValue, { fontWeight: '800' }]}>{c.count}</Text>
                  </View>
                ))}
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 }}>
                  <Text style={[styles.detailValue, { fontWeight: '800' }]}>Total records</Text>
                  <Text style={[styles.detailValue, { fontWeight: '800' }]}>{purgePreview.total}</Text>
                </View>
                {purgePreview.detached_transport_programs > 0 ? (
                  <Text style={styles.opDetails}>
                    {purgePreview.detached_transport_programs} transport program(s) linked to it are kept; they just stop pointing at this operation.
                  </Text>
                ) : null}
                <Text style={styles.detailLabel}>Type the operation name to confirm</Text>
                <TextInput
                  style={styles.input}
                  value={purgeTyped}
                  onChangeText={setPurgeTyped}
                  placeholder={purgePreview.operation_name}
                  placeholderTextColor={theme.colors.textSecondary}
                  autoCapitalize="none"
                  autoCorrect={false}
                  accessibilityLabel="Type the operation name to confirm"
                />
                <TouchableOpacity
                  style={[styles.saveBtn, { backgroundColor: theme.colors.error }, (purgeTyped.trim() !== purgePreview.operation_name || purging) && { opacity: 0.4 }]}
                  disabled={purgeTyped.trim() !== purgePreview.operation_name || purging}
                  onPress={confirmPurge}
                  accessibilityRole="button"
                  accessibilityLabel="Delete everything"
                >
                  {purging ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.saveBtnText}>DELETE EVERYTHING</Text>}
                </TouchableOpacity>
                <TouchableOpacity style={{ alignItems: 'center', padding: 16 }} onPress={() => setPurgeOp(null)} accessibilityRole="button" accessibilityLabel="Keep it">
                  <Text style={styles.modalClose}>Keep it</Text>
                </TouchableOpacity>
              </>
            )}
          </ScrollView>
        </View>
      </Modal>

      {showDatePicker && (
        <DateTimePicker
          value={editDate ?? new Date()}
          mode="date"
          display="default"
          minimumDate={new Date()}
          onChange={(e, d) => {
            setShowDatePicker(false);
            if (d) setEditDate(d);
          }}
        />
      )}
      {showEditStartTimePicker && (
        <DateTimePicker
          value={editStartTime ?? new Date()}
          mode="time"
          display="default"
          onChange={(e, d) => { setShowEditStartTimePicker(false); if (d) setEditStartTime(d); }}
        />
      )}
      {showEditEndTimePicker && (
        <DateTimePicker
          value={editEndTime ?? new Date()}
          mode="time"
          display="default"
          onChange={(e, d) => { setShowEditEndTimePicker(false); if (d) setEditEndTime(d); }}
        />
      )}
      {showEditEndDatePicker && (
        <DateTimePicker
          value={editEndDate ?? editDate ?? new Date()}
          mode="date"
          display="default"
          minimumDate={editDate ?? new Date()}
          onChange={(e, d) => { setShowEditEndDatePicker(false); if (d) setEditEndDate(d); }}
        />
      )}

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  statsContainer: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 16 },
  searchInput: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: theme.colors.border, color: theme.colors.text, marginBottom: 12 },
  reportCard: { backgroundColor: theme.colors.card, padding: 14, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border },
  opCard: { backgroundColor: theme.colors.card, padding: 16, borderRadius: 12, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border, flexDirection: 'row', alignItems: 'flex-start' },
  opInfo: { flex: 1, marginRight: 12 },
  opId: { fontSize: 11, fontWeight: '800', color: theme.colors.textSecondary, marginBottom: 2 },
  opTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  opDetails: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4 },
  opActions: { flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' },
  actionBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border },
  actionText: { fontSize: 12, fontWeight: '700', color: theme.colors.text },
  deleteActionBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: theme.colors.error },
  deleteActionText: { fontSize: 12, fontWeight: '700', color: theme.colors.white },
  emptyText: { textAlign: 'center', color: theme.colors.textSecondary, padding: 20 },
  pageRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12 },
  pageBtn: { padding: 8 },
  pageBtnDisabled: { opacity: 0.5 },
  modalWrap: { flex: 1, backgroundColor: theme.colors.background },
  modalHeader: { padding: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
  modalClose: { color: theme.colors.primary, fontWeight: '700' },
  modalBody: { paddingHorizontal: 20 },
  detailLabel: { fontSize: 12, fontWeight: '800', color: theme.colors.textSecondary, marginTop: 14, textTransform: 'uppercase', letterSpacing: 0.6 },
  detailValue: { fontSize: 15, color: theme.colors.text, marginTop: 6 },
  input: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: theme.colors.border, marginTop: 8, color: theme.colors.text },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 },
  pickerWrap: { backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, marginTop: 8 },
  saveBtn: { marginTop: 20, backgroundColor: theme.colors.primary, padding: 16, borderRadius: 14, alignItems: 'center' },
  saveBtnText: { color: theme.colors.white, fontWeight: '800', letterSpacing: 0.6 },
});


export default OperationsScreen;
