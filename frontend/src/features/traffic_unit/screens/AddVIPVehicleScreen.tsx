import React, { useState } from 'react';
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
import { router } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import {
  useCreateVipVehicleMutation,
  CreateVipVehiclePayload,
} from '../../../state/features/apiSlice';

const VEHICLE_TYPES = ['Sedan', 'SUV', 'Van', 'Bus', 'Motorcycle', 'Truck', 'Other'];
const VIP_LEVELS = [
  { value: 'standard', label: 'Standard', color: '#3B82F6' },
  { value: 'priority', label: 'Priority', color: '#F59E0B' },
  { value: 'vvip', label: 'VVIP', color: '#9333EA' },
];

const AddVIPVehicleScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [createVehicle, { isLoading }] = useCreateVipVehicleMutation();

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

  const updateField = (field: keyof CreateVipVehiclePayload, value: string | boolean) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: '' }));
    }
  };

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
      await createVehicle(formData).unwrap();
      Alert.alert('Success', 'VIP vehicle registered successfully.', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Failed to register vehicle.');
    }
  };

  const InputField = ({
    label,
    field,
    placeholder,
    keyboardType = 'default',
    multiline = false,
    required = false,
  }: {
    label: string;
    field: keyof CreateVipVehiclePayload;
    placeholder: string;
    keyboardType?: 'default' | 'email-address' | 'phone-pad' | 'numeric';
    multiline?: boolean;
    required?: boolean;
  }) => (
    <View style={styles.inputGroup}>
      <Text style={styles.inputLabel}>
        {label}
        {required && <Text style={styles.required}> *</Text>}
      </Text>
      <TextInput
        style={[styles.input, multiline && styles.multilineInput, errors[field] && styles.inputError]}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.textSecondary}
        value={formData[field] as string}
        onChangeText={(text) => updateField(field, text)}
        keyboardType={keyboardType}
        multiline={multiline}
        numberOfLines={multiline ? 3 : 1}
        autoCapitalize={field === 'owner_email' ? 'none' : 'words'}
      />
      {errors[field] && <Text style={styles.errorText}>{errors[field]}</Text>}
    </View>
  );

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Add VIP Vehicle" subtitle="Register New Vehicle" icon="car-sport" showBackButton />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.container}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Vehicle Information */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Vehicle Information</Text>

            <InputField
              label="Plate Number"
              field="plate_number"
              placeholder="Enter plate number"
              required
            />

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>
                Vehicle Type<Text style={styles.required}> *</Text>
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.chipContainer}>
                  {VEHICLE_TYPES.map((type) => (
                    <TouchableOpacity
                      key={type}
                      style={[styles.chip, formData.vehicle_type === type && styles.chipActive]}
                      onPress={() => updateField('vehicle_type', type)}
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
                <InputField label="Make" field="vehicle_make" placeholder="e.g. Toyota" />
              </View>
              <View style={styles.halfInput}>
                <InputField label="Model" field="vehicle_model" placeholder="e.g. Camry" />
              </View>
            </View>

            <InputField label="Color" field="vehicle_color" placeholder="e.g. Black" />
          </View>

          {/* Owner Information */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Owner Information</Text>

            <InputField
              label="Owner Name"
              field="owner_name"
              placeholder="Full name"
              required
            />

            <InputField label="Title" field="owner_title" placeholder="e.g. Pastor, Bishop" />

            <InputField
              label="Affiliation"
              field="owner_affiliation"
              placeholder="Department or Ministry"
            />

            <View style={styles.row}>
              <View style={styles.halfInput}>
                <InputField
                  label="Phone"
                  field="owner_phone"
                  placeholder="Phone number"
                  keyboardType="phone-pad"
                />
              </View>
              <View style={styles.halfInput}>
                <InputField
                  label="Email"
                  field="owner_email"
                  placeholder="Email address"
                  keyboardType="email-address"
                />
              </View>
            </View>
          </View>

          {/* Driver Information (Optional) */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Driver Information (Optional)</Text>

            <View style={styles.row}>
              <View style={styles.halfInput}>
                <InputField label="Driver Name" field="driver_name" placeholder="Driver's name" />
              </View>
              <View style={styles.halfInput}>
                <InputField
                  label="Driver Phone"
                  field="driver_phone"
                  placeholder="Phone"
                  keyboardType="phone-pad"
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
                {VIP_LEVELS.map((level) => (
                  <TouchableOpacity
                    key={level.value}
                    style={[
                      styles.vipLevelBtn,
                      formData.vip_level === level.value && {
                        backgroundColor: level.color,
                        borderColor: level.color,
                      },
                    ]}
                    onPress={() => updateField('vip_level', level.value)}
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
                ))}
              </View>
            </View>

            <InputField
              label="Reserved Parking Slot"
              field="parking_slot"
              placeholder="e.g. VIP-A1"
            />
          </View>

          {/* Notes */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Additional Notes</Text>
            <InputField
              label="Notes"
              field="notes"
              placeholder="Any additional information..."
              multiline
            />
          </View>

          {/* Submit Button */}
          <TouchableOpacity
            style={[styles.submitBtn, isLoading && styles.submitBtnDisabled]}
            onPress={handleSubmit}
            disabled={isLoading}
          >
            {isLoading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="checkmark-circle" size={20} color="#FFFFFF" />
                <Text style={styles.submitBtnText}>Register Vehicle</Text>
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
      color: '#EF4444',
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
      borderColor: '#EF4444',
    },
    errorText: {
      fontSize: 12,
      color: '#EF4444',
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
      color: '#FFFFFF',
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
      color: '#FFFFFF',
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
      color: '#FFFFFF',
    },
  });

export default AddVIPVehicleScreen;
