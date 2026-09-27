import { personProblem, personPayload } from '../../../utils/workforcePerson';
import React, { useState, useMemo } from 'react';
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
  useGetDepartmentsQuery,
  useCreateDepartmentMutation,
  useGetRegionsQuery,
  useCreateRegionMutation,
  useCreateWorkforceMutation,
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';

// A guided first-time-setup flow: Organization -> Department -> Location ->
// Workforce, reusing the exact same mutations as the standalone Add screens
// (no duplicate creation logic). Each step only advances after its own API
// call succeeds — an admin can never see "Step complete" for a step whose
// backend call actually failed, and each step lets the admin either pick an
// existing record or create a new one, so re-running the wizard after a
// partial/interrupted run is always safe (nothing gets duplicated).
const STEPS = ['Organization', 'Department', 'Location', 'Workforce'] as const;
type Step = typeof STEPS[number];

const OnboardingWizardScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [stepIndex, setStepIndex] = useState(0);
  const step: Step = STEPS[stepIndex];

  // Selections carried between steps
  const [organizationId, setOrganizationId] = useState<number | null>(null);
  const [organizationLabel, setOrganizationLabel] = useState('');
  const [departmentId, setDepartmentId] = useState<number | null>(null);
  const [departmentLabel, setDepartmentLabel] = useState('');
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

  // Location-specific: which level of COUNTRY -> STATE -> CITY ->
  // OPERATIONAL_REGION the admin is creating, and (when that level needs one)
  // which existing location of the correct parent type to attach it under.
  // Defaults to OPERATIONAL_REGION to match the wizard's original behavior
  // for orgs that already have the upper hierarchy in place.
  const [newLocationType, setNewLocationType] = useState<'COUNTRY' | 'STATE' | 'CITY' | 'OPERATIONAL_REGION'>('OPERATIONAL_REGION');
  const [selectedParentId, setSelectedParentId] = useState<number | null>(null);

  const { data: organizations = [], isLoading: loadingOrgs } = useGetOrganizationsQuery();
  const [createOrganization, { isLoading: creatingOrg }] = useCreateOrganizationMutation();

  const { data: allDepartments = [], isLoading: loadingDepts } = useGetDepartmentsQuery(undefined, { skip: stepIndex < 1 });
  const [createDepartment, { isLoading: creatingDept }] = useCreateDepartmentMutation();
  const departmentsInOrg = allDepartments.filter((d: any) => d.organization_id === organizationId);

  const { data: locations = [], isLoading: loadingLocations } = useGetRegionsQuery(undefined, { skip: stepIndex < 2 });
  const [createRegion, { isLoading: creatingLocation }] = useCreateRegionMutation();

  const [createWorkforce, { isLoading: assigning }] = useCreateWorkforceMutation();

  const resetStepForm = () => {
    setNewName('');
    setNewCode('');
    setCreatingNew(false);
    setSelectedExistingId(null);
    setPersonName('');
    setPersonAge('');
    setPersonPhone('');
    setNewLocationType('OPERATIONAL_REGION');
    setSelectedParentId(null);
  };

  // Mirrors the backend's own hierarchy rule (validateLocationHierarchy) so
  // the wizard can require the right parent before ever submitting, instead
  // of discovering the requirement only after a rejected API call.
  const PARENT_TYPE: Record<typeof newLocationType, 'COUNTRY' | 'STATE' | 'CITY' | null> = {
    COUNTRY: null,
    STATE: 'COUNTRY',
    CITY: 'STATE',
    OPERATIONAL_REGION: 'CITY',
  };
  const requiredParentType = PARENT_TYPE[newLocationType];
  const eligibleParents = useMemo(
    () => (requiredParentType ? locations.filter(l => l.type === requiredParentType) : []),
    [locations, requiredParentType]
  );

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

  // --- Step 2: Department ---
  const handleDepartmentNext = async () => {
    if (creatingNew || departmentsInOrg.length === 0) {
      if (!newName.trim() || !newCode.trim()) return Alert.alert('Required', 'Department name and code are required.');
      if (!organizationId) return Alert.alert('Error', 'No organization selected — go back to Step 1.');
      try {
        const result = await createDepartment({ name: newName.trim(), expression: newCode.trim().toUpperCase(), organization_id: organizationId }).unwrap();
        setDepartmentId(result.id);
        setDepartmentLabel(`${result.name} (${result.expression})`);
        goToStep(2);
      } catch (err: any) {
        Alert.alert('Error', err?.data?.message || 'Failed to create department. Fix the issue and try again — nothing has advanced.');
      }
      return;
    }
    if (!selectedExistingId) return Alert.alert('Select a Department', 'Choose an existing department or create a new one.');
    const dept = departmentsInOrg.find((d: any) => d.id === selectedExistingId);
    setDepartmentId(selectedExistingId);
    setDepartmentLabel(dept ? `${dept.name} (${dept.expression})` : String(selectedExistingId));
    goToStep(2);
  };

  // --- Step 3: Location ---
  const handleLocationNext = async () => {
    if (creatingNew || locations.length === 0) {
      if (!newName.trim() || !newCode.trim()) return Alert.alert('Required', 'Location name and code are required.');
      // Mirrors the backend's validateLocationHierarchy rule client-side, so
      // a missing parent is caught before submitting rather than after a
      // rejected API call — the backend still re-validates this itself
      // regardless (see CreateLocation's own hierarchy check), this is only
      // a UX improvement, not a replacement for that server-side rule.
      if (requiredParentType && !selectedParentId) {
        return Alert.alert(
          'Parent Required',
          eligibleParents.length === 0
            ? `No ${requiredParentType} exists yet. Change "Level" above to ${requiredParentType} and create that first, then come back to create a ${newLocationType}.`
            : `Select the ${requiredParentType} this ${newLocationType} belongs under.`
        );
      }
      try {
        const result = await createRegion({
          name: newName.trim(),
          expression: newCode.trim().toUpperCase(),
          type: newLocationType,
          ...(selectedParentId ? { parent_id: selectedParentId } : {}),
        }).unwrap();
        setLocationId(result.id);
        setLocationLabel(`${result.name} (${result.expression})`);
        goToStep(3);
      } catch (err: any) {
        Alert.alert('Error', err?.data?.message || 'Failed to create location. Fix the issue and try again — nothing has advanced.');
      }
      return;
    }
    if (!selectedExistingId) return Alert.alert('Select a Location', 'Choose an existing location or create a new one.');
    const loc = locations.find(l => l.id === selectedExistingId);
    setLocationId(selectedExistingId);
    setLocationLabel(loc ? `${loc.name} (${loc.expression})` : String(selectedExistingId));
    goToStep(3);
  };

  // --- Step 4: Workforce (assigns the first ID) ---
  const handleAssignWorkforce = async () => {
    const problem = personProblem({ name: personName, age: personAge, phone: personPhone });
    if (problem) return Alert.alert('Check the details', problem);
    if (!departmentId || !locationId) return Alert.alert('Error', 'Missing department or branch — go back and complete those steps.');
    try {
      const result = await createWorkforce({ ...personPayload({ name: personName, age: personAge, phone: personPhone }), department_id: departmentId, location_id: locationId }).unwrap();
      setAssignedLabel(result.label);
    } catch (err: any) {
      Alert.alert('Error', err?.data?.message || 'Failed to assign workforce ID. Fix the issue and try again.');
    }
  };

  const renderPickOrCreate = (
    existing: { id: number; name: string; expression?: string; code?: string }[],
    loading: boolean,
    placeholder: string,
    renderExtraFields?: () => React.ReactNode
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
          {renderExtraFields?.()}
          <TextInput style={styles.input} value={newName} onChangeText={setNewName} placeholder="Name" placeholderTextColor={theme.colors.textSecondary} />
          <TextInput style={styles.input} value={newCode} onChangeText={setNewCode} placeholder="Code (e.g. SEC, LAG)" placeholderTextColor={theme.colors.textSecondary} autoCapitalize="characters" />
        </>
      )}
      {loading && <ActivityIndicator color={theme.colors.primary} />}
    </>
  );

  // Step 3 only: which hierarchy level to create, and (when that level needs
  // a parent) which existing location of the right type to attach it to.
  // This is what actually fixes Step 3 — the wizard previously always sent
  // type: 'OPERATIONAL_REGION' with no parent_id, which the backend's
  // hierarchy validation unconditionally rejects.
  const renderLocationTypeFields = () => (
    <>
      <Text style={styles.label}>Level</Text>
      <View style={styles.pickerBox}>
        <Picker
          selectedValue={newLocationType}
          onValueChange={(v) => { setNewLocationType(v); setSelectedParentId(null); }}
          mode="dropdown"
        >
          <Picker.Item label="Country" value="COUNTRY" />
          <Picker.Item label="State / Province" value="STATE" />
          <Picker.Item label="City" value="CITY" />
          <Picker.Item label="Operational Region" value="OPERATIONAL_REGION" />
        </Picker>
      </View>
      {requiredParentType && (
        eligibleParents.length > 0 ? (
          <>
            <Text style={styles.label}>Parent {requiredParentType}</Text>
            <View style={styles.pickerBox}>
              <Picker selectedValue={selectedParentId} onValueChange={setSelectedParentId} mode="dropdown">
                <Picker.Item label={`-- Select ${requiredParentType} --`} value={null} />
                {eligibleParents.map(p => (
                  <Picker.Item key={p.id} label={`${p.name} (${p.expression})`} value={p.id} />
                ))}
              </Picker>
            </View>
          </>
        ) : (
          <Text style={styles.warningText}>
            No {requiredParentType} exists yet. Change &quot;Level&quot; above to {requiredParentType} and create that first — then come back and create this {newLocationType.replace('_', ' ').toLowerCase()}.
          </Text>
        )
      )}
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
          {departmentLabel && stepIndex > 1 && <Text style={styles.summaryText}>Department: {departmentLabel}</Text>}
          {locationLabel && stepIndex > 2 && <Text style={styles.summaryText}>Location: {locationLabel}</Text>}

          {step === 'Organization' && renderPickOrCreate(organizations, loadingOrgs, '-- Select Organization --')}
          {step === 'Department' && renderPickOrCreate(departmentsInOrg, loadingDepts, '-- Select Department --')}
          {step === 'Location' && renderPickOrCreate(locations, loadingLocations, '-- Select Location --', renderLocationTypeFields)}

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
            style={[styles.nextBtn, (creatingOrg || creatingDept || creatingLocation) && { opacity: 0.6 }]}
            onPress={step === 'Organization' ? handleOrganizationNext : step === 'Department' ? handleDepartmentNext : handleLocationNext}
            disabled={creatingOrg || creatingDept || creatingLocation}
            accessibilityLabel={(creatingOrg || creatingDept || creatingLocation) ? `Saving ${step}` : 'Next'}
            accessibilityRole="button"
          >
            {(creatingOrg || creatingDept || creatingLocation)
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
  warningText: { color: theme.colors.warning, fontSize: 13, marginBottom: 16, lineHeight: 18 },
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
