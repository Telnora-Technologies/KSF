import React, { useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'

import { RootState } from '../../../state/store'
import { useCreateBroadcastMutation, type NewBroadcastPayload, useGetBroadcastsQuery } from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'

import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { DashboardSection } from '../../shared/components/DashboardSection'

const ForceAlertScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { user } = useSelector((state: RootState) => state.auth)

  const [title, setTitle] = useState('FORCE ALERT')
  const [message, setMessage] = useState('')
  const { data: broadcasts } = useGetBroadcastsQuery()
  const [createBroadcast, { isLoading: isSending }] = useCreateBroadcastMutation()

  const sendAlert = async () => {
    if (!title.trim()) return Alert.alert('Error', 'Title is required')

    const payload: NewBroadcastPayload = {
      title: title.trim(),
      type: 'emergency',
      message: message.trim() || 'URGENT: Immediate attention required. Check your command center for details.',
    }

    try {
      await createBroadcast(payload).unwrap()
      Alert.alert('Success', 'Force alert sent to all units.', [{ text: 'OK' }])
      setMessage('')
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Failed to send force alert.')
    }
  }

  const handleConfirm = () => {
    Alert.alert(
      'CONFIRM FORCE ALERT',
      'This will send an emergency broadcast to ALL units immediately. Proceed?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Send', style: 'destructive', onPress: sendAlert },
      ]
    )
  }

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader
        title="Force Alert"
        subtitle="Emergency broadcast to all units"
        icon="megaphone"
        showBackButton
        userAvatar={user?.avatar}
        notificationCount={broadcasts?.length}
      />

      <DashboardSection title="Warning">
        <View style={styles.warningCard}>
          <Ionicons name="warning" size={28} color={theme.colors.error} />
          <Text style={styles.warningText}>
            This sends an emergency alert to ALL active units. Use only for high-priority incidents.
          </Text>
        </View>
      </DashboardSection>

      <DashboardSection title="Alert Details">
        <Text style={styles.label}>Title</Text>
        <TextInput
          style={styles.input}
          value={title}
          onChangeText={setTitle}
          placeholder="Alert title"
          placeholderTextColor={theme.colors.textSecondary}
        />

        <Text style={styles.label}>Message (Optional)</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          value={message}
          onChangeText={setMessage}
          placeholder="Add details..."
          placeholderTextColor={theme.colors.textSecondary}
          multiline
        />

        <TouchableOpacity
          style={[styles.sendBtn, isSending && styles.sendBtnDisabled]}
          onPress={handleConfirm}
          disabled={isSending}
        >
          {isSending ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Ionicons name="warning" size={22} color="#FFFFFF" />
              <Text style={styles.sendBtnText}>SEND FORCE ALERT</Text>
            </>
          )}
        </TouchableOpacity>
      </DashboardSection>
    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  warningCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.colors.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  warningText: { flex: 1, color: theme.colors.textSecondary, fontWeight: '700', lineHeight: 18 },
  label: { marginTop: 10, marginBottom: 8, color: theme.colors.text, fontWeight: '800' },
  input: {
    backgroundColor: theme.colors.card,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
    color: theme.colors.text,
  },
  textArea: { height: 120, textAlignVertical: 'top' },
  sendBtn: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: theme.colors.error,
    padding: 16,
    borderRadius: 16,
  },
  sendBtnDisabled: { opacity: 0.7 },
  sendBtnText: { color: '#FFFFFF', fontWeight: '900', letterSpacing: 1 },
})

export default ForceAlertScreen

