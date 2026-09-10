import React, { useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  SafeAreaView,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import * as Calendar from 'expo-calendar';
import { RootState } from '../../../src/state/store';
import { router } from 'expo-router';
import { useGetShiftsByUserQuery } from '../../../src/state/features/apiSlice';
import { useAppTheme } from '../../../src/theme/useAppTheme';
import { Shift } from '../../../src/types';

// Shared Components
import { StatusBadge } from '../../../src/features/shared/components/StatusBadge';

const MyScheduleScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);
  
  const { data: shifts = [], isLoading, refetch } = useGetShiftsByUserQuery(parseInt(user?.id || '0'));

  const sortedShifts = useMemo(() => {
    return [...shifts].sort((a, b) => new Date(b.start_time).getTime() - new Date(a.start_time).getTime());
  }, [shifts]);

  const requestCalendarPermissions = async () => {
    const { status } = await Calendar.requestCalendarPermissionsAsync();
    if (status === 'granted') {
      const { status: remindersStatus } = await Calendar.requestRemindersPermissionsAsync();
      return remindersStatus === 'granted';
    }
    return false;
  };

  const getDefaultCalendarSource = async () => {
    const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
    const defaultCalendar = calendars.find((cal) => cal.allowsModifications) || calendars[0];
    return defaultCalendar?.source;
  };

  const findOrCreateCalendar = async () => {
    const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
    const ksfCalendar = calendars.find((cal) => cal.title === 'KSF Schedule');
    
    if (ksfCalendar) return ksfCalendar.id;

    const defaultSource = await getDefaultCalendarSource();
    if (!defaultSource) {
      throw new Error('No default calendar source found');
    }
    const newCalendarID = await Calendar.createCalendarAsync({
      title: 'KSF Schedule',
      color: theme.colors.primary,
      entityType: Calendar.EntityTypes.EVENT,
      sourceId: defaultSource.id,
      source: defaultSource,
      name: 'ksfSchedule',
      ownerAccount: 'personal',
      accessLevel: Calendar.CalendarAccessLevel.OWNER,
    });
    return newCalendarID;
  };

  const handleAddToCalendar = async (shift: Shift) => {
    try {
      const hasPermission = await requestCalendarPermissions();
      if (!hasPermission) {
        Alert.alert('Permission Denied', 'Please enable calendar permissions to use this feature.');
        return;
      }

      const calendarId = await findOrCreateCalendar();
      const startDate = new Date(shift.start_time);
      const endDate = new Date(shift.end_time);

      await Calendar.createEventAsync(calendarId, {
        title: `KSF Shift: ${shift.special_duty_tag || 'General Patrol'}`,
        startDate,
        endDate,
        location: shift.special_duty_tag || 'Sector Unspecified',
        notes: 'Assigned via KSF Project App',
        timeZone: 'UTC',
      });

      Alert.alert('Success', 'Shift added to your calendar!');
    } catch (error) {
      console.error(error);
      Alert.alert('Error', 'Failed to add shift to calendar.');
    }
  };

  const renderShiftItem = ({ item }: { item: Shift }) => {
    const startTime = new Date(item.start_time);
    const endTime = new Date(item.end_time);
    const now = new Date();
    
    let status: 'Upcoming' | 'Active' | 'Completed' = 'Upcoming';
    if (now >= startTime && now <= endTime) status = 'Active';
    else if (now > endTime) status = 'Completed';

    return (
      <View style={styles.shiftCard}>
        <View style={styles.cardHeader}>
          <View>
            <Text style={styles.dateText}>{startTime.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</Text>
            <Text style={styles.tagText}>{item.special_duty_tag || 'General Patrol'}</Text>
          </View>
          <StatusBadge 
            label={status} 
            type={status === 'Active' ? 'success' : status === 'Upcoming' ? 'info' : 'neutral'} 
          />
        </View>
        
        <View style={styles.cardBody}>
          <View style={styles.timeInfo}>
            <Ionicons name="time-outline" size={18} color={theme.colors.primary} />
            <Text style={styles.timeText}>
              {startTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - {endTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </Text>
          </View>
          <View style={styles.locationInfo}>
            <Ionicons name="location-outline" size={18} color={theme.colors.textSecondary} />
            <Text style={styles.locationText}>{item.special_duty_tag || 'Sector Unspecified'}</Text>
          </View>
        </View>

        {status === 'Upcoming' && (
          <TouchableOpacity 
            style={styles.calendarButton} 
            onPress={() => handleAddToCalendar(item)}
          >
            <Ionicons name="calendar-outline" size={16} color={theme.colors.primary} />
            <Text style={styles.calendarButtonText}>Add to Calendar</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My Schedule</Text>
        <View style={{ width: 40 }} />
      </View>

      <FlatList
        data={sortedShifts}
        renderItem={renderShiftItem}
        keyExtractor={(item) => item.id.toString()}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={isLoading} onRefresh={refetch} tintColor={theme.colors.primary} />
        }
        ListEmptyComponent={
          isLoading ? (
            <ActivityIndicator size="large" color={theme.colors.primary} style={{ marginTop: 40 }} />
          ) : (
            <View style={styles.emptyContainer}>
              <Ionicons name="calendar-clear-outline" size={64} color={theme.colors.border} />
              <Text style={styles.emptyText}>No shifts assigned yet.</Text>
            </View>
          )
        }
      />
    </SafeAreaView>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  backButton: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  listContent: {
    padding: 16,
    paddingBottom: 40,
  },
  shiftCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  dateText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: 2,
  },
  tagText: {
    fontSize: 13,
    color: theme.colors.textSecondary,
  },
  cardBody: {
    gap: 8,
    marginBottom: 16,
  },
  timeInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timeText: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.text,
  },
  locationInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  locationText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
  calendarButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    gap: 8,
  },
  calendarButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.primary,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 100,
    gap: 16,
  },
  emptyText: {
    fontSize: 16,
    color: theme.colors.textSecondary,
  },
});

export default MyScheduleScreen;
