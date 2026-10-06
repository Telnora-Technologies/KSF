import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router , useLocalSearchParams } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import {
  useCreateVipVehicleMutation,
  useUpdateVipVehicleMutation,
  useGetVipVehicleByIdQuery,
  CreateVipVehiclePayload,
} from '../../../state/features/apiSlice';

const VEHICLE_TYPES = ['Sedan', 'SUV', 'Van', 'Bus', 'Motorcycle', 'Truck', 'Other'];
// The 'standard'/'priority' entries' `color` here is never actually read -
// the render below substitutes theme.colors.info/warning for those two and
// falls back to this literal only for 'vvip', which has no theme token.
const VIP_LEVELS = [
  { value: 'standard', label: 'Standard', color: '#3B82F6' },
  { value: 'priority', label: 'Priority', color: '#F59E0B' },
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
  ({
    label,
    placeholder,
    value,
    error,
    onChangeText,
    keyboardType = 'default',
    multiline = false,
    required = false,
    autoCapitalize = 'words',
    theme,
  }: InputFieldProps) => {
    return (
      <View style={{ marginBottom: 16 }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: theme.colors.text, marginBottom: 8 }}>
          {label}
          {required && <Text style={{ color: theme.colors.error }}> *</Text>}
        </Text>
        <TextInput
          style={[
            {
              backgroundColor: theme.colors.card,
              borderRadius: 12,
              padding: 14,
              fontSize: 15,
              color: theme.colors.text,
              borderWidth: 1,
              borderColor: theme.colors.border,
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
    );
  },
);

InputField.displayName = 'InputField';

const AddVIPVehicleScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { id } = useLocalSearchParams();
  const vehicleId = id ? parseInt(id as string, 10) : null;

  const { data: existingVehicle, isLoading: isLoadingVehicle } = useGetVipVehicleByIdQuery(vehicleId!, {
    skip: !vehicleId,
  });

  const [createVehicle, { isLoading: isCreating }] = useCreateVipVehicleMutation();
  const [updateVehicle, { isLoading: isUpdating }] = useUpdateVipVehicleMutation();

  const isLoading = isCreating || isUpdating || isLoadingVehicle;

  const [formData, setFormData] = useState<CreateVipVehiclePayload>({
    plate_number: '',
    vehicle_type: 'Sedan',
    vehicle_make: '',
    vehicle_model: '',
    vehicle_color: '',
    owner_name: '',
    owner_phone: '',
    owner_email: '',
    owner_title: '',
    owner_affiliation: '',
    driver_name: '',
    driver_phone: '',
    vip_level: 'standard',
    parking_slot: '',
    notes: '',
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  React.useEffect(() => {
    if (existingVehicle) {
      setFormData({
        plate_number: existingVehicle.plate_number,
        vehicle_type: existingVehicle.vehicle_type || 'Sedan',
        vehicle_make: existingVehicle.vehicle_make || '',
        vehicle_model: existingVehicle.vehicle_model || '',
        vehicle_color: existingVehicle.vehicle_color || '',
        owner_name: existingVehicle.owner_name,
        owner_phone: existingVehicle.owner_phone || '',
        owner_email: existingVehicle.owner_email || '',
        owner_title: existingVehicle.owner_title || '',
        owner_affiliation: existingVehicle.owner_affiliation || '',
        driver_name: existingVehicle.driver_name || '',
        driver_phone: existingVehicle.driver_phone || '',
        vip_level: existingVehicle.vip_level || 'standard',
        parking_slot: existingVehicle.parking_slot || '',
        notes: existingVehicle.notes || '',
      });
    }
  }, [existingVehicle]);

  const updateField = useCallback(
    (field: keyof CreateVipVehiclePayload, value: string) => {
      setFormData((prev) => ({ ...prev, [field]: value }));
      setErrors((prev) => {
        if (!prev[field]) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    },
    [],
  );

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.plate_number.trim()) {
      newErrors.plate_number = 'Plate number is required';
    }
    if (!formData.owner_name.trim()) {
      newErrors.owner_name = 'Owner name is required';
    }
    if (!formData.vehicle_type) {
      newErrors.vehicle_type = 'Vehicle type is required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async () => {
    if (!validate()) return;

    try {
      if (vehicleId) {
        // The server rewrites the whole record on an update, and this form only has some
        // of the fields: send the rest back as they are, or they get blanked (the link to
        // the VIP directory, expiry, access areas, motorcade, tags, photo...).
        const keep = (existingVehicle || {}) as any;
        await updateVehicle({
          id: vehicleId,
          vip_member_id: keep.vip_member_id,
          expires_at: keep.expires_at,
          access_areas: keep.access_areas,
          is_motorcade: keep.is_motorcade,
          motorcade_id: keep.motorcade_id,
          owner_address: keep.owner_address,
          vehicle_year: keep.vehicle_year,
          tags: keep.tags,
          photo: keep.photo,
          ...formData,
        } as any).unwrap();
        Alert.alert('Success', 'VIP vehicle updated successfully.', [
          { text: 'OK', onPress: () => router.back() },
        ]);
      } else {
        await createVehicle(formData).unwrap();
        Alert.alert('Success', 'VIP vehicle registered successfully.', [
          { text: 'OK', onPress: () => router.back() },
        ]);
      }
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Operation failed.');
    }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader
        title={vehicleId ? "Edit VIP Vehicle" : "Add VIP Vehicle"}
        subtitle={vehicleId ? "Update Vehicle Details" : "Register New Vehicle"}
        icon="car-sport"
        showBackButton
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.container}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Vehicle Information */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Vehicle Information</Text>

            <InputField
              label="Plate Number"
              placeholder="Enter plate number"
              value={formData.plate_number}
              error={errors.plate_number}
              onChangeText={(text) => updateField('plate_number', text)}
              autoCapitalize="characters"
              theme={theme}
              required
            />

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>
                Vehicle Type<Text style={styles.required}> *</Text>
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <View style={styles.chipContainer}>
                  {VEHICLE_TYPES.map((type) => (
                    <TouchableOpacity
                      key={type}
                      style={[styles.chip, formData.vehicle_type === type && styles.chipActive]}
                      onPress={() => updateField('vehicle_type', type)}
                      accessibilityLabel={`Vehicle type: ${type}${formData.vehicle_type === type ? ', selected' : ''}`}
                      accessibilityRole="button"
                    >
                      <Text
                        style={[styles.chipText, formData.vehicle_type === type && styles.chipTextActive]}
                      >
                        {type}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>
            </View>

            <View style={styles.row}>
              <View style={styles.halfInput}>
                <InputField
                  label="Make"
                  placeholder="e.g. Toyota"
                  value={formData.vehicle_make || ''}
                  error={errors.vehicle_make}
                  onChangeText={(text) => updateField('vehicle_make', text)}
                  theme={theme}
                />
              </View>
              <View style={styles.halfInput}>
                <InputField
                  label="Model"
                  placeholder="e.g. Camry"
                  value={formData.vehicle_model || ''}
                  error={errors.vehicle_model}
                  onChangeText={(text) => updateField('vehicle_model', text)}
                  theme={theme}
                />
              </View>
            </View>

            <InputField
              label="Color"
              placeholder="e.g. Black"
              value={formData.vehicle_color || ''}
              error={errors.vehicle_color}
              onChangeText={(text) => updateField('vehicle_color', text)}
              theme={theme}
            />
          </View>

          {/* Owner Information */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Owner Information</Text>

            <InputField
              label="Owner Name"
              placeholder="Full name"
              value={formData.owner_name}
              error={errors.owner_name}
              onChangeText={(text) => updateField('owner_name', text)}
              theme={theme}
              required
            />

            <InputField
              label="Title"
              placeholder="e.g. Pastor, Bishop"
              value={formData.owner_title || ''}
              error={errors.owner_title}
              onChangeText={(text) => updateField('owner_title', text)}
              theme={theme}
            />

            <InputField
              label="Affiliation"
              placeholder="Department or Ministry"
              value={formData.owner_affiliation || ''}
              error={errors.owner_affiliation}
              onChangeText={(text) => updateField('owner_affiliation', text)}
              theme={theme}
            />

            <View style={styles.row}>
              <View style={styles.halfInput}>
                <InputField
                  label="Phone"
                  placeholder="Phone number"
                  value={formData.owner_phone || ''}
                  error={errors.owner_phone}
                  onChangeText={(text) => updateField('owner_phone', text)}
                  keyboardType="phone-pad"
                  theme={theme}
                />
              </View>
              <View style={styles.halfInput}>
                <InputField
                  label="Email"
                  placeholder="Email address"
                  value={formData.owner_email || ''}
                  error={errors.owner_email}
                  onChangeText={(text) => updateField('owner_email', text)}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  theme={theme}
                />
              </View>
            </View>
          </View>

          {/* Driver Information (Optional) */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Driver Information (Optional)</Text>

            <View style={styles.row}>
              <View style={styles.halfInput}>
                <InputField
                  label="Driver Name"
                  placeholder="Driver's name"
                  value={formData.driver_name || ''}
                  error={errors.driver_name}
                  onChangeText={(text) => updateField('driver_name', text)}
                  theme={theme}
                />
              </View>
              <View style={styles.halfInput}>
                <InputField
                  label="Driver Phone"
                  placeholder="Phone"
                  value={formData.driver_phone || ''}
                  error={errors.driver_phone}
                  onChangeText={(text) => updateField('driver_phone', text)}
                  keyboardType="phone-pad"
                  theme={theme}
                />
              </View>
            </View>
          </View>

          {/* VIP Level & Parking */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Access Level</Text>

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>VIP Level</Text>
              <View style={styles.vipLevelContainer}>
                {VIP_LEVELS.map((level) => {
                  // 'standard' and 'priority' reuse the theme's invariant
                  // info/warning tokens (same hex in light and dark mode);
                  // 'vvip' has no theme token for purple, so it stays literal.
                  const levelColor =
                    level.value === 'standard'
                      ? theme.colors.info
                      : level.value === 'priority'
                        ? theme.colors.warning
                        : level.color;
                  return (
                  <TouchableOpacity
                    key={level.value}
                    style={[
                      styles.vipLevelBtn,
                      formData.vip_level === level.value && {
                        backgroundColor: levelColor,
                        borderColor: levelColor,
                      },
                    ]}
                    onPress={() => updateField('vip_level', level.value)}
                    accessibilityLabel={`VIP level: ${level.label}${formData.vip_level === level.value ? ', selected' : ''}`}
                    accessibilityRole="button"
                  >
                    <Text
                      style={[
                        styles.vipLevelText,
                        formData.vip_level === level.value && styles.vipLevelTextActive,
                      ]}
                    >
                      {level.label}
                    </Text>
                  </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <InputField
              label="Reserved Parking Slot"
              placeholder="e.g. VIP-A1"
              value={formData.parking_slot || ''}
              error={errors.parking_slot}
              onChangeText={(text) => updateField('parking_slot', text)}
              autoCapitalize="characters"
              theme={theme}
            />
          </View>

          {/* Notes */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Additional Notes</Text>
            <InputField
              label="Notes"
              placeholder="Any additional information..."
              value={formData.notes || ''}
              error={errors.notes}
              onChangeText={(text) => updateField('notes', text)}
              multiline
              theme={theme}
            />
          </View>

          {/* Submit Button */}
          <TouchableOpacity
            style={[styles.submitBtn, isLoading && styles.submitBtnDisabled]}
            onPress={handleSubmit}
            disabled={isLoading}
            accessibilityLabel={isLoading ? 'Saving vehicle' : vehicleId ? 'Update vehicle' : 'Register vehicle'}
            accessibilityRole="button"
          >
            {isLoading ? (
              <ActivityIndicator color={theme.colors.white} />
            ) : (
              <>
                <Ionicons name="checkmark-circle" size={20} color={theme.colors.white} />
                <Text style={styles.submitBtnText}>{vehicleId ? "Update Vehicle" : "Register Vehicle"}</Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
};

const createStyles = (theme: any) =>
  StyleSheet.create({
    container: {
      flex: 1,
    },
    scrollView: {
      flex: 1,
    },
    scrollContent: {
      padding: 20,
      paddingBottom: 100,
    },
    section: {
      marginBottom: 24,
    },
    sectionTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: theme.colors.text,
      marginBottom: 16,
    },
    inputGroup: {
      marginBottom: 16,
    },
    inputLabel: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.colors.text,
      marginBottom: 8,
    },
    required: {
      color: theme.colors.error,
    },
    input: {
      backgroundColor: theme.colors.card,
      borderRadius: 12,
      padding: 14,
      fontSize: 15,
      color: theme.colors.text,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    multilineInput: {
      minHeight: 80,
      textAlignVertical: 'top',
    },
    inputError: {
      borderColor: theme.colors.error,
    },
    errorText: {
      fontSize: 12,
      color: theme.colors.error,
      marginTop: 4,
    },
    row: {
      flexDirection: 'row',
      gap: 12,
    },
    halfInput: {
      flex: 1,
    },
    chipContainer: {
      flexDirection: 'row',
      gap: 8,
      paddingVertical: 4,
    },
    chip: {
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 20,
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    chipActive: {
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
    },
    chipText: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    chipTextActive: {
      color: theme.colors.white,
    },
    vipLevelContainer: {
      flexDirection: 'row',
      gap: 12,
    },
    vipLevelBtn: {
      flex: 1,
      paddingVertical: 14,
      borderRadius: 12,
      backgroundColor: theme.colors.card,
      borderWidth: 2,
      borderColor: theme.colors.border,
      alignItems: 'center',
    },
    vipLevelText: {
      fontSize: 14,
      fontWeight: '700',
      color: theme.colors.textSecondary,
    },
    vipLevelTextActive: {
      color: theme.colors.white,
    },
    submitBtn: {
      backgroundColor: theme.colors.primary,
      borderRadius: 12,
      paddingVertical: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      marginTop: 8,
    },
    submitBtnDisabled: {
      opacity: 0.6,
    },
    submitBtnText: {
      fontSize: 16,
      fontWeight: '700',
      color: theme.colors.white,
    },
  });

export default AddVIPVehicleScreen;
