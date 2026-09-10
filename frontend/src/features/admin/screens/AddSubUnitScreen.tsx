import React, { useState , useMemo} from 'react';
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
import { router } from 'expo-router';
import { useCreateSubUnitMutation, useGetUnitsQuery, useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { Picker } from '@react-native-picker/picker';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';

const AddSubUnitScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState<number | null>(null);
  const { user } = useSelector((state: RootState) => state.auth);

  const [createSubUnit, { isLoading }] = useCreateSubUnitMutation();
  const { data: unitsData, isLoading: isLoadingUnits } = useGetUnitsQuery();
  const { data: broadcasts } = useGetBroadcastsQuery();

  const handleAddSubUnit = async () => {
    if (!name || !description || !selectedUnitId) return Alert.alert('Error', 'Please fill all fields.');
    try {
      await createSubUnit({ name, description, unit_id: selectedUnitId }).unwrap();
      Alert.alert('Success', 'Sub-unit created.');
      router.back();
    } catch (error) { Alert.alert('Error', 'Creation failed'); }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Creator" subtitle="Sub-Unit Component" icon="git-branch" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <DashboardSection title="Hierarchy Definition" containerStyle={{ marginTop: -20 }}>
        <Text style={styles.label}>Parent Strategic Unit</Text>
        <View style={styles.pickerBox}>
            <Picker selectedValue={selectedUnitId} onValueChange={setSelectedUnitId} enabled={!isLoadingUnits} mode="dropdown" dropdownIconColor={theme.colors.text} style={{ color: theme.colors.text, backgroundColor: theme.isDark ? '#2A2D32' : '#FFFFFF' }} itemStyle={{ color: theme.colors.text }}>
                <Picker.Item label="-- Select Parent Unit --" value={null} color={theme.colors.text} />
                {unitsData?.map(u => <Picker.Item key={u.id} label={u.name} value={u.id} color={theme.colors.text} />)}
            </Picker>
        </View>

        <Text style={styles.label}>Sub-Unit Identifier</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="e.g. TACTICAL TEAM A" placeholderTextColor={theme.colors.textSecondary} />
        
        <Text style={styles.label}>Operational Scope</Text>
        <TextInput style={[styles.input, styles.textArea]} value={description} onChangeText={setDescription} placeholder="Define sub-unit responsibilities..." placeholderTextColor={theme.colors.textSecondary} multiline />
      </DashboardSection>

      <View style={{ padding: 20 }}>
          <TouchableOpacity style={[styles.submitBtn, isLoading && { opacity: 0.6 }]} onPress={handleAddSubUnit} disabled={isLoading}>
              {isLoading ? <ActivityIndicator color="#FFFFFF" /> : <><Ionicons name="git-network" size={20} color="#FFFFFF" /><Text style={styles.submitBtnText}>PROVISION SUB-UNIT</Text></>}
          </TouchableOpacity>
      </View>
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  label: { fontSize: 13, fontWeight: '800', color: theme.colors.text, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 24, fontSize: 15, color: theme.colors.text },
  pickerBox: { backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 24, overflow: 'hidden' },
  textArea: { height: 100, textAlignVertical: 'top' },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.colors.primary, padding: 18, borderRadius: 16 },
  submitBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 16, letterSpacing: 1 },
});


export default AddSubUnitScreen;
