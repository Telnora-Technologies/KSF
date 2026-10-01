import { personProblem, personPayload } from '../../../utils/workforcePerson';
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Picker } from '@react-native-picker/picker';
import { router } from 'expo-router';
import {
  useGetOrganizationsQuery,
  useCreateOrganizationMutation,
  useGetRegionsQuery,
  useCreateRegionMutation,
  useCreateWorkforceMutation,
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';

// A guided first-time-setup flow: Organization -> Location -> Workforce,
// reusing the exact same mutations as the standalone Add screens (no
// duplicate creation logic). Each step only advances after its own API call
// succeeds — an admin can never see "Step complete" for a step whose backend
// call actually failed, and each step lets the admin either pick an existing
// record or create a new one, so re-running the wizard after a
// partial/interrupted run is always safe (nothing gets duplicated).
const STEPS = ['Organization', 'Location', 'Workforce'] as const;
type Step = typeof STEPS[number];

const OnboardingWizardScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [stepIndex, setStepIndex] = useState(0);
  const step: Step = STEPS[stepIndex];

  // Selections carried between steps
  const [organizationId, setOrganizationId] = useState<number | null>(null);
  const [organizationLabel, setOrganizationLabel] = useState('');
  const [locationId, setLocationId] = useState<number | null>(null);
  const [locationLabel, setLocationLabel] = useState('');
  const [assignedLabel, setAssignedLabel] = useState('');

  // New-record form state, reset per step
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [creatingNew, setCreatingNew] = useState(false);
  const [selectedExistingId, setSelectedExistingId] = useState<number | null>(null);
  // The first workforce person (an outsider the organisation manages, not an app user).
  const [personName, setPersonName] = useState('');
  const [personAge, setPersonAge] = useState('');
  const [personPhone, setPersonPhone] = useState('');

  const { data: organizations = [], isLoading: loadingOrgs } = useGetOrganizationsQuery();
  const [createOrganization, { isLoading: creatingOrg }] = useCreateOrganizationMutation();

  const { data: allLocations = [], isLoading: loadingLocations } = useGetRegionsQuery(undefined, { skip: stepIndex < 1 });
  const [createRegion, { isLoading: creatingLocation }] = useCreateRegionMutation();
  const locationsInOrg = allLocations.filter(l => l.organization_id === organizationId);

  const [createWorkforce, { isLoading: assigning }] = useCreateWorkforceMutation();

  const resetStepForm = () => {
    setNewName('');
    setNewCode('');
    setCreatingNew(false);
    setSelectedExistingId(null);
    setPersonName('');
    setPersonAge('');
    setPersonPhone('');
  };

  const goToStep = (index: number) => {
    resetStepForm();
    setStepIndex(index);
  };

  // --- Step 1: Organization ---
  const handleOrganizationNext = async () => {
    if (creatingNew || organizations.length === 0) {
      if (!newName.trim() || !newCode.trim()) return Alert.alert('Required', 'Organization name and code are required.');
      try {
        const result = await createOrganization({ name: newName.trim(), code: newCode.trim().toUpperCase() }).unwrap();
        setOrganizationId(result.id);
        setOrganizationLabel(`${result.name} (${result.code})`);
        goToStep(1);
      } catch (err: any) {
        Alert.alert('Error', err?.data?.message || 'Failed to create organization. Fix the issue and try again — nothing has advanced.');
      }
      return;
    }
    if (!selectedExistingId) return Alert.alert('Select an Organization', 'Choose an existing organization or create a new one.');
    const org = organizations.find(o => o.id === selectedExistingId);
    setOrganizationId(selectedExistingId);
    setOrganizationLabel(org ? `${org.name} (${org.code})` : String(selectedExistingId));
    goToStep(1);
  };

  // --- Step 2: Location ---
  const handleLocationNext = async () => {
    if (creatingNew || locationsInOrg.length === 0) {
      if (!newName.trim() || !newCode.trim()) return Alert.alert('Required', 'Location name and code are required.');
      if (!organizationId) return Alert.alert('Error', 'No organization selected — go back to Step 1.');
      try {
        const result = await createRegion({
          name: newName.trim(),
          expression: newCode.trim().toUpperCase(),
          organization_id: organizationId,
        }).unwrap();
        setLocationId(result.id);
        setLocationLabel(`${result.name} (${result.expression})`);
        goToStep(2);
      } catch (err: any) {
        Alert.alert('Error', err?.data?.message || 'Failed to create location. Fix the issue and try again — nothing has advanced.');
      }
      return;
    }
    if (!selectedExistingId) return Alert.alert('Select a Location', 'Choose an existing location or create a new one.');
    const loc = locationsInOrg.find(l => l.id === selectedExistingId);
    setLocationId(selectedExistingId);
    setLocationLabel(loc ? `${loc.name} (${loc.expression})` : String(selectedExistingId));
    goToStep(2);
  };

  // --- Step 3: Workforce (assigns the first ID) ---
  const handleAssignWorkforce = async () => {
    const problem = personProblem({ name: personName, age: personAge, phone: personPhone });
    if (problem) return Alert.alert('Check the details', problem);
    if (!organizationId || !locationId) return Alert.alert('Error', 'Missing organization or branch — go back and complete those steps.');
    try {
      const result = await createWorkforce({ ...personPayload({ name: personName, age: personAge, phone: personPhone }), organization_id: organizationId, location_id: locationId }).unwrap();
      setAssignedLabel(result.label);
    } catch (err: any) {
      Alert.alert('Error', err?.data?.message || 'Failed to assign workforce ID. Fix the issue and try again.');
    }
  };

  const renderPickOrCreate = (
    existing: { id: number; name: string; expression?: string; code?: string }[],
    loading: boolean,
    placeholder: string
  ) => (
    <>
      {existing.length > 0 && !creatingNew && (
        <>
          <View style={styles.pickerBox}>
            <Picker selectedValue={selectedExistingId} onValueChange={setSelectedExistingId} mode="dropdown">
              <Picker.Item label={placeholder} value={null} />
              {existing.map(e => <Picker.Item key={e.id} label={`${e.name}${e.expression || e.code ? ` (${e.expression || e.code})` : ''}`} value={e.id} />)}
            </Picker>
          </View>
          <TouchableOpacity
            onPress={() => { setCreatingNew(true); setSelectedExistingId(null); }}
            accessibilityLabel="Create a new one instead"
            accessibilityRole="button"
          >
            <Text style={styles.linkText}>+ Create a new one instead</Text>
          </TouchableOpacity>
        </>
      )}
      {(existing.length === 0 || creatingNew) && (
        <>
          {existing.length > 0 && (
            <TouchableOpacity
              onPress={() => setCreatingNew(false)}
              accessibilityLabel="Pick an existing one instead"
              accessibilityRole="button"
            >
              <Text style={styles.linkText}>← Pick an existing one instead</Text>
            </TouchableOpacity>
          )}
          <TextInput style={styles.input} value={newName} onChangeText={setNewName} placeholder="Name" placeholderTextColor={theme.colors.textSecondary} />
          <TextInput style={styles.input} value={newCode} onChangeText={setNewCode} placeholder="Code (e.g. SEC, LAG)" placeholderTextColor={theme.colors.textSecondary} autoCapitalize="characters" />
        </>
      )}
      {loading && <ActivityIndicator color={theme.colors.primary} />}
    </>
  );

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Admin Setup" subtitle={`Step ${stepIndex + 1} of ${STEPS.length}: ${step}`} icon="rocket" showBackButton />

      <View style={styles.progressRow}>
        {STEPS.map((s, i) => (
          <View key={s} style={[styles.progressDot, { backgroundColor: i <= stepIndex ? theme.colors.primary : theme.colors.border }]} />
        ))}
      </View>

      <ScrollView keyboardShouldPersistTaps="handled">
        <DashboardSection title={`${stepIndex + 1}. ${step}`} containerStyle={{ marginTop: 4 }}>
          {organizationLabel && stepIndex > 0 && <Text style={styles.summaryText}>Organization: {organizationLabel}</Text>}
          {locationLabel && stepIndex > 1 && <Text style={styles.summaryText}>Location: {locationLabel}</Text>}

          {step === 'Organization' && renderPickOrCreate(organizations, loadingOrgs, '-- Select Organization --')}
          {step === 'Location' && renderPickOrCreate(locationsInOrg, loadingLocations, '-- Select Location --')}

          {step === 'Workforce' && (
            <>
              {!assignedLabel ? (
                <>
                  <Text style={styles.label}>First person on the workforce</Text>
                  <TextInput style={styles.input} value={personName} onChangeText={setPersonName} placeholder="Full name" placeholderTextColor={theme.colors.textSecondary} autoCapitalize="words" />
                  <TextInput style={styles.input} value={personAge} onChangeText={setPersonAge} placeholder="Age" placeholderTextColor={theme.colors.textSecondary} keyboardType="number-pad" maxLength={3} />
                  <TextInput style={styles.input} value={personPhone} onChangeText={setPersonPhone} placeholder="Phone number" placeholderTextColor={theme.colors.textSecondary} keyboardType="phone-pad" />
                </>
              ) : (
                <View style={styles.successBox}>
                  <Ionicons name="checkmark-circle" size={32} color={theme.colors.success} />
                  <Text style={styles.successTitle}>Setup Complete</Text>
                  <Text style={styles.successLabel}>{assignedLabel}</Text>
                  {/* G10: "verified" overstated what actually happened -
                      nothing re-checks the new record back; this is just
                      the server confirming the create request succeeded. */}
                  <Text style={styles.summaryText}>This ID was created — it now exists in the system.</Text>
                </View>
              )}
            </>
          )}
        </DashboardSection>
      </ScrollView>

      <View style={styles.footer}>
        {stepIndex > 0 && !assignedLabel && (
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => goToStep(stepIndex - 1)}
            accessibilityLabel="Back to previous step"
            accessibilityRole="button"
          >
            <Text style={styles.backBtnText}>Back</Text>
          </TouchableOpacity>
        )}
        {step === 'Workforce' ? (
          assignedLabel ? (
            <TouchableOpacity
              style={styles.nextBtn}
              onPress={() => router.push('/(app)/manageStructure')}
              accessibilityLabel="Go to Force Structure"
              accessibilityRole="button"
            >
              <Text style={styles.nextBtnText}>Go to Force Structure</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.nextBtn, assigning && { opacity: 0.6 }]}
              onPress={handleAssignWorkforce}
              disabled={assigning}
              accessibilityLabel={assigning ? 'Assigning workforce ID' : 'Assign & Finish'}
              accessibilityRole="button"
            >
              {assigning ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.nextBtnText}>Assign & Finish</Text>}
            </TouchableOpacity>
          )
        ) : (
          <TouchableOpacity
            style={[styles.nextBtn, (creatingOrg || creatingLocation) && { opacity: 0.6 }]}
            onPress={step === 'Organization' ? handleOrganizationNext : handleLocationNext}
            disabled={creatingOrg || creatingLocation}
            accessibilityLabel={(creatingOrg || creatingLocation) ? `Saving ${step}` : 'Next'}
            accessibilityRole="button"
          >
            {(creatingOrg || creatingLocation)
              ? <ActivityIndicator color={theme.colors.white} />
              : <Text style={styles.nextBtnText}>Next</Text>}
          </TouchableOpacity>
        )}
      </View>
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  progressRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 20, marginBottom: 8 },
  progressDot: { flex: 1, height: 4, borderRadius: 2 },
  label: { fontSize: 13, fontWeight: '800', color: theme.colors.text, marginBottom: 8, textTransform: 'uppercase' },
  summaryText: { fontSize: 13, color: theme.colors.textSecondary, marginBottom: 6 },
  linkText: { color: theme.colors.primary, fontWeight: '700', marginBottom: 16 },
  input: { backgroundColor: theme.colors.card, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 12, fontSize: 15, color: theme.colors.text },
  pickerBox: { backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, marginBottom: 8, overflow: 'hidden' },
  footer: { flexDirection: 'row', gap: 12, padding: 20 },
  backBtn: { flex: 1, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center' },
  backBtnText: { color: theme.colors.text, fontWeight: '700' },
  nextBtn: { flex: 2, padding: 16, borderRadius: 14, backgroundColor: theme.colors.primary, alignItems: 'center' },
  nextBtnText: { color: theme.colors.white, fontWeight: '800' },
  successBox: { alignItems: 'center', padding: 20, gap: 8 },
  successTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
  successLabel: { fontSize: 22, fontWeight: '900', color: theme.colors.primary },
});

export default OnboardingWizardScreen;
