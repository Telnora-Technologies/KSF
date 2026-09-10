import React, { useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { Audio } from 'expo-av'
import * as FileSystem from 'expo-file-system'

import { RootState } from '../../../state/store'
import {
  useCreateBroadcastMutation,
  useGetBroadcastsQuery,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'

import { ScreenContainer } from '../../shared/components/ScreenContainer'
import { AppHeader } from '../../shared/components/AppHeader'
import { DashboardSection } from '../../shared/components/DashboardSection'
import { ActionRow } from '../../shared/components/ActionRow'

const UnitHeadBroadcastScreen = () => {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { user } = useSelector((state: RootState) => state.auth)

  const unitId = user?.unit?.id
  const unitName = user?.unit?.name || 'My Unit'

  const [message, setMessage] = useState('')
  const [broadcastType, setBroadcastType] = useState<'text' | 'audio'>('text')

  const [recording, setRecording] = useState<Audio.Recording | null>(null)
  const [recordingUri, setRecordingUri] = useState<string | null>(null)
  const [permissionResponse, requestPermission] = Audio.usePermissions()

  const { data: broadcasts, refetch: refetchBroadcasts } = useGetBroadcastsQuery()
  const [createBroadcast, { isLoading: isSending }] = useCreateBroadcastMutation()

  const startRecording = async () => {
    try {
      if (permissionResponse?.status !== 'granted') await requestPermission()
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true })
      const { recording: nextRecording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      )
      setRecording(nextRecording)
    } catch {
      Alert.alert('Error', 'Failed to start recording')
    }
  }

  const stopRecording = async () => {
    setRecording(null)
    if (!recording) return
    try {
      await recording.stopAndUnloadAsync()
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false })
      setRecordingUri(recording.getURI())
    } catch {
      Alert.alert('Error', 'Failed to stop recording')
    }
  }

  const handleSendBroadcast = async () => {
    if (!unitId) {
      Alert.alert('Error', 'No unit assigned to this account')
      return
    }

    let payloadMessage = message.trim()
    if (broadcastType === 'audio') {
      if (!recordingUri) return Alert.alert('Error', 'Record audio first')
      const base64 = await FileSystem.readAsStringAsync(recordingUri, { encoding: FileSystem.EncodingType.Base64 })
      payloadMessage = `data:audio/m4a;base64,${base64}`
    } else if (!payloadMessage) {
      return Alert.alert('Error', 'Enter message')
    }

    try {
      await createBroadcast({
        title: broadcastType === 'audio' ? 'Unit Audio Broadcast' : 'Unit Broadcast',
        type: broadcastType,
        message: payloadMessage,
        unit_id: unitId,
      }).unwrap()

      Alert.alert('Success', 'Broadcast sent to unit')
      setMessage('')
      setRecordingUri(null)
      refetchBroadcasts()
    } catch {
      Alert.alert('Error', 'Failed to send')
    }
  }

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader
        title="Broadcast To Unit"
        subtitle={unitName}
        icon="megaphone"
        showBackButton
        userAvatar={user?.avatar}
        notificationCount={broadcasts?.length}
      />

      <DashboardSection title="Target Recipients">
        <View style={styles.targetBox}>
          <Ionicons name="people" size={18} color={theme.colors.textSecondary} />
          <Text style={styles.targetText}>{unitName}</Text>
          <View style={styles.targetPill}>
            <Text style={styles.targetPillText}>UNIT ONLY</Text>
          </View>
        </View>
      </DashboardSection>

      <DashboardSection title="Broadcast Type">
        <View style={styles.methodToggle}>
          <TouchableOpacity
            style={[styles.methodBtn, broadcastType === 'text' && styles.methodActive]}
            onPress={() => setBroadcastType('text')}
          >
            <Ionicons name="chatbubble" size={20} color={broadcastType === 'text' ? '#FFFFFF' : theme.colors.textSecondary} />
            <Text style={[styles.methodText, broadcastType === 'text' && styles.methodTextActive]}>Text</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.methodBtn, broadcastType === 'audio' && styles.methodActive]}
            onPress={() => setBroadcastType('audio')}
          >
            <Ionicons name="mic" size={20} color={broadcastType === 'audio' ? '#FFFFFF' : theme.colors.textSecondary} />
            <Text style={[styles.methodText, broadcastType === 'audio' && styles.methodTextActive]}>Voice</Text>
          </TouchableOpacity>
        </View>
      </DashboardSection>

      <DashboardSection title="Content">
        {broadcastType === 'text' ? (
          <TextInput
            style={styles.textInput}
            placeholder="Enter unit instructions..."
            placeholderTextColor={theme.colors.textSecondary}
            multiline
            value={message}
            onChangeText={setMessage}
          />
        ) : (
          <View style={styles.recordBox}>
            <TouchableOpacity
              style={[styles.recordBtn, recording && { backgroundColor: '#EF4444' }]}
              onPress={recording ? stopRecording : startRecording}
            >
              <Ionicons name={recording ? 'stop' : 'mic'} size={32} color="#FFFFFF" />
            </TouchableOpacity>
            <Text style={[styles.recordLabel, { color: theme.colors.text }]}>
              {recording ? 'Recording...' : recordingUri ? 'Audio Captured' : 'Tap to Record'}
            </Text>
          </View>
        )}
      </DashboardSection>

      <View style={{ padding: 20 }}>
        <TouchableOpacity style={styles.sendBtn} onPress={handleSendBroadcast} disabled={isSending}>
          {isSending ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Ionicons name="send" size={20} color="#FFFFFF" />
              <Text style={styles.sendBtnText}>SEND TO UNIT</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      <DashboardSection title="Recent History">
        {(broadcasts || []).slice(0, 5).map((b: any, i: number) => (
          <ActionRow
            key={b?.id ?? i}
            icon={b.type === 'audio' ? 'mic' : 'volume-high'}
            iconColor="#3B82F6"
            title={b.title || b.message}
            subtitle={`${new Date(b.created_at).toLocaleTimeString()}`}
            href="#"
          />
        ))}
      </DashboardSection>
    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  targetBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.colors.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  targetText: { flex: 1, color: theme.colors.text, fontWeight: '800' },
  targetPill: { backgroundColor: theme.colors.primary, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 10 },
  targetPillText: { color: '#FFFFFF', fontWeight: '900', fontSize: 11, letterSpacing: 0.5 },
  methodToggle: { flexDirection: 'row', backgroundColor: theme.colors.card, borderRadius: 12, padding: 4, borderWidth: 1, borderColor: theme.colors.border },
  methodBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 10, borderRadius: 8 },
  methodActive: { backgroundColor: theme.colors.primary },
  methodText: { fontWeight: '700', color: theme.colors.textSecondary },
  methodTextActive: { color: '#FFFFFF' },
  textInput: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, height: 120, textAlignVertical: 'top', borderWidth: 1, borderColor: theme.colors.border, fontSize: 15, color: theme.colors.text },
  recordBox: { backgroundColor: theme.colors.card, padding: 30, borderRadius: 16, alignItems: 'center', gap: 12, borderWidth: 1, borderColor: theme.colors.border },
  recordBtn: { width: 70, height: 70, borderRadius: 35, backgroundColor: theme.colors.primary, justifyContent: 'center', alignItems: 'center', elevation: 4 },
  recordLabel: { fontWeight: '700' },
  sendBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.colors.success, padding: 18, borderRadius: 16 },
  sendBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 16, letterSpacing: 1 },
})

export default UnitHeadBroadcastScreen

