import React, { useState, useEffect , useMemo} from 'react';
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
import { useCreateShiftMutation } from '../../../state/features/apiSlice';
import { apiGetAllUsers } from '../../../api';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useTheme } from '../../../theme/ThemeContext';
import type { AppTheme } from '../../../theme/theme';


const Header = ({ user, broadcastCount }: { user: User | null; broadcastCount: number }) => (
  <View style={styles.header}>
    <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
      <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
    </TouchableOpacity>
    <View>
      <Text style={styles.headerTitle}>Create Shift</Text>
      <Text style={styles.headerSubtitle}>Add new shift</Text>
    </View>
    <View style={styles.headerRight}>
      <TouchableOpacity onPress={() => router.push('/(app)/notifications')}>
        <Ionicons name="notifications-outline" size={26} color="#FFFFFF" />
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
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [startTime, setStartTime] = useState<Date | null>(null);
  const [endTime, setEndTime] = useState<Date | null>(null);
  const [showStartDatePicker, setShowStartDatePicker] = useState(false);
  const [showStartTimePicker, setShowStartTimePicker] = useState(false);
  const [showEndDatePicker, setShowEndDatePicker] = useState(false);
  const [showEndTimePicker, setShowEndTimePicker] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [showUserModal, setShowUserModal] = useState(false);
  const [specialDutyTag, setSpecialDutyTag] = useState('');
  const [usersData, setUsersData] = useState<User[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);

  const { user } = useSelector((state: RootState) => state.auth);
  const [createShift, { isLoading }] = useCreateShiftMutation();

  useEffect(() => {
    const fetchUsers = async () => {
      setIsLoadingUsers(true);
      try {
        const users = await apiGetAllUsers();
        // Filter users to only include team members
        const teamMembers = users.filter(user => 
          user.roles && user.roles.includes('team_member')
        );
        setUsersData(teamMembers);
      } catch (error) {
        console.error('Error fetching users:', error);
        Alert.alert('Error', 'Failed to load users');
      } finally {
        setIsLoadingUsers(false);
      }
    };

    fetchUsers();
  }, []);

  // Mock broadcast count
  const broadcastCount = 0;

  const onStartDateChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
    if (event.type === 'set' && selectedDate) {
      const current = startTime || new Date();
      const updated = new Date(current);
      updated.setFullYear(selectedDate.getFullYear());
      updated.setMonth(selectedDate.getMonth());
      updated.setDate(selectedDate.getDate());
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
      updated.setFullYear(selectedDate.getFullYear());
      updated.setMonth(selectedDate.getMonth());
      updated.setDate(selectedDate.getDate());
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

  const handleSelectUser = (user: User) => {
    setSelectedUser(user);
    setShowUserModal(false);
  };

  const handleCreateShift = async () => {
    if (!startTime || !endTime || !selectedUser || !specialDutyTag) {
      Alert.alert('Error', 'Please fill all required fields.');
      return;
    }

    try {
      const payload = {
        start_time: startTime.toISOString(),
        end_time: endTime.toISOString(),
        assigned_personnel_id: parseInt(selectedUser.id),
        special_duty_tag: specialDutyTag,
      };

      await createShift(payload).unwrap();

      Alert.alert('Success', 'Shift created successfully.');
      router.back();
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Could not create shift.';
      Alert.alert('Error', errorMessage);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <Header user={user} broadcastCount={broadcastCount} />
      <ScrollView contentContainerStyle={styles.scrollContainer} style={styles.scrollView}>
        <View style={styles.formContainer}>
          <Text style={styles.label}>Start Time</Text>
          <View style={styles.timeContainer}>
            <TouchableOpacity style={styles.dateInputContainer} onPress={() => setShowStartDatePicker(true)}>
              <TextInput
                style={styles.dateInput}
                placeholder="Date"
                value={startTime ? startTime.toLocaleDateString() : ''}
                editable={false}
                placeholderTextColor="#9CA3AF"
              />
              <Ionicons name="calendar-outline" size={24} color={theme.colors.textSecondary} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.dateInputContainer} onPress={() => setShowStartTimePicker(true)}>
              <TextInput
                style={styles.dateInput}
                placeholder="Time"
                value={startTime ? startTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                editable={false}
                placeholderTextColor="#9CA3AF"
              />
              <Ionicons name="time-outline" size={24} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <Text style={styles.label}>End Time</Text>
          <View style={styles.timeContainer}>
            <TouchableOpacity style={styles.dateInputContainer} onPress={() => setShowEndDatePicker(true)}>
              <TextInput
                style={styles.dateInput}
                placeholder="Date"
                value={endTime ? endTime.toLocaleDateString() : ''}
                editable={false}
                placeholderTextColor="#9CA3AF"
              />
              <Ionicons name="calendar-outline" size={24} color={theme.colors.textSecondary} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.dateInputContainer} onPress={() => setShowEndTimePicker(true)}>
              <TextInput
                style={styles.dateInput}
                placeholder="Time"
                value={endTime ? endTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                editable={false}
                placeholderTextColor="#9CA3AF"
              />
              <Ionicons name="time-outline" size={24} color={theme.colors.textSecondary} />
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

          <Text style={styles.label}>Assigned Team Member</Text>
          <TouchableOpacity style={styles.input} onPress={() => setShowUserModal(true)}>
             <Text style={{ color: selectedUser ? theme.colors.card : '#9CA3AF', fontSize: 16 }}>
               {selectedUser ? selectedUser.name : 'Select Team Member'}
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
                   <Text style={styles.modalTitle}>Select Team Member</Text>
                  <TouchableOpacity onPress={() => setShowUserModal(false)}>
                    <Ionicons name="close" size={24} color={theme.colors.card} />
                  </TouchableOpacity>
                </View>
                {isLoadingUsers ? (
                  <ActivityIndicator size="large" color={theme.colors.primary} style={{ flex: 1 }} />
                ) : usersData && usersData.length > 0 ? (
                  <FlatList
                    data={usersData}
                    keyExtractor={(item) => item.id}
                    renderItem={({ item }) => (
                      <TouchableOpacity
                        style={styles.userItem}
                        onPress={() => handleSelectUser(item)}
                      >
                        <Image source={{ uri: item.avatar }} style={styles.userAvatar} />
                        <View style={styles.userInfo}>
                          <Text style={styles.userName}>{item.name}</Text>
                          <Text style={styles.userRole}>{item.roles.join(', ')}</Text>
                        </View>
                      </TouchableOpacity>
                    )}
                  />
                 ) : (
                   <View style={styles.emptyContainer}>
                     <Text style={styles.emptyText}>No team members available</Text>
                   </View>
                 )}
              </View>
            </View>
          </Modal>

          <Text style={styles.label}>Special Duty Tag</Text>
          <TextInput
            style={styles.input}
            value={specialDutyTag}
            onChangeText={setSpecialDutyTag}
            placeholder="Enter special duty tag (e.g., Sector A)"
          />
        </View>
      </ScrollView>
      <View style={styles.buttonContainer}>
        <TouchableOpacity style={styles.createButton} onPress={handleCreateShift} disabled={isLoading}>
          {isLoading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.createButtonText}>Create Shift</Text>}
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
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#FFFFFF' },
  headerSubtitle: { fontSize: 14, color: theme.colors.textSecondary, marginTop: 2 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  notificationBadge: {
    position: 'absolute',
    right: -5,
    top: -5,
    backgroundColor: '#E74C3C',
    borderRadius: 10,
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: theme.colors.background,
  },
  notificationText: { color: '#FFFFFF', fontSize: 10, fontWeight: 'bold' },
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
  timeContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  buttonContainer: { padding: 20, backgroundColor: theme.colors.background, borderTopWidth: 1, borderColor: theme.colors.border },
  createButton: { backgroundColor: theme.colors.primary, padding: 16, borderRadius: 12, alignItems: 'center' },
  createButtonText: { fontSize: 16, fontWeight: 'bold', color: '#FFFFFF' },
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
  userInfo: { flex: 1 },
  userName: { fontSize: 16, fontWeight: '500', color: theme.colors.text },
  userRole: { fontSize: 14, color: theme.colors.textSecondary },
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
