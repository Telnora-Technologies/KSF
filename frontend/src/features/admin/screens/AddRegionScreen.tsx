import React, { useState, useMemo } from 'react';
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
import { router } from 'expo-router';
import { useCreateRegionMutation, useGetRegionsQuery, useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';

type LocationType = 'COUNTRY' | 'STATE' | 'CITY' | 'OPERATIONAL_REGION';

// COUNTRY -> STATE -> CITY -> OPERATIONAL_REGION. Each type's parent must be
// exactly the type before it (enforced again server-side) — this map is what
// decides which locations show up in the "Parent" picker for a chosen type.
const PARENT_TYPE: Record<LocationType, LocationType | null> = {
  COUNTRY: null,
  STATE: 'COUNTRY',
  CITY: 'STATE',
  OPERATIONAL_REGION: 'CITY',
};

const TYPE_LABELS: Record<LocationType, string> = {
  COUNTRY: 'Country',
  STATE: 'State / Province',
  CITY: 'City',
  OPERATIONAL_REGION: 'Operational Region',
};

const AddRegionScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [name, setName] = useState('');
  const [expression, setExpression] = useState('');
  const [type, setType] = useState<LocationType>('OPERATIONAL_REGION');
  const [parentId, setParentId] = useState<number | null>(null);
  const { user } = useSelector((state: RootState) => state.auth);

  const [createRegion, { isLoading }] = useCreateRegionMutation();
  const { data: allLocations = [] } = useGetRegionsQuery();
  const { data: broadcasts } = useGetBroadcastsQuery();

  const requiredParentType = PARENT_TYPE[type];
  const eligibleParents = useMemo(
    () => (requiredParentType ? allLocations.filter(l => l.type === requiredParentType) : []),
    [allLocations, requiredParentType]
  );

  const handleTypeChange = (newType: LocationType) => {
    setType(newType);
    setParentId(null); // parent options change with type — don't carry over a stale selection
  };

  const handleAddRegion = async () => {
    if (!name.trim() || !expression.trim()) return Alert.alert('Error', 'Please fill all fields.');
    if (requiredParentType && !parentId) {
      return Alert.alert('Parent Required', `A ${TYPE_LABELS[type]} must have a ${TYPE_LABELS[requiredParentType]} parent.`);
    }
    try {
      await createRegion({
        name: name.trim(),
        expression: expression.trim(),
        type,
        ...(parentId ? { parent_id: parentId } : {}),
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
        <Text style={styles.label}>Location Type</Text>
        <View style={styles.pickerBox}>
          <Picker selectedValue={type} onValueChange={handleTypeChange} mode="dropdown" dropdownIconColor={theme.colors.text} style={{ color: theme.colors.text }}>
            {(Object.keys(TYPE_LABELS) as LocationType[]).map(t => (
              <Picker.Item key={t} label={TYPE_LABELS[t]} value={t} color={theme.colors.text} />
            ))}
          </Picker>
        </View>

        {requiredParentType && (
          <>
            <Text style={styles.label}>Parent {TYPE_LABELS[requiredParentType]}</Text>
            <View style={styles.pickerBox}>
              <Picker selectedValue={parentId} onValueChange={setParentId} mode="dropdown" dropdownIconColor={theme.colors.text} style={{ color: theme.colors.text }}>
                <Picker.Item label={`-- Select ${TYPE_LABELS[requiredParentType]} --`} value={null} color={theme.colors.text} />
                {eligibleParents.map(l => (
                  <Picker.Item key={l.id} label={l.name} value={l.id} color={theme.colors.text} />
                ))}
              </Picker>
            </View>
            {eligibleParents.length === 0 && (
              <Text style={styles.hintText}>No {TYPE_LABELS[requiredParentType]} exists yet — create one first.</Text>
            )}
          </>
        )}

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
  pickerBox: { backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 12, overflow: 'hidden' },
  hintText: { color: theme.colors.textSecondary, fontSize: 12, marginBottom: 16, marginTop: -4 },
  textArea: { height: 100, textAlignVertical: 'top' },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.colors.primary, padding: 18, borderRadius: 16 },
  submitBtnText: { color: theme.colors.white, fontWeight: '900', fontSize: 16, letterSpacing: 1 },
});

export default AddRegionScreen;
