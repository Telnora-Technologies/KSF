import React, { useState } from 'react'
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

import { useCreateParkingZoneMutation } from '../../../state/features/apiSlice'
import { useAppTheme, AppTheme } from '../../../theme/useAppTheme'

const CreateZoneScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const [createZone, { isLoading }] = useCreateParkingZoneMutation()

  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [capacity, setCapacity] = useState('')

  const canSubmit = name.trim().length > 0 && address.trim().length > 0 && Number(capacity) >= 0

  const handleCreate = async () => {
    if (!canSubmit) {
      Alert.alert('Missing details', 'Zone name, address and a capacity are required.')
      return
    }
    try {
      await createZone({
        name: name.trim(),
        address: address.trim(),
        capacity: Number(capacity),
      }).unwrap()
      Alert.alert('Zone created', `${name.trim()} has been added.`, [
        { text: 'OK', onPress: () => router.back() },
      ])
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Only the Traffic Team Lead or an Admin can create a zone.')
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
          <Text style={styles.title}>Create Parking Zone</Text>
        </View>

        <View style={styles.formCard}>
          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Zone Name *</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="e.g., North Lot"
              placeholderTextColor={theme.colors.textSecondary}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Address *</Text>
            <TextInput
              style={[styles.input, styles.multilineInput]}
              value={address}
              onChangeText={setAddress}
              placeholder="Where this zone is located"
              placeholderTextColor={theme.colors.textSecondary}
              multiline
              numberOfLines={3}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.inputLabel}>Capacity *</Text>
            <TextInput
              style={styles.input}
              value={capacity}
              onChangeText={(text) => setCapacity(text.replace(/[^0-9]/g, ''))}
              placeholder="e.g., 50"
              placeholderTextColor={theme.colors.textSecondary}
              keyboardType="number-pad"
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
            onPress={handleCreate}
            disabled={isLoading || !canSubmit}
            accessibilityLabel="Create zone"
            accessibilityRole="button"
          >
            {isLoading ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.createButtonText}>Create Zone</Text>}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.colors.background },
    container: { padding: 16, paddingBottom: 40, backgroundColor: theme.colors.background },
    header: { flexDirection: 'row', alignItems: 'center', marginBottom: 16, gap: 10 },
    backButton: {
      width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: theme.colors.border,
      alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.card,
    },
    title: { fontSize: 20, fontWeight: '700', color: theme.colors.text },
    formCard: {
      backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border,
      padding: 16, marginBottom: 18,
    },
    inputGroup: { marginBottom: 14 },
    inputLabel: { fontSize: 14, fontWeight: '600', color: theme.colors.text, marginBottom: 8 },
    input: {
      borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 12,
      fontSize: 15, color: theme.colors.text, backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F9FAFB',
    },
    multilineInput: { textAlignVertical: 'top', minHeight: 72 },
    footer: { flexDirection: 'row', gap: 12 },
    cancelButton: {
      flex: 1, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card,
      borderRadius: 8, paddingVertical: 14, alignItems: 'center', justifyContent: 'center',
    },
    cancelButtonText: { color: theme.colors.text, fontWeight: '600', fontSize: 15 },
    createButton: { flex: 1, backgroundColor: theme.colors.primary, borderRadius: 8, paddingVertical: 14, alignItems: 'center', justifyContent: 'center' },
    disabledButton: { opacity: 0.7 },
    createButtonText: { color: theme.colors.white, fontWeight: '700', fontSize: 15 },
  })

export default CreateZoneScreen
