import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  Switch,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { router, useLocalSearchParams } from 'expo-router';
import {
  useGetBroadcastsQuery,
  useCreateOperationMutation
} from '../../../state/features/apiSlice';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useAppTheme } from '../../../theme/useAppTheme';
import { dateToEventDateString, dateToTimeOfDayString } from '../../../utils/eventDate';
import { VenuePinPicker, VenuePin } from '../components/VenuePinPicker';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';

const AddOperationScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const params = useLocalSearchParams<{ templateName?: string | string[]; templateVenue?: string | string[] }>();
  const getStrParam = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v) || '';
  const [name, setName] = useState(getStrParam(params.templateName));
  const [venue, setVenue] = useState(getStrParam(params.templateVenue));
  const [eventDate, setEventDate] = useState<Date | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  // C14a: real start/end time, plus an optional end date for a multi-day
  // event. isMultiDay is off by default - most operations are single-day,
  // and turning it on is what reveals the end-date picker below.
  const [startTime, setStartTime] = useState<Date | null>(null);
  const [endTime, setEndTime] = useState<Date | null>(null);
  const [showStartTimePicker, setShowStartTimePicker] = useState(false);
  const [showEndTimePicker, setShowEndTimePicker] = useState(false);
  const [isMultiDay, setIsMultiDay] = useState(false);
  const [endDate, setEndDate] = useState<Date | null>(null);
  const [showEndDatePicker, setShowEndDatePicker] = useState(false);
  // Optional venue pin (exact spot + radius). Left empty, the operation works as before.
  const [venuePin, setVenuePin] = useState<VenuePin | null>(null);

  const { user } = useSelector((state: RootState) => state.auth);
  const { data: broadcasts } = useGetBroadcastsQuery();
  const [createOperation, { isLoading: isCreating }] = useCreateOperationMutation();

  const handleAddOperation = async () => {
    if (!name || !venue || !eventDate || !startTime || !endTime) {
      return Alert.alert('Error', 'Please fill all fields, including start and end time.');
    }
    if (isMultiDay && !endDate) {
      return Alert.alert('Error', 'Please pick an end date, or turn off "Multi-day event".');
    }

    try {
      // Zones are not part of the APK 1 operation workflow — operational_zone_id
      // is intentionally omitted (the backend now accepts an operation with no
      // zone; Zone support itself is unchanged and can be reintroduced later).
      await createOperation({
        name,
        venue,
        // Read the picker's own calendar day/time directly - never round-trip
        // through toISOString()/UTC, which can silently shift the day
        // depending on the time of day and the phone's time zone.
        event_date: dateToEventDateString(eventDate),
        start_time: dateToTimeOfDayString(startTime),
        end_time: dateToTimeOfDayString(endTime),
        end_date: isMultiDay && endDate ? dateToEventDateString(endDate) : undefined,
        ...(venuePin ? { venue_latitude: venuePin.latitude, venue_longitude: venuePin.longitude, venue_radius_m: venuePin.radius } : {}),
      }).unwrap();
      Alert.alert('Success', 'Operation activated.');
      router.back();
    } catch (error) {
      Alert.alert('Error', (error as any)?.data?.message || (error as Error).message || 'Could not create operation');
    }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Add Operation" subtitle="New Strategic Operation" icon="flag" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <DashboardSection title="Operation Details" containerStyle={{ marginTop: 8 }}>
        <Text style={styles.label}>Operation Title</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="e.g. VIP Security Summit" placeholderTextColor={theme.colors.textSecondary} />

        <Text style={styles.label}>Primary Venue</Text>
        <TextInput style={styles.input} value={venue} onChangeText={setVenue} placeholder="e.g. Convention Center" placeholderTextColor={theme.colors.textSecondary} />

        <Text style={styles.label}>Deployment Date</Text>
        <TouchableOpacity
          style={styles.input}
          onPress={() => setShowDatePicker(true)}
          accessibilityLabel={eventDate ? `Deployment date, ${eventDate.toDateString()}` : 'Select deployment date'}
          accessibilityRole="button"
        >
            <Text style={{ color: eventDate ? theme.colors.text : theme.colors.textSecondary }}>{eventDate ? eventDate.toDateString() : 'Select Force Date'}</Text>
            <Ionicons name="calendar" size={18} color={theme.colors.textSecondary} style={styles.inputIcon} />
        </TouchableOpacity>

        <Text style={styles.label}>Start Time</Text>
        <TouchableOpacity
          style={styles.input}
          onPress={() => setShowStartTimePicker(true)}
          accessibilityLabel={startTime ? `Start time, ${dateToTimeOfDayString(startTime)}` : 'Select start time'}
          accessibilityRole="button"
        >
            <Text style={{ color: startTime ? theme.colors.text : theme.colors.textSecondary }}>{startTime ? dateToTimeOfDayString(startTime) : 'Select Start Time'}</Text>
            <Ionicons name="time" size={18} color={theme.colors.textSecondary} style={styles.inputIcon} />
        </TouchableOpacity>

        <Text style={styles.label}>End Time</Text>
        <TouchableOpacity
          style={styles.input}
          onPress={() => setShowEndTimePicker(true)}
          accessibilityLabel={endTime ? `End time, ${dateToTimeOfDayString(endTime)}` : 'Select end time'}
          accessibilityRole="button"
        >
            <Text style={{ color: endTime ? theme.colors.text : theme.colors.textSecondary }}>{endTime ? dateToTimeOfDayString(endTime) : 'Select End Time'}</Text>
            <Ionicons name="time" size={18} color={theme.colors.textSecondary} style={styles.inputIcon} />
        </TouchableOpacity>

        <View style={styles.switchRow}>
          <Text style={styles.label}>Multi-day Event</Text>
          <Switch
            value={isMultiDay}
            onValueChange={(v) => { setIsMultiDay(v); if (!v) setEndDate(null); }}
            trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
          />
        </View>

        {isMultiDay && (
          <>
            <Text style={styles.label}>End Date</Text>
            <TouchableOpacity
              style={styles.input}
              onPress={() => setShowEndDatePicker(true)}
              accessibilityLabel={endDate ? `End date, ${endDate.toDateString()}` : 'Select end date'}
              accessibilityRole="button"
            >
                <Text style={{ color: endDate ? theme.colors.text : theme.colors.textSecondary }}>{endDate ? endDate.toDateString() : 'Select End Date'}</Text>
                <Ionicons name="calendar" size={18} color={theme.colors.textSecondary} style={styles.inputIcon} />
            </TouchableOpacity>
          </>
        )}
      </DashboardSection>

      <DashboardSection title="Venue Location (optional)" containerStyle={{ marginTop: 8 }}>
        <VenuePinPicker value={venuePin} onChange={setVenuePin} />
      </DashboardSection>

      <View style={{ padding: 20 }}>
          <TouchableOpacity
            style={[styles.submitBtn, isCreating && { opacity: 0.6 }]}
            onPress={handleAddOperation}
            disabled={isCreating}
            accessibilityLabel="Activate operation"
            accessibilityRole="button"
          >
              {isCreating ? <ActivityIndicator color={theme.colors.white} /> : <><Ionicons name="flash" size={20} color={theme.colors.white} /><Text style={styles.submitBtnText}>ACTIVATE OPERATION</Text></>}
          </TouchableOpacity>
      </View>

      {showDatePicker && (
        <DateTimePicker value={eventDate ?? new Date()} mode="date" display="default" minimumDate={new Date()} onChange={(e, d) => { setShowDatePicker(false); if (d) setEventDate(d); }} />
      )}
      {showStartTimePicker && (
        <DateTimePicker value={startTime ?? new Date()} mode="time" display="default" onChange={(e, d) => { setShowStartTimePicker(false); if (d) setStartTime(d); }} />
      )}
      {showEndTimePicker && (
        <DateTimePicker value={endTime ?? new Date()} mode="time" display="default" onChange={(e, d) => { setShowEndTimePicker(false); if (d) setEndTime(d); }} />
      )}
      {showEndDatePicker && (
        <DateTimePicker value={endDate ?? eventDate ?? new Date()} mode="date" display="default" minimumDate={eventDate ?? new Date()} onChange={(e, d) => { setShowEndDatePicker(false); if (d) setEndDate(d); }} />
      )}
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  label: { fontSize: 13, fontWeight: '800', color: theme.colors.text, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 },
  input: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: theme.colors.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 20, fontSize: 15 },
  inputIcon: { marginLeft: 10 },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.colors.primary, padding: 18, borderRadius: 16 },
  submitBtnText: { color: theme.colors.white, fontWeight: '900', fontSize: 16, letterSpacing: 1 },
});

export default AddOperationScreen;
