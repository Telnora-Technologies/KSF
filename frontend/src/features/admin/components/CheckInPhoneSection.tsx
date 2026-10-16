import React from 'react'
import { ActivityIndicator, Alert, Text, TouchableOpacity, View } from 'react-native'
import { useAppTheme } from '../../../theme/useAppTheme'
import { useGetCheckInPhoneQuery, useResetCheckInPhoneMutation } from '../../../state/features/apiSlice'

// What the Admin is told before a phone is reset. Same sentence as the website.
export const resetPhoneQuestion = (firstName: string) =>
  `Reset ${firstName}'s phone? ${firstName} can then check in from a new phone, which becomes their only phone. This is recorded.`

export const confirmResetPhone = (firstName: string, onConfirm: () => void) =>
  Alert.alert('Reset phone', resetPhoneQuestion(firstName), [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Yes, reset', style: 'destructive', onPress: onConfirm },
  ])

// The Admin's "Check-in phone" section for one person (Admin only: the Users screen is). Each person has ONE
// registered phone for check-in. Resetting it lets them register a new one at their next check-in.
export default function CheckInPhoneSection({ userId, firstName }: { userId: number; firstName: string }) {
  const theme = useAppTheme()
  const { data, isLoading, isError } = useGetCheckInPhoneQuery(userId, { refetchOnMountOrArgChange: true })
  const [resetPhone, { isLoading: resetting }] = useResetCheckInPhoneMutation()

  const doReset = async () => {
    try {
      const res = await resetPhone(userId).unwrap()
      Alert.alert('Phone reset', res.message)
    } catch (e: any) {
      Alert.alert('Could not reset the phone', e?.data?.message || 'Please try again.')
    }
  }

  const summary = isLoading
    ? 'Checking...'
    : isError || !data
      ? 'Could not load the phone status.'
      : data.registered
        ? `Registered ${data.registered_at ? new Date(data.registered_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''}`.trim()
        : 'No phone registered yet'
  const canReset = !!data?.registered && !resetting

  return (
    <View>
      <Text style={{ color: theme.colors.text, fontWeight: '700', fontSize: 13, marginTop: 16, marginBottom: 6 }}>Check-in phone</Text>
      <Text style={{ color: theme.colors.textSecondary, fontSize: 13, marginBottom: 8 }}>{summary}</Text>
      <TouchableOpacity
        style={{ minHeight: 44, justifyContent: 'center', paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.error, alignItems: 'center', opacity: canReset ? 1 : 0.4 }}
        onPress={() => confirmResetPhone(firstName, doReset)}
        disabled={!canReset}
        accessibilityLabel={`Reset phone for ${firstName}`}
        accessibilityRole="button"
        accessibilityState={{ disabled: !canReset }}
      >
        {resetting ? <ActivityIndicator color={theme.colors.error} /> : <Text style={{ color: theme.colors.error, fontWeight: '700' }}>Reset phone</Text>}
      </TouchableOpacity>
    </View>
  )
}
