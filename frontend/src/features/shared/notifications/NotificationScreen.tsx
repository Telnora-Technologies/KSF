import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, SafeAreaView, ScrollView, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Audio } from 'expo-av';
import { useSelector } from 'react-redux';
import { Notification, Broadcast, AppNotification } from '../../../types';
import {
  useGetBroadcastsQuery,
  useGetAppNotificationsQuery,
  useMarkAppNotificationReadMutation,
  useMarkAllAppNotificationsReadMutation,
  useDismissAppNotificationMutation,
  useRestoreAppNotificationMutation,
  useClearReadAppNotificationsMutation,
  useRemoveBroadcastForEveryoneMutation,
} from '../../../state/features/apiSlice';
import { findBroadcastNotification } from '../../../utils/broadcastNotifications';
import { getNotificationRoute } from '../../../utils/notificationNavigation';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import { TourTarget } from '../../tutor/TourTarget';

// Notifications. Each person has their OWN copy of every notification, so
// reading, clearing or restoring one only changes their own list. Layout:
//   New       - everything unread; emergencies and critical reports first and
//               pinned there until read, then newest first;
//   earlier   - what has been read, grouped by day;
//   Cleared   - what the person cleared (hidden, never deleted; Restore brings it back).
// Only a READ notification can be cleared, so nothing urgent is swept away unseen.
// Admin can also remove a (test or mistaken) broadcast for everyone.

const safeDate = (value: string | undefined | null) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

// "Just now", "5 min ago", "3 h ago", then the clock time (today) or the date.
const relativeTime = (value: string) => {
  const d = safeDate(value);
  if (!d) return '';
  const mins = Math.floor((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24 && d.toDateString() === new Date().toDateString()) return `${hours} h ago`;
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
};

const dayTitle = (value: string) => {
  const date = safeDate(value);
  if (!date) return 'Unknown date';
  if (date.toDateString() === new Date().toDateString()) return 'Today';
  if (date.toDateString() === new Date(Date.now() - 86400000).toDateString()) return 'Yesterday';
  return date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
};

const groupByDay = (items: Notification[]) => {
  const groups: { title: string; data: Notification[] }[] = [];
  items.forEach((n) => {
    const key = dayTitle(n.date);
    const g = groups.find((x) => x.title === key);
    if (g) g.data.push(n);
    else groups.push({ title: key, data: [n] });
  });
  return groups;
};

const newestFirst = (a: Notification, b: Notification) => new Date(b.date).getTime() - new Date(a.date).getTime();

type Tab = 'all' | 'unread' | 'alerts' | 'cleared';

const KIND_LABEL: Record<string, string> = {
  new_report: 'Report',
  new_assignment: 'Assignment',
  shift_reminder: 'Shift',
  operational_update: 'Update',
  message: 'Message',
  broadcast: 'Broadcast',
};

// Notification Item with Audio Playback
const NotificationItem = ({
  item,
  onPress,
  onClear,
  onRestore,
  onRemoveForEveryone,
}: {
  item: Notification;
  onPress?: () => void;
  onClear?: () => void;
  onRestore?: () => void;
  onRemoveForEveryone?: () => void;
}) => {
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
  const icon = item.urgent ? { name: 'warning' as const, color: theme.colors.error } : icons[item.type] ?? icons.system;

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
      const { sound: newSound } = await Audio.Sound.createAsync({ uri: item.audioUrl }, { shouldPlay: true });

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
      console.error('Error playing sound:', error);
      Alert.alert('Playback Error', 'Could not play the audio file.');
    }
  }

  useEffect(() => {
    return sound ? () => { sound.unloadAsync(); } : undefined;
  }, [sound]);

  return (
    <TouchableOpacity
      style={[
        localStyles.itemContainer,
        !item.read && localStyles.unreadItem,
        item.urgent && !item.read && { borderLeftColor: theme.colors.error, borderLeftWidth: 4 },
      ]}
      onPress={onPress}
      onLongPress={onRemoveForEveryone}
      disabled={!onPress && !onRemoveForEveryone}
      accessibilityLabel={`Notification: ${item.title}${!item.read ? ', unread' : ''}`}
      accessibilityRole="button"
    >
      <View style={[localStyles.iconContainer, { backgroundColor: `${icon.color}22` }]}>
        <Ionicons name={icon.name} size={20} color={icon.color} />
      </View>
      <View style={localStyles.textContainer}>
        <View style={localStyles.titleRow}>
          {!item.read && <View style={[localStyles.unreadDot, { backgroundColor: item.urgent ? theme.colors.error : theme.colors.primary }]} />}
          <Text style={localStyles.itemTitle} numberOfLines={2}>{item.title}</Text>
        </View>
        {item.type === 'message' && item.audioUrl ? (
          <TouchableOpacity
            style={localStyles.playButton}
            onPress={playSound}
            accessibilityLabel={isPlaying ? 'Pause audio message' : 'Play audio message'}
            accessibilityRole="button"
          >
            <Ionicons name={isPlaying ? 'pause-circle' : 'play-circle'} size={30} color={theme.colors.primary} />
            <Text style={localStyles.playButtonText}>Play Audio Message</Text>
          </TouchableOpacity>
        ) : (
          <Text style={localStyles.itemDescription} numberOfLines={2}>{item.description}</Text>
        )}
        {!!item.kind && <Text style={localStyles.kindLabel}>{item.urgent ? 'EMERGENCY · ' : ''}{item.kind}</Text>}
      </View>
      <View style={localStyles.rightColumn}>
        <Text style={localStyles.itemTime}>{relativeTime(item.date)}</Text>
        {onClear && item.read && (
          <TouchableOpacity
            onPress={onClear}
            accessibilityLabel="Clear this notification"
            accessibilityRole="button"
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={localStyles.clearBtn}
          >
            <Ionicons name="close" size={18} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        )}
        {onRestore && (
          <TouchableOpacity
            onPress={onRestore}
            accessibilityLabel="Restore this notification"
            accessibilityRole="button"
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Text style={localStyles.restoreText}>Restore</Text>
          </TouchableOpacity>
        )}
      </View>
    </TouchableOpacity>
  );
};

