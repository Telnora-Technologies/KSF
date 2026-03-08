import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useCreateBroadcastMutation, useGetBroadcastsQuery, useGetUnitsQuery } from '../../../state/features/apiSlice';
import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { ActionRow } from '../../shared/components/ActionRow';

const GideonBroadcastScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);
  const [message, setMessage] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState<number | null>(null);
  const [broadcastType, setBroadcastType] = useState<'text' | 'audio'>('text');

  // Audio state
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [recordingUri, setRecordingUri] = useState<string | null>(null);
  const [permissionResponse, requestPermission] = Audio.usePermissions();

  // API Hooks
  const { data: units } = useGetUnitsQuery();
  const { data: broadcasts, refetch: refetchBroadcasts } = useGetBroadcastsQuery();
  const [createBroadcast, { isLoading: isSending }] = useCreateBroadcastMutation();

  const startRecording = async () => {
    try {
        if (permissionResponse?.status !== 'granted') await requestPermission();
        await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
        const { recording } = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
        setRecording(recording);
    } catch (err) {}
  };

  const stopRecording = async () => {
    setRecording(null);
    if (recording) {
        await recording.stopAndUnloadAsync();
        await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
        setRecordingUri(recording.getURI());
    }
  };

  const handleSendBroadcast = async () => {
    let payloadMessage = message.trim();
    if (broadcastType === 'audio') {
        if (!recordingUri) return Alert.alert("Error", "Record audio first");
        const base64 = await FileSystem.readAsStringAsync(recordingUri, { encoding: FileSystem.EncodingType.Base64 });
        payloadMessage = `data:audio/m4a;base64,${base64}`;
    } else if (!payloadMessage) return Alert.alert("Error", "Enter message");

    try {
        await createBroadcast({
            title: broadcastType === 'audio' ? "Audio Broadcast" : "Gideon Broadcast",
            type: broadcastType,
            message: payloadMessage,
            unit_id: selectedUnitId || undefined
        }).unwrap();
        Alert.alert("Success", "Broadcast sent");
        setMessage(''); setRecordingUri(null); setSelectedUnitId(null);
        refetchBroadcasts();
    } catch (error) { Alert.alert("Error", "Failed to send"); }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Command Broadcast" subtitle="Force-wide Instructions" icon="megaphone" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <DashboardSection title="Target Recipients">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recipientScroll}>
            <TouchableOpacity style={[styles.recipientChip, !selectedUnitId && styles.chipActive]} onPress={() => setSelectedUnitId(null)}>
                <Text style={[styles.chipText, !selectedUnitId && styles.chipTextActive]}>ALL UNITS</Text>
            </TouchableOpacity>
            {units?.map(u => (
                <TouchableOpacity key={u.id} style={[styles.recipientChip, selectedUnitId === u.id && styles.chipActive]} onPress={() => setSelectedUnitId(u.id)}>
                    <Text style={[styles.chipText, selectedUnitId === u.id && styles.chipTextActive]}>{u.name}</Text>
                </TouchableOpacity>
            ))}
        </ScrollView>
      </DashboardSection>

      <DashboardSection title="Broadcast Type">
        <View style={styles.methodToggle}>
            <TouchableOpacity style={[styles.methodBtn, broadcastType === 'text' && styles.methodActive]} onPress={() => setBroadcastType('text')}>
                <Ionicons name="chatbubble" size={20} color={broadcastType === 'text' ? '#FFFFFF' : theme.colors.textSecondary} />
                <Text style={[styles.methodText, broadcastType === 'text' && styles.methodTextActive]}>Text</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.methodBtn, broadcastType === 'audio' && styles.methodActive]} onPress={() => setBroadcastType('audio')}>
                <Ionicons name="mic" size={20} color={broadcastType === 'audio' ? '#FFFFFF' : theme.colors.textSecondary} />
                <Text style={[styles.methodText, broadcastType === 'audio' && styles.methodTextActive]}>Voice</Text>
            </TouchableOpacity>
        </View>
      </DashboardSection>

      <DashboardSection title="Content">
        {broadcastType === 'text' ? (
            <TextInput 
                style={styles.textInput} 
                placeholder="Enter tactical instructions..." 
                placeholderTextColor={theme.colors.textSecondary}
                multiline 
                value={message} 
                onChangeText={setMessage}
            />
        ) : (
            <View style={styles.recordBox}>
                <TouchableOpacity style={[styles.recordBtn, recording && { backgroundColor: '#EF4444' }]} onPress={recording ? stopRecording : startRecording}>
                    <Ionicons name={recording ? "stop" : "mic"} size={32} color="#FFFFFF" />
                </TouchableOpacity>
                <Text style={[styles.recordLabel, { color: theme.colors.text }]}>{recording ? "Recording..." : recordingUri ? "Audio Captured" : "Hold to Record"}</Text>
            </View>
        )}
      </DashboardSection>

      <View style={{ padding: 20 }}>
        <TouchableOpacity style={styles.sendBtn} onPress={handleSendBroadcast} disabled={isSending}>
            {isSending ? <ActivityIndicator color="#FFFFFF" /> : <><Ionicons name="send" size={20} color="#FFFFFF" /><Text style={styles.sendBtnText}>EXECUTE BROADCAST</Text></>}
        </TouchableOpacity>
      </View>

      <DashboardSection title="Recent History">
        {broadcasts?.slice(0, 5).map((b: any, i: number) => (
            <ActionRow 
                key={i}
                icon={b.type === 'audio' ? "mic" : "volume-high"} 
                iconColor="#3B82F6" 
                title={b.message} 
                subtitle={`${new Date(b.created_at).toLocaleTimeString()}`}
                href="#"
            />
        ))}
      </DashboardSection>

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  recipientScroll: { paddingHorizontal: 20, gap: 10, marginTop: -10 },
  recipientChip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 11, fontWeight: '800', color: theme.colors.textSecondary },
  chipTextActive: { color: '#FFFFFF' },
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
});

export default GideonBroadcastScreen;
