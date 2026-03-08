import React, { useState, useEffect , useMemo} from 'react';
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
  KeyboardAvoidingView,
  Platform
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { theme } from '../../../theme/theme';
import { useCreateBroadcastMutation, useGetBroadcastsQuery, NewBroadcastPayload } from '../../../state/features/apiSlice';
import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system';
import { useTheme } from '../../../theme/ThemeContext';
import type { AppTheme } from '../../../theme/theme';


const PastBroadcastCard = ({ broadcast }: { broadcast: any }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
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
        <View style={styles.pastBroadcastCard}>
            <Text style={styles.pastBroadcastTitle}>{broadcast.title}</Text>
            {broadcast.type === 'text' ? (
                <Text style={styles.pastBroadcastMessage}>{broadcast.message}</Text>
            ) : (
                <TouchableOpacity style={styles.playButton} onPress={playSound}>
                    <Ionicons name={isPlaying ? "pause-circle" : "play-circle"} size={32} color={theme.colors.primary} />
                    <Text style={styles.playButtonText}>Play Audio Message</Text>
                </TouchableOpacity>
            )}
            <Text style={styles.pastBroadcastTime}>Sent: {formatTime(broadcast.created_at)}</Text>
        </View>
    );
};

const AdminHubScreen = () => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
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

    async function startRecording() {
        try {
            if (permissionResponse?.status !== 'granted') {
                await requestPermission();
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
            console.error('Failed to start recording', err);
        }
    }

    async function stopRecording() {
        console.log('Stopping recording..');
        if (!recording) return;
        setRecording(null);
        await recording.stopAndUnloadAsync();
        await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
        const uri = recording.getURI();
        setRecordedUri(uri);
        console.log('Recording stopped and stored at', uri);
    }

    const handleSendBroadcast = async () => {
        if (!title) {
            Alert.alert("Missing Title", "Please provide a title for the broadcast.");
            return;
        }

        let payload: NewBroadcastPayload;

        if (broadcastType === 'text') {
            if (!message) {
                Alert.alert("Missing Message", "Please enter a message.");
                return;
            }
            payload = { title, message, type: 'text' };
        } else {
            if (!recordedUri) {
                Alert.alert("Missing Audio", "Please record an audio message.");
                return;
            }
            const audioBase64 = await FileSystem.readAsStringAsync(recordedUri, {
                encoding: FileSystem.EncodingType.Base64,
            });
            const messageData = `data:audio/mp4;base64,${audioBase64}`;
            payload = { title, message: messageData, type: 'audio' };
        }
        
        try {
            await createBroadcast(payload).unwrap();
            Alert.alert("Success", "Broadcast has been sent successfully.");
            setTitle('');
            setMessage('');
            setRecordedUri(null);
            refetch(); 
        } catch (error) {
            Alert.alert("Broadcast Failed", (error as any).data?.message || "An error occurred.");
        }
    };

    return (
        <SafeAreaView style={styles.safeArea}>
            <ScrollView contentContainerStyle={styles.container}>
                <View style={styles.header}>
                  <View style={styles.headerLeft}>
                    <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
                      <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
                    </TouchableOpacity>
                    <View>
                      <Text style={styles.headerTitle}>Admin Hub</Text>
                      <Text style={styles.headerSubtitle}>Message center</Text>
                    </View>
                  </View>
                  <TouchableOpacity style={styles.headerIconButton}>
                    <Ionicons name="add" size={20} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>

                <View style={styles.mainContent}>
                    <View style={styles.broadcastSection}>
                        <Text style={styles.sectionTitle}>New Broadcast</Text>
                        
                        <View style={styles.typeSelector}>
                            <TouchableOpacity 
                                style={[styles.typeButton, broadcastType === 'text' && styles.typeButtonActive]}
                                onPress={() => setBroadcastType('text')}
                            >
                                <Ionicons name="document-text-outline" size={20} color={broadcastType === 'text' ? theme.colors.primary : theme.colors.textSecondary} />
                                <Text style={[styles.typeButtonText, broadcastType === 'text' && styles.typeButtonTextActive]}>Text</Text>
                            </TouchableOpacity>
                            <TouchableOpacity 
                                style={[styles.typeButton, broadcastType === 'audio' && styles.typeButtonActive]}
                                onPress={() => setBroadcastType('audio')}
                            >
                                <Ionicons name="mic-outline" size={20} color={broadcastType === 'audio' ? theme.colors.primary : theme.colors.textSecondary} />
                                <Text style={[styles.typeButtonText, broadcastType === 'audio' && styles.typeButtonTextActive]}>Audio</Text>
                            </TouchableOpacity>
                        </View>
                        
                        <TextInput
                            style={styles.titleInput}
                            placeholder="Title"
                            value={title}
                            onChangeText={setTitle}
                        />

                        {broadcastType === 'text' ? (
                            <TextInput
                                style={styles.messageInput}
                                placeholder="Type your message here..."
                                multiline
                                value={message}
                                onChangeText={setMessage}
                            />
                        ) : (
                            <View style={styles.audioRecorder}>
                                <TouchableOpacity style={styles.recordButton} onPress={recording ? stopRecording : startRecording}>
                                    <Ionicons name={recording ? "stop-circle" : "mic-circle"} size={64} color={recording ? "#EF4444" : theme.colors.primary} />
                                </TouchableOpacity>
                                <Text style={styles.recordStatusText}>
                                    {recording ? 'Recording...' : (recordedUri ? 'Recording complete' : 'Tap to record')}
                                </Text>
                            </View>
                        )}
                        
                        <TouchableOpacity style={[styles.sendButton, isSending && { backgroundColor: theme.colors.textSecondary }]} onPress={handleSendBroadcast} disabled={isSending}>
                            {isSending ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.sendButtonText}>Send Broadcast</Text>}
                        </TouchableOpacity>
                    </View>
                    
                    <View style={styles.pastBroadcastSection}>
                        <Text style={styles.sectionTitle}>Recent Broadcasts</Text>
                        {isLoadingBroadcasts ? <ActivityIndicator /> : (
                            broadcasts.slice(0, 4).map((b: any) => <PastBroadcastCard key={b.id} broadcast={b} />)
                        )}
                        <TouchableOpacity style={styles.seeMoreButton}>
                            <Text style={styles.seeMoreButtonText}>See More Broadcasts</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </ScrollView>
        </SafeAreaView>
    );
};

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    flexGrow: 1,
  },
  header: {
    backgroundColor: theme.colors.background,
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
    backgroundColor: theme.colors.card,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  headerSubtitle: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  headerIconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.card,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mainContent: {
      flex: 1,
      backgroundColor: theme.colors.background,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      padding: 20,
  },
  broadcastSection: {
      backgroundColor: theme.colors.card,
      borderRadius: 12,
      padding: 16,
      marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: 16,
  },
  typeSelector: {
      flexDirection: 'row',
      backgroundColor: theme.colors.card,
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
      backgroundColor: theme.colors.card,
      elevation: 2,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 1},
      shadowOpacity: 0.1,
      shadowRadius: 2,
  },
  typeButtonText: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.colors.textSecondary,
  },
  typeButtonTextActive: {
      color: theme.colors.primary,
  },
  titleInput: {
      backgroundColor: theme.colors.card,
      borderRadius: 12,
      padding: 16,
      fontSize: 16,
      color: theme.colors.text,
      borderWidth: 1,
      borderColor: theme.colors.border,
      marginBottom: 12,
  },
  messageInput: {
      backgroundColor: theme.colors.card,
      borderRadius: 12,
      padding: 16,
      fontSize: 16,
      color: theme.colors.text,
      minHeight: 120,
      borderWidth: 1,
      borderColor: theme.colors.border,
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
      color: theme.colors.textSecondary,
  },
  sendButton: {
      backgroundColor: theme.colors.card,
      paddingVertical: 16,
      borderRadius: 12,
      alignItems: 'center',
  },
  sendButtonText: {
      fontSize: 16,
      fontWeight: '600',
      color: '#FFFFFF',
  },
  pastBroadcastSection: {
      backgroundColor: theme.colors.card,
      borderRadius: 12,
      padding: 16,
  },
  pastBroadcastCard: {
      borderBottomWidth: 1,
      borderColor: theme.colors.border,
      paddingVertical: 16,
  },
  pastBroadcastTitle: {
      fontSize: 16,
      fontWeight: 'bold',
      color: theme.colors.text,
      marginBottom: 4,
  },
  pastBroadcastMessage: {
      fontSize: 14,
      color: theme.colors.text,
      marginBottom: 8,
  },
  pastBroadcastTime: {
      fontSize: 12,
      color: theme.colors.textSecondary,
  },
  seeMoreButton: {
      paddingTop: 16,
      alignItems: 'center',
  },
  seeMoreButtonText: {
      fontSize: 14,
      fontWeight: '600',
      color: '#3B82F6',
  },
  playButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 10,
  },
  playButtonText: {
      fontSize: 16,
      color: theme.colors.primary,
      fontWeight: '600',
  }
});


export default AdminHubScreen;
