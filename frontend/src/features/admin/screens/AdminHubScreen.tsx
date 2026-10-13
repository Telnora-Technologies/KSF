import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import {
  useCreateBroadcastMutation,
  useGetBroadcastsQuery,
  useGetOperationsQuery,
  useGetChatUsersQuery,
  useGetBroadcastReceiptsQuery,
  useRecallBroadcastMutation,
  NewBroadcastPayload,
  BroadcastTargetPayload,
} from '../../../state/features/apiSlice';
import { roleDetails } from '../../auth/screens/RoleSelectorScreen';
import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import { TourTarget } from '../../tutor/TourTarget';

type RecipientMode = 'everyone' | 'role' | 'operation' | 'people';

const PastBroadcastCard = ({ broadcast, onPress }: { broadcast: any; onPress: () => void }) => {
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
            Alert.alert("Invalid Audio", "The broadcast does not contain a valid audio URL.");
            return;
        }

        if (sound) {
            // Android refuses to start sound while the app is still coming back
            // to the front (AudioFocusNotAcquiredException) - without this try/catch
            // that refusal surfaced as an uncaught error.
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
            } catch (error) {
                console.warn('Audio playback refused:', error);
                Alert.alert('Playback Error', 'Could not play the audio right now. Please try again.');
                return;
            }
        }

        console.log('Loading Sound from URL:', broadcast.message);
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
            console.log('Playing Sound');
        } catch (error) {
            console.error("Error playing sound:", error);
            Alert.alert("Playback Error", "Could not play the audio file.");
        }
    }

    useEffect(() => {
        return sound
          ? () => {
              console.log('Unloading Sound');
              sound.unloadAsync();
            }
          : undefined;
    }, [sound]);


    return (
        <TouchableOpacity
          style={styles.pastBroadcastCard}
          onPress={onPress}
          activeOpacity={0.8}
          accessibilityLabel={`View who read "${broadcast.title}"`}
          accessibilityRole="button"
        >
            <Text style={styles.pastBroadcastTitle}>{broadcast.title}</Text>
            {/* Emergency broadcasts carry real text too (type 'emergency', not
                'audio') — only the actual type 'text' was recognized before, so
                every emergency showed a Play Audio button that always errored
                instead of its real message. */}
            {broadcast.type !== 'audio' ? (
                <Text style={styles.pastBroadcastMessage}>{broadcast.message}</Text>
            ) : (
                <TouchableOpacity
                  style={styles.playButton}
                  onPress={playSound}
                  accessibilityLabel={isPlaying ? 'Pause audio message' : 'Play audio message'}
                  accessibilityRole="button"
                >
                    <Ionicons name={isPlaying ? "pause-circle" : "play-circle"} size={32} color={theme.colors.primary} />
                    <Text style={styles.playButtonText}>Play Audio Message</Text>
                </TouchableOpacity>
            )}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={styles.pastBroadcastTime}>Sent: {formatTime(broadcast.created_at)}</Text>
                <Text style={[styles.pastBroadcastTime, { color: theme.colors.primary, fontWeight: '700' }]}>Who read it →</Text>
            </View>
        </TouchableOpacity>
    );
};

const AdminHubScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
    const [broadcastType, setBroadcastType] = useState<'text' | 'audio'>('text');
    const [title, setTitle] = useState('');
    const [message, setMessage] = useState('');

    // Audio State
    const [recording, setRecording] = useState<Audio.Recording | null>(null);
    const [permissionResponse, requestPermission] = Audio.usePermissions();
    const [recordedUri, setRecordedUri] = useState<string | null>(null);


    const [createBroadcast, { isLoading: isSending }] = useCreateBroadcastMutation();
    const { data: broadcastsData, isLoading: isLoadingBroadcasts, refetch } = useGetBroadcastsQuery();

    const broadcasts = broadcastsData || [];

    // Recipients: everyone (default, unchanged), a role, an operation's whole
    // roster, or specific people — the picker this screen never had.
    const [recipientMode, setRecipientMode] = useState<RecipientMode>('everyone');
    const [selectedRole, setSelectedRole] = useState<string | null>(null);
    const [selectedOperationId, setSelectedOperationId] = useState<number | null>(null);
    const [selectedUserIds, setSelectedUserIds] = useState<number[]>([]);
    const { data: operations } = useGetOperationsQuery(undefined, { skip: recipientMode !== 'operation' });
    const { data: chatUsers } = useGetChatUsersQuery(undefined, { skip: recipientMode !== 'people' });
    const [openReceiptsFor, setOpenReceiptsFor] = useState<{ id: number; title: string } | null>(null);

    const toggleUser = (id: number) => {
        setSelectedUserIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
    };

    const recipientTargets = (): BroadcastTargetPayload[] | undefined => {
        switch (recipientMode) {
            case 'role': return selectedRole ? [{ role_name: selectedRole }] : undefined;
            case 'operation': return selectedOperationId ? [{ operation_id: selectedOperationId }] : undefined;
            case 'people': return selectedUserIds.length > 0 ? selectedUserIds.map(id => ({ user_id: id })) : undefined;
            default: return undefined;
        }
    };
    const recipientReady = recipientMode === 'everyone' || !!recipientTargets();
    const recipientSummary =
        recipientMode === 'everyone' ? 'Everyone' :
        recipientMode === 'role' ? (selectedRole ? roleDetails[selectedRole as keyof typeof roleDetails]?.title || selectedRole : 'Choose a role') :
        recipientMode === 'operation' ? (operations?.find(o => Number(o.id) === selectedOperationId)?.title || 'Choose an operation') :
        selectedUserIds.length > 0 ? `${selectedUserIds.length} ${selectedUserIds.length === 1 ? 'person' : 'people'}` : 'Choose people';

    async function startRecording() {
        try {
            if (permissionResponse?.status !== 'granted') {
                // Wait for the answer: carrying on while Android's permission pop-up
                // is still up (or was refused) is what made recording fail with
                // "audio focus could not be acquired".
                const permission = await requestPermission();
                if (!permission.granted) {
                    Alert.alert('Permission Required', 'Microphone access is needed to record audio.');
                    return;
                }
            }
            await Audio.setAudioModeAsync({
                allowsRecordingIOS: true,
                playsInSilentModeIOS: true,
            });

            console.log('Starting recording..');
            const { recording } = await Audio.Recording.createAsync( Audio.RecordingOptionsPresets.HIGH_QUALITY );
            setRecording(recording);
            console.log('Recording started');
        } catch (err) {
            console.warn('Failed to start recording', err);
            Alert.alert('Recording Error', 'Could not start recording right now. Please try again.');
        }
    }

    async function stopRecording() {
        console.log('Stopping recording..');
        if (!recording) return;
        setRecording(null);
        try {
            await recording.stopAndUnloadAsync();
            await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
            const uri = recording.getURI();
            setRecordedUri(uri);
            console.log('Recording stopped and stored at', uri);
        } catch (err) {
            console.warn('Failed to stop recording', err);
            Alert.alert('Recording Error', 'Could not finish the recording. Please record it again.');
        }
    }

    const handleSendBroadcast = async () => {
        if (!title) {
            Alert.alert("Missing Title", "Please provide a title for the broadcast.");
            return;
        }
        if (!recipientReady) {
            Alert.alert("Choose recipients", "Pick a role, operation or at least one person, or switch back to Everyone.");
            return;
        }
        const targets = recipientTargets();

        let payload: NewBroadcastPayload;

        if (broadcastType === 'text') {
            if (!message) {
                Alert.alert("Missing Message", "Please enter a message.");
                return;
            }
            payload = { title, message, type: 'text', targets };
        } else {
            if (!recordedUri) {
                Alert.alert("Missing Audio", "Please record an audio message.");
                return;
            }
            const audioBase64 = await FileSystem.readAsStringAsync(recordedUri, {
                encoding: FileSystem.EncodingType.Base64,
            });
            const messageData = `data:audio/mp4;base64,${audioBase64}`;
            payload = { title, message: messageData, type: 'audio', targets };
        }

        const doSend = async () => {
            try {
                await createBroadcast(payload).unwrap();
                // In-app notification records were created for recipients — this
                // system has no APNs/FCM device push, so "sent"/"delivered" would
                // overclaim what actually happened.
                Alert.alert("Success", `Broadcast created and notifications recorded for: ${recipientSummary}.`);
                setTitle('');
                setMessage('');
                setRecordedUri(null);
                setRecipientMode('everyone');
                setSelectedRole(null);
                setSelectedOperationId(null);
                setSelectedUserIds([]);
                refetch();
            } catch (error) {
                Alert.alert("Broadcast Failed", (error as any).data?.message || "An error occurred.");
            }
        };

        Alert.alert(
            "Send broadcast?",
            `Send this broadcast to ${recipientSummary}${recipientMode === 'everyone' ? ' — every account in the system' : ''}? This creates an in-app notification for each recipient and can only be recalled before anyone reads it.`,
            [
                { text: "Cancel", style: "cancel" },
                { text: "Send", onPress: doSend },
            ]
        );
    };

    return (
        <SafeAreaView style={styles.safeArea}>
            <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
                <View style={styles.header}>
                  <View style={styles.headerLeft}>
                    <TouchableOpacity
                      style={styles.backButton}
                      onPress={() => router.back()}
                      accessibilityLabel="Go back"
                      accessibilityRole="button"
                      hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                    >
                      <Ionicons name="chevron-back" size={24} color={theme.colors.text} />
                    </TouchableOpacity>
                    <View>
                      <Text style={styles.headerTitle}>Broadcast</Text>
                      <Text style={styles.headerSubtitle}>Message center</Text>
                    </View>
                  </View>
                </View>

                <View style={styles.mainContent}>
                    <View style={styles.broadcastSection}>
                        <Text style={styles.sectionTitle}>New Broadcast</Text>

                        <View style={styles.typeSelector}>
                            <TouchableOpacity
                                style={[styles.typeButton, broadcastType === 'text' && styles.typeButtonActive]}
                                onPress={() => setBroadcastType('text')}
                                accessibilityLabel="Text broadcast"
                                accessibilityRole="button"
                            >
                                <Ionicons name="document-text-outline" size={20} color={broadcastType === 'text' ? theme.colors.primary : theme.colors.textSecondary} />
                                <Text style={[styles.typeButtonText, broadcastType === 'text' && styles.typeButtonTextActive]}>Text</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.typeButton, broadcastType === 'audio' && styles.typeButtonActive]}
                                onPress={() => setBroadcastType('audio')}
                                accessibilityLabel="Audio broadcast"
                                accessibilityRole="button"
                            >
                                <Ionicons name="mic-outline" size={20} color={broadcastType === 'audio' ? theme.colors.primary : theme.colors.textSecondary} />
                                <Text style={[styles.typeButtonText, broadcastType === 'audio' && styles.typeButtonTextActive]}>Audio</Text>
                            </TouchableOpacity>
                        </View>

                        <TextInput
                            style={styles.titleInput}
                            placeholder="Title"
                            placeholderTextColor={theme.colors.textSecondary}
                            value={title}
                            onChangeText={setTitle}
                        />

                        <Text style={[styles.pastBroadcastTime, { marginBottom: 6 }]}>Send to</Text>
                        <TourTarget id="broadcast.send_to">
                        <View style={styles.typeSelector}>
                            {([
                                { key: 'everyone', label: 'Everyone' },
                                { key: 'role', label: 'A Role' },
                                { key: 'operation', label: 'An Operation' },
                                { key: 'people', label: 'People' },
                            ] as { key: RecipientMode; label: string }[]).map(opt => (
                                <TouchableOpacity
                                    key={opt.key}
                                    style={[styles.typeButton, recipientMode === opt.key && styles.typeButtonActive]}
                                    onPress={() => setRecipientMode(opt.key)}
                                    accessibilityLabel={`Send to ${opt.label}`}
                                    accessibilityRole="button"
                                >
                                    <Text style={[styles.typeButtonText, recipientMode === opt.key && styles.typeButtonTextActive]}>{opt.label}</Text>
                                </TouchableOpacity>
                            ))}
                        </View>
                        </TourTarget>

                        {recipientMode === 'role' && (
                            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }} keyboardShouldPersistTaps="handled">
                                {Object.entries(roleDetails).map(([role, details]) => (
                                    <TouchableOpacity
                                        key={role}
                                        style={[styles.typeButton, { marginRight: 8 }, selectedRole === role && styles.typeButtonActive]}
                                        onPress={() => setSelectedRole(role)}
                                        accessibilityLabel={details?.title || role}
                                        accessibilityRole="button"
                                    >
                                        <Text style={[styles.typeButtonText, selectedRole === role && styles.typeButtonTextActive]}>{details?.title}</Text>
                                    </TouchableOpacity>
                                ))}
                            </ScrollView>
                        )}

                        {recipientMode === 'operation' && (
                            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }} keyboardShouldPersistTaps="handled">
                                {(operations ?? []).map(op => (
                                    <TouchableOpacity
                                        key={op.id}
                                        style={[styles.typeButton, { marginRight: 8 }, selectedOperationId === Number(op.id) && styles.typeButtonActive]}
                                        onPress={() => setSelectedOperationId(Number(op.id))}
                                        accessibilityLabel={op.title}
                                        accessibilityRole="button"
                                    >
                                        <Text style={[styles.typeButtonText, selectedOperationId === Number(op.id) && styles.typeButtonTextActive]} numberOfLines={1}>{op.title}</Text>
                                    </TouchableOpacity>
                                ))}
                                {(!operations || operations.length === 0) && <Text style={styles.pastBroadcastMessage}>No operations found.</Text>}
                            </ScrollView>
                        )}

                        {recipientMode === 'people' && (
                            <ScrollView style={{ maxHeight: 180, marginBottom: 14 }} keyboardShouldPersistTaps="handled">
                                {(chatUsers ?? []).map(u => {
                                    const picked = selectedUserIds.includes(u.id);
                                    return (
                                        <TouchableOpacity
                                            key={u.id}
                                            style={[styles.pastBroadcastCard, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10 }]}
                                            onPress={() => toggleUser(u.id)}
                                            accessibilityLabel={u.name}
                                            accessibilityRole="checkbox"
                                            accessibilityState={{ checked: picked }}
                                        >
                                            <Text style={styles.pastBroadcastTitle}>{u.name}</Text>
                                            <Ionicons name={picked ? 'checkbox' : 'square-outline'} size={20} color={picked ? theme.colors.primary : theme.colors.textSecondary} />
                                        </TouchableOpacity>
                                    );
                                })}
                                {chatUsers && chatUsers.length === 0 && <Text style={styles.pastBroadcastMessage}>Nobody available to pick.</Text>}
                            </ScrollView>
                        )}

                        {broadcastType === 'text' ? (
                            <TextInput
                                style={styles.messageInput}
                                placeholder="Type your message here..."
                                placeholderTextColor={theme.colors.textSecondary}
                                multiline
                                value={message}
                                onChangeText={setMessage}
                            />
                        ) : (
                            <View style={styles.audioRecorder}>
                                <TouchableOpacity
                                  style={styles.recordButton}
                                  onPress={recording ? stopRecording : startRecording}
                                  accessibilityLabel={recording ? 'Stop recording' : 'Start recording'}
                                  accessibilityRole="button"
                                >
                                    <Ionicons name={recording ? "stop-circle" : "mic-circle"} size={64} color={recording ? theme.colors.error : theme.colors.primary} />
                                </TouchableOpacity>
                                <Text style={styles.recordStatusText}>
                                    {recording ? 'Recording...' : (recordedUri ? 'Recording complete' : 'Tap to record')}
                                </Text>
                            </View>
                        )}

                        <TourTarget id="admin.broadcast_send">
                        <TouchableOpacity
                          style={[styles.sendButton, isSending && { opacity: 0.6 }]}
                          onPress={handleSendBroadcast}
                          disabled={isSending}
                          accessibilityLabel="Send Broadcast"
                          accessibilityRole="button"
                        >
                            {isSending ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.sendButtonText}>Send Broadcast</Text>}
                        </TouchableOpacity>
                        </TourTarget>
                    </View>

                    <View style={styles.pastBroadcastSection}>
                        <Text style={styles.sectionTitle}>Recent Broadcasts</Text>
                        {isLoadingBroadcasts ? <ActivityIndicator /> : (
                            broadcasts.slice(0, 4).map((b: any) => (
                                <PastBroadcastCard key={b.id} broadcast={b} onPress={() => setOpenReceiptsFor({ id: b.id, title: b.title })} />
                            ))
                        )}
                        <TouchableOpacity
                          style={styles.seeMoreButton}
                          onPress={() => router.push('/(app)/notifications')}
                          accessibilityLabel="See More Broadcasts"
                          accessibilityRole="button"
                        >
                            <Text style={styles.seeMoreButtonText}>See More Broadcasts</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </ScrollView>
            <ReceiptsModal broadcast={openReceiptsFor} onClose={() => setOpenReceiptsFor(null)} />
        </SafeAreaView>
    );
};

