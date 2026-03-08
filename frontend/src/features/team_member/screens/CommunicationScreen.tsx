import React, { useState , useMemo} from 'react'
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  RefreshControl,
  TextInput,
  Modal,
  Alert,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { User } from '../../../types'
import { router } from 'expo-router'
import {
  useGetBroadcastsQuery,
  useGetAvailableChatRoomsQuery,
  useGetUserUnitRoomsQuery,
  useGetConversationsQuery,
  useGetUnitHeadQuery,
  useStartOrGetConversationMutation,
  ChatRoom,
} from '../../../state/features/apiSlice'
import { useTheme } from '../../../theme/ThemeContext';
import type { AppTheme } from '../../../theme/theme';

const CommunicationScreen = () => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  // --- Sub-components moved inside for styles/theme access ---
  const Header = ({
    user,
    broadcasts,
  }: {
    user: User | null
    broadcasts: any
  }) => {
    const broadcastCount = Array.isArray(broadcasts)
      ? broadcasts.length
      : broadcasts?.data?.length || 0

    return (
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
        >
          <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Communication Panel</Text>
          <Text style={styles.headerSubtitle}>Unit Head & Team Chat</Text>
        </View>
        <View style={styles.headerRight}>
          <TouchableOpacity
            onPress={() => router.push('/(app)/notifications')}
          >
            <Ionicons name="notifications-outline" size={24} color="#FFFFFF" />
            {broadcastCount > 0 && (
              <View style={styles.notificationBadge}>
                <Text style={styles.notificationText}>{broadcastCount}</Text>
              </View>
            )}
          </TouchableOpacity>
          <Image
            source={{ uri: user?.avatar }}
            style={styles.headerAvatar}
          />
        </View>
      </View>
    )
  }

  const Section = ({
    title,
    children,
    actionText,
    onAction,
  }: {
    title: string
    children: React.ReactNode
    actionText?: string
    onAction?: () => void
  }) => (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {actionText && (
          <TouchableOpacity onPress={onAction}>
            <Text style={styles.actionText}>{actionText}</Text>
          </TouchableOpacity>
        )}
      </View>
      <View style={styles.card}>{children}</View>
    </View>
  )

  const BroadcastMessage = ({ item }: { item: any }) => {
    const priorityColors: Record<string, { text: string; bg: string }> = {
      high: { text: '#DC2626', bg: '#FEE2E2' },
      medium: { text: '#D97706', bg: '#FEF3C7' },
      low: { text: theme.colors.textSecondary, bg: '#F3F4F6' },
      sos: { text: '#DC2626', bg: '#FEE2E2' },
    }

    const priority = item.priority?.toLowerCase() || 'low'
    const colors = priorityColors[priority] || priorityColors.low

    const timeAgo = item.created_at
      ? new Date(item.created_at).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })
      : 'Just now'

    return (
      <View
        style={[
          styles.broadcastItem,
          { backgroundColor: colors.bg, borderLeftColor: colors.text },
        ]}
      >
        <Ionicons
          name="chatbubble-ellipses-outline"
          size={24}
          color={colors.text}
          style={{ marginRight: 12 }}
        />
        <View style={{ flex: 1 }}>
          <View style={styles.broadcastHeader}>
            <Text style={[styles.broadcastSource, { color: colors.text }]}>
              {item.title || 'Broadcast'}
            </Text>
            <Text style={[styles.broadcastPriority, { color: colors.text }]}>
              {priority.toUpperCase()}
            </Text>
          </View>
          <Text style={styles.broadcastMessage}>{item.message}</Text>
          <Text style={styles.broadcastTime}>{timeAgo}</Text>
        </View>
      </View>
    )
  }

  const ContactButton = ({
    item,
    onPress,
  }: {
    item: any
    onPress?: () => void
  }) => (
    <TouchableOpacity
      style={[styles.contactButton, { backgroundColor: item.bgColor }]}
      onPress={onPress}
    >
      <Ionicons name={item.icon} size={28} color={item.color} />
      <Text style={[styles.contactButtonText, { color: item.color }]}>
        {item.label}
      </Text>
      <Text style={styles.contactButtonSubtext}>{item.sublabel}</Text>
    </TouchableOpacity>
  )

  const { user } = useSelector((state: RootState) => state.auth)
  const [isRefreshing, setIsRefreshing] = useState(false)

  const { data: broadcasts, isLoading, refetch } = useGetBroadcastsQuery()
  const { data: availableRooms, isLoading: isLoadingRooms } = useGetAvailableChatRoomsQuery()
  const { data: unitRooms } = useGetUserUnitRoomsQuery()
  const { data: conversations, refetch: refetchConversations } = useGetConversationsQuery()
  const { data: unitHead } = useGetUnitHeadQuery()
  const [startConversation] = useStartOrGetConversationMutation()

  // Combine all chat rooms
  const chatRooms = [...(availableRooms || []), ...(unitRooms || [])].filter(
    (room, idx, arr) => arr.findIndex(r => r.id === room.id) === idx
  )

  const onRefresh = async () => {
    setIsRefreshing(true)
    await Promise.all([refetch(), refetchConversations()])
    setIsRefreshing(false)
  }

  const handleMessageUnitHead = async () => {
    if (!unitHead?.id) {
      Alert.alert('Error', 'Unit head not found')
      return
    }
    try {
      const conversation = await startConversation({ user_id: parseInt(String(unitHead.id), 10) }).unwrap()
      router.push({ pathname: '/(app)/directMessageConversation', params: { conversationId: conversation.id.toString() } })
    } catch (error) {
      Alert.alert('Error', 'Failed to start conversation')
    }
  }

  const handleOpenChatRoom = (room: ChatRoom) => {
    router.push({ pathname: '/(app)/chatRoom', params: { roomId: room.id.toString() } })
  }

  // Get real broadcasts or show empty state
  const broadcastMessages =
    broadcasts?.slice(0, 5).map((broadcast: any) => ({
      ...broadcast,
      priority: broadcast.title?.toLowerCase().includes('sos')
        ? 'sos'
        : 'medium',
    })) || []

  const unreadDMs = conversations?.conversations?.filter(c => c.unread_count > 0).length || 0
  const totalBroadcasts = broadcasts?.length || 0

  const contactButtons = [
    {
      label: 'Direct Messages',
      sublabel: `${unreadDMs > 0 ? `${unreadDMs} unread` : 'Chat with team'}`,
      icon: 'chatbubbles-outline' as const,
      color: '#1D4ED8',
      bgColor: '#DBEAFE',
      onPress: () => router.push('/(app)/directMessages'),
    },
    {
      label: 'SOS Alert',
      sublabel: 'Emergency',
      icon: 'warning-outline' as const,
      color: '#DC2626',
      bgColor: '#FEE2E2',
      onPress: () => router.push('/(app)/emergencyPush'),
    },
    {
      label: 'Report Incident',
      sublabel: 'Field Report',
      icon: 'document-text-outline' as const,
      color: '#D97706',
      bgColor: '#FEF3C7',
      onPress: () => router.push('/(app)/reports'),
    },
    {
      label: 'GPS Check-In',
      sublabel: 'Location',
      icon: 'location-outline' as const,
      color: '#10B981',
      bgColor: '#D1FAE5',
      onPress: () => router.push('/(app)/gps_checkin'),
    },
  ]

  // Get Unit Head info from user's unit
  const unitHeadName = unitHead?.firstname
    ? `${unitHead.firstname} ${unitHead.lastname}`
    : user?.unit?.name
    ? `${user.unit.name} Head`
    : 'Unit Head'

  return (
    <SafeAreaView style={styles.safeArea}>
      <Header user={user} broadcasts={broadcasts} />
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />
        }
      >
        <Section title="Your Unit Head">
          <View style={styles.unitHeadCard}>
            <Image
              source={{
                uri: unitHead?.photo || `https://i.pravatar.cc/150?u=unithead${user?.unit?.id || 1}`,
              }}
              style={styles.unitHeadAvatar}
            />
            <View style={styles.unitHeadInfo}>
              <Text style={styles.unitHeadName}>{unitHeadName}</Text>
              <Text style={styles.unitHeadSubtitle}>
                {user?.unit?.name || 'Your Unit'}
              </Text>
            </View>
            <View style={styles.onlineIndicator}>
              <View style={styles.onlineDot} />
              <Text style={styles.onlineText}>Online</Text>
            </View>
          </View>
          <View style={styles.contactActions}>
            <TouchableOpacity
              style={styles.textChatButton}
              onPress={handleMessageUnitHead}
            >
              <Ionicons name="chatbubbles-outline" size={20} color="#FFFFFF" />
              <Text style={styles.contactButtonTextMain}>Send Message</Text>
            </TouchableOpacity>
          </View>
        </Section>

        {/* Chat Rooms Section */}
        <Section title="Chat Rooms" actionText={chatRooms.length > 3 ? 'View All' : undefined}>
          {isLoadingRooms ? (
            <ActivityIndicator style={{ padding: 20 }} />
          ) : chatRooms.length > 0 ? (
            chatRooms.slice(0, 3).map((room) => (
              <TouchableOpacity
                key={room.id}
                style={styles.chatRoomItem}
                onPress={() => handleOpenChatRoom(room)}
              >
                <View style={styles.chatRoomIcon}>
                  <Ionicons
                    name={room.room_type === 'unit' ? 'shield' : 'people'}
                    size={24}
                    color="#3B82F6"
                  />
                </View>
                <View style={styles.chatRoomInfo}>
                  <Text style={styles.chatRoomName}>{room.name}</Text>
                  <Text style={styles.chatRoomSubtext}>
                    {room.description || `${room.member_count || 0} members`}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color="#9CA3AF" />
              </TouchableOpacity>
            ))
          ) : (
            <View style={styles.emptyState}>
              <Ionicons name="people-outline" size={48} color="#9CA3AF" />
              <Text style={styles.emptyText}>No chat rooms available</Text>
            </View>
          )}
        </Section>

        <Section
          title="Broadcast Messages"
          actionText={broadcastMessages.length > 0 ? 'View All' : undefined}
          onAction={() => router.push('/(app)/notifications')}
        >
          {isLoading ? (
            <ActivityIndicator style={{ padding: 20 }} />
          ) : broadcastMessages.length > 0 ? (
            broadcastMessages.map((msg: any, i: number) => (
              <BroadcastMessage key={msg.id || i} item={msg} />
            ))
          ) : (
            <View style={styles.emptyState}>
              <Ionicons
                name="chatbubble-outline"
                size={48}
                color="#9CA3AF"
              />
              <Text style={styles.emptyText}>No broadcast messages</Text>
              <Text style={styles.emptySubtext}>
                New messages will appear here
              </Text>
            </View>
          )}
        </Section>

        <Section title="Quick Actions">
          <View style={styles.contactGrid}>
            {contactButtons.map((btn, i) => (
              <ContactButton
                key={i}
                item={btn}
                onPress={btn.onPress}
              />
            ))}
          </View>
        </Section>
      </ScrollView>
    </SafeAreaView>
  )
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.background },
  container: { backgroundColor: '#F9FAFB', padding: 16 },
  header: {
    backgroundColor: theme.colors.background,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  backButton: { marginRight: 12, padding: 4 },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#FFFFFF' },
  headerSubtitle: { fontSize: 13, color: theme.colors.textSecondary },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginLeft: 'auto',
  },
  notificationBadge: {
    position: 'absolute',
    right: -5,
    top: -5,
    backgroundColor: '#EF4444',
    borderRadius: 10,
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: theme.colors.background,
  },
  notificationText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: 'bold',
  },
  headerAvatar: { width: 40, height: 40, borderRadius: 20 },
  section: { marginBottom: 16 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: theme.colors.text },
  actionText: { color: '#3B82F6', fontWeight: '600' },
  card: {
    backgroundColor: theme.colors.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  unitHeadCard: { flexDirection: 'row', alignItems: 'center' },
  unitHeadAvatar: { width: 64, height: 64, borderRadius: 32, marginRight: 16 },
  unitHeadInfo: { flex: 1 },
  unitHeadName: { fontSize: 18, fontWeight: 'bold' },
  unitHeadSubtitle: { color: theme.colors.textSecondary, marginTop: 2 },
  lastSeen: { color: theme.colors.textSecondary, fontSize: 12, marginTop: 4 },
  onlineIndicator: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  onlineDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#10B981' },
  onlineText: { color: '#065F46', fontWeight: '600' },
  contactActions: { flexDirection: 'row', gap: 12, marginTop: 16 },
  textChatButton: {
    flex: 1,
    backgroundColor: '#3B82F6',
    paddingVertical: 14,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  contactButtonTextMain: { color: '#FFFFFF', fontSize: 16, fontWeight: 'bold' },
  // Chat Room styles
  chatRoomItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  chatRoomIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#DBEAFE',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  chatRoomInfo: { flex: 1 },
  chatRoomName: { fontSize: 15, fontWeight: '600', color: '#1F2937' },
  chatRoomSubtext: { fontSize: 13, color: '#6B7280', marginTop: 2 },
  broadcastItem: {
    padding: 16,
    borderRadius: 12,
    borderLeftWidth: 4,
    marginBottom: 12,
  },
  broadcastHeader: { flexDirection: 'row', justifyContent: 'space-between' },
  broadcastSource: { fontWeight: 'bold', fontSize: 16 },
  broadcastPriority: { fontWeight: '600', fontSize: 11 },
  broadcastMessage: { color: theme.colors.text, marginVertical: 8, lineHeight: 20 },
  broadcastTime: { fontSize: 12, color: theme.colors.textSecondary },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
  },
  emptyText: { color: theme.colors.textSecondary, marginTop: 12, fontSize: 16 },
  emptySubtext: { color: theme.colors.textSecondary, fontSize: 14, marginTop: 4 },
  contactGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  contactButton: {
    width: '48%',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginBottom: 12,
  },
  contactButtonText: { fontSize: 15, fontWeight: 'bold', marginTop: 8 },
  contactButtonSubtext: { fontSize: 12, color: '#6B7280' },
})

export default CommunicationScreen
