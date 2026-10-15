import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';
import {
  useCreateDirectChatMutation,
  useCreateGroupChatMutation,
  useGetChatConversationsQuery,
  useGetChatMessagesQuery,
  useGetChatUsersQuery,
  useGetGideonOperationsQuery,
  useGetMyLeadershipDashboardQuery,
  useMarkChatConversationReadMutation,
  useDeleteChatConversationMutation,
  useSendChatMessageMutation,
} from '../../../state/features/apiSlice';
import { ChatConversation, ChatParticipant } from '../../../types';
import { useWebSocket } from '../../../hooks/useWebSocket';
import apiClient, { getStoredAuthToken } from '../../../api';
import { TourTarget } from '../../tutor/TourTarget';
import {
  EffectiveSeen,
  directSeenText,
  effectiveSeen,
  groupSeenText,
  lastSeenOwnMessageId,
  tickLabel,
  tickState,
} from '../../../utils/chatSeen';
import { SeenSheet, TickBadge } from './SeenTicks';

// Wraps a child in a tutor marker only when an id is given.
const MaybeTour = ({ id, children }: { id?: string; children: React.ReactElement }) => (id ? <TourTarget id={id}>{children}</TourTarget> : children);

// Team Lead gets the same group-chat privilege via a separate leadership
// check below (not a role in this set) - see canCreateGroup in ChatScreen.
const GROUP_CHAT_ROLES = new Set(['admin', 'gideon']);

const formatRelativeTime = (value?: string) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const now = Date.now();
  const diff = now - date.getTime();
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diff < minute) return 'now';
  if (diff < hour) return `${Math.floor(diff / minute)}m`;
  if (diff < day) return `${Math.floor(diff / hour)}h`;
  return date.toLocaleDateString();
};

const getConversationTitle = (conversation: ChatConversation, currentUserId?: number) => {
  if (conversation.type === 'group') {
    return conversation.name || 'Group chat';
  }

  const otherMember = conversation.members.find((member) => member.id !== currentUserId);
  return otherMember?.name || 'Direct chat';
};

const getConversationSubtitle = (conversation: ChatConversation, currentUserId?: number) => {
  if (conversation.last_message?.message) {
    return conversation.last_message.message;
  }

  if (conversation.type === 'group') {
    return `${conversation.members.length} members`;
  }

  const otherMember = conversation.members.find((member) => member.id !== currentUserId);
  return otherMember?.user_name || 'No messages yet';
};

