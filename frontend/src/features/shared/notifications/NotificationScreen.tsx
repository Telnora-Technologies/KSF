import React, { useState, useEffect , useMemo} from 'react';
import { View, Text, StyleSheet, SafeAreaView, FlatList, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Audio } from 'expo-av';
import { useSelector } from 'react-redux';
import { Notification, Broadcast, AppNotification } from '../../../types';
import { useGetBroadcastsQuery, useGetAppNotificationsQuery, useMarkAppNotificationReadMutation } from '../../../state/features/apiSlice';
import { findBroadcastNotification } from '../../../utils/broadcastNotifications';
import { getNotificationRoute } from '../../../utils/notificationNavigation';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';

const safeDate = (value: string | undefined | null) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

// Helper function to group notifications by date
const groupNotificationsByDate = (notifications: Notification[]) => {
  const groups: { [key: string]: Notification[] } = {};
  notifications.forEach(notif => {
    const date = safeDate(notif.date);
    const today = new Date();
    const yesterday = new Date(Date.now() - 86400000);

    let key = 'Unknown date';
    if (date) {
      key = date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
      if (date.toDateString() === today.toDateString()) key = 'Today';
      if (date.toDateString() === yesterday.toDateString()) key = 'Yesterday';
    }
    
    if (!groups[key]) groups[key] = [];
    groups[key].push(notif);
  });
  return Object.keys(groups).map(key => ({ title: key, data: groups[key] }));
};

// Notification Item with Audio Playback
const NotificationItem = ({ item, onPress }: { item: Notification; onPress?: () => void }) => {
  const theme = useAppTheme();
  const localStyles = useMemo(() => createStyles(theme), [theme]);
    const [sound, setSound] = useState<Audio.Sound | null>(null);
    const [isPlaying, setIsPlaying] = useState(false);

    const icons = {
        alert: { name: 'alert-circle' as const, color: theme.colors.error },
        update: { name: 'person-add' as const, color: theme.colors.info },
        message: { name: 'chatbubble-ellipses' as const, color: theme.colors.success },
        system: { name: 'cog' as const, color: theme.colors.textSecondary },
    };
    const icon = icons[item.type] ?? icons.system;
    const displayTime = safeDate(item.date)?.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) ?? '';

    async function playSound() {
        if (item.type !== 'message' || !item.audioUrl) {
            return;
        }

        if (sound) {
            // Android refuses to start sound while the app is still coming back to
            // the front (AudioFocusNotAcquiredException) - caught here instead of
            // surfacing as an uncaught error.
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
               { uri: item.audioUrl },
               { shouldPlay: true }
            );

            newSound.setOnPlaybackStatusUpdate((status) => {
                if (status.isLoaded) {
                    setIsPlaying(status.isPlaying);
                    if (status.didJustFinish) {
                        setIsPlaying(false);
                        newSound.unloadAsync();
                    }
                }
            });

            setSound(newSound);
            setIsPlaying(true);
        } catch (error) {
            console.error("Error playing sound:", error);
            Alert.alert("Playback Error", "Could not play the audio file.");
        }
    }

    useEffect(() => {
        return sound
          ? () => { sound.unloadAsync(); }
          : undefined;
    }, [sound]);
    
    return (
        <TouchableOpacity
            style={[localStyles.itemContainer, !item.read && localStyles.unreadItem]}
            onPress={onPress}
            disabled={!onPress}
            accessibilityLabel={`Notification: ${item.title}${!item.read ? ', unread' : ''}`}
            accessibilityRole="button"
        >
            <View style={[localStyles.iconContainer, { backgroundColor: icon.color }]}>
                <Ionicons name={icon.name} size={24} color={theme.colors.white} />
            </View>
            <View style={localStyles.textContainer}>
                <Text style={localStyles.itemTitle}>{item.title}</Text>
                {item.type === 'message' && item.audioUrl ? (
                    <TouchableOpacity
                        style={localStyles.playButton}
                        onPress={playSound}
                        accessibilityLabel={isPlaying ? 'Pause audio message' : 'Play audio message'}
                        accessibilityRole="button"
                    >
                        <Ionicons name={isPlaying ? "pause-circle" : "play-circle"} size={32} color={theme.colors.primary} />
                        <Text style={localStyles.playButtonText}>Play Audio Message</Text>
                    </TouchableOpacity>
                ) : (
                    <Text style={localStyles.itemDescription}>{item.description}</Text>
                )}
            </View>
            <Text style={localStyles.itemTime}>{displayTime}</Text>
        </TouchableOpacity>
    )
};

