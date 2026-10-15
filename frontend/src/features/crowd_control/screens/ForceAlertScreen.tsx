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
import { alertErrorReason, emergencyReach, reachedText } from '../../../utils/reportFlow'

import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { DashboardSection } from '../../shared/components/DashboardSection'
import { TourTarget } from '../../tutor/TourTarget'

const ForceAlertScreen = ({ headerTitle = 'Force Alert', headerSubtitle = 'Emergency alert to your team and command' }: { headerTitle?: string; headerSubtitle?: string }) => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { user, selectedRole } = useSelector((state: RootState) => state.auth)
  const reach = emergencyReach(selectedRole)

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
      // "Sent" is said only after the server accepted it, with the real number of
      // people it was addressed to.
      const sent = await createBroadcast(payload).unwrap()
      Alert.alert('Success', reachedText(sent), [{ text: 'OK' }])
      setMessage('')
    } catch (error: any) {
      Alert.alert('Alert NOT sent', `Nobody has been told. ${alertErrorReason(error)}`)
    }
  }

  const handleConfirm = () => {
    Alert.alert(
      'CONFIRM FORCE ALERT',
      `This will send an emergency alert to ${reach} immediately. Proceed?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Send', style: 'destructive', onPress: sendAlert },
      ]
    )
  }

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader
        title={headerTitle}
        subtitle={headerSubtitle}
        icon="megaphone"
        showBackButton
        userAvatar={user?.avatar}
        notificationCount={broadcasts?.length}
      />

      <DashboardSection title="Warning">
        <View style={styles.warningCard}>
          <Ionicons name="warning" size={28} color={theme.colors.error} />
          <Text style={styles.warningText}>
            This sends an emergency alert to {reach}. Use only for high-priority incidents.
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

        <TourTarget id="cc.force_alert_send"><TourTarget id="trn.broadcast_send"><TouchableOpacity
          style={[styles.sendBtn, isSending && styles.sendBtnDisabled]}
          onPress={handleConfirm}
          disabled={isSending}
          accessibilityLabel={isSending ? 'Sending force alert' : 'Send force alert'}
          accessibilityRole="button"
        >
          {isSending ? (
            <ActivityIndicator color={theme.colors.white} />
          ) : (
            <>
              <Ionicons name="warning" size={22} color={theme.colors.white} />
              <Text style={styles.sendBtnText}>SEND FORCE ALERT</Text>
            </>
          )}
        </TouchableOpacity></TourTarget></TourTarget>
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
  sendBtnText: { color: theme.colors.white, fontWeight: '900', letterSpacing: 1 },
})

export default ForceAlertScreen