// Shows who a broadcast reached and who has read it so far, and a Recall
// button while it's still safe to use (the server itself is the real
// authority — it refuses recall once anyone has actually read it).
const ReceiptsModal = ({ broadcast, onClose }: { broadcast: { id: number; title: string } | null; onClose: () => void }) => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { data: receipts, isLoading } = useGetBroadcastReceiptsQuery(broadcast?.id ?? 0, { skip: !broadcast });
    const [recallBroadcast, { isLoading: isRecalling }] = useRecallBroadcastMutation();

    const readCount = receipts?.filter(r => r.is_read).length ?? 0;

    const handleRecall = () => {
        if (!broadcast) return;
        Alert.alert(
            'Recall this broadcast?',
            'This removes it for everyone who has not read it yet. It cannot be undone.',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Recall', style: 'destructive', onPress: async () => {
                        try {
                            await recallBroadcast(broadcast.id).unwrap();
                            Alert.alert('Recalled', 'The broadcast was removed.');
                            onClose();
                        } catch (error: any) {
                            Alert.alert('Could not recall it', error?.data?.message || 'At least one person may have already read it.');
                        }
                    },
                },
            ]
        );
    };

    return (
        <Modal visible={!!broadcast} animationType="slide" onRequestClose={onClose}>
            <SafeAreaView style={styles.safeArea}>
                <View style={styles.header}>
                    <TouchableOpacity
                      style={styles.backButton}
                      onPress={onClose}
                      accessibilityLabel="Close"
                      accessibilityRole="button"
                      hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                    >
                        <Ionicons name="close" size={22} color={theme.colors.text} />
                    </TouchableOpacity>
                    <View style={{ flex: 1 }}>
                        <Text style={styles.headerTitle} numberOfLines={1}>{broadcast?.title}</Text>
                        <Text style={styles.headerSubtitle}>Who read it</Text>
                    </View>
                </View>
                <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
                    {isLoading ? (
                        <ActivityIndicator color={theme.colors.primary} />
                    ) : (
                        <>
                            <Text style={[styles.sectionTitle, { marginBottom: 12 }]}>
                                {readCount} of {receipts?.length ?? 0} have read it
                            </Text>
                            {(receipts ?? []).map(r => (
                                <View key={r.user_id} style={[styles.pastBroadcastCard, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
                                    <Text style={styles.pastBroadcastTitle}>{r.name}</Text>
                                    <Text style={{ color: r.is_read ? theme.colors.success : theme.colors.textSecondary, fontWeight: '700' }}>
                                        {r.is_read ? 'Read' : 'Not read yet'}
                                    </Text>
                                </View>
                            ))}
                            {receipts?.length === 0 && <Text style={styles.pastBroadcastMessage}>Nobody was reached by this broadcast.</Text>}
                            <TouchableOpacity
                                style={[styles.sendButton, { backgroundColor: theme.colors.error, marginTop: 20 }, (isRecalling || readCount > 0) && { opacity: 0.5 }]}
                                onPress={handleRecall}
                                disabled={isRecalling || readCount > 0}
                                accessibilityLabel={readCount > 0 ? 'Cannot recall, already read' : 'Recall Broadcast'}
                                accessibilityRole="button"
                            >
                                {isRecalling ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.sendButtonText}>{readCount > 0 ? 'Cannot recall — already read' : 'Recall Broadcast'}</Text>}
                            </TouchableOpacity>
                        </>
                    )}
                </ScrollView>
            </SafeAreaView>
        </Modal>
    );
};

