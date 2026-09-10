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
import { Picker } from '@react-native-picker/picker';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { router, useLocalSearchParams } from 'expo-router';
import { useCreateDepartmentMutation, useGetRegionsQuery, useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';

const AddDepartmentScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const params = useLocalSearchParams<{ regionId?: string | string[] }>();
  const parseNumberParam = (value?: string | string[]) => {
    if (!value) return null;
    const rawValue = Array.isArray(value) ? value[0] : value;
    const parsed = parseInt(rawValue, 10);
    return Number.isNaN(parsed) ? null : parsed;
  };
  const initialRegionId = parseNumberParam(params.regionId);
  const [name, setName] = useState('');
  const [expression, setExpression] = useState('');
  const [regionId, setRegionId] = useState<number | null>(initialRegionId);
  const { user } = useSelector((state: RootState) => state.auth);
  const lockRegion = initialRegionId !== null;

  const [createDepartment, { isLoading }] = useCreateDepartmentMutation();
  const { data: regionsData, isLoading: isLoadingRegions } = useGetRegionsQuery();
  const { data: broadcasts } = useGetBroadcastsQuery();

  const handleAddDepartment = async () => {
    if (!name || !expression || !regionId) return Alert.alert('Error', 'Please fill all fields.');
    try {
      await createDepartment({ name, expression, region_id: regionId }).unwrap();
      Alert.alert('Success', 'Department created.');
      router.back();
    } catch (error) { Alert.alert('Error', 'Creation failed'); }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Creator" subtitle="New Force Department" icon="briefcase" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <DashboardSection title="Department Definition" containerStyle={{ marginTop: -20 }}>
        <Text style={styles.label}>Parent Sector / Region</Text>
        <View style={styles.pickerBox}>
              <Picker
                selectedValue={regionId}
                onValueChange={setRegionId}
                enabled={!isLoadingRegions && !lockRegion}
                mode="dropdown"
                dropdownIconColor={theme.colors.text}
                style={[styles.picker, { backgroundColor: theme.colors.card, color: theme.colors.text, borderRadius: 12 }]}
                itemStyle={[styles.pickerItem, { color: theme.colors.text, backgroundColor: theme.colors.card }]}
              >
                  <Picker.Item label="-- Select Region --" value={null} color={theme.colors.text} style={{ backgroundColor: theme.colors.card, color: theme.colors.text }} />
                  {regionsData?.map(r => (
                    <Picker.Item
                      key={r.id}
                      label={r.name}
                      value={r.id}
                      color={theme.colors.text}
                      style={{ backgroundColor: theme.colors.card, color: theme.colors.text }}
                    />
                  ))}
              </Picker>
        </View>

        <Text style={styles.label}>Department Name</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="e.g. LOGISTICS COMMAND" placeholderTextColor={theme.colors.textSecondary} />
        
        <Text style={styles.label}>Department Identifier</Text>
        <TextInput style={[styles.input, styles.textArea]} value={expression} onChangeText={setExpression} placeholder="Enter department expression..." placeholderTextColor={theme.colors.textSecondary} multiline />
      </DashboardSection>

      <View style={{ padding: 20 }}>
          <TouchableOpacity style={[styles.submitBtn, isLoading && { opacity: 0.6 }]} onPress={handleAddDepartment} disabled={isLoading}>
              {isLoading ? <ActivityIndicator color="#FFFFFF" /> : <><Ionicons name="shield" size={20} color="#FFFFFF" /><Text style={styles.submitBtnText}>PROVISION DEPARTMENT</Text></>}
          </TouchableOpacity>
      </View>
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  label: { fontSize: 13, fontWeight: '800', color: theme.colors.text, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 24, fontSize: 15, color: theme.colors.text },
  pickerBox: { backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 24, overflow: 'hidden' },
  picker: { color: theme.colors.text, backgroundColor: theme.colors.card },
  pickerItem: { color: theme.colors.text },
  textArea: { height: 100, textAlignVertical: 'top' },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.colors.primary, padding: 18, borderRadius: 16 },
  submitBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 16, letterSpacing: 1 },
});


export default AddDepartmentScreen;