const NotificationScreen = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { data: broadcastsData, isLoading, isError } = useGetBroadcastsQuery();
  const { data: appNotifications } = useGetAppNotificationsQuery();
  const [markAppNotificationRead] = useMarkAppNotificationReadMutation();
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);
  // Opening this screen used to mark EVERY notification read at once (both
  // broadcasts, locally, and every server row, with one PATCH read-all) —
  // so an alert could be marked read before the person had actually looked
  // at it, and it then vanished from the unread badge unseen. Now only the
  // one item a person actually taps is marked read (handleNotificationPress).

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            accessibilityLabel="Go back"
            accessibilityRole="button"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Notifications</Text>
          <View style={{ width: 24 }} />
        </View>
        <ActivityIndicator style={{ flex: 1 }} color={theme.colors.primary} />
      </SafeAreaView>
    );
  }

  if (isError || !broadcastsData) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            accessibilityLabel="Go back"
            accessibilityRole="button"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Notifications</Text>
          <View style={{ width: 24 }} />
        </View>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <Text style={{ color: theme.colors.textSecondary }}>Failed to load notifications.</Text>
        </View>
      </SafeAreaView>
    );
  }
  
  // Transform broadcast data into the Notification type. Every recipient of a
  // broadcast gets a real server notification row for it (type 'broadcast',
  // reference_id = the broadcast's id) — that row, not a second phone-only
  // copy, is what says whether this person has read it.
  const broadcastNotifications: Notification[] = broadcastsData.map((broadcast: Broadcast) => {
    const serverRow = findBroadcastNotification(broadcast.id, appNotifications);
    return {
      id: broadcast.id.toString(),
      title: broadcast.title,
      // Emergency broadcasts carry real text too (type 'emergency', not 'audio')
      // — only the literal type 'text' was recognized before, so every emergency
      // showed the placeholder "Audio message" instead of what it actually said.
      description: broadcast.type === 'audio' ? 'Audio message' : broadcast.message,
      date: broadcast.created_at,
      type: 'message',
      // No matching row means it predates this feature and can't be tracked;
      // treated as already read rather than stuck unread forever with no way
      // to clear it.
      read: serverRow ? serverRow.is_read : true,
      audioUrl: broadcast.type === 'audio' ? broadcast.message : undefined,
      serverNotificationId: serverRow?.id,
    };
  });

  // Server-side notifications (pkg/notifications) — every event type except
  // 'broadcast' itself, which is already represented above via the broadcast feed.
  const APP_TYPE_MAP: Record<AppNotification['type'], Notification['type']> = {
    new_report: 'update',
    new_assignment: 'update',
    shift_reminder: 'alert',
    operational_update: 'update',
    message: 'message',
    broadcast: 'message',
  };
  const serverNotifications: Notification[] = (appNotifications || [])
    .filter(n => n.type !== 'broadcast')
    .map((n: AppNotification) => ({
      id: `srv-${n.id}`,
      title: n.title,
      description: n.body,
      date: n.created_at,
      type: APP_TYPE_MAP[n.type] || 'system',
      read: n.is_read,
      serverNotificationId: n.id,
      referenceType: n.reference_type,
      referenceId: n.reference_id,
    }));

  const transformedNotifications = [...serverNotifications, ...broadcastNotifications].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  const groupedNotifications = groupNotificationsByDate(transformedNotifications);

  // Marks only the one item tapped — real for both server-native rows and
  // broadcasts, since both now carry a real serverNotificationId. Only
  // server-native rows carry a referenceType (a broadcast tap keeps its own
  // existing behavior — playing the audio message — rather than navigating
  // away from it).
  const handleNotificationPress = (item: Notification) => {
    if (!item.read && item.serverNotificationId) {
      markAppNotificationRead(item.serverNotificationId);
    }
    if (item.referenceType) {
      router.push(getNotificationRoute(item.referenceType, selectedRole, item.referenceId) as any);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          accessibilityLabel="Go back"
          accessibilityRole="button"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifications</Text>
        {/* No onPress is wired to this icon yet (pre-existing gap, not touched here) -
            labeled honestly for what the icon depicts. */}
        <TouchableOpacity
          accessibilityLabel="Search notifications"
          accessibilityRole="button"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Ionicons name="search" size={24} color={theme.colors.text} />
        </TouchableOpacity>
      </View>
      
      <FlatList
        data={groupedNotifications}
        keyExtractor={(item) => item.title}
        renderItem={({ item }) => (
            <View style={styles.section}>
                <Text style={styles.sectionTitle}>{item.title}</Text>
                {item.data.map(notif => (
                    <NotificationItem
                        key={notif.id}
                        item={notif}
                        onPress={notif.serverNotificationId ? () => handleNotificationPress(notif) : undefined}
                    />
                ))}
            </View>
        )}
        contentContainerStyle={styles.listContainer}
        ListEmptyComponent={() => (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingTop: 60 }}>
                <Ionicons name="notifications-off-outline" size={48} color={theme.colors.textSecondary} style={{ marginBottom: 12 }} />
                <Text style={{ color: theme.colors.textSecondary, fontSize: 16, fontWeight: '600' }}>No new notifications.</Text>
            </View>
        )}
      />
    </SafeAreaView>
  );
};

const createStyles = (theme: AppTheme) => StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: theme.colors.background },
    header: {
        backgroundColor: theme.colors.background,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: 16,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.border,
    },
    headerTitle: { fontSize: 20, fontWeight: 'bold', color: theme.colors.text },
    listContainer: { padding: 16, backgroundColor: theme.colors.background, flexGrow: 1 },
    section: { marginBottom: 24 },
    sectionTitle: {
        fontSize: 12,
        fontWeight: '700',
        color: theme.colors.textSecondary,
        marginBottom: 12,
        textTransform: 'uppercase',
        letterSpacing: 0.8,
    },
    itemContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: theme.colors.card,
        borderRadius: 12,
        padding: 16,
        marginBottom: 10,
        borderWidth: 1,
        borderColor: theme.colors.border,
    },
    unreadItem: { borderWidth: 2, borderColor: theme.colors.primary },
    iconContainer: { width: 48, height: 48, borderRadius: 24, justifyContent: 'center', alignItems: 'center', marginRight: 16 },
    textContainer: { flex: 1 },
    itemTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
    itemDescription: { fontSize: 14, color: theme.colors.textSecondary, marginTop: 4, lineHeight: 20 },
    itemTime: { fontSize: 12, color: theme.colors.textSecondary, alignSelf: 'flex-start' },
    playButton: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
    playButtonText: { fontSize: 14, color: theme.colors.primary, fontWeight: '600' },
});

export default NotificationScreen;
