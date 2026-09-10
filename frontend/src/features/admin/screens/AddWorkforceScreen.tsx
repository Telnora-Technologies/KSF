import React, { useState , useMemo} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Picker } from '@react-native-picker/picker';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { router, useLocalSearchParams } from 'expo-router';
import { useCreateWorkforceMutation, useGetUsersQuery, useGetDepartmentsQuery, useGetRegionsQuery, useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';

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
  const [userId, setUserId] = useState<number | null>(null);
  const [selectedUserName, setSelectedUserName] = useState<string>('');
  const [departmentId, setDepartmentId] = useState<number | null>(initialDepartmentId);
  const [workforceRegionId, setWorkforceRegionId] = useState<number | null>(initialRegionId);
  const { user } = useSelector((state: RootState) => state.auth);
  const lockDepartment = initialDepartmentId !== null;
  const lockRegion = initialRegionId !== null;

  const [createWorkforce, { isLoading }] = useCreateWorkforceMutation();
  const { data: usersData, isLoading: isLoadingUsers } = useGetUsersQuery();
  const { data: departmentsData, isLoading: isLoadingDepartments } = useGetDepartmentsQuery();
  const { data: regionsData, isLoading: isLoadingRegions } = useGetRegionsQuery();
  const { data: broadcasts } = useGetBroadcastsQuery();

  const handleAddWorkforce = async () => {
    if (!userId || !departmentId || !workforceRegionId) return Alert.alert('Error', 'Please select all fields.');
    try {
      await createWorkforce({ user_id: userId, department_id: departmentId, workforce_region_id: workforceRegionId }).unwrap();
      Alert.alert('Success', 'Member registered.');
      router.back();
    } catch (error) { Alert.alert('Error', 'Registration failed'); }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Creator" subtitle="Workforce Deployment" icon="people" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <DashboardSection title="Assignment Scope" containerStyle={{ marginTop: -20 }}>
        <Text style={styles.label}>Select Personnel</Text>
        <View style={styles.pickerBox}>
            <Picker
              selectedValue={userId}
              onValueChange={setUserId}
              enabled={!isLoadingUsers}
              mode="dropdown"
              dropdownIconColor={theme.colors.text}
              style={styles.picker}
              itemStyle={styles.pickerItem}
            >
                <Picker.Item label="-- Choose User --" value={null} color={theme.colors.text} />
                {usersData?.map(u => <Picker.Item key={u.id} label={u.name} value={parseInt(u.id)} color={theme.colors.text} />)}
            </Picker>
        </View>

        <Text style={styles.label}>Strategic Sector / Region</Text>
        <View style={styles.pickerBox}>
            <Picker
              selectedValue={workforceRegionId}
              onValueChange={setWorkforceRegionId}
              enabled={!isLoadingRegions && !lockRegion}
              mode="dropdown"
              dropdownIconColor={theme.colors.text}
              style={styles.picker}
              itemStyle={styles.pickerItem}
            >
                <Picker.Item label="-- Select Region --" value={null} color={theme.colors.text} />
                {regionsData?.map(r => <Picker.Item key={r.id} label={r.name} value={r.id} color={theme.colors.text} />)}
            </Picker>
        </View>

        <Text style={styles.label}>Department Force</Text>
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
          <TouchableOpacity style={[styles.submitBtn, isLoading && { opacity: 0.6 }]} onPress={handleAddWorkforce} disabled={isLoading}>
              {isLoading ? <ActivityIndicator color="#FFFFFF" /> : <><Ionicons name="person-add" size={20} color="#FFFFFF" /><Text style={styles.submitBtnText}>DEPLOY PERSONNEL</Text></>}
          </TouchableOpacity>
      </View>
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  label: { fontSize: 13, fontWeight: '800', color: theme.colors.text, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 },
  pickerBox: { backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 20, overflow: 'hidden' },
  picker: { color: theme.colors.text, backgroundColor: theme.colors.card },
  pickerItem: { color: theme.colors.text },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.colors.primary, padding: 18, borderRadius: 16 },
  submitBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 16, letterSpacing: 1 },
});


export default AddWorkforceScreen;
