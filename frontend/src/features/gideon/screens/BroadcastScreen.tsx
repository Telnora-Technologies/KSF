import { useGetActiveUsersQuery } from '../../../state/hooks/useGetActiveUsersQuery';
import React, { useState, useEffect, useRef } from 'react';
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
import { useCreateBroadcastMutation, useGetBroadcastsQuery } from '../../../state/features/apiSlice';
import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { TourTarget } from '../../tutor/TourTarget'

const BroadcastHistoryItem = ({ broadcast }: { broadcast: any }) => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [sound, setSound] = useState<Audio.Sound | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  };

  async function playSound() {
    if (broadcast.type !== 'audio' || !broadcast.message.startsWith('http')) {
      Alert.alert('Invalid Audio', 'The broadcast does not contain a valid audio URL.');
      return;
    }

    if (sound) {
      // Android refuses to start sound while the app is still coming back to the
      // front (AudioFocusNotAcquiredException) - caught here instead of surfacing
      // as an uncaught error.
      try {
        const status = await sound.getStatusAsync();
        if (status.isLoaded) {
          if (isPlaying) {
            await sound.pauseAsync();
          } else {
            await sound.replayAsync();
          }
          setIsPlaying(!isPlaying);
          return;
        }
      } catch {
        Alert.alert('Playback Error', 'Could not play the audio right now. Please try again.');
        return;
      }
    }

    try {
      const { sound: newSound } = await Audio.Sound.createAsync(
        { uri: broadcast.message },
        { shouldPlay: true }
      );

      newSound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded) {
          setIsPlaying(status.isPlaying);
          if (status.didJustFinish) {
            setIsPlaying(false);
          }
        }
      });

      setSound(newSound);
      setIsPlaying(true);
    } catch {
      Alert.alert('Playback Error', 'Could not play the audio file.');
    }
  }

  useEffect(() => {
    return sound
      ? () => {
          sound.unloadAsync();
        }
      : undefined;
  }, [sound]);

  return (
    <View style={styles.historyCard}>
      <View style={styles.historyIcon}>
        <Ionicons
          name={broadcast.type === 'audio' ? 'mic' : 'chatbubble'}
          size={18}
          color={theme.colors.primary}
        />
      </View>
      <View style={styles.historyContent}>
        <Text style={styles.historyTitle} numberOfLines={1}>{broadcast.title}</Text>
        {/* Emergency broadcasts carry real text in .message too (type 'emergency',
            not 'audio') — this used to only recognize the literal type 'text', so
            every emergency showed a Play Audio button that always errored, and its
            real message was never shown. Only an actual audio broadcast gets the
            player. */}
        {broadcast.type !== 'audio' ? (
          <Text style={styles.historyMessage} numberOfLines={2}>{broadcast.message}</Text>
        ) : (
          <TouchableOpacity
            style={styles.playButton}
            onPress={playSound}
            accessibilityLabel={isPlaying ? 'Pause audio' : 'Play audio'}
            accessibilityRole="button"
          >
            <Ionicons name={isPlaying ? 'pause-circle' : 'play-circle'} size={28} color={theme.colors.primary} />
            <Text style={styles.playButtonText}>{isPlaying ? 'Pause' : 'Play Audio'}</Text>
          </TouchableOpacity>
        )}
        <Text style={styles.historyTime}>{formatTime(broadcast.created_at)}</Text>
      </View>
    </View>
  );
};

const GideonBroadcastScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);
  const [message, setMessage] = useState('');
  const [broadcastType, setBroadcastType] = useState<'text' | 'audio'>('text');
  const [targetMode, setTargetMode] = useState<'everyone' | 'team_leads' | 'users'>('everyone');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);

  // Audio state
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [recordingUri, setRecordingUri] = useState<string | null>(null);
  const [permissionResponse, requestPermission] = Audio.usePermissions();

  // API Hooks
  const { data: allUsers } = useGetActiveUsersQuery();
  const { data: broadcasts, refetch: refetchBroadcasts } = useGetBroadcastsQuery();
  const [createBroadcast, { isLoading: isSending }] = useCreateBroadcastMutation();

  const toggleUser = (id: string) => {
    setSelectedUserIds(prev => prev.includes(id) ? prev.filter(u => u !== id) : [...prev, id]);
  };

  const startRecording = async () => {
    try {
        if (permissionResponse?.status !== 'granted') {
          // Wait for the answer: carrying on while Android's permission pop-up is
          // still up (or was refused) is what made recording fail with
          // "audio focus could not be acquired".
          const permission = await requestPermission();
          if (!permission.granted) {
            Alert.alert('Permission Required', 'Microphone access is needed to record audio.');
            return;
          }
        }
        await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
        const { recording } = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
        setRecording(recording);
    } catch {
        Alert.alert('Recording Error', 'Could not start recording right now. Please try again.');
    }
  };

  const stopRecording = async () => {
    setRecording(null);
    if (recording) {
      try {
        await recording.stopAndUnloadAsync();
        await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
        setRecordingUri(recording.getURI());
      } catch {
        Alert.alert('Recording Error', 'Could not finish the recording. Please record it again.');
      }
    }
  };

  // A second tap while the recording is still being read used to send it twice
  // (the sending flag only turns on once the request itself starts).
  const sendingGuard = useRef(false);
  const handleSendBroadcast = async () => {
    if (sendingGuard.current) return;
    let payloadMessage = message.trim();
    if (broadcastType === 'audio' && !recordingUri) return Alert.alert("Error", "Record audio first");
    if (broadcastType !== 'audio' && !payloadMessage) return Alert.alert("Error", "Enter message");
    if (targetMode === 'users' && selectedUserIds.length === 0) return Alert.alert("Error", "Select at least one user");

    let targets;
    if (targetMode === 'team_leads') targets = [{ team_leads_only: true }];
    else if (targetMode === 'users') targets = selectedUserIds.map(user_id => ({ user_id: Number(user_id) }));

    sendingGuard.current = true;
    try {
        if (broadcastType === 'audio' && recordingUri) {
            const base64 = await FileSystem.readAsStringAsync(recordingUri, { encoding: FileSystem.EncodingType.Base64 });
            payloadMessage = `data:audio/m4a;base64,${base64}`;
        }
        await createBroadcast({
            title: broadcastType === 'audio' ? "Audio Broadcast" : "Gideon Broadcast",
            type: broadcastType,
            message: payloadMessage,
            targets,
        }).unwrap();
        Alert.alert("Success", "Broadcast sent");
        setMessage(''); setRecordingUri(null); setTargetMode('everyone'); setSelectedUserIds([]);
        refetchBroadcasts();
    } catch (e: any) {
        // Show the server's real reason (for example nobody is rostered on the operation yet).
        Alert.alert("Error", e?.data?.message || "Failed to send");
    } finally {
        sendingGuard.current = false;
    }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Command Broadcast" subtitle="Your operation's team" icon="megaphone" showBackButton userAvatar={user?.avatar} notificationCount={broadcasts?.length} />

      <TourTarget id="gideon.broadcast_targets">
      <DashboardSection title="Target Recipients">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recipientScroll} keyboardShouldPersistTaps="handled">
            {([
              { key: 'everyone', label: "MY OPERATION'S TEAM" },
              { key: 'team_leads', label: 'TEAM LEADS ONLY' },
              { key: 'users', label: 'SPECIFIC USERS' },
            ] as const).map(opt => (
              <TouchableOpacity
                key={opt.key}
                style={[styles.recipientChip, targetMode === opt.key && styles.chipActive]}
                onPress={() => setTargetMode(opt.key)}
                accessibilityLabel={opt.label}
                accessibilityRole="button"
              >
                <Text style={[styles.chipText, targetMode === opt.key && styles.chipTextActive]}>{opt.label}</Text>
              </TouchableOpacity>
            ))}
        </ScrollView>

        {targetMode === 'users' && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.recipientScroll, { marginTop: 10 }]} keyboardShouldPersistTaps="handled">
            {allUsers?.map(u => (
                <TouchableOpacity
                    key={u.id}
                    style={[styles.recipientChip, selectedUserIds.includes(u.id) && styles.chipActive]}
                    onPress={() => toggleUser(u.id)}
                    accessibilityLabel={selectedUserIds.includes(u.id) ? `${u.name}, selected` : u.name}
                    accessibilityRole="button"
                >
                    <Text style={[styles.chipText, selectedUserIds.includes(u.id) && styles.chipTextActive]}>{u.name}</Text>
                </TouchableOpacity>
            ))}
          </ScrollView>
        )}
      </DashboardSection>
      </TourTarget>

      <DashboardSection title="Broadcast Type">
        <View style={styles.methodToggle}>
            <TouchableOpacity
                style={[styles.methodBtn, broadcastType === 'text' && styles.methodActive]}
                onPress={() => setBroadcastType('text')}
                accessibilityLabel="Text broadcast"
                accessibilityRole="button"
            >
                <Ionicons name="chatbubble" size={20} color={broadcastType === 'text' ? theme.colors.white : theme.colors.textSecondary} />
                <Text style={[styles.methodText, broadcastType === 'text' && styles.methodTextActive]}>Text</Text>
            </TouchableOpacity>
            <TouchableOpacity
                style={[styles.methodBtn, broadcastType === 'audio' && styles.methodActive]}
                onPress={() => setBroadcastType('audio')}
                accessibilityLabel="Voice broadcast"
                accessibilityRole="button"
            >
                <Ionicons name="mic" size={20} color={broadcastType === 'audio' ? theme.colors.white : theme.colors.textSecondary} />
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
                <TouchableOpacity
                    style={[styles.recordBtn, recording && { backgroundColor: theme.colors.error }]}
                    onPress={recording ? stopRecording : startRecording}
                    accessibilityLabel={recording ? 'Stop recording' : 'Start recording'}
                    accessibilityRole="button"
                >
                    <Ionicons name={recording ? "stop" : "mic"} size={32} color={theme.colors.white} />
                </TouchableOpacity>
                <Text style={[styles.recordLabel, { color: theme.colors.text }]}>{recording ? "Recording..." : recordingUri ? "Audio Captured" : "Hold to Record"}</Text>
            </View>
        )}
      </DashboardSection>

      <View style={{ padding: 20 }}>
        <TourTarget id="broadcast.send_button">
        <TouchableOpacity
            style={styles.sendBtn}
            onPress={handleSendBroadcast}
            disabled={isSending}
            accessibilityLabel="Execute broadcast"
            accessibilityRole="button"
        >
            {isSending ? <ActivityIndicator color={theme.colors.white} /> : <><Ionicons name="send" size={20} color={theme.colors.white} /><Text style={styles.sendBtnText}>EXECUTE BROADCAST</Text></>}
        </TouchableOpacity>
        </TourTarget>
      </View>

      <TourTarget id="gideon.broadcast_history">
      <DashboardSection title="Recent History">
        {broadcasts?.slice(0, 5).map((b: any) => (
            <BroadcastHistoryItem key={b.id} broadcast={b} />
        ))}
      </DashboardSection>
      </TourTarget>

    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  recipientScroll: { paddingHorizontal: 20, gap: 10, marginTop: -10 },
  recipientChip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 11, fontWeight: '800', color: theme.colors.textSecondary },
  chipTextActive: { color: theme.colors.white },
  methodToggle: { flexDirection: 'row', backgroundColor: theme.colors.card, borderRadius: 12, padding: 4, borderWidth: 1, borderColor: theme.colors.border },
  methodBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 10, borderRadius: 8 },
  methodActive: { backgroundColor: theme.colors.primary },
  methodText: { fontWeight: '700', color: theme.colors.textSecondary },
  methodTextActive: { color: theme.colors.white },
  textInput: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 16, height: 120, textAlignVertical: 'top', borderWidth: 1, borderColor: theme.colors.border, fontSize: 15, color: theme.colors.text },
  recordBox: { backgroundColor: theme.colors.card, padding: 30, borderRadius: 16, alignItems: 'center', gap: 12, borderWidth: 1, borderColor: theme.colors.border },
  recordBtn: { width: 70, height: 70, borderRadius: 35, backgroundColor: theme.colors.primary, justifyContent: 'center', alignItems: 'center', elevation: 4 },
  recordLabel: { fontWeight: '700' },
  sendBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: theme.colors.success, padding: 18, borderRadius: 16 },
  sendBtnText: { color: theme.colors.white, fontWeight: '900', fontSize: 16, letterSpacing: 1 },
  historyCard: { flexDirection: 'row', gap: 12, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  historyIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: theme.colors.primary + '1A', justifyContent: 'center', alignItems: 'center' },
  historyContent: { flex: 1 },
  historyTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text, marginBottom: 2 },
  historyMessage: { fontSize: 13, color: theme.colors.textSecondary, marginBottom: 4 },
  historyTime: { fontSize: 11, color: theme.colors.textSecondary },
  playButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
  playButtonText: { fontSize: 14, color: theme.colors.primary, fontWeight: '600' },
});

export default GideonBroadcastScreen;
