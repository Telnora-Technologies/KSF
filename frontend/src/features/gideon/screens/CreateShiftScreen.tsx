import { useGetActiveUsersQuery } from '../../../state/hooks/useGetActiveUsersQuery';
import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Alert,
  ActivityIndicator,
  Image,
  Modal,
  FlatList,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { User } from '../../../types';
import { useBatchCreateShiftsMutation, useGetShiftsQuery, useGetBroadcastsQuery, useGetMyLeadershipDashboardQuery, useGetGideonOperationsQuery } from '../../../state/features/apiSlice';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import { areRangesOverlapping } from '../../../utils/dateHelpers';


interface HeaderProps {
  user: User | null;
  broadcastCount: number;
  styles: ReturnType<typeof createStyles>;
}

const Header = ({ user, broadcastCount, styles, theme }: HeaderProps & { theme: AppTheme }) => (
  <View style={styles.header}>
    <TouchableOpacity
      style={styles.backButton}
      onPress={() => router.back()}
      accessibilityLabel="Go back"
      accessibilityRole="button"
      hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
    >
      <Ionicons name="arrow-back" size={24} color={theme.colors.white} />
    </TouchableOpacity>
    <View>
      <Text style={styles.headerTitle}>Create Shift</Text>
      <Text style={styles.headerSubtitle}>Add new shifts</Text>
    </View>
    <View style={styles.headerRight}>
      <TouchableOpacity
        onPress={() => router.push('/(app)/notifications')}
        accessibilityLabel={broadcastCount > 0 ? `Notifications, ${broadcastCount} unread` : 'Notifications'}
        accessibilityRole="button"
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
      >
        <Ionicons name="notifications-outline" size={26} color={theme.colors.white} />
        {broadcastCount > 0 && (
          <View style={styles.notificationBadge}>
            <Text style={styles.notificationText}>{broadcastCount}</Text>
          </View>
        )}
      </TouchableOpacity>
      <Image source={{ uri: user?.avatar }} style={styles.headerAvatar} />
    </View>
  </View>
);

