import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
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

  const { user } = useSelector((state: RootState) => state.auth);
  const { data: broadcasts } = useGetBroadcastsQuery();
  const [createOperation, { isLoading: isCreating }] = useCreateOperationMutation();

  const handleAddOperation = async () => {
    if (!name || !venue || !eventDate) return Alert.alert('Error', 'Please fill all fields.');

    try {
      // Zones are not part of the APK 1 operation workflow — operational_zone_id
      // is intentionally omitted (the backend now accepts an operation with no
      // zone; Zone support itself is unchanged and can be reintroduced later).
      await createOperation({
        name,
        venue,
        event_date: eventDate.toISOString().split('T')[0],
      }).unwrap();
      Alert.alert('Success', 'Operation activated.');
      router.back();
    } catch (error) {
      Alert.alert('Error', (error as any)?.data?.message || (error as Error).message || 'Could not create operation');
    }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Creator" subtitle="New Strategic Operation" icon="flag" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <DashboardSection title="Operation Details" containerStyle={{ marginTop: 8 }}>
        <Text style={styles.label}>Operation Title</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="e.g. VIP Security Summit" placeholderTextColor={theme.colors.textSecondary} />

        <Text style={styles.label}>Primary Venue</Text>
        <TextInput style={styles.input} value={venue} onChangeText={setVenue} placeholder="e.g. Convention Center" placeholderTextColor={theme.colors.textSecondary} />

        <Text style={styles.label}>Deployment Date</Text>
        <TouchableOpacity style={styles.input} onPress={() => setShowDatePicker(true)}>
            <Text style={{ color: eventDate ? theme.colors.text : theme.colors.textSecondary }}>{eventDate ? eventDate.toDateString() : 'Select Force Date'}</Text>
            <Ionicons name="calendar" size={18} color={theme.colors.textSecondary} style={styles.inputIcon} />
        </TouchableOpacity>
      </DashboardSection>

      <View style={{ padding: 20 }}>
          <TouchableOpacity style={[styles.submitBtn, isCreating && { opacity: 0.6 }]} onPress={handleAddOperation} disabled={isCreating}>
              {isCreating ? <ActivityIndicator color="#FFFFFF" /> : <><Ionicons name="flash" size={20} color="#FFFFFF" /><Text style={styles.submitBtnText}>ACTIVATE OPERATION</Text></>}
          </TouchableOpacity>
      </View>

      {showDatePicker && (
        <DateTimePicker value={eventDate ?? new Date()} mode="date" display="default" onChange={(e, d) => { setShowDatePicker(false); if (d) setEventDate(d); }} />
      )}
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  label: { fontSize: 13, fontWeight: '800', color: theme.colors.text, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: theme.colors.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 20, fontSize: 15 },
  inputIcon: { marginLeft: 10 },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.colors.primary, padding: 18, borderRadius: 16 },
  submitBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 16, letterSpacing: 1 },
});

export default AddOperationScreen;
