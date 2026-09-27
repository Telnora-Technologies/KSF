import React from 'react'
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useAppTheme } from '../../../theme/useAppTheme'

// B1b: a personal emergency alert, for any field-response role whose dashboard
// has no other way to sound one. Routes to the same shared emergencyPush
// screen every other field-response role already uses (its wording adapts to
// whoever is signed in, via emergencyReach in utils/reportFlow.ts).
export const EmergencyAlertButton = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)

  return (
    <View style={styles.row}>
      <TouchableOpacity
        style={styles.button}
        onPress={() => router.push('/(app)/emergencyPush')}
        accessibilityLabel="Emergency alert, notify your team and command"
        accessibilityRole="button"
      >
        <Ionicons name="alert-circle" size={22} color={theme.colors.white} />
        <Text style={styles.text}>EMERGENCY ALERT</Text>
      </TouchableOpacity>
    </View>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  row: { paddingHorizontal: 20, marginBottom: 16 },
  button: {
    backgroundColor: theme.colors.error,
    padding: 14,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    elevation: 4,
  },
  text: { color: theme.colors.white, fontWeight: '900', fontSize: 14, letterSpacing: 0.5 },
})
