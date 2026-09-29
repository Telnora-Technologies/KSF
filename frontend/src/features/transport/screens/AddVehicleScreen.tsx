import React, { useCallback, useState } from 'react'
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { router } from 'expo-router'
import { useSelector } from 'react-redux'

import { useCreateTransportVehicleMutation } from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'
import { RootState } from '../../../state/store'
import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'

const VEHICLE_TYPES = ['bus', 'van', 'car'] as const

// Drivers are external people the org hires/contracts, not app users (see
// project-workforce-meaning) - so this is plain name + phone text, the same
// identification pattern used for workforce records, not a picker over app
// accounts. Tying a driver to their vehicle here is what lets a dispatcher
// tell 1,000 near-identical buses apart at a glance when assigning routes.
const AddVehicleScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { user } = useSelector((state: RootState) => state.auth)

  const [plateNumber, setPlateNumber] = useState('')
  const [vehicleType, setVehicleType] = useState<(typeof VEHICLE_TYPES)[number]>('bus')
  const [make, setMake] = useState('')
  const [model, setModel] = useState('')
  const [color, setColor] = useState('')
  const [capacity, setCapacity] = useState('')
  const [driverName, setDriverName] = useState('')
  const [driverPhone, setDriverPhone] = useState('')
  const [notes, setNotes] = useState('')

  const [createVehicle, { isLoading }] = useCreateTransportVehicleMutation()

  const canSubmit = plateNumber.trim().length > 0 && make.trim().length > 0 && model.trim().length > 0 && Number(capacity) > 0

  const handleSubmit = useCallback(async () => {
    if (!canSubmit) {
      Alert.alert('Missing details', 'Plate number, make, model and a capacity greater than 0 are required.')
      return
    }
    try {
      await createVehicle({
        plate_number: plateNumber.trim(),
        vehicle_type: vehicleType,
        make: make.trim(),
        model: model.trim(),
        color: color.trim() || undefined,
        capacity: Number(capacity),
        driver_name: driverName.trim() || undefined,
        driver_phone: driverPhone.trim() || undefined,
        notes: notes.trim() || undefined,
      }).unwrap()
      Alert.alert('Vehicle added', `${plateNumber.trim()} has been added to the fleet.`, [
        { text: 'OK', onPress: () => router.back() },
      ])
    } catch (error: any) {
      console.error('Failed to create vehicle:', error)
      Alert.alert('Could not add vehicle', error?.data?.message || 'Please try again.')
    }
  }, [canSubmit, createVehicle, plateNumber, vehicleType, make, model, color, capacity, driverName, driverPhone, notes])

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Add Vehicle" subtitle="Fleet" icon="bus" showBackButton userAvatar={user?.avatar} />
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={80}
      >
        <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.sectionTitle}>Vehicle</Text>

          <Text style={styles.label}>Plate Number *</Text>
          <TextInput
            value={plateNumber}
            onChangeText={setPlateNumber}
            placeholder="e.g. ABC-123XY"
            placeholderTextColor={theme.colors.textSecondary}
            style={styles.input}
            autoCapitalize="characters"
          />

          <Text style={styles.label}>Vehicle Type</Text>
          <View style={styles.typeRow}>
            {VEHICLE_TYPES.map((type) => (
              <TouchableOpacity
                key={type}
                style={[styles.typeButton, vehicleType === type && styles.typeButtonActive]}
                onPress={() => setVehicleType(type)}
                accessibilityLabel={`Vehicle type ${type}`}
                accessibilityRole="button"
              >
                <Text style={[styles.typeButtonText, vehicleType === type && styles.typeButtonTextActive]}>
                  {type.toUpperCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.row}>
            <View style={styles.rowItem}>
              <Text style={styles.label}>Make *</Text>
              <TextInput
                value={make}
                onChangeText={setMake}
                placeholder="e.g. Toyota"
                placeholderTextColor={theme.colors.textSecondary}
                style={styles.input}
              />
            </View>
            <View style={styles.rowItem}>
              <Text style={styles.label}>Model *</Text>
              <TextInput
                value={model}
                onChangeText={setModel}
                placeholder="e.g. Hiace"
                placeholderTextColor={theme.colors.textSecondary}
                style={styles.input}
              />
            </View>
          </View>

          <View style={styles.row}>
            <View style={styles.rowItem}>
              <Text style={styles.label}>Color</Text>
              <TextInput
                value={color}
                onChangeText={setColor}
                placeholder="e.g. White"
                placeholderTextColor={theme.colors.textSecondary}
                style={styles.input}
              />
            </View>
            <View style={styles.rowItem}>
              <Text style={styles.label}>Capacity (seats) *</Text>
              <TextInput
                value={capacity}
                onChangeText={setCapacity}
                placeholder="e.g. 18"
                placeholderTextColor={theme.colors.textSecondary}
                style={styles.input}
                keyboardType="number-pad"
              />
            </View>
          </View>

          <Text style={styles.sectionTitle}>Driver</Text>
          <Text style={styles.helperText}>
            Drivers are outside contractors, not app users - just their name and phone number.
          </Text>

          <Text style={styles.label}>Driver Name</Text>
          <TextInput
            value={driverName}
            onChangeText={setDriverName}
            placeholder="e.g. John Doe"
            placeholderTextColor={theme.colors.textSecondary}
            style={styles.input}
          />

          <Text style={styles.label}>Driver Phone</Text>
          <TextInput
            value={driverPhone}
            onChangeText={setDriverPhone}
            placeholder="e.g. +234 800 000 0000"
            placeholderTextColor={theme.colors.textSecondary}
            style={styles.input}
            keyboardType="phone-pad"
          />

          <Text style={styles.label}>Notes</Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="Optional"
            placeholderTextColor={theme.colors.textSecondary}
            style={[styles.input, styles.notesInput]}
            multiline
          />

          <TouchableOpacity
            style={[styles.submitButton, (!canSubmit || isLoading) && styles.submitButtonDisabled]}
            onPress={handleSubmit}
            disabled={!canSubmit || isLoading}
            accessibilityLabel="Add vehicle to fleet"
            accessibilityRole="button"
          >
            <Text style={styles.submitButtonText}>{isLoading ? 'Adding…' : 'Add Vehicle to Fleet'}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  )
}

const createStyles = (theme: ReturnType<typeof useAppTheme>) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.colors.background },
    content: { padding: 16, paddingBottom: 40, gap: 4 },
    sectionTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text, marginTop: 12, marginBottom: 4 },
    helperText: { fontSize: 12, color: theme.colors.textSecondary, marginBottom: 8 },
    label: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary, marginTop: 10, marginBottom: 6 },
    input: {
      backgroundColor: theme.colors.card,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: theme.colors.border,
      paddingHorizontal: 12,
      paddingVertical: 12,
      fontSize: 14,
      color: theme.colors.text,
    },
    notesInput: { minHeight: 70, textAlignVertical: 'top' },
    row: { flexDirection: 'row', gap: 12 },
    rowItem: { flex: 1 },
    typeRow: { flexDirection: 'row', gap: 8 },
    typeButton: {
      flex: 1,
      paddingVertical: 10,
      borderRadius: 8,
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.border,
      alignItems: 'center',
    },
    typeButtonActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
    typeButtonText: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
    typeButtonTextActive: { color: theme.colors.white },
    submitButton: {
      marginTop: 24,
      backgroundColor: theme.colors.primary,
      borderRadius: 10,
      paddingVertical: 14,
      alignItems: 'center',
    },
    submitButtonDisabled: { opacity: 0.5 },
    submitButtonText: { color: theme.colors.white, fontSize: 14, fontWeight: '700' },
  })

export default AddVehicleScreen
