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
import { useCreateRegionMutation, useGetOrganizationsQuery, useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';

const AddRegionScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const params = useLocalSearchParams<{ organizationId?: string | string[] }>();
  const parseNumberParam = (value?: string | string[]) => {
    if (!value) return null;
    const rawValue = Array.isArray(value) ? value[0] : value;
    const parsed = parseInt(rawValue, 10);
    return Number.isNaN(parsed) ? null : parsed;
  };
  const initialOrganizationId = parseNumberParam(params.organizationId);
  const [name, setName] = useState('');
  const [expression, setExpression] = useState('');
  const [organizationId, setOrganizationId] = useState<number | null>(initialOrganizationId);
  const { user } = useSelector((state: RootState) => state.auth);
  const lockOrganization = initialOrganizationId !== null;

  // The screen stays mounted in the background when you navigate away (shared
  // tab navigator), so reopening it for a different organization would
  // otherwise keep showing the previous form values. Reset whenever the
  // organization this screen was opened for changes.
  useEffect(() => {
    setOrganizationId(initialOrganizationId);
    setName('');
    setExpression('');
  }, [initialOrganizationId]);

  const [createRegion, { isLoading }] = useCreateRegionMutation();
  const { data: organizationsData, isLoading: isLoadingOrganizations } = useGetOrganizationsQuery();
  const { data: broadcasts } = useGetBroadcastsQuery();

  const handleAddRegion = async () => {
    if (!name.trim() || !expression.trim() || !organizationId) {
      return Alert.alert('Error', 'Please fill all fields, including the Organization.');
    }
    try {
      await createRegion({
        name: name.trim(),
        expression: expression.trim(),
        organization_id: organizationId,
      }).unwrap();
      Alert.alert('Success', 'Location created successfully.');
      router.back();
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Creation failed');
    }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Add Region" subtitle="New Location" icon="globe" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <DashboardSection title="Location Definition" containerStyle={{ marginTop: -20 }}>
        <Text style={styles.label}>Organization</Text>
        <View style={styles.pickerBox}>
          <Picker
            selectedValue={organizationId}
            onValueChange={setOrganizationId}
            enabled={!isLoadingOrganizations && !lockOrganization}
            mode="dropdown"
            dropdownIconColor={theme.colors.text}
            style={{ color: theme.colors.text }}
          >
            <Picker.Item label="-- Select Organization --" value={null} color={theme.colors.text} />
            {organizationsData?.map(o => (
              <Picker.Item key={o.id} label={o.name} value={o.id} color={theme.colors.text} />
            ))}
          </Picker>
        </View>

        <Text style={styles.label}>Location Name</Text>
        <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="e.g. Lagos"
            placeholderTextColor={theme.colors.textSecondary}
        />

        <Text style={styles.label}>Identifier / Code</Text>
        <TextInput
            style={[styles.input, styles.textArea]}
            value={expression}
            onChangeText={setExpression}
            placeholder="e.g. LAG — used as the ID segment for this location"
            placeholderTextColor={theme.colors.textSecondary}
            autoCapitalize="characters"
        />
      </DashboardSection>

      <View style={{ padding: 20 }}>
          <TouchableOpacity
            style={[styles.submitBtn, isLoading && { opacity: 0.6 }]}
            onPress={handleAddRegion}
            disabled={isLoading}
            accessibilityLabel={isLoading ? 'Provisioning location' : 'Provision location'}
            accessibilityRole="button"
          >
              {isLoading ? <ActivityIndicator color={theme.colors.white} /> : <><Ionicons name="map" size={20} color={theme.colors.white} /><Text style={styles.submitBtnText}>PROVISION LOCATION</Text></>}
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
  submitBtnText: { color: theme.colors.white, fontWeight: '900', fontSize: 16, letterSpacing: 1 },
});

export default AddRegionScreen;