export default function ChatScreen() {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { startUserId } = useLocalSearchParams<{ startUserId?: string }>();
  const { user, selectedRole } = useSelector((state: RootState) => state.auth);
  const currentUserId = user?.id ? Number(user.id) : undefined;
  // A Team Lead isn't a selectable role like admin/gideon - it's "currently
  // leading at least one active operation's group", the same thing
  // MyLeadershipScreen/CreateShiftScreen already check via this same query.
  // The server has the real, authoritative check either way - this only
  // decides whether to show the button at all.
  const { data: leadershipGroups = [] } = useGetMyLeadershipDashboardQuery(undefined, {
    skip: !!(selectedRole && GROUP_CHAT_ROLES.has(selectedRole)),
  });
  const canCreateGroup = (selectedRole ? GROUP_CHAT_ROLES.has(selectedRole) : false) || leadershipGroups.length > 0;
  // E5b: only fetched for a Gideon - skipped otherwise, since only Gideon has
  // an operation of their own to offer linking a new group chat to.
  const { data: gideonOperations = [] } = useGetGideonOperationsQuery(undefined, { skip: selectedRole !== 'gideon' });
  const activeGideonOperations = useMemo(() => gideonOperations.filter((op) => op.status === 'Active'), [gideonOperations]);

  const [selectedConversationId, setSelectedConversationId] = useState<number | null>(null);
  const [composerText, setComposerText] = useState('');
  const [createModalVisible, setCreateModalVisible] = useState(false);
  const [groupMode, setGroupMode] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [groupName, setGroupName] = useState('');
  const [selectedUsers, setSelectedUsers] = useState<number[]>([]);
  // E5b: optional - links a new group chat to one of the creator's own
  // operations, so it archives automatically once that operation ends.
  // Only Gideon (an operation's actual commander) has a meaningful
  // "my operation" to link to here; Admin/Team Lead group chats simply
  // don't get this field, same as before this fix.
  const [selectedOperationId, setSelectedOperationId] = useState<number | null>(null);
  const [pendingConversation, setPendingConversation] = useState<ChatConversation | null>(null);
  const [wsToken, setWsToken] = useState<string | undefined>(undefined);

  // The token lives in SecureStore, not Redux (see src/api/index.ts) — fetch
  // it once for the websocket connection, which authenticates the same way
  // every other request does (an Authorization header, attached in
  // useWebSocket via the connection's own options).
  useEffect(() => {
    getStoredAuthToken().then(setWsToken);
  }, []);

  const {
    isConnected: isLiveConnected,
    newMessages: liveMessages,
    typingUsers: liveTypingUsers,
    readsByConversation,
    sendTypingIndicator,
    clearMessages: clearLiveMessages,
  } = useWebSocket({
    conversationId: selectedConversationId,
    token: wsToken,
    baseUrl: apiClient.defaults.baseURL || '',
  });

  const {
    data: conversations = [],
    isLoading: conversationsLoading,
    isError: conversationsError,
    refetch: refetchConversations,
  } = useGetChatConversationsQuery(undefined, { 
    pollingInterval: 30000,
    skipPollingIfUnfocused: true,
    refetchOnMountOrArgChange: 5, // Re-fetch every 5 seconds on mount
  });

  const { data: chatUsers = [], isLoading: usersLoading } = useGetChatUsersQuery();

  const selectedConversation = useMemo(
    () =>
      conversations.find((conversation) => conversation.id === selectedConversationId) ||
      (pendingConversation?.id === selectedConversationId ? pendingConversation : null),
    [conversations, pendingConversation, selectedConversationId]
  );

  const {
    data: messages = [],
    isLoading: messagesLoading,
    isError: messagesError,
    refetch: refetchMessages,
  } = useGetChatMessagesQuery(selectedConversationId ?? 0, {
    skip: !selectedConversationId,
    // The websocket delivers new messages live; REST polling only needs to
    // run as a slower fallback while it's connected, and at the original
    // faster interval when it isn't (e.g. still connecting, or the socket
    // dropped and hasn't reconnected yet).
    pollingInterval: !selectedConversationId ? 0 : isLiveConnected ? 30000 : 10000, skipPollingIfUnfocused: true,
  });

  // Merge REST history with live-delivered messages, de-duplicating by id —
  // a message the current user just sent arrives back over the socket too.
  const combinedMessages = useMemo(() => {
    const byId = new Map<number, any>();
    for (const m of messages) byId.set(m.id, m);
    for (const m of liveMessages) {
      // Keep the seen details the REST copy already has; the live copy has none.
      if (m.conversation_id === selectedConversationId) byId.set(m.id, { ...(byId.get(m.id) || {}), ...m });
    }
    return Array.from(byId.values()).sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
  }, [messages, liveMessages, selectedConversationId]);

  // Live messages accumulate across reconnects (see useWebSocket) — clear
  // them whenever the selected conversation changes so switching chats
  // doesn't leak a previous conversation's live messages into the next one.
  useEffect(() => {
    clearLiveMessages();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedConversationId]);

  const [createDirectChat, { isLoading: creatingDirect }] = useCreateDirectChatMutation();
  const [createGroupChat, { isLoading: creatingGroup }] = useCreateGroupChatMutation();
  const [sendChatMessage, { isLoading: sendingMessage }] = useSendChatMessageMutation();
  const [markConversationRead] = useMarkChatConversationReadMutation();
  const [deleteChatConversation] = useDeleteChatConversationMutation();
  const messagesListRef = useRef<FlatList<any>>(null);

  useEffect(() => {
    if (!pendingConversation || !selectedConversationId) {
      return;
    }

    if (conversations.some((conversation) => conversation.id === selectedConversationId)) {
      setPendingConversation(null);
    }
  }, [conversations, pendingConversation, selectedConversationId]);

  // Mark the open conversation read: when it is opened, and again whenever new messages
  // arrive while it is open (a short delay batches a burst into one call). Before, it ran
  // only once on opening, so messages read live still showed as unread in the list.
  //
  // "Seen" ticks: this is what tells the sender "seen", so it must only run when the person
  // can really see the chat - the app in the foreground AND this screen in front. When the app
  // is in the background (or another screen is on top) nothing is marked; it catches up the
  // moment they come back (resumeTick).
  const openMessageCount = combinedMessages.length;
  const screenFocusedRef = useRef(true);
  const [resumeTick, setResumeTick] = useState(0);
  useFocusEffect(
    useCallback(() => {
      screenFocusedRef.current = true;
      setResumeTick((n) => n + 1);
      return () => {
        screenFocusedRef.current = false;
      };
    }, [])
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setResumeTick((n) => n + 1);
    });
    return () => sub.remove();
  }, []);
  const lookingAtChat = () => AppState.currentState === 'active' && screenFocusedRef.current;
  useEffect(() => {
    if (!selectedConversationId || !lookingAtChat()) return;
    const timeoutId = setTimeout(() => {
      if (!lookingAtChat()) return;
      markConversationRead(selectedConversationId).catch(() => undefined);
    }, 800);
    return () => clearTimeout(timeoutId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedConversationId, openMessageCount, resumeTick]);

  // ---- "Seen" ----
  const [seenSheet, setSeenSheet] = useState<EffectiveSeen | null>(null);
  const liveReads = (selectedConversationId && readsByConversation[selectedConversationId]) || undefined;
  const seenMembers = useMemo(
    () => (selectedConversation?.members || []).map((m) => ({ id: m.id, name: m.name })),
    [selectedConversation]
  );
  const lastSeenId = useMemo(
    () =>
      selectedConversation && selectedConversation.type !== 'group' && currentUserId
        ? lastSeenOwnMessageId(combinedMessages, currentUserId, seenMembers, liveReads)
        : null,
    [selectedConversation, combinedMessages, currentUserId, seenMembers, liveReads]
  );
  // The newest message I wrote: the tutor points at its ticks (and its "Seen by" line).
  const lastOwnId = useMemo(
    () => [...combinedMessages].reverse().find((m: any) => m.sender_id === currentUserId)?.id,
    [combinedMessages, currentUserId]
  );

  // Typing in the "Start chat" box narrows the people list: every typed word must appear in the person's
  // name or username (any order, capitals ignored), so "mia ob" finds "Mia Obi".
  const matchesUserSearch = (user: { name?: string; user_name?: string }) => {
    const words = userSearch.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return true;
    const hay = `${user.name || ''} ${user.user_name || ''}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  };

  const resetModalState = () => {
    setUserSearch('');
    setCreateModalVisible(false);
    setGroupMode(false);
    setGroupName('');
    setSelectedUsers([]);
    setSelectedOperationId(null);
  };

  const toggleUserSelection = (userId: number) => {
    setSelectedUsers((previous) =>
      previous.includes(userId)
        ? previous.filter((id) => id !== userId)
        : [...previous, userId]
    );
  };

  const handleStartDirectChat = async (participant: ChatParticipant) => {
    try {
      const result = await createDirectChat({ user_id: participant.id }).unwrap();
      
      // Set the selected conversation ID immediately
      // The conversation was just created on the backend
      const normalizedConversation: ChatConversation = {
        ...result,
        id: Number(result.id),
        unread_count: Number(result.unread_count || 0),
        members: Array.isArray(result.members) ? result.members : [],
      };
      setPendingConversation(normalizedConversation);
      setSelectedConversationId(normalizedConversation.id);
      
      // Refetch conversations in the background to update the list
      // We don't need to wait for this - the conversation is already created
      // and we're displaying it by ID
      refetchConversations();
      
      resetModalState();
    } catch (error: any) {
      console.error('Direct chat error:', JSON.stringify(error, null, 2));
      Alert.alert('Unable to start chat', error?.data?.message || 'Please try again.');
    }
  };

  // Effect: auto-start a direct chat when navigated here with a target user (e.g. from Team Coordination)
  const startedForUserId = React.useRef<string | null>(null);
  useEffect(() => {
    if (!startUserId || usersLoading || selectedConversationId) return;
    if (startedForUserId.current === startUserId) return;
    const participant = chatUsers.find((u) => String(u.id) === String(startUserId));
    if (participant) {
      startedForUserId.current = startUserId;
      handleStartDirectChat(participant);
    }
  }, [startUserId, usersLoading, chatUsers, selectedConversationId]);

  const handleCreateGroup = async () => {
    if (!groupName.trim()) {
      Alert.alert('Group name required', 'Enter a name for the group chat.');
      return;
    }
    if (selectedUsers.length === 0) {
      Alert.alert('Members required', 'Select at least one user for the group chat.');
      return;
    }

    try {
      const result = await createGroupChat({
        name: groupName.trim(),
        user_ids: selectedUsers,
        operation_id: selectedOperationId ?? undefined,
      }).unwrap();
      
      // Set the selected conversation ID immediately
      // The conversation was just created on the backend
      const normalizedConversation: ChatConversation = {
        ...result,
        id: Number(result.id),
        unread_count: Number(result.unread_count || 0),
        members: Array.isArray(result.members) ? result.members : [],
      };
      setPendingConversation(normalizedConversation);
      setSelectedConversationId(normalizedConversation.id);
      
      // Refetch conversations in the background to update the list
      // We don't need to wait for this - the conversation is already created
      // and we're displaying it by ID
      refetchConversations();
      
      resetModalState();
    } catch (error: any) {
      console.error('Create group error:', JSON.stringify(error, null, 2));
      Alert.alert('Unable to create group', error?.data?.message || 'Please try again.');
    }
  };

  const typingStopTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleComposerChange = (text: string) => {
    setComposerText(text);
    if (!selectedConversationId || !isLiveConnected) return;
    sendTypingIndicator(true);
    if (typingStopTimeout.current) clearTimeout(typingStopTimeout.current);
    typingStopTimeout.current = setTimeout(() => sendTypingIndicator(false), 3000);
  };

  const handleSendMessage = async () => {
    if (!selectedConversationId || !composerText.trim()) {
      return;
    }

    const message = composerText.trim();
    setComposerText('');
    if (typingStopTimeout.current) clearTimeout(typingStopTimeout.current);
    if (isLiveConnected) sendTypingIndicator(false);

    try {
      // Send via HTTP
      await sendChatMessage({
        conversation_id: selectedConversationId,
        message,
      }).unwrap();

      // Refetch conversations and messages after a short delay
      setTimeout(() => {
        refetchConversations();
      }, 500);
    } catch (error: any) {
      setComposerText(message);
      Alert.alert('Message failed', error?.data?.message || 'Please try again.');
    }
  };

  // Deleting a chat only removes it from this person's own list; the others keep theirs.
  const confirmDeleteChat = (conversationId: number, title: string) => {
    Alert.alert(
      'Delete chat?',
      `This removes your chat with ${title} from your list. The other people still have it, and it comes back if someone sends a new message.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteChatConversation(conversationId).unwrap();
              if (selectedConversationId === conversationId) setSelectedConversationId(null);
            } catch (error: any) {
              Alert.alert('Unable to delete chat', error?.data?.message || 'Please try again.');
            }
          },
        },
      ]
    );
  };

  const renderConversationItem = ({ item }: { item: ChatConversation }) => {
    const isActive = item.id === selectedConversationId;
    const title = getConversationTitle(item, currentUserId);
    const subtitle = getConversationSubtitle(item, currentUserId);

    return (
      <TouchableOpacity
        style={[styles.conversationCard, isActive && styles.conversationCardActive]}
        onPress={() => setSelectedConversationId(item.id)}
        onLongPress={() => confirmDeleteChat(item.id, title)}
        activeOpacity={0.8}
        accessibilityLabel={`Open chat with ${title}`}
        accessibilityRole="button"
      >
        <View style={styles.avatarCircle}>
          <Text style={styles.avatarText}>{title.charAt(0).toUpperCase()}</Text>
        </View>
        <View style={styles.conversationBody}>
          <View style={styles.conversationHeader}>
            <Text style={styles.conversationTitle} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.conversationTime}>
              {formatRelativeTime(item.last_message_at || item.updated_at)}
            </Text>
          </View>
          <View style={styles.conversationFooter}>
            <Text style={styles.conversationSnippet} numberOfLines={1}>
              {subtitle}
            </Text>
            {item.unread_count > 0 && (
              <View style={styles.unreadBadge}>
                <Text style={styles.unreadBadgeText}>
                  {item.unread_count > 99 ? '99+' : item.unread_count}
                </Text>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderMessageItem = ({ item }: { item: any }) => {
    const isOwnMessage = currentUserId === item.sender_id;
    const isGroupChat = selectedConversation?.type === 'group';
    const seen = isOwnMessage ? effectiveSeen(item, seenMembers, liveReads) : null;
    const tick = seen ? tickState(seen.count, seen.total) : null;

    return (
      <View style={[styles.messageRow, isOwnMessage && styles.messageRowOwn]}>
        <View style={[styles.messageColumn, isOwnMessage && styles.messageColumnOwn]}>
          <View style={[styles.messageBubble, isOwnMessage ? styles.messageBubbleOwn : styles.messageBubbleOther]}>
            {!isOwnMessage && isGroupChat && (
              <Text style={styles.messageSender}>{item.sender?.name || 'Unknown sender'}</Text>
            )}
            <Text style={[styles.messageText, isOwnMessage && styles.messageTextOwn]}>{item.message}</Text>
            <View style={styles.messageFooter}>
              <Text style={[styles.messageTimeInline, isOwnMessage && styles.messageTimeOwn]}>
                {formatRelativeTime(item.created_at)}
              </Text>
              {seen && tick && (
                <MaybeTour id={item.id === lastOwnId ? 'chat.seen_ticks' : undefined}>
                  <TickBadge state={tick} label={tickLabel(tick, seen, !!isGroupChat)} />
                </MaybeTour>
              )}
            </View>
          </View>
          {seen && tick && isGroupChat && seen.count > 0 && (
            <MaybeTour id={item.id === lastOwnId ? 'chat.seen_by' : undefined}>
            <TouchableOpacity
              style={styles.seenButton}
              onPress={() => setSeenSheet(seen)}
              accessibilityRole="button"
              accessibilityLabel={`${groupSeenText(seen)}. Tap to see who.`}
            >
              <Text style={styles.seenText}>{groupSeenText(seen)}</Text>
            </TouchableOpacity>
            </MaybeTour>
          )}
          {seen && !isGroupChat && item.id === lastSeenId && (
            <Text style={styles.seenText}>{directSeenText(seen)}</Text>
          )}
        </View>
      </View>
    );
  };

  if (conversationsLoading && conversations.length === 0) {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.header}>
          <View>
            <Text style={styles.headerTitle}>Chats</Text>
          </View>
          <TouchableOpacity
            style={styles.headerButton}
            onPress={() => setCreateModalVisible(true)}
            accessibilityLabel="New chat"
            accessibilityRole="button"
          >
            <Ionicons name="create-outline" size={20} color={theme.colors.white} />
            <Text style={styles.headerButtonText}>New chat</Text>
          </TouchableOpacity>
        </View>
        
        <View style={styles.loadingContainer}>
          <ActivityIndicator color={theme.colors.primary} size="large" />
          <Text style={styles.loadingText}>Loading conversations...</Text>
        </View>

        <Modal
          visible={createModalVisible}
          animationType="slide"
          transparent
          onRequestClose={resetModalState}
        >
          {/* Backdrop: only exists to catch tap-outside-to-dismiss - no
              spoken label needed for an invisible control. */}
          <Pressable style={styles.modalOverlay} onPress={resetModalState}>
            {/* Inner layer exists purely to stop the tap from bubbling to the
                backdrop above - not a control of its own. */}
            <Pressable style={styles.modalCard} onPress={() => undefined}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Start chat</Text>
                <TouchableOpacity
                  onPress={resetModalState}
                  accessibilityLabel="Close"
                  accessibilityRole="button"
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Ionicons name="close" size={22} color={theme.colors.text} />
                </TouchableOpacity>
              </View>

              {canCreateGroup && (
                <View style={styles.modeToggle}>
                  <TouchableOpacity
                    style={[styles.modeButton, !groupMode && styles.modeButtonActive]}
                    onPress={() => {
                      setGroupMode(false);
                      setGroupName('');
                      setSelectedUsers([]);
                    }}
                    accessibilityLabel="Direct chat"
                    accessibilityRole="button"
                  >
                    <Text style={[styles.modeButtonText, !groupMode && styles.modeButtonTextActive]}>Direct</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modeButton, groupMode && styles.modeButtonActive]}
                    onPress={() => setGroupMode(true)}
                    accessibilityLabel="Group chat"
                    accessibilityRole="button"
                  >
                    <Text style={[styles.modeButtonText, groupMode && styles.modeButtonTextActive]}>Group</Text>
                  </TouchableOpacity>
                </View>
              )}

                {groupMode && canCreateGroup && (
                  <TextInput
                    value={groupName}
                    onChangeText={setGroupName}
                    placeholder="Group name"
                    placeholderTextColor={theme.colors.textSecondary}
                    style={styles.groupNameInput}
                  />
                )}

                {groupMode && canCreateGroup && activeGideonOperations.length > 0 && (
                  <View style={{ marginBottom: 12 }}>
                    <Text style={styles.userMeta}>Link to operation (optional)</Text>
                    {activeGideonOperations.map((op) => {
                      const opId = parseInt(op.id, 10);
                      const selected = selectedOperationId === opId;
                      return (
                        <TouchableOpacity
                          key={op.id}
                          style={[styles.userRow, selected && styles.userRowSelected]}
                          onPress={() => setSelectedOperationId(selected ? null : opId)}
                          accessibilityLabel={selected ? `Unlink operation ${op.title}` : `Link to operation ${op.title}`}
                          accessibilityRole="button"
                        >
                          <Ionicons name="flag-outline" size={18} color={theme.colors.textSecondary} />
                          <View style={{ flex: 1, marginLeft: 8 }}>
                            <Text style={styles.userName}>{op.title}</Text>
                          </View>
                          {selected && <Ionicons name="checkmark-circle" size={20} color={theme.colors.primary} />}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}

                <TextInput
                  value={userSearch}
                  onChangeText={setUserSearch}
                  placeholder="Search people by name or username"
                  placeholderTextColor={theme.colors.textSecondary}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="search"
                  accessibilityLabel="Search people"
                  style={styles.groupNameInput}
                />
                {usersLoading ? (
                  <View style={{ padding: 20, alignItems: 'center' }}>
                    <ActivityIndicator color={theme.colors.primary} />
                  </View>
                ) : (
                  <FlatList
                    data={chatUsers.filter((user) => (groupMode || user.id !== currentUserId) && matchesUserSearch(user))}
                    ListEmptyComponent={<Text style={styles.userMeta}>{userSearch.trim() ? 'Nobody matches that search.' : 'No people to show.'}</Text>}
                    keyExtractor={(item) => item.id.toString()}
                    renderItem={({ item: user }) => (
                      <Pressable
                        style={styles.userRow}
                        onPress={() => {
                          if (groupMode) {
                            toggleUserSelection(user.id);
                          } else {
                            handleStartDirectChat(user);
                          }
                        }}
                        accessibilityLabel={groupMode
                          ? (selectedUsers.includes(user.id) ? `Remove ${user.name} from group` : `Add ${user.name} to group`)
                          : `Start chat with ${user.name}`}
                        accessibilityRole="button"
                      >
                        {groupMode && (
                          <View
                            style={[
                              styles.checkbox,
                              selectedUsers.includes(user.id) && styles.checkboxChecked,
                            ]}
                          >
                            {selectedUsers.includes(user.id) && (
                              <Ionicons name="checkmark" size={16} color={theme.colors.white} />
                            )}
                          </View>
                        )}
                        <Image
                          source={{ uri: user.avatar }}
                          style={styles.userAvatar}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.userName}>{user.name}</Text>
                          <Text style={styles.userMeta}>@{user.user_name}</Text>
                        </View>
                      </Pressable>
                    )}
                    scrollEnabled={false}
                    contentContainerStyle={styles.userList}
                  />
                )}

                {groupMode && (
                  <TouchableOpacity
                    style={[styles.createGroupButton, creatingGroup && styles.createGroupButtonDisabled]}
                    onPress={handleCreateGroup}
                    disabled={creatingGroup}
                    accessibilityLabel="Create group"
                    accessibilityRole="button"
                  >
                    {creatingGroup ? (
                      <ActivityIndicator color={theme.colors.white} />
                    ) : (
                      <Text style={styles.createGroupButtonText}>Create Group</Text>
                    )}
                  </TouchableOpacity>
                )}
            </Pressable>
          </Pressable>
        </Modal>
      </SafeAreaView>
    );
  }

  if (conversationsError) {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.loadingContainer}>
          <Ionicons name="cloud-offline-outline" size={40} color={theme.colors.textSecondary} />
          <Text style={styles.emptyTitle}>Unable to load chats</Text>
          <TouchableOpacity
            style={styles.retryMessagesButton}
            onPress={() => refetchConversations()}
            accessibilityLabel="Retry loading chats"
            accessibilityRole="button"
          >
            <Text style={styles.retryMessagesButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const totalUnread = conversations.reduce((total, conversation) => total + conversation.unread_count, 0);

  // Plain computation, not useMemo — this runs after the early returns
  // above, and hooks can't be called conditionally.
  const typingNames = !selectedConversation || liveTypingUsers.size === 0
    ? ''
    : selectedConversation.members
        .filter((member) => member.id !== currentUserId && liveTypingUsers.has(member.id))
        .map((member) => member.name.split(' ')[0])
        .join(', ');

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {selectedConversation ? (
          <View style={styles.content}>
            <View style={styles.chatHeader}>
              <TouchableOpacity
                style={styles.backButton}
                onPress={() => setSelectedConversationId(null)}
                accessibilityLabel="Go back to chat list"
                accessibilityRole="button"
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
              </TouchableOpacity>
              <View style={{ flex: 1 }}>
                <Text style={styles.chatTitle} numberOfLines={1}>
                  {getConversationTitle(selectedConversation, currentUserId)}
                </Text>
                <Text style={styles.chatMeta} numberOfLines={1}>
                  {typingNames
                    ? `${typingNames} typing…`
                    : selectedConversation.type === 'group'
                    ? `${selectedConversation.members.length} members`
                    : selectedConversation.members.find((member) => member.id !== currentUserId)?.user_name || 'Direct chat'}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.backButton}
                onPress={() => confirmDeleteChat(selectedConversation.id, getConversationTitle(selectedConversation, currentUserId))}
                accessibilityLabel="Delete this chat"
                accessibilityRole="button"
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Ionicons name="trash-outline" size={22} color={theme.colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <SeenSheet seen={seenSheet} onClose={() => setSeenSheet(null)} />

            <FlatList
              ref={messagesListRef}
              // Start at the newest message, and follow new ones as they arrive.
              onContentSizeChange={() => messagesListRef.current?.scrollToEnd({ animated: false })}
              data={combinedMessages}
              keyExtractor={(item) => item.id.toString()}
              renderItem={renderMessageItem}
              contentContainerStyle={styles.messagesList}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={
                messagesLoading ? (
                  <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 32 }} />
                ) : messagesError ? (
                  <View style={styles.emptyMessages}>
                    <Text style={styles.emptyTitle}>Unable to load messages</Text>
                    <TouchableOpacity
                      style={styles.retryMessagesButton}
                      onPress={() => refetchMessages()}
                      accessibilityLabel="Retry loading messages"
                      accessibilityRole="button"
                    >
                      <Text style={styles.retryMessagesButtonText}>Retry</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.emptyMessages}>
                    <Text style={styles.emptyTitle}>No messages yet</Text>
                    <Text style={styles.emptyText}>Send the first message to start the conversation.</Text>
                  </View>
                )
              }
            />

            <View style={styles.composer}>
              <TextInput
                value={composerText}
                onChangeText={handleComposerChange}
                placeholder="Type a message"
                placeholderTextColor={theme.colors.textSecondary}
                style={styles.composerInput}
                multiline
                // G7d: matches the server's own existing 5000-character limit
                // (SendMessageRequest.Validate) - stops someone typing past
                // it and hitting a confusing server error on send.
                maxLength={5000}
              />
              <TouchableOpacity
                style={[styles.sendButton, (!composerText.trim() || sendingMessage) && styles.sendButtonDisabled]}
                onPress={handleSendMessage}
                disabled={!composerText.trim() || sendingMessage}
                accessibilityLabel="Send message"
                accessibilityRole="button"
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Ionicons name="send" size={18} color={theme.colors.white} />
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={styles.content}>
            <View style={styles.header}>
              <View>
                <Text style={styles.headerTitle}>Chats</Text>
                {totalUnread > 0 && (
                  <Text style={styles.headerSubtitle}>{totalUnread} unread messages</Text>
                )}
              </View>
              <TourTarget id="chat.new_button">
              <TouchableOpacity
                style={styles.headerButton}
                onPress={() => setCreateModalVisible(true)}
                accessibilityLabel="New chat"
                accessibilityRole="button"
              >
                <Ionicons name="create-outline" size={20} color={theme.colors.white} />
                <Text style={styles.headerButtonText}>New chat</Text>
              </TouchableOpacity>
              </TourTarget>
            </View>

            <FlatList
              data={conversations}
              keyExtractor={(item) => item.id.toString()}
              renderItem={renderConversationItem}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.conversationList}
              ListEmptyComponent={
                <View style={styles.emptyState}>
                  <Ionicons name="chatbubble-ellipses-outline" size={42} color={theme.colors.textSecondary} />
                  <Text style={styles.emptyTitle}>No chats yet</Text>
                  <Text style={styles.emptyText}>Start a direct chat or create a group if your role allows it.</Text>
                </View>
              }
            />
          </View>
        )}

        <Modal
          visible={createModalVisible}
          animationType="slide"
          transparent
          onRequestClose={resetModalState}
        >
          {/* Backdrop: only exists to catch tap-outside-to-dismiss - no
              spoken label needed for an invisible control. */}
          <Pressable style={styles.modalOverlay} onPress={resetModalState}>
            {/* Inner layer exists purely to stop the tap from bubbling to the
                backdrop above - not a control of its own. */}
            <Pressable style={styles.modalCard} onPress={() => undefined}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Start chat</Text>
                <TouchableOpacity
                  onPress={resetModalState}
                  accessibilityLabel="Close"
                  accessibilityRole="button"
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Ionicons name="close" size={22} color={theme.colors.text} />
                </TouchableOpacity>
              </View>

              {canCreateGroup && (
                <View style={styles.modeToggle}>
                  <TouchableOpacity
                    style={[styles.modeButton, !groupMode && styles.modeButtonActive]}
                    onPress={() => {
                      setGroupMode(false);
                      setGroupName('');
                      setSelectedUsers([]);
                    }}
                    accessibilityLabel="Direct chat"
                    accessibilityRole="button"
                  >
                    <Text style={[styles.modeButtonText, !groupMode && styles.modeButtonTextActive]}>Direct</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modeButton, groupMode && styles.modeButtonActive]}
                    onPress={() => setGroupMode(true)}
                    accessibilityLabel="Group chat"
                    accessibilityRole="button"
                  >
                    <Text style={[styles.modeButtonText, groupMode && styles.modeButtonTextActive]}>Group</Text>
                  </TouchableOpacity>
                </View>
              )}

              {groupMode && canCreateGroup && (
                <TextInput
                  value={groupName}
                  onChangeText={setGroupName}
                  placeholder="Group name"
                  placeholderTextColor={theme.colors.textSecondary}
                  style={styles.groupNameInput}
                />
              )}

              {groupMode && canCreateGroup && activeGideonOperations.length > 0 && (
                <View style={{ marginBottom: 12 }}>
                  <Text style={styles.userMeta}>Link to operation (optional)</Text>
                  {activeGideonOperations.map((op) => {
                    const opId = parseInt(op.id, 10);
                    const selected = selectedOperationId === opId;
                    return (
                      <TouchableOpacity
                        key={op.id}
                        style={[styles.userRow, selected && styles.userRowSelected]}
                        onPress={() => setSelectedOperationId(selected ? null : opId)}
                        accessibilityLabel={selected ? `Unlink operation ${op.title}` : `Link to operation ${op.title}`}
                        accessibilityRole="button"
                      >
                        <Ionicons name="flag-outline" size={18} color={theme.colors.textSecondary} />
                        <View style={{ flex: 1, marginLeft: 8 }}>
                          <Text style={styles.userName}>{op.title}</Text>
                        </View>
                        {selected && <Ionicons name="checkmark-circle" size={20} color={theme.colors.primary} />}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              <TextInput
                value={userSearch}
                onChangeText={setUserSearch}
                placeholder="Search people by name or username"
                placeholderTextColor={theme.colors.textSecondary}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                accessibilityLabel="Search people"
                style={styles.groupNameInput}
              />
              {usersLoading ? (
                <ActivityIndicator color={theme.colors.primary} style={{ marginVertical: 24 }} />
              ) : (
                <FlatList
                  data={chatUsers.filter(matchesUserSearch)}
                  ListEmptyComponent={<Text style={styles.userMeta}>{userSearch.trim() ? 'Nobody matches that search.' : 'No people to show.'}</Text>}
                  keyExtractor={(item) => item.id.toString()}
                  contentContainerStyle={styles.userList}
                  renderItem={({ item }) => {
                    const selected = selectedUsers.includes(item.id);
                    return (
                      <TouchableOpacity
                        style={[styles.userRow, selected && styles.userRowSelected]}
                        onPress={() => (groupMode ? toggleUserSelection(item.id) : handleStartDirectChat(item))}
                        disabled={creatingDirect || creatingGroup}
                        accessibilityLabel={groupMode
                          ? (selected ? `Remove ${item.name} from group` : `Add ${item.name} to group`)
                          : `Start chat with ${item.name}`}
                        accessibilityRole="button"
                      >
                        <View style={styles.userAvatar}>
                          <Text style={styles.userAvatarText}>{item.name.charAt(0).toUpperCase()}</Text>
                        </View>
                        <View style={styles.userInfo}>
                          <Text style={styles.userName}>{item.name}</Text>
                          <Text style={styles.userMeta}>{item.user_name}</Text>
                        </View>
                        {groupMode && (
                          <Ionicons
                            name={selected ? 'checkbox' : 'square-outline'}
                            size={22}
                            color={selected ? theme.colors.primary : theme.colors.textSecondary}
                          />
                        )}
                      </TouchableOpacity>
                    );
                  }}
                />
              )}

              {groupMode && canCreateGroup && (
                <TouchableOpacity
                  style={[styles.createGroupButton, creatingGroup && styles.createGroupButtonDisabled]}
                  onPress={handleCreateGroup}
                  disabled={creatingGroup}
                  accessibilityLabel="Create group chat"
                  accessibilityRole="button"
                >
                  <Text style={styles.createGroupButtonText}>
                    {creatingGroup ? 'Creating...' : 'Create group chat'}
                  </Text>
                </TouchableOpacity>
              )}
            </Pressable>
          </Pressable>
        </Modal>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (theme: ReturnType<typeof useAppTheme>) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    loadingContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingHorizontal: 24,
    },
    loadingText: {
      marginTop: 8,
      color: theme.colors.textSecondary,
      fontSize: 14,
    },
    header: {
      backgroundColor: theme.colors.primaryDark,
      paddingHorizontal: 18,
      paddingVertical: 18,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    headerTitle: {
      color: theme.colors.white,
      fontSize: 24,
      fontWeight: '700',
    },
    // Header background is always theme.colors.primaryDark (identical in
    // both light/dark modes), so this translucent white overlay text/chip
    // stays correct in both - no matching theme token for the tint itself.
    headerSubtitle: {
      color: 'rgba(255,255,255,0.75)',
      marginTop: 4,
      fontSize: 13,
    },
    headerButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: 'rgba(255,255,255,0.16)',
      borderRadius: 999,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    headerButtonText: {
      color: theme.colors.white,
      fontWeight: '700',
    },
    content: {
      flex: 1,
    },
    conversationList: {
      padding: 16,
      gap: 12,
    },
    conversationCard: {
      backgroundColor: theme.colors.card,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderRadius: 18,
      padding: 14,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    conversationCardActive: {
      borderColor: theme.colors.primary,
      backgroundColor: `${theme.colors.primary}20`,
    },
    avatarCircle: {
      width: 46,
      height: 46,
      borderRadius: 23,
      backgroundColor: theme.colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: {
      color: theme.colors.white,
      fontWeight: '700',
      fontSize: 16,
    },
    conversationBody: {
      flex: 1,
    },
    conversationHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 12,
    },
    conversationTitle: {
      flex: 1,
      color: theme.colors.text,
      fontSize: 16,
      fontWeight: '700',
    },
    conversationTime: {
      color: theme.colors.textSecondary,
      fontSize: 12,
    },
    conversationFooter: {
      marginTop: 8,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    conversationSnippet: {
      flex: 1,
      color: theme.colors.textSecondary,
      fontSize: 13,
    },
    unreadBadge: {
      minWidth: 24,
      paddingHorizontal: 7,
      height: 24,
      borderRadius: 12,
      backgroundColor: theme.colors.error,
      alignItems: 'center',
      justifyContent: 'center',
    },
    unreadBadgeText: {
      color: theme.colors.white,
      fontWeight: '700',
      fontSize: 11,
    },
    chatHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 18,
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
      backgroundColor: theme.colors.foreground,
    },
    backButton: {
      padding: 4,
    },
    chatTitle: {
      color: theme.colors.text,
      fontSize: 18,
      fontWeight: '700',
    },
    chatMeta: {
      color: theme.colors.textSecondary,
      marginTop: 4,
      fontSize: 13,
    },
    messagesList: {
      padding: 16,
      gap: 12,
      flexGrow: 1,
    },
    messageRow: {
      alignItems: 'flex-start',
    },
    messageRowOwn: {
      alignItems: 'flex-end',
    },
    messageBubble: {
      maxWidth: '100%', // the 82% limit now lives on messageColumn
      borderRadius: 18,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    messageBubbleOwn: {
      backgroundColor: theme.colors.primary,
      borderBottomRightRadius: 6,
    },
    messageBubbleOther: {
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderBottomLeftRadius: 6,
    },
    messageSender: {
      color: theme.colors.primary,
      fontWeight: '700',
      marginBottom: 4,
      fontSize: 12,
    },
    messageText: {
      color: theme.colors.text,
      fontSize: 15,
      lineHeight: 21,
    },
    messageTextOwn: {
      color: theme.colors.white,
    },
    messageTime: {
      marginTop: 8,
      color: theme.colors.textSecondary,
      fontSize: 11,
      alignSelf: 'flex-end',
    },
    messageColumn: {
      maxWidth: '82%',
      alignItems: 'flex-start',
    },
    messageColumnOwn: {
      alignItems: 'flex-end',
    },
    messageFooter: {
      marginTop: 8,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 6,
    },
    messageTimeInline: {
      color: theme.colors.textSecondary,
      fontSize: 11,
    },
    seenButton: {
      minHeight: 44,
      paddingHorizontal: 8,
      justifyContent: 'center',
      marginTop: -6,
    },
    seenText: {
      color: theme.colors.textSecondary,
      fontSize: 12,
      fontWeight: '600',
      marginTop: 2,
    },
    // Own-message bubble background is always theme.colors.primary
    // (identical in both modes) - translucent white timestamp text stays
    // readable in both, no matching theme token for the tint itself.
    messageTimeOwn: {
      color: 'rgba(255,255,255,0.78)',
    },
    composer: {
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
      backgroundColor: theme.colors.foreground,
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 12,
    },
    composerInput: {
      flex: 1,
      maxHeight: 120,
      backgroundColor: theme.colors.card,
      color: theme.colors.text,
      borderColor: theme.colors.border,
      borderWidth: 1,
      borderRadius: 18,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    sendButton: {
      width: 46,
      height: 46,
      borderRadius: 23,
      backgroundColor: theme.colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sendButtonDisabled: {
      opacity: 0.45,
    },
    emptyState: {
      alignItems: 'center',
      paddingVertical: 32,
      paddingHorizontal: 24,
    },
    emptyMessages: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 28,
      gap: 10,
    },
    retryMessagesButton: {
      marginTop: 12,
      backgroundColor: theme.colors.primary,
      borderRadius: 999,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    retryMessagesButtonText: {
      color: theme.colors.white,
      fontWeight: '700',
    },
    emptyTitle: {
      color: theme.colors.text,
      fontSize: 18,
      fontWeight: '700',
    },
    emptyText: {
      color: theme.colors.textSecondary,
      fontSize: 14,
      textAlign: 'center',
      lineHeight: 21,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.45)',
      justifyContent: 'flex-end',
    },
    modalCard: {
      maxHeight: '88%',
      backgroundColor: theme.colors.background,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      padding: 18,
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 16,
    },
    modalTitle: {
      color: theme.colors.text,
      fontSize: 20,
      fontWeight: '700',
    },
    modeToggle: {
      flexDirection: 'row',
      backgroundColor: theme.colors.card,
      borderRadius: 14,
      padding: 4,
      marginBottom: 16,
    },
    modeButton: {
      flex: 1,
      borderRadius: 10,
      paddingVertical: 10,
      alignItems: 'center',
    },
    modeButtonActive: {
      backgroundColor: theme.colors.primary,
    },
    modeButtonText: {
      color: theme.colors.textSecondary,
      fontWeight: '700',
    },
    modeButtonTextActive: {
      color: theme.colors.white,
    },
    groupNameInput: {
      borderWidth: 1,
      borderColor: theme.colors.border,
      backgroundColor: theme.colors.card,
      color: theme.colors.text,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 12,
      marginBottom: 14,
    },
    userList: {
      gap: 10,
      paddingBottom: 10,
    },
    userRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: 16,
      padding: 12,
      marginBottom: 8,
    },
    checkbox: {
      width: 22,
      height: 22,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: theme.colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkboxChecked: {
      backgroundColor: theme.colors.primary,
      borderColor: theme.colors.primary,
    },
    userRowSelected: {
      borderColor: theme.colors.primary,
      backgroundColor: `${theme.colors.primary}20`,
    },
    userAvatar: {
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: theme.colors.primaryDark,
      alignItems: 'center',
      justifyContent: 'center',
    },
    userAvatarText: {
      color: theme.colors.white,
      fontWeight: '700',
    },
    userInfo: {
      flex: 1,
    },
    userName: {
      color: theme.colors.text,
      fontWeight: '700',
      fontSize: 15,
    },
    userMeta: {
      color: theme.colors.textSecondary,
      fontSize: 13,
      marginTop: 2,
    },
    createGroupButton: {
      marginTop: 14,
      backgroundColor: theme.colors.primary,
      borderRadius: 16,
      alignItems: 'center',
      paddingVertical: 14,
    },
    createGroupButtonDisabled: {
      opacity: 0.6,
    },
    createGroupButtonText: {
      color: theme.colors.white,
      fontWeight: '700',
      fontSize: 15,
    },
  });