const createStyles = (t: AppTheme) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: t.colors.background,
  },
  container: {
    flexGrow: 1,
  },
  header: {
    backgroundColor: t.colors.background,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: t.colors.card,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: t.colors.text,
  },
  headerSubtitle: {
    fontSize: 14,
    color: t.colors.textSecondary,
    marginTop: 2,
  },
  headerIconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: t.colors.card,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mainContent: {
      flex: 1,
      backgroundColor: t.colors.background,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      padding: 20,
  },
  broadcastSection: {
      backgroundColor: t.colors.card,
      borderRadius: 12,
      padding: 16,
      marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: t.colors.text,
    marginBottom: 16,
  },
  typeSelector: {
      flexDirection: 'row',
      backgroundColor: t.colors.card,
      borderRadius: 8,
      padding: 4,
      marginBottom: 16,
  },
  typeButton: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 8,
      borderRadius: 6,
      gap: 8,
  },
  typeButtonActive: {
      backgroundColor: t.colors.primary + '1A',
      elevation: 2,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 1},
      shadowOpacity: 0.1,
      shadowRadius: 2,
  },
  typeButtonText: {
      fontSize: 14,
      fontWeight: '600',
      color: t.colors.textSecondary,
  },
  typeButtonTextActive: {
      color: t.colors.primary,
  },
  titleInput: {
      backgroundColor: t.colors.card,
      borderRadius: 12,
      padding: 16,
      fontSize: 16,
      color: t.colors.text,
      borderWidth: 1,
      borderColor: t.colors.border,
      marginBottom: 12,
  },
  messageInput: {
      backgroundColor: t.colors.card,
      borderRadius: 12,
      padding: 16,
      fontSize: 16,
      color: t.colors.text,
      minHeight: 120,
      borderWidth: 1,
      borderColor: t.colors.border,
      textAlignVertical: 'top',
      marginBottom: 16,
  },
  audioRecorder: {
      alignItems: 'center',
      paddingVertical: 20,
  },
  recordButton: {
      marginBottom: 12,
  },
  recordStatusText: {
      fontSize: 16,
      color: t.colors.textSecondary,
  },
  sendButton: {
      backgroundColor: t.colors.primary,
      paddingVertical: 16,
      borderRadius: 12,
      alignItems: 'center',
  },
  sendButtonText: {
      fontSize: 16,
      fontWeight: '600',
      color: t.colors.white,
  },
  pastBroadcastSection: {
      backgroundColor: t.colors.card,
      borderRadius: 12,
      padding: 16,
  },
  pastBroadcastCard: {
      borderBottomWidth: 1,
      borderColor: t.colors.border,
      paddingVertical: 16,
  },
  pastBroadcastTitle: {
      fontSize: 16,
      fontWeight: 'bold',
      color: t.colors.text,
      marginBottom: 4,
  },
  pastBroadcastMessage: {
      fontSize: 14,
      color: t.colors.text,
      marginBottom: 8,
  },
  pastBroadcastTime: {
      fontSize: 12,
      color: t.colors.textSecondary,
  },
  seeMoreButton: {
      paddingTop: 16,
      alignItems: 'center',
  },
  seeMoreButtonText: {
      fontSize: 14,
      fontWeight: '600',
      color: t.colors.primary,
  },
  playButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 10,
  },
  playButtonText: {
      fontSize: 16,
      color: t.colors.primary,
      fontWeight: '600',
  }
});

export default AdminHubScreen;
