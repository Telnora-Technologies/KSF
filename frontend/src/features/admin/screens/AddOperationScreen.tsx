import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  Modal,
  FlatList
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { router } from 'expo-router';
import { 
  useGetBroadcastsQuery,
  useGetZonesQuery,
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
  const [name, setName] = useState('');
  const [venue, setVenue] = useState('');
  const [eventDate, setEventDate] = useState<Date | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [operationalZoneId, setOperationalZoneId] = useState<number | null>(null);
  const [selectedZoneName, setSelectedZoneName] = useState('');
  const [showZoneModal, setShowZoneModal] = useState(false);

  const { user } = useSelector((state: RootState) => state.auth);
  const { data: broadcasts } = useGetBroadcastsQuery();
  const { data: zones, isLoading: zonesLoading } = useGetZonesQuery();
  const [createOperation, { isLoading: isCreating }] = useCreateOperationMutation();

  const handleAddOperation = async () => {
    if (!name || !venue || !eventDate || !operationalZoneId) return Alert.alert('Error', 'Please fill all fields.');
    
    try {
      await createOperation({ 
        name, 
        venue, 
        event_date: eventDate.toISOString().split('T')[0], 
        operational_zone_id: operationalZoneId 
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

        <Text style={styles.label}>Assigned Zone</Text>
        <TouchableOpacity style={styles.input} onPress={() => setShowZoneModal(true)}>
            <Text style={{ color: selectedZoneName ? theme.colors.text : theme.colors.textSecondary }}>{selectedZoneName || 'Select Operational Area'}</Text>
        </TouchableOpacity>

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

      <Modal visible={showZoneModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
                <Text style={styles.modalTitle}>Sector Selection</Text>
                {zonesLoading ? <ActivityIndicator color={theme.colors.primary} /> :
                    <FlatList
                        data={zones}
                        keyExtractor={z => z.id.toString()}
                        renderItem={({ item }) => (
                            <TouchableOpacity style={styles.zoneItem} onPress={() => { setOperationalZoneId(item.id); setSelectedZoneName(item.name); setShowZoneModal(false); }}>
                                <Text style={styles.zoneName}>{item.name}</Text>
                                <Text style={styles.zoneArea}>{item.zone}</Text>
                            </TouchableOpacity>
                        )}
                    />
                }
                <TouchableOpacity style={styles.createZoneBtn} onPress={() => { setShowZoneModal(false); router.push('/(app)/manageZones'); }}>
                  <Ionicons name="add-circle" size={18} color={theme.colors.primary} />
                  <Text style={styles.createZoneBtnText}>Create New Zone</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.closeBtn} onPress={() => setShowZoneModal(false)}><Text style={styles.closeBtnText}>CANCEL</Text></TouchableOpacity>
            </View>
        </View>
      </Modal>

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
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: theme.colors.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, height: '70%', padding: 24 },
  modalTitle: { fontSize: 18, fontWeight: '800', marginBottom: 20, color: theme.colors.text },
  zoneItem: { paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  zoneName: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  zoneArea: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 4 },
  createZoneBtn: { marginTop: 16, padding: 14, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.primary, backgroundColor: theme.isDark ? 'rgba(59,130,246,0.1)' : '#EEF2FF' },
  createZoneBtnText: { fontWeight: '800', color: theme.colors.primary, letterSpacing: 0.3 },
  closeBtn: { marginTop: 20, padding: 16, alignItems: 'center', backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6', borderRadius: 12 },
  closeBtnText: { fontWeight: '700', color: theme.colors.textSecondary },
});



export default AddOperationScreen;
