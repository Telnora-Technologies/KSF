import React, { useMemo, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { router } from 'expo-router'
import { Picker } from '@react-native-picker/picker'

import { RootState } from '../../../state/store'
import { useCreateTransportProgramMutation, useGetProgramCreatableOperationsQuery } from '../../../state/features/apiSlice'
import { useAppTheme, AppTheme } from '../../../theme/useAppTheme'

const TransportCreateProgramScreen = () => {
  const theme = useAppTheme()
  const styles = useMemo(() => createStyles(theme), [theme])
  const { selectedRole } = useSelector((state: RootState) => state.auth)
  const [createProgram, { isLoading }] = useCreateTransportProgramMutation()
  const { data: creatableOperations = [], isLoading: isLoadingOperations } = useGetProgramCreatableOperationsQuery()

  const [name, setName] = useState('')
  const [venueName, setVenueName] = useState('')
  const [venueAddress, setVenueAddress] = useState('')
  const [pickupWindow, setPickupWindow] = useState('')
  const [returnWindow, setReturnWindow] = useState('')
  const [programDate, setProgramDate] = useState(new Date().toISOString().slice(0, 10))
  const [notes, setNotes] = useState('')
  const [selectedOperationId, setSelectedOperationId] = useState<string | null>(null)

  // C18b: was user?.role, not selectedRole - same mistake as C18.
  const canCreatePrograms = useMemo(() => {
    if (!selectedRole) return false
    return ['transport_lead', 'admin'].includes(selectedRole)
  }, [selectedRole])

  const handleCreateProgram = async () => {
    if (!canCreatePrograms) {
      Alert.alert('Access denied', 'You do not have permission to create transport programs.')
      return
    }

    if (!selectedOperationId) {
      Alert.alert('Error', 'Please select an operation.')
      return
    }

    if (!name.trim() || !venueName.trim() || !venueAddress.trim() || !pickupWindow.trim() || !returnWindow.trim() || !programDate.trim()) {
      Alert.alert('Error', 'Please fill in all required fields.')
      return
    }

    const parsedDate = new Date(`${programDate.trim()}T00:00:00`)
    if (Number.isNaN(parsedDate.getTime())) {
      Alert.alert('Error', 'Program date must be in YYYY-MM-DD format.')
      return
    }

    try {
      await createProgram({
        name: name.trim(),
        venue_name: venueName.trim(),
        venue_address: venueAddress.trim(),
        pickup_window: pickupWindow.trim(),
        return_window: returnWindow.trim(),
        program_date: parsedDate.toISOString(),
        notes: notes.trim() || undefined,
        operation_id: parseInt(selectedOperationId, 10),
      }).unwrap()

      Alert.alert('Success', 'Transport program created successfully.', [
        {
          text: 'OK',
          onPress: () => router.replace('/(app)/transportRoutesManagement'),
        },
      ])
    } catch {
      Alert.alert('Error', 'Failed to create transport program.')
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
            accessibilityLabel="Go back"
            accessibilityRole="button"
          >
            <Ionicons name="arrow-back" size={20} color={theme.colors.text} />
          </TouchableOpacity>
          <Text style={styles.title}>Create Transport Program</Text>
        </View>

        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Program Details</Text>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Operation *</Text>
            {isLoadingOperations ? (
              <ActivityIndicator color={theme.colors.primary} />
            ) : creatableOperations.length === 0 ? (
              <Text style={styles.helperText}>
                You are not the transport lead of any operation yet, so you cannot create a program.
              </Text>
            ) : (
              <View style={styles.pickerBox}>
                <Picker
                  selectedValue={selectedOperationId}
                  onValueChange={(value) => setSelectedOperationId(value)}
                  mode="dropdown"
                  dropdownIconColor={theme.colors.text}
                  style={{ color: theme.colors.text, backgroundColor: theme.isDark ? theme.colors.card : theme.colors.white }}
                  itemStyle={{ color: theme.colors.text }}
                >
                  <Picker.Item label="-- Choose Operation --" value={null} color={theme.colors.text} />
                  {creatableOperations.map((op) => (
                    <Picker.Item key={op.id} label={op.title} value={String(op.id)} color={theme.colors.text} />
                  ))}
                </Picker>
              </View>
            )}
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Program Name *</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="e.g., Sunday Service Pickup"
              placeholderTextColor={theme.colors.textSecondary}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Venue Name *</Text>
            <TextInput
              style={styles.input}
              value={venueName}
              onChangeText={setVenueName}
              placeholder="e.g., Main Auditorium"
              placeholderTextColor={theme.colors.textSecondary}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Venue Address *</Text>
            <TextInput
              style={[styles.input, styles.multilineInput]}
              value={venueAddress}
              onChangeText={setVenueAddress}
              placeholder="Enter venue address"
              placeholderTextColor={theme.colors.textSecondary}
              multiline
              numberOfLines={3}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Pickup Window *</Text>
            <TextInput
              style={styles.input}
              value={pickupWindow}
              onChangeText={setPickupWindow}
              placeholder="e.g., 06:30 - 08:30"
              placeholderTextColor={theme.colors.textSecondary}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Return Window *</Text>
            <TextInput
              style={styles.input}
              value={returnWindow}
              onChangeText={setReturnWindow}
              placeholder="e.g., 13:30 - 15:00"
              placeholderTextColor={theme.colors.textSecondary}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Program Date (YYYY-MM-DD) *</Text>
            <TextInput
              style={styles.input}
              value={programDate}
              onChangeText={setProgramDate}
              placeholder="e.g., 2026-04-12"
              placeholderTextColor={theme.colors.textSecondary}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Notes (Optional)</Text>
            <TextInput
              style={[styles.input, styles.multilineInput]}
              value={notes}
              onChangeText={setNotes}
              placeholder="Add any special coordination notes"
              placeholderTextColor={theme.colors.textSecondary}
              multiline
              numberOfLines={4}
            />
          </View>
        </View>

        <View style={styles.footer}>
          <TouchableOpacity
            style={styles.cancelButton}
            onPress={() => router.back()}
            disabled={isLoading}
            accessibilityLabel="Cancel"
            accessibilityRole="button"
          >
            <Text style={styles.cancelButtonText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.createButton, (isLoading || creatableOperations.length === 0) && styles.disabledButton]}
            onPress={handleCreateProgram}
            disabled={isLoading || creatableOperations.length === 0}
            accessibilityLabel="Create transport program"
            accessibilityRole="button"
          >
            {isLoading ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.createButtonText}>Create Program</Text>}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    container: {
      padding: 16,
      paddingBottom: 40,
      backgroundColor: theme.colors.background,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 16,
      gap: 10,
    },
    backButton: {
      width: 36,
      height: 36,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: theme.colors.border,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.card,
    },
    title: {
      fontSize: 20,
      fontWeight: '700',
      color: theme.colors.text,
    },
    formCard: {
      backgroundColor: theme.colors.card,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.colors.border,
      padding: 16,
      marginBottom: 18,
    },
    sectionTitle: {
      fontSize: 16,
      fontWeight: '700',
      color: theme.colors.text,
      marginBottom: 14,
    },
    inputGroup: {
      marginBottom: 14,
    },
    inputLabel: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.colors.text,
      marginBottom: 8,
    },
    input: {
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 12,
      fontSize: 15,
      color: theme.colors.text,
      // Deliberate subtle input-field shading distinct from theme.colors.card
      // in both modes (a translucent overlay on dark, a near-white tint on
      // light) — neither theme token reads right here, so left as literals.
      backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F9FAFB',
    },
    multilineInput: {
      textAlignVertical: 'top',
      minHeight: 84,
    },
    pickerBox: {
      backgroundColor: theme.colors.card,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: theme.colors.border,
      overflow: 'hidden',
    },
    helperText: {
      fontSize: 13,
      color: theme.colors.textSecondary,
      lineHeight: 18,
    },
    footer: {
      flexDirection: 'row',
      gap: 12,
    },
    cancelButton: {
      flex: 1,
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.card,
      borderRadius: 8,
      paddingVertical: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cancelButtonText: {
      color: theme.colors.text,
      fontWeight: '600',
      fontSize: 15,
    },
    createButton: {
      flex: 1,
      backgroundColor: theme.colors.primary,
      borderRadius: 8,
      paddingVertical: 14,
      alignItems: 'center',
      justifyContent: 'center',
    },
    disabledButton: {
      opacity: 0.7,
    },
    createButtonText: {
      color: theme.colors.white,
      fontWeight: '700',
      fontSize: 15,
    },
  })

export default TransportCreateProgramScreen
