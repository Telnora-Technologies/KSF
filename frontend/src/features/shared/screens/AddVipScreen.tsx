import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Alert,
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSelector } from 'react-redux';
import * as ImagePicker from 'expo-image-picker';
import { RootState } from '../../../state/store';
import {
  useCreateVipMemberMutation,
  useUpdateVipMemberMutation,
  useGetVipMemberByIdQuery,
  useCreateVipVehicleMutation,
  useUpdateVipVehicleMutation,
  useGetVipVehicleByMemberQuery,
  CreateVipVehiclePayload,
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import { ScreenContainer } from '../components/ScreenContainer';
import { AppHeader } from '../components/AppHeader';

// One VIP form, Admin/Access Control only (see rolePermissions.ts 'addVip').
// Previously two separate, structurally inconsistent screens - a bare-text
// "add a person" form here, and a real, validated, sectioned "add a
// vehicle" form under Traffic Unit - for two record types that were never
// actually linked to each other. Owner decision: one form, real link.
//
// Traffic Unit's own vehicle-only screen (AddVIPVehicleScreen) is
// deliberately untouched - they keep their existing, narrower access (no
// VIP-directory read/write), so a vehicle they register never sets
// vip_member_id, same as before this change.

const VEHICLE_TYPES = ['Sedan', 'SUV', 'Van', 'Bus', 'Motorcycle', 'Truck', 'Other'];
const VIP_LEVELS = [
  { value: 'standard', label: 'Standard' },
  { value: 'priority', label: 'Priority' },
  { value: 'vvip', label: 'VVIP', color: '#9333EA' }, // no theme token for purple - left literal
];

type InputFieldProps = {
  label: string;
  placeholder: string;
  value: string;
  error?: string;
  onChangeText: (text: string) => void;
  keyboardType?: 'default' | 'email-address' | 'phone-pad' | 'numeric';
  multiline?: boolean;
  required?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  theme: ReturnType<typeof useAppTheme>;
};

const InputField = React.memo(
  ({ label, placeholder, value, error, onChangeText, keyboardType = 'default', multiline = false, required = false, autoCapitalize = 'words', theme }: InputFieldProps) => (
    <View style={{ marginBottom: 16 }}>
      <Text style={{ fontSize: 14, fontWeight: '600', color: theme.colors.text, marginBottom: 8 }}>
        {label}
        {required && <Text style={{ color: theme.colors.error }}> *</Text>}
      </Text>
      <TextInput
        style={[
          {
            backgroundColor: theme.colors.card, borderRadius: 12, padding: 14, fontSize: 15,
            color: theme.colors.text, borderWidth: 1, borderColor: theme.colors.border,
          },
          multiline && { minHeight: 80, textAlignVertical: 'top' },
          error && { borderColor: theme.colors.error },
        ]}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.textSecondary}
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        multiline={multiline}
        numberOfLines={multiline ? 3 : 1}
        autoCapitalize={autoCapitalize}
      />
      {error && <Text style={{ fontSize: 12, color: theme.colors.error, marginTop: 4 }}>{error}</Text>}
    </View>
  ),
);
InputField.displayName = 'InputField';

type PersonForm = { firstName: string; lastName: string; title: string; contact: string; photo: string | null };
type VehicleForm = CreateVipVehiclePayload;

const emptyVehicle: VehicleForm = {
  plate_number: '', vehicle_type: 'Sedan', vehicle_make: '', vehicle_model: '', vehicle_color: '',
  driver_name: '', driver_phone: '', vip_level: 'standard', parking_slot: '', notes: '',
} as VehicleForm;

const AddVipScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);
  const { id } = useLocalSearchParams<{ id?: string }>();
  const memberId = id ? parseInt(id, 10) : null;

  const { data: existingMember, isLoading: isLoadingMember } = useGetVipMemberByIdQuery(memberId!, { skip: !memberId });
  const { data: existingVehicle, isError: noExistingVehicle } = useGetVipVehicleByMemberQuery(memberId!, { skip: !memberId });

  const [createMember, { isLoading: isCreatingMember }] = useCreateVipMemberMutation();
  const [updateMember, { isLoading: isUpdatingMember }] = useUpdateVipMemberMutation();
  const [createVehicle, { isLoading: isCreatingVehicle }] = useCreateVipVehicleMutation();
  const [updateVehicle, { isLoading: isUpdatingVehicle }] = useUpdateVipVehicleMutation();

  const isSaving = isCreatingMember || isUpdatingMember || isCreatingVehicle || isUpdatingVehicle;

  const [person, setPerson] = useState<PersonForm>({ firstName: '', lastName: '', title: '', contact: '', photo: null });
  const [hasVehicle, setHasVehicle] = useState(false);
  const [vehicle, setVehicle] = useState<VehicleForm>(emptyVehicle);
  const [linkedVehicleId, setLinkedVehicleId] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (existingMember) {
      setPerson({
        firstName: existingMember.first_name, lastName: existingMember.last_name,
        title: existingMember.title || '', contact: existingMember.contact || '', photo: existingMember.photo || null,
      });
    }
  }, [existingMember]);

  useEffect(() => {
    if (existingVehicle) {
      setHasVehicle(true);
      setLinkedVehicleId(existingVehicle.id);
      setVehicle({
        plate_number: existingVehicle.plate_number, vehicle_type: existingVehicle.vehicle_type || 'Sedan',
        vehicle_make: existingVehicle.vehicle_make || '', vehicle_model: existingVehicle.vehicle_model || '',
        vehicle_color: existingVehicle.vehicle_color || '', driver_name: existingVehicle.driver_name || '',
        driver_phone: existingVehicle.driver_phone || '', vip_level: existingVehicle.vip_level || 'standard',
        parking_slot: existingVehicle.parking_slot || '', notes: existingVehicle.notes || '',
      } as VehicleForm);
    } else if (noExistingVehicle) {
      setLinkedVehicleId(null);
    }
  }, [existingVehicle, noExistingVehicle]);

  const handleImagePick = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images, allowsEditing: true, aspect: [1, 1], quality: 0.5, base64: true,
    });
    if (!result.canceled && result.assets?.[0]?.base64) {
      setPerson((p) => ({ ...p, photo: `data:image/jpeg;base64,${result.assets[0].base64}` }));
    }
  };

  const updatePersonField = useCallback((field: keyof PersonForm, value: string) => {
    setPerson((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }, []);

  const updateVehicleField = useCallback((field: keyof VehicleForm, value: string) => {
    setVehicle((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }, []);

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (!person.firstName.trim()) next.firstName = 'First name is required';
    if (!person.lastName.trim()) next.lastName = 'Last name is required';
    if (hasVehicle) {
      if (!vehicle.plate_number.trim()) next.plate_number = 'Plate number is required';
      if (!vehicle.vehicle_type) next.vehicle_type = 'Vehicle type is required';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;
    try {
      const memberPayload = {
        first_name: person.firstName.trim(), last_name: person.lastName.trim(),
        title: person.title.trim() || undefined, contact: person.contact.trim() || undefined,
        photo: person.photo || undefined,
      };
      const member = memberId
        ? await updateMember({ id: memberId, payload: memberPayload }).unwrap()
        : await createMember(memberPayload).unwrap();

      if (hasVehicle) {
        // Owner fields stay denormalized onto the vehicle too (not just the
        // vip_member_id link) - every existing screen that reads
        // vehicle.owner_name/phone/title directly (the vehicle list,
        // activity log, blacklist checks) keeps working unchanged.
        const vehiclePayload: CreateVipVehiclePayload = {
          ...vehicle,
          vip_member_id: member.id,
          owner_name: `${person.firstName.trim()} ${person.lastName.trim()}`.trim(),
          owner_phone: person.contact.trim() || undefined,
          owner_title: person.title.trim() || undefined,
        };
        try {
          if (linkedVehicleId) {
            await updateVehicle({ id: linkedVehicleId, ...vehiclePayload }).unwrap();
          } else {
            await createVehicle(vehiclePayload).unwrap();
          }
        } catch (vehicleError: any) {
          // The person record is already safely saved by this point - never
          // let a vehicle-side failure look like the whole save failed.
          Alert.alert(
            'VIP Saved, Vehicle Not Saved',
            `${person.firstName} was saved, but the vehicle could not be: ${vehicleError?.data?.message || 'unknown error'}`,
          );
          router.back();
          return;
        }
      }

      Alert.alert('Success', memberId ? 'VIP updated successfully.' : 'VIP registered successfully.');
      router.back();
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Could not save this VIP.');
    }
  };

  if (isLoadingMember) {
    return (
      <ScreenContainer edges={['top']}>
        <AppHeader title="VIP Registry" showBackButton userAvatar={user?.avatar} />
        <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 40 }} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader
        title={memberId ? 'Edit VIP' : 'VIP Registry'}
        subtitle={memberId ? 'Update VIP Details' : 'New Access Profile'}
        icon="star"
        showBackButton
        userAvatar={user?.avatar}
      />

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.avatarSection}>
            <TouchableOpacity style={styles.avatarPicker} onPress={handleImagePick} accessibilityLabel="Upload VIP photo" accessibilityRole="button">
              {person.photo ? <Image source={{ uri: person.photo }} style={styles.avatarImg} /> : <Ionicons name="camera" size={32} color={theme.colors.textSecondary} />}
              <View style={[styles.editBadge, { backgroundColor: theme.colors.primary }]}><Ionicons name="pencil" size={12} color={theme.colors.white} /></View>
            </TouchableOpacity>
            <Text style={styles.avatarHint}>Tap to upload VIP photo</Text>
          </View>

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Profile Details</Text>
            <InputField label="First Name" placeholder="John" value={person.firstName} error={errors.firstName} onChangeText={(t) => updatePersonField('firstName', t)} theme={theme} required />
            <InputField label="Last Name" placeholder="Doe" value={person.lastName} error={errors.lastName} onChangeText={(t) => updatePersonField('lastName', t)} theme={theme} required />
            <InputField label="Title" placeholder="e.g. Foreign Dignitary" value={person.title} error={errors.title} onChangeText={(t) => updatePersonField('title', t)} theme={theme} />
            <InputField label="Contact" placeholder="Email or Phone Number" value={person.contact} error={errors.contact} onChangeText={(t) => updatePersonField('contact', t)} theme={theme} />
          </View>

          <TouchableOpacity
            style={styles.vehicleToggleRow}
            onPress={() => setHasVehicle((v) => !v)}
            accessibilityLabel={hasVehicle ? 'Remove vehicle for this VIP' : 'Add a vehicle for this VIP'}
            accessibilityRole="switch"
            accessibilityState={{ checked: hasVehicle }}
          >
            <View style={[styles.checkbox, hasVehicle && { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }]}>
              {hasVehicle && <Ionicons name="checkmark" size={16} color={theme.colors.white} />}
            </View>
            <Text style={styles.vehicleToggleText}>This VIP has a vehicle</Text>
          </TouchableOpacity>

          {hasVehicle && (
            <>
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Vehicle Information</Text>
                <InputField label="Plate Number" placeholder="Enter plate number" value={vehicle.plate_number} error={errors.plate_number} onChangeText={(t) => updateVehicleField('plate_number', t)} autoCapitalize="characters" theme={theme} required />

                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Vehicle Type<Text style={{ color: theme.colors.error }}> *</Text></Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                    <View style={styles.chipContainer}>
                      {VEHICLE_TYPES.map((type) => (
                        <TouchableOpacity
                          key={type}
                          style={[styles.chip, vehicle.vehicle_type === type && styles.chipActive]}
                          onPress={() => updateVehicleField('vehicle_type', type)}
                          accessibilityLabel={`Vehicle type: ${type}${vehicle.vehicle_type === type ? ', selected' : ''}`}
                          accessibilityRole="button"
                        >
                          <Text style={[styles.chipText, vehicle.vehicle_type === type && styles.chipTextActive]}>{type}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </ScrollView>
                </View>

                <View style={styles.row}>
                  <View style={styles.halfInput}>
                    <InputField label="Make" placeholder="e.g. Toyota" value={vehicle.vehicle_make || ''} onChangeText={(t) => updateVehicleField('vehicle_make', t)} theme={theme} />
                  </View>
                  <View style={styles.halfInput}>
                    <InputField label="Model" placeholder="e.g. Camry" value={vehicle.vehicle_model || ''} onChangeText={(t) => updateVehicleField('vehicle_model', t)} theme={theme} />
                  </View>
                </View>
                <InputField label="Color" placeholder="e.g. Black" value={vehicle.vehicle_color || ''} onChangeText={(t) => updateVehicleField('vehicle_color', t)} theme={theme} />
              </View>

              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Driver Information (Optional)</Text>
                <View style={styles.row}>
                  <View style={styles.halfInput}>
                    <InputField label="Driver Name" placeholder="Driver's name" value={vehicle.driver_name || ''} onChangeText={(t) => updateVehicleField('driver_name', t)} theme={theme} />
                  </View>
                  <View style={styles.halfInput}>
                    <InputField label="Driver Phone" placeholder="Phone" value={vehicle.driver_phone || ''} onChangeText={(t) => updateVehicleField('driver_phone', t)} keyboardType="phone-pad" theme={theme} />
                  </View>
                </View>
              </View>

              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Access Level</Text>
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>VIP Level</Text>
                  <View style={styles.vipLevelContainer}>
                    {VIP_LEVELS.map((level) => {
                      const levelColor = level.value === 'standard' ? theme.colors.info : level.value === 'priority' ? theme.colors.warning : level.color;
                      return (
                        <TouchableOpacity
                          key={level.value}
                          style={[styles.vipLevelBtn, vehicle.vip_level === level.value && { backgroundColor: levelColor, borderColor: levelColor }]}
                          onPress={() => updateVehicleField('vip_level', level.value)}
                          accessibilityLabel={`VIP level: ${level.label}${vehicle.vip_level === level.value ? ', selected' : ''}`}
                          accessibilityRole="button"
                        >
                          <Text style={[styles.vipLevelText, vehicle.vip_level === level.value && styles.vipLevelTextActive]}>{level.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
                <InputField label="Reserved Parking Slot" placeholder="e.g. VIP-A1" value={vehicle.parking_slot || ''} onChangeText={(t) => updateVehicleField('parking_slot', t)} autoCapitalize="characters" theme={theme} />
              </View>

              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Additional Notes</Text>
                <InputField label="Notes" placeholder="Any additional information..." value={vehicle.notes || ''} onChangeText={(t) => updateVehicleField('notes', t)} multiline theme={theme} />
              </View>
            </>
          )}

          <TouchableOpacity
            style={[styles.submitBtn, isSaving && { opacity: 0.6 }]}
            onPress={handleSubmit}
            disabled={isSaving}
            accessibilityLabel={isSaving ? 'Saving VIP' : memberId ? 'Update VIP' : 'Register VIP'}
            accessibilityRole="button"
          >
            {isSaving ? <ActivityIndicator color={theme.colors.white} /> : (
              <>
                <Ionicons name="shield-checkmark" size={20} color={theme.colors.white} />
                <Text style={styles.submitBtnText}>{memberId ? 'UPDATE VIP' : 'REGISTER VIP'}</Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
};

const createStyles = (theme: ReturnType<typeof useAppTheme>) => StyleSheet.create({
  scrollContent: { padding: 20, paddingBottom: 48 },
  avatarSection: { alignItems: 'center', marginBottom: 24 },
  avatarPicker: { width: 100, height: 100, borderRadius: 50, backgroundColor: theme.colors.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: theme.colors.border, elevation: 4 },
  avatarImg: { width: 100, height: 100, borderRadius: 50 },
  editBadge: { position: 'absolute', bottom: 0, right: 0, width: 28, height: 28, borderRadius: 14, justifyContent: 'center', alignItems: 'center', borderWidth: 3, borderColor: theme.colors.white },
  avatarHint: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 12, fontWeight: '600' },
  section: { marginBottom: 24 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text, marginBottom: 16 },
  inputGroup: { marginBottom: 16 },
  inputLabel: { fontSize: 14, fontWeight: '600', color: theme.colors.text, marginBottom: 8 },
  row: { flexDirection: 'row', gap: 12 },
  halfInput: { flex: 1 },
  vehicleToggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 20 },
  checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: theme.colors.border, justifyContent: 'center', alignItems: 'center' },
  vehicleToggleText: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  chipContainer: { flexDirection: 'row', gap: 8, paddingVertical: 4 },
  chip: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 14, fontWeight: '600', color: theme.colors.textSecondary },
  chipTextActive: { color: theme.colors.white },
  vipLevelContainer: { flexDirection: 'row', gap: 12 },
  vipLevelBtn: { flex: 1, paddingVertical: 14, borderRadius: 12, backgroundColor: theme.colors.card, borderWidth: 2, borderColor: theme.colors.border, alignItems: 'center' },
  vipLevelText: { fontSize: 14, fontWeight: '700', color: theme.colors.textSecondary },
  vipLevelTextActive: { color: theme.colors.white },
  // '#111827' (light mode only) is an intentional fixed-contrast override, same
  // as the screen this replaces - deliberately near-black in light mode.
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.isDark ? theme.colors.primary : '#111827', padding: 18, borderRadius: 16, marginTop: 8 },
  submitBtnText: { color: theme.colors.white, fontWeight: '900', fontSize: 15, letterSpacing: 1 },
});

export default AddVipScreen;