const Header = ({ right }: { right?: React.ReactNode }) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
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
      {right ?? <View style={{ width: 24 }} />}
    </View>
  );
};

const NotificationScreen = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [tab, setTab] = useState<Tab>('all');
  const { data: broadcastsData, isLoading, isError } = useGetBroadcastsQuery();
  const { data: appNotifications } = useGetAppNotificationsQuery();
  const { data: clearedRows = [] } = useGetAppNotificationsQuery({ cleared: true });
  const [markAppNotificationRead] = useMarkAppNotificationReadMutation();
  const [markAllRead] = useMarkAllAppNotificationsReadMutation();
  const [dismiss] = useDismissAppNotificationMutation();
  const [restore] = useRestoreAppNotificationMutation();
  const [clearRead] = useClearReadAppNotificationsMutation();
  const [removeForEveryone] = useRemoveBroadcastForEveryoneMutation();
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);
  const isAdmin = selectedRole === 'admin';
  // Opening this screen never marks anything read by itself - only the item a
  // person actually taps, or "Mark all read" when they choose it.

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Header />
        <ActivityIndicator style={{ flex: 1 }} color={theme.colors.primary} />
      </SafeAreaView>
    );
  }

  if (isError || !broadcastsData) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <Header />
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <Text style={{ color: theme.colors.textSecondary }}>Failed to load notifications.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const isUrgentText = (s: string) => /emergency|critical|\bsos\b/i.test(s);

  // Broadcasts: shown only while this person has a notification row for them (a
  // broadcast with none predates per-person tracking, or was cleared) - the row
  // is what says whether THIS person has read or cleared it.
  const broadcastNotifications: Notification[] = broadcastsData
    .map((broadcast: Broadcast) => {
      const serverRow = findBroadcastNotification(broadcast.id, appNotifications);
      if (!serverRow) return null;
      const entry: Notification = {
        id: broadcast.id.toString(),
        title: broadcast.title,
        // Emergency broadcasts carry real text too (type 'emergency', not 'audio').
        description: broadcast.type === 'audio' ? 'Audio message' : broadcast.message,
        date: broadcast.created_at,
        type: 'message',
        read: serverRow.is_read,
        audioUrl: broadcast.type === 'audio' ? broadcast.message : undefined,
        serverNotificationId: serverRow.id,
        urgent: broadcast.type === 'emergency' || isUrgentText(broadcast.title),
        broadcastId: broadcast.id,
        kind: 'Broadcast',
      };
      return entry;
    })
    .filter((n): n is Notification => n !== null);

  // Server-side notifications (pkg/notifications) - every event type except
  // 'broadcast' itself, which is represented above via the broadcast feed.
  const APP_TYPE_MAP: Record<AppNotification['type'], Notification['type']> = {
    new_report: 'update',
    new_assignment: 'update',
    shift_reminder: 'alert',
    operational_update: 'update',
    message: 'message',
    broadcast: 'message',
  };
  const toEntry = (n: AppNotification): Notification => ({
    id: `srv-${n.id}`,
    title: n.title,
    description: n.body,
    date: n.created_at,
    type: APP_TYPE_MAP[n.type] || 'system',
    read: n.is_read,
    serverNotificationId: n.id,
    referenceType: n.reference_type,
    referenceId: n.reference_id,
    urgent: isUrgentText(n.title),
    kind: KIND_LABEL[n.type],
  });
  const serverNotifications: Notification[] = (appNotifications || []).filter((n) => n.type !== 'broadcast').map(toEntry);

  const all = [...serverNotifications, ...broadcastNotifications].sort(newestFirst);
  const unread = all.filter((n) => !n.read);
  // Emergencies and critical reports first, then the rest, each newest first.
  const newItems = [...unread.filter((n) => n.urgent), ...unread.filter((n) => !n.urgent)];
  const earlier = all.filter((n) => n.read);
  const urgentAll = all.filter((n) => n.urgent);
  const clearedItems: Notification[] = clearedRows.map(toEntry).sort(newestFirst);

  // Marks only the one item tapped.
  const handlePress = (item: Notification) => {
    if (!item.read && item.serverNotificationId) {
      markAppNotificationRead(item.serverNotificationId);
    }
    if (item.referenceType) {
      router.push(getNotificationRoute(item.referenceType, selectedRole, item.referenceId) as any);
    }
  };

  const handleRemoveForEveryone = (item: Notification) => {
    if (!isAdmin || !item.broadcastId) return;
    Alert.alert(
      'Remove for everyone?',
      `"${item.title}" will disappear from EVERY person's notifications and the broadcast history. Use this for test or mistaken messages.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove for everyone',
          style: 'destructive',
          onPress: async () => {
            try {
              await removeForEveryone(item.broadcastId as number).unwrap();
            } catch (e: any) {
              Alert.alert('Error', e?.data?.message || 'Could not remove this message.');
            }
          },
        },
      ],
    );
  };

  const handleClear = async (item: Notification) => {
    if (!item.serverNotificationId) return;
    try {
      await dismiss(item.serverNotificationId).unwrap();
    } catch (e: any) {
      Alert.alert('Could not clear', e?.data?.message || 'Please try again.');
    }
  };

  const handleClearRead = () => {
    if (earlier.length === 0) return;
    Alert.alert('Clear read notifications?', 'They move to your Cleared list. You can restore them there. Unread ones stay.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', onPress: () => clearRead() },
    ]);
  };

  const renderItem = (n: Notification, opts: { clearable?: boolean; cleared?: boolean } = {}) => (
    <NotificationItem
      key={n.id}
      item={n}
      onPress={n.serverNotificationId ? () => handlePress(n) : undefined}
      onClear={opts.clearable && n.serverNotificationId ? () => handleClear(n) : undefined}
      onRestore={opts.cleared && n.serverNotificationId ? () => restore(n.serverNotificationId as number) : undefined}
      onRemoveForEveryone={isAdmin && n.broadcastId ? () => handleRemoveForEveryone(n) : undefined}
    />
  );

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'all', label: 'All' },
    { id: 'unread', label: 'Unread', count: unread.length },
    { id: 'alerts', label: 'Alerts', count: urgentAll.filter((n) => !n.read).length },
    { id: 'cleared', label: 'Cleared' },
  ];

  const empty = (text: string) => (
    <View style={{ alignItems: 'center', paddingTop: 60 }}>
      <Ionicons name="notifications-off-outline" size={48} color={theme.colors.textSecondary} style={{ marginBottom: 12 }} />
      <Text style={{ color: theme.colors.textSecondary, fontSize: 16, fontWeight: '600' }}>{text}</Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <Header />

      <View style={styles.actionBar}>
        <TourTarget id="notifications.mark_all_read">
        <TouchableOpacity
          onPress={() => unread.length > 0 && markAllRead()}
          disabled={unread.length === 0}
          accessibilityLabel="Mark all notifications read"
          accessibilityRole="button"
          style={unread.length === 0 && { opacity: 0.4 }}
        >
          <Text style={styles.actionText}>Mark all read</Text>
        </TouchableOpacity>
        </TourTarget>
        <TourTarget id="notifications.clear_read">
        <TouchableOpacity
          onPress={handleClearRead}
          disabled={earlier.length === 0}
          accessibilityLabel="Clear read notifications"
          accessibilityRole="button"
          style={earlier.length === 0 && { opacity: 0.4 }}
        >
          <Text style={styles.actionText}>Clear read</Text>
        </TouchableOpacity>
        </TourTarget>
      </View>

      <View style={styles.tabRow}>
        {tabs.map((t) => (
          <TouchableOpacity
            key={t.id}
            onPress={() => setTab(t.id)}
            style={[styles.tab, tab === t.id && { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }]}
            accessibilityRole="button"
            accessibilityState={{ selected: tab === t.id }}
            accessibilityLabel={t.label}
          >
            <Text style={[styles.tabText, tab === t.id && { color: theme.colors.white }]}>
              {t.label}{t.count ? ` · ${t.count}` : ''}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.listContainer}>
        {tab === 'all' && (
          <>
            {newItems.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>New · {newItems.length}</Text>
                {newItems.map((n) => renderItem(n))}
              </View>
            )}
            {groupByDay(earlier).map((g) => (
              <View key={g.title} style={styles.section}>
                <Text style={styles.sectionTitle}>{g.title}</Text>
                {g.data.map((n) => renderItem(n, { clearable: true }))}
              </View>
            ))}
            {all.length === 0 && empty('No notifications.')}
          </>
        )}
        {tab === 'unread' && (
          <>
            {newItems.map((n) => renderItem(n))}
            {newItems.length === 0 && empty("You're all caught up.")}
          </>
        )}
        {tab === 'alerts' && (
          <>
            {urgentAll.map((n) => renderItem(n, { clearable: true }))}
            {urgentAll.length === 0 && empty('No emergency alerts.')}
          </>
        )}
        {tab === 'cleared' && (
          <>
            {clearedItems.length > 0 && <Text style={styles.sectionHint}>Cleared notifications are hidden, not deleted. Tap Restore to bring one back.</Text>}
            {clearedItems.map((n) => renderItem(n, { cleared: true }))}
            {clearedItems.length === 0 && empty('Nothing cleared.')}
          </>
        )}
      </ScrollView>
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
  actionBar: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 12 },
  actionText: { fontSize: 13, fontWeight: '800', color: theme.colors.primary },
  tabRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 12, flexWrap: 'wrap' },
  tab: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  tabText: { fontSize: 12, fontWeight: '700', color: theme.colors.text },
  listContainer: { paddingHorizontal: 16, paddingBottom: 40, backgroundColor: theme.colors.background, flexGrow: 1 },
  section: { marginBottom: 20 },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: theme.colors.textSecondary,
    marginBottom: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  sectionHint: { fontSize: 12, color: theme.colors.textSecondary, marginBottom: 10 },
  itemContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  unreadItem: { backgroundColor: `${theme.colors.primary}0D`, borderColor: `${theme.colors.primary}40` },
  iconContainer: { width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  textContainer: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  unreadDot: { width: 8, height: 8, borderRadius: 4 },
  itemTitle: { flex: 1, fontSize: 15, fontWeight: '700', color: theme.colors.text },
  itemDescription: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 3, lineHeight: 18 },
  kindLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase', color: theme.colors.textSecondary, marginTop: 6 },
  rightColumn: { alignItems: 'flex-end', marginLeft: 8, minWidth: 56, gap: 6 },
  itemTime: { fontSize: 11, color: theme.colors.textSecondary },
  clearBtn: { padding: 2 },
  restoreText: { fontSize: 12, fontWeight: '800', color: theme.colors.primary },
  playButton: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  playButtonText: { fontSize: 14, color: theme.colors.primary, fontWeight: '600' },
});

export default NotificationScreen;
