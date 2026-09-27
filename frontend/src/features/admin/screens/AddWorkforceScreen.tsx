import React, { useState, useEffect } from 'react';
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
import { useCreateWorkforceMutation, useGetDepartmentsQuery, useGetRegionsQuery, useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import { personProblem, personPayload } from '../../../utils/workforcePerson';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';

// Adds an OUTSIDE person to the workforce (someone the organisation manages, not an
// app user) and issues their ID in one step: name, age, phone number, the branch
// (location) and the department.
const AddWorkforceScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const params = useLocalSearchParams<{ departmentId?: string | string[]; regionId?: string | string[] }>();
  const parseNumberParam = (value?: string | string[]) => {
    if (!value) return null;
    const rawValue = Array.isArray(value) ? value[0] : value;
    const parsed = parseInt(rawValue, 10);
    return Number.isNaN(parsed) ? null : parsed;
  };
  const initialDepartmentId = parseNumberParam(params.departmentId);
  const initialRegionId = parseNumberParam(params.regionId);
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [phone, setPhone] = useState('');
  const [departmentId, setDepartmentId] = useState<number | null>(initialDepartmentId);
  const [branchId, setBranchId] = useState<number | null>(initialRegionId);
  const { user } = useSelector((state: RootState) => state.auth);
  const lockDepartment = initialDepartmentId !== null;
  const lockBranch = initialRegionId !== null;

  // The screen stays mounted in the background when you navigate away (shared
  // tab navigator), so reopening it for a different department/branch would
  // otherwise keep showing the previous person's form values. Reset whenever
  // the department or branch this screen was opened for changes.
  useEffect(() => {
    setDepartmentId(initialDepartmentId);
    setBranchId(initialRegionId);
    setName('');
    setAge('');
    setPhone('');
  }, [initialDepartmentId, initialRegionId]);

  const [createWorkforce, { isLoading }] = useCreateWorkforceMutation();
  const { data: departmentsData, isLoading: isLoadingDepartments } = useGetDepartmentsQuery();
  const { data: regionsData, isLoading: isLoadingRegions } = useGetRegionsQuery();
  const { data: broadcasts } = useGetBroadcastsQuery();

  const handleAddWorkforce = async () => {
    const problem = personProblem({ name, age, phone });
    if (problem) return Alert.alert('Check the details', problem);
    if (!departmentId || !branchId) return Alert.alert('Check the details', 'Choose a branch and a department.');
    try {
      const created = await createWorkforce({ ...personPayload({ name, age, phone }), department_id: departmentId, location_id: branchId }).unwrap();
      Alert.alert('Person added', `${created.name} now holds ID ${created.label}.`);
      router.back();
    } catch (error: any) {
      Alert.alert('Could not add the person', error?.data?.message || 'Registration failed. Please try again.');
    }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Add Workforce" subtitle="Add Workforce Person" icon="people" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <DashboardSection title="Person" containerStyle={{ marginTop: -20 }}>
        <Text style={styles.label}>Full name</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="e.g. Ngozi Eze"
          placeholderTextColor={theme.colors.textSecondary}
          autoCapitalize="words"
        />

        <Text style={styles.label}>Age</Text>
        <TextInput
          style={styles.input}
          value={age}
          onChangeText={setAge}
          placeholder="e.g. 34"
          placeholderTextColor={theme.colors.textSecondary}
          keyboardType="number-pad"
          maxLength={3}
        />

        <Text style={styles.label}>Phone number</Text>
        <TextInput
          style={styles.input}
          value={phone}
          onChangeText={setPhone}
          placeholder="e.g. 0803 123 4567"
          placeholderTextColor={theme.colors.textSecondary}
          keyboardType="phone-pad"
        />

        <Text style={styles.label}>Branch</Text>
        <View style={styles.pickerBox}>
            <Picker
              selectedValue={branchId}
              onValueChange={setBranchId}
              enabled={!isLoadingRegions && !lockBranch}
              mode="dropdown"
              dropdownIconColor={theme.colors.text}
              style={styles.picker}
              itemStyle={styles.pickerItem}
            >
                <Picker.Item label="-- Select Branch --" value={null} color={theme.colors.text} />
                {regionsData?.map(r => <Picker.Item key={r.id} label={r.name} value={r.id} color={theme.colors.text} />)}
            </Picker>
        </View>

        <Text style={styles.label}>Department</Text>
        <View style={styles.pickerBox}>
            <Picker
              selectedValue={departmentId}
              onValueChange={setDepartmentId}
              enabled={!isLoadingDepartments && !lockDepartment}
              mode="dropdown"
              dropdownIconColor={theme.colors.text}
              style={styles.picker}
              itemStyle={styles.pickerItem}
            >
                <Picker.Item label="-- Select Department --" value={null} color={theme.colors.text} />
                {departmentsData?.map(d => <Picker.Item key={d.id} label={d.name} value={d.id} color={theme.colors.text} />)}
            </Picker>
        </View>
      </DashboardSection>

      <View style={{ padding: 20 }}>
          <TouchableOpacity
            style={[styles.submitBtn, isLoading && { opacity: 0.6 }]}
            onPress={handleAddWorkforce}
            disabled={isLoading}
            accessibilityLabel={isLoading ? 'Adding person and issuing ID' : 'Add Person & Issue ID'}
            accessibilityRole="button"
          >
              {isLoading ? <ActivityIndicator color={theme.colors.white} /> : <><Ionicons name="person-add" size={20} color={theme.colors.white} /><Text style={styles.submitBtnText}>ADD PERSON & ISSUE ID</Text></>}
          </TouchableOpacity>
      </View>
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  label: { fontSize: 13, fontWeight: '800', color: theme.colors.text, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: theme.colors.text, marginBottom: 20 },
  pickerBox: { backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 20, overflow: 'hidden' },
  picker: { color: theme.colors.text, backgroundColor: theme.colors.card },
  pickerItem: { color: theme.colors.text },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.colors.primary, padding: 18, borderRadius: 16 },
  submitBtnText: { color: theme.colors.white, fontWeight: '900', fontSize: 16, letterSpacing: 1 },
});


export default AddWorkforceScreen;