const CreateShiftScreen = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [startTime, setStartTime] = useState<Date | null>(null);
  const [endTime, setEndTime] = useState<Date | null>(null);
  const [showStartDatePicker, setShowStartDatePicker] = useState(false);
  const [showStartTimePicker, setShowStartTimePicker] = useState(false);
  const [showEndDatePicker, setShowEndDatePicker] = useState(false);
  const [showEndTimePicker, setShowEndTimePicker] = useState(false);
  const [selectedUsers, setSelectedUsers] = useState<User[]>([]);
  const [showUserModal, setShowUserModal] = useState(false);
  const [specialDutyTag, setSpecialDutyTag] = useState('');
  // C8b: optional - links every shift in this batch to one operation, so a
  // real personnel/check-in count can be computed for it. Only offered when
  // the caller actually commands an operation (Gideon is operation-only);
  // a Team Lead with no operation of their own just doesn't see this field,
  // same as before this fix, rather than guessing which operation applies.
  const [selectedOperationId, setSelectedOperationId] = useState<number | null>(null);

  const { user } = useSelector((state: RootState) => state.auth);
  const [batchCreateShifts, { isLoading }] = useBatchCreateShiftsMutation();
  const { data: gideonOperations = [] } = useGetGideonOperationsQuery();
  const activeGideonOperations = useMemo(
    () => gideonOperations.filter((op) => op.status === 'Active'),
    [gideonOperations]
  );

  // Get all users, then — for a Team Lead — narrow that full list down to
  // just the people they actually lead (same operation + role on the
  // roster). Without this, a Team Lead saw every user in the organization
  // here and only found out who they could actually schedule when the
  // backend rejected anyone outside their team at submit time.
  const isAdmin = user?.roles?.includes('admin');

  const { data: allUsers = [], isLoading: isLoadingAll } = useGetActiveUsersQuery();
  const { data: leadershipGroups = [], isLoading: isLoadingLeadership } = useGetMyLeadershipDashboardQuery(undefined, { skip: isAdmin });
  const { data: allShifts = [] } = useGetShiftsQuery();

  // null means "no team-lead restriction applies" (Admin, or someone who
  // isn't currently a team lead for anything) — falls back to the full user
  // list, same as before.
  const ledUserIds = useMemo(() => {
    if (isAdmin || leadershipGroups.length === 0) return null;
    const ids = new Set<number>();
    leadershipGroups.forEach((g) => g.members.forEach((m) => ids.add(m.user_id)));
    return ids;
  }, [leadershipGroups, isAdmin]);

  const usersData = ledUserIds
    ? allUsers.filter((u) => ledUserIds.has(parseInt(u.id, 10)))
    : allUsers;

  const conflicts = useMemo(() => {
    if (!startTime || !endTime || !allShifts.length) return new Set<number>();
    
    const conflictSet = new Set<number>();

    allShifts.forEach((shift: any) => {
      const sStart = new Date(shift.start_time);
      const sEnd = new Date(shift.end_time);

      if (areRangesOverlapping(startTime, endTime, sStart, sEnd)) {
        conflictSet.add(Number(shift.assigned_personnel_id));
      }
    });
    return conflictSet;
  }, [startTime, endTime, allShifts]);
  const isLoadingUsers = isLoadingAll || isLoadingLeadership;

  const { data: broadcasts } = useGetBroadcastsQuery();
  const broadcastCount = broadcasts?.length || 0;

  const onStartDateChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    if (event.type === 'set' && selectedDate) {
      const current = startTime || new Date();
      const updated = new Date(current);
      // One call: setting year, month and day separately overflowed on the 29th-31st
      // (31 Oct then picking 15 Nov became 15 Dec).
      updated.setFullYear(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate());
      setStartTime(updated);
    }
    setShowStartDatePicker(false);
  };

  const onStartTimeChange = (event: DateTimePickerEvent, selectedTime?: Date) => {
    if (event.type === 'set' && selectedTime) {
      const current = startTime || new Date();
      const updated = new Date(current);
      updated.setHours(selectedTime.getHours());
      updated.setMinutes(selectedTime.getMinutes());
      setStartTime(updated);
    }
    setShowStartTimePicker(false);
  };

  const onEndDateChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    if (event.type === 'set' && selectedDate) {
      const current = endTime || new Date();
      const updated = new Date(current);
      // One call: setting year, month and day separately overflowed on the 29th-31st
      // (31 Oct then picking 15 Nov became 15 Dec).
      updated.setFullYear(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate());
      setEndTime(updated);
    }
    setShowEndDatePicker(false);
  };

  const onEndTimeChange = (event: DateTimePickerEvent, selectedTime?: Date) => {
    if (event.type === 'set' && selectedTime) {
      const current = endTime || new Date();
      const updated = new Date(current);
      updated.setHours(selectedTime.getHours());
      updated.setMinutes(selectedTime.getMinutes());
      setEndTime(updated);
    }
    setShowEndTimePicker(false);
  };

  const toggleSelectUser = (user: User) => {
    if (selectedUsers.some(u => u.id === user.id)) {
      setSelectedUsers(selectedUsers.filter(u => u.id !== user.id));
    } else {
      setSelectedUsers([...selectedUsers, user]);
    }
  };

  const handleCreateShift = async () => {
    if (!startTime || !endTime || selectedUsers.length === 0 || !specialDutyTag) {
      Alert.alert('Error', 'Please fill all required fields.');
      return;
    }

    if (endTime <= startTime) {
      Alert.alert('Error', 'End time must be after start time.');
      return;
    }

    try {
      const payload = {
        start_time: startTime.toISOString(),
        end_time: endTime.toISOString(),
        personnel_ids: selectedUsers.map(u => parseInt(u.id)),
        special_duty_tag: specialDutyTag,
        operation_id: selectedOperationId ?? undefined,
      };

      await batchCreateShifts(payload).unwrap();

      Alert.alert('Success', 'Shifts created successfully.');
      router.back();
    } catch (error: any) {
      const errorMessage = error?.data?.message || error.message || 'Could not create shifts.';
      Alert.alert('Error', errorMessage);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <Header user={user} broadcastCount={broadcastCount} styles={styles} theme={theme} />
      <ScrollView contentContainerStyle={styles.scrollContainer} style={styles.scrollView} keyboardShouldPersistTaps="handled">
        <View style={styles.formContainer}>
          <Text style={styles.label}>Start Time</Text>
          <View style={styles.timeContainer}>
            <TouchableOpacity
              style={styles.dateTimeButton}
              onPress={() => setShowStartDatePicker(true)}
              accessibilityLabel={startTime ? `Start date, ${startTime.toLocaleDateString()}` : 'Select start date'}
              accessibilityRole="button"
            >
              <Ionicons name="calendar-outline" size={20} color={theme.colors.primary} />
              <Text style={[styles.dateTimeText, !startTime && { color: theme.colors.inactive }]}>
                {startTime ? startTime.toLocaleDateString() : 'Select Date'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.dateTimeButton}
              onPress={() => setShowStartTimePicker(true)}
              accessibilityLabel={startTime ? `Start time, ${startTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Select start time'}
              accessibilityRole="button"
            >
              <Ionicons name="time-outline" size={20} color={theme.colors.primary} />
              <Text style={[styles.dateTimeText, !startTime && { color: theme.colors.inactive }]}>
                {startTime ? startTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Select Time'}
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.label}>End Time</Text>
          <View style={styles.timeContainer}>
            <TouchableOpacity
              style={styles.dateTimeButton}
              onPress={() => setShowEndDatePicker(true)}
              accessibilityLabel={endTime ? `End date, ${endTime.toLocaleDateString()}` : 'Select end date'}
              accessibilityRole="button"
            >
              <Ionicons name="calendar-outline" size={20} color={theme.colors.primary} />
              <Text style={[styles.dateTimeText, !endTime && { color: theme.colors.inactive }]}>
                {endTime ? endTime.toLocaleDateString() : 'Select Date'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.dateTimeButton}
              onPress={() => setShowEndTimePicker(true)}
              accessibilityLabel={endTime ? `End time, ${endTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Select end time'}
              accessibilityRole="button"
            >
              <Ionicons name="time-outline" size={20} color={theme.colors.primary} />
              <Text style={[styles.dateTimeText, !endTime && { color: theme.colors.inactive }]}>
                {endTime ? endTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Select Time'}
              </Text>
            </TouchableOpacity>
          </View>

          {showStartDatePicker && (
            <DateTimePicker
              value={startTime || new Date()}
              mode="date"
              display="default"
              onChange={onStartDateChange}
            />
          )}

          {showStartTimePicker && (
            <DateTimePicker
              value={startTime || new Date()}
              mode="time"
              display="default"
              onChange={onStartTimeChange}
            />
          )}

          {showEndDatePicker && (
            <DateTimePicker
              value={endTime || new Date()}
              mode="date"
              display="default"
              onChange={onEndDateChange}
            />
          )}

          {showEndTimePicker && (
            <DateTimePicker
              value={endTime || new Date()}
              mode="time"
              display="default"
              onChange={onEndTimeChange}
            />
          )}

          <Text style={styles.label}>Assigned Team Members ({selectedUsers.length})</Text>
          <TouchableOpacity
            style={styles.input}
            onPress={() => setShowUserModal(true)}
            accessibilityLabel="Select team members"
            accessibilityRole="button"
          >
             <Text style={{ color: selectedUsers.length > 0 ? theme.colors.text : theme.colors.inactive, fontSize: 16 }}>
               {selectedUsers.length > 0 
                 ? selectedUsers.map(u => u.name).join(', ') 
                 : 'Select Team Members'}
             </Text>
          </TouchableOpacity>

          <Modal
            visible={showUserModal}
            transparent={true}
            animationType="fade"
            onRequestClose={() => setShowUserModal(false)}
          >
            <View style={styles.modalOverlay}>
              <View style={styles.modalContent}>
                <View style={styles.modalHeader}>
                   <Text style={styles.modalTitle}>Select Team Members</Text>
                  <TouchableOpacity
                    onPress={() => setShowUserModal(false)}
                    accessibilityLabel="Close"
                    accessibilityRole="button"
                    hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                  >
                    <Ionicons name="close" size={24} color={theme.colors.text} />
                  </TouchableOpacity>
                </View>
                {isLoadingUsers ? (
                  <ActivityIndicator size="large" color={theme.colors.primary} style={{ marginVertical: 40 }} />
                ) : usersData && usersData.length > 0 ? (
                  <FlatList
                    data={usersData}
                    keyExtractor={(item) => item.id}
                    renderItem={({ item }) => {
                      const isSelected = selectedUsers.some(u => u.id === item.id);
                      const hasConflict = conflicts.has(Number(item.id));
                      return (
                        <TouchableOpacity
                          style={[
                            styles.userItem,
                            isSelected && styles.userItemSelected,
                            hasConflict && styles.userItemConflict
                          ]}
                          onPress={() => toggleSelectUser(item)}
                          accessibilityLabel={`${isSelected ? 'Remove' : 'Add'} ${item.name}${hasConflict ? ', schedule overlap' : ''}`}
                          accessibilityRole="button"
                        >
                          <Image source={{ uri: item.avatar }} style={styles.userAvatar} />
                          <View style={styles.userInfo}>
                            <View style={styles.userNameRow}>
                              <Text style={styles.userName}>{item.name}</Text>
                              {hasConflict && (
                                <View style={styles.conflictBadge}>
                                  <Ionicons name="warning" size={12} color={theme.colors.error} />
                                  <Text style={styles.conflictBadgeText}>Overlap</Text>
                                </View>
                              )}
                            </View>
                            <Text style={styles.userRole}>{item.roles?.join(', ')}</Text>
                          </View>
                          {isSelected && (
                            <Ionicons name="checkmark-circle" size={24} color={theme.colors.primary} />
                          )}
                        </TouchableOpacity>
                      );
                    }}
                  />
                 ) : (
                   <View style={styles.emptyContainer}>
                     <Text style={styles.emptyText}>No team members available</Text>
                   </View>
                 )}
                <TouchableOpacity
                  style={styles.modalCloseButton}
                  onPress={() => setShowUserModal(false)}
                  accessibilityLabel="Done selecting team members"
                  accessibilityRole="button"
                >
                  <Text style={styles.modalCloseButtonText}>Done</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Modal>

          <Text style={styles.label}>Special Duty Tag</Text>
          <TextInput
            style={styles.input}
            value={specialDutyTag}
            onChangeText={setSpecialDutyTag}
            placeholder="Enter special duty tag (e.g., Sector A)"
            placeholderTextColor={theme.colors.textSecondary}
          />

          {activeGideonOperations.length > 0 && (
            <>
              <Text style={styles.label}>Operation (optional)</Text>
              {activeGideonOperations.map((op) => {
                const opId = parseInt(op.id, 10);
                const isSelected = selectedOperationId === opId;
                return (
                  <TouchableOpacity
                    key={op.id}
                    style={[styles.dateTimeButton, { marginBottom: 10 }, isSelected && styles.userItemSelected]}
                    onPress={() => setSelectedOperationId(isSelected ? null : opId)}
                    accessibilityLabel={isSelected ? `Unlink operation ${op.title}` : `Link to operation ${op.title}`}
                    accessibilityRole="button"
                  >
                    <Ionicons name="flag-outline" size={18} color={theme.colors.primary} />
                    <Text style={styles.dateTimeText}>{op.title}</Text>
                    {isSelected && <Ionicons name="checkmark-circle" size={20} color={theme.colors.primary} style={{ marginLeft: 'auto' }} />}
                  </TouchableOpacity>
                );
              })}
            </>
          )}
        </View>
      </ScrollView>
      <View style={styles.buttonContainer}>
        <TouchableOpacity
          style={styles.createButton}
          onPress={handleCreateShift}
          disabled={isLoading}
          accessibilityLabel="Create shifts"
          accessibilityRole="button"
        >
          {isLoading ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.createButtonText}>Create Shifts</Text>}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.background },
  scrollView: { backgroundColor: theme.colors.background },
  scrollContainer: { flexGrow: 1 },
  header: {
    backgroundColor: theme.colors.background,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
  },
  backButton: { padding: 8 },
  // Header background follows theme.colors.background (adaptive), so the
  // title must use an adaptive text token too - was fixed white, invisible
  // against the light-mode background.
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: theme.colors.text },
  headerSubtitle: { fontSize: 14, color: theme.colors.textSecondary, marginTop: 2 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  notificationBadge: {
    position: 'absolute',
    right: -5,
    top: -5,
    backgroundColor: theme.colors.error,
    borderRadius: 10,
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: theme.colors.background,
  },
  notificationText: { color: theme.colors.white, fontSize: 10, fontWeight: 'bold' },
  headerAvatar: { width: 40, height: 40, borderRadius: 20 },
  formContainer: { padding: 20, flex: 1 },
  label: { fontSize: 14, fontWeight: '500', color: theme.colors.text, marginBottom: 8 },
  input: {
    backgroundColor: theme.colors.card,
    borderRadius: 8,
    padding: 14,
    fontSize: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
    color: theme.colors.text,
  },
  dateInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 14,
    marginBottom: 20,
  },
  dateInput: {
    flex: 1,
    paddingVertical: 14,
    fontSize: 16,
    color: theme.colors.text,
  },
  dateTimeButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 12,
    paddingVertical: 14,
    marginBottom: 20,
    gap: 10,
  },
  dateTimeText: {
    fontSize: 14,
    color: theme.colors.text,
    fontWeight: '500',
  },
  timeContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  buttonContainer: { padding: 20, backgroundColor: theme.colors.background, borderTopWidth: 1, borderColor: theme.colors.border },
  createButton: { backgroundColor: theme.colors.primary, padding: 16, borderRadius: 12, alignItems: 'center' },
  createButtonText: { fontSize: 16, fontWeight: 'bold', color: theme.colors.white },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: theme.colors.card,
    borderRadius: 16,
    maxHeight: '80%',
    width: '90%',
    maxWidth: 400,
    paddingBottom: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: theme.colors.text,
  },
  userItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  userAvatar: { width: 40, height: 40, borderRadius: 20, marginRight: 12 },
  userItemSelected: {
    backgroundColor: theme.colors.primary + '10',
    borderColor: theme.colors.primary,
  },
  modalCloseButton: {
    backgroundColor: theme.colors.primary,
    marginHorizontal: 20,
    marginVertical: 10,
    padding: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  modalCloseButtonText: {
    color: theme.colors.white,
    fontSize: 16,
    fontWeight: 'bold',
  },
  userInfo: { flex: 1 },
  userNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  userName: { fontSize: 16, fontWeight: '500', color: theme.colors.text },
  userRole: { fontSize: 14, color: theme.colors.textSecondary },
  userItemConflict: { backgroundColor: theme.colors.error + '05' },
  conflictBadge: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: 2, 
    backgroundColor: theme.colors.error + '15',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4
  },
  conflictBadgeText: { 
    fontSize: 10, 
    fontWeight: 'bold', 
    color: theme.colors.error 
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyText: {
    fontSize: 16,
    color: theme.colors.textSecondary,
  },
});

export default CreateShiftScreen;
