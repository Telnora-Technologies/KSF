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
import { router } from 'expo-router'
import { Picker } from '@react-native-picker/picker'

import { useCreateTransportRouteMutation, useGetTransportProgramsQuery } from '../../../state/features/apiSlice'
import { useAppTheme, AppTheme } from '../../../theme/useAppTheme'

const CreateRouteScreen = () => {
  const theme = useAppTheme()
  const styles = useMemo(() => createStyles(theme), [theme])
  const [createRoute, { isLoading }] = useCreateTransportRouteMutation()
  // Every program a Lead can currently pick a route into, not just an
  // already-active one — a route is normally set up before pickup starts.
  const { data: programs = [], isLoading: isLoadingPrograms } = useGetTransportProgramsQuery({})

  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [meetingPointAddress, setMeetingPointAddress] = useState('')
  const [pickupTimeWindow, setPickupTimeWindow] = useState('')
  const [expectedAttendance, setExpectedAttendance] = useState('')
  const [estimatedArrival, setEstimatedArrival] = useState('')
  const [notes, setNotes] = useState('')

  const canSubmit =
    !!selectedProgramId &&
    name.trim().length > 0 &&
    meetingPointAddress.trim().length > 0 &&
    pickupTimeWindow.trim().length > 0 &&
    Number(expectedAttendance) > 0

  const handleCreateRoute = async () => {
    if (!selectedProgramId) {
      Alert.alert('Error', 'Please select a program.')
      return
    }
    if (!name.trim() || !meetingPointAddress.trim() || !pickupTimeWindow.trim() || !(Number(expectedAttendance) > 0)) {
      Alert.alert('Error', 'Please fill in all required fields.')
      return
    }

    try {
      await createRoute({
        program_id: parseInt(selectedProgramId, 10),
        name: name.trim(),
        meeting_point_address: meetingPointAddress.trim(),
        pickup_time_window: pickupTimeWindow.trim(),
        expected_attendance: Number(expectedAttendance),
        estimated_arrival: estimatedArrival.trim() || undefined,
        notes: notes.trim() || undefined,
      }).unwrap()

      Alert.alert('Success', 'Route created successfully.', [
        {
          text: 'OK',
          onPress: () => router.replace('/(app)/transportRoutesManagement'),
        },
      ])
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Failed to create route.')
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
          <Text style={styles.title}>Create Route</Text>
        </View>

        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Route Details</Text>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Program *</Text>
            {isLoadingPrograms ? (
              <ActivityIndicator color={theme.colors.primary} />
            ) : programs.length === 0 ? (
              <Text style={styles.helperText}>
                No transport programs exist yet — create one first from Add Program.
              </Text>
            ) : (
              <View style={styles.pickerBox}>
                <Picker
                  selectedValue={selectedProgramId}
                  onValueChange={(value) => setSelectedProgramId(value)}
                  mode="dropdown"
                  dropdownIconColor={theme.colors.text}
                  style={{ color: theme.colors.text, backgroundColor: theme.isDark ? theme.colors.card : theme.colors.white }}
                  itemStyle={{ color: theme.colors.text }}
                >
                  <Picker.Item label="-- Choose Program --" value={null} color={theme.colors.text} />
                  {programs.map((p) => (
                    <Picker.Item key={p.id} label={p.name} value={String(p.id)} color={theme.colors.text} />
                  ))}
                </Picker>
              </View>
            )}
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Route Name *</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="e.g., Route 1 - North Zone"
              placeholderTextColor={theme.colors.textSecondary}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Meeting Point Address *</Text>
            <TextInput
              style={[styles.input, styles.multilineInput]}
              value={meetingPointAddress}
              onChangeText={setMeetingPointAddress}
              placeholder="Where riders gather for pickup"
              placeholderTextColor={theme.colors.textSecondary}
              multiline
              numberOfLines={3}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Pickup Time Window *</Text>
            <TextInput
              style={styles.input}
              value={pickupTimeWindow}
              onChangeText={setPickupTimeWindow}
              placeholder="e.g., 06:30 - 08:30"
              placeholderTextColor={theme.colors.textSecondary}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Expected Attendance *</Text>
            <TextInput
              style={styles.input}
              value={expectedAttendance}
              onChangeText={(text) => setExpectedAttendance(text.replace(/[^0-9]/g, ''))}
              placeholder="e.g., 40"
              placeholderTextColor={theme.colors.textSecondary}
              keyboardType="number-pad"
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Estimated Arrival (Optional)</Text>
            <TextInput
              style={styles.input}
              value={estimatedArrival}
              onChangeText={setEstimatedArrival}
              placeholder="e.g., 08:45"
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
            style={[styles.createButton, (isLoading || !canSubmit) && styles.disabledButton]}
            onPress={handleCreateRoute}
            disabled={isLoading || !canSubmit}
            accessibilityLabel="Create route"
            accessibilityRole="button"
          >
            {isLoading ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.createButtonText}>Create Route</Text>}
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

export default CreateRouteScreen
