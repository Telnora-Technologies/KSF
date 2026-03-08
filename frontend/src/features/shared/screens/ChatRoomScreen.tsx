import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Image,
  Alert,
  Modal,
  Pressable,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';
import {
  useGetChatRoomByIdQuery,
  useGetChatMessagesQuery,
  useSendChatMessageMutation,
  useEditChatMessageMutation,
  useDeleteChatMessageMutation,
  useAddReactionMutation,
  useRemoveReactionMutation,
  usePinMessageMutation,
  useUnpinMessageMutation,
  useMarkChatRoomReadMutation,
  useGetChatRoomMembersWithDetailsQuery,
  ChatMessage,
  ChatRoomMember,
  MemberRole,
} from '../../../state/features/apiSlice';

// Common emojis for reactions
const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

interface MessageItemProps {
  message: ChatMessage;
  isOwnMessage: boolean;
  onReply: () => void;
  onReact: (emoji: string) => void;
  onPin: () => void;
  onEdit: () => void;
  onDelete: () => void;
  canModerate: boolean;
  theme: ReturnType<typeof useAppTheme>;
}

const MessageItem: React.FC<MessageItemProps> = ({
  message,
  isOwnMessage,
  onReply,
  onReact,
  onPin,
  onEdit,
  onDelete,
  canModerate,
  theme,
}) => {
  const [showActions, setShowActions] = useState(false);
  const [showReactions, setShowReactions] = useState(false);

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const styles = createMessageStyles(theme, isOwnMessage);

  return (
    <Pressable
      onLongPress={() => setShowActions(true)}
      style={[styles.messageContainer, isOwnMessage && styles.ownMessageContainer]}
    >
      {!isOwnMessage && (
        <Image
          source={{ uri: message.sender?.photo || `https://i.pravatar.cc/40?u=${message.sender_id}` }}
          style={styles.avatar}
        />
      )}
      <View style={[styles.messageBubble, isOwnMessage && styles.ownMessageBubble]}>
        {!isOwnMessage && (
          <Text style={styles.senderName}>
            {message.sender?.firstname} {message.sender?.lastname}
          </Text>
        )}
        
        {message.reply_to && (
          <View style={styles.replyPreview}>
            <Text style={styles.replyText} numberOfLines={1}>
              ↩ {message.reply_to.content}
            </Text>
          </View>
        )}

        <Text style={[styles.messageText, isOwnMessage && styles.ownMessageText]}>
          {message.content}
        </Text>

        <View style={styles.messageFooter}>
          <Text style={styles.timeText}>{formatTime(message.created_at)}</Text>
          {message.is_edited && <Text style={styles.editedText}>edited</Text>}
          {message.is_pinned && <Ionicons name="pin" size={12} color={theme.colors.primary} />}
        </View>

        {/* Reactions */}
        {message.reactions && message.reactions.length > 0 && (
          <View style={styles.reactionsContainer}>
            {Object.entries(
              message.reactions.reduce((acc, r) => {
                acc[r.emoji] = (acc[r.emoji] || 0) + 1;
                return acc;
              }, {} as Record<string, number>)
            ).map(([emoji, count]) => (
              <TouchableOpacity
                key={emoji}
                style={styles.reactionBadge}
                onPress={() => onReact(emoji)}
              >
                <Text style={styles.reactionText}>{emoji} {count}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      {/* Action Menu Modal */}
      <Modal visible={showActions} transparent animationType="fade">
        <Pressable style={styles.modalOverlay} onPress={() => setShowActions(false)}>
          <View style={styles.actionMenu}>
            <TouchableOpacity
              style={styles.actionItem}
              onPress={() => { setShowActions(false); setShowReactions(true); }}
            >
              <Ionicons name="happy-outline" size={20} color={theme.colors.text} />
              <Text style={styles.actionText}>React</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.actionItem} onPress={() => { setShowActions(false); onReply(); }}>
              <Ionicons name="arrow-undo-outline" size={20} color={theme.colors.text} />
              <Text style={styles.actionText}>Reply</Text>
            </TouchableOpacity>
            {(canModerate || isOwnMessage) && (
              <TouchableOpacity style={styles.actionItem} onPress={() => { setShowActions(false); onPin(); }}>
                <Ionicons name={message.is_pinned ? "pin-outline" : "pin"} size={20} color={theme.colors.text} />
                <Text style={styles.actionText}>{message.is_pinned ? 'Unpin' : 'Pin'}</Text>
              </TouchableOpacity>
            )}
            {isOwnMessage && (
              <>
                <TouchableOpacity style={styles.actionItem} onPress={() => { setShowActions(false); onEdit(); }}>
                  <Ionicons name="pencil-outline" size={20} color={theme.colors.text} />
                  <Text style={styles.actionText}>Edit</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.actionItem} onPress={() => { setShowActions(false); onDelete(); }}>
                  <Ionicons name="trash-outline" size={20} color="#EF4444" />
                  <Text style={[styles.actionText, { color: '#EF4444' }]}>Delete</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </Pressable>
      </Modal>

      {/* Reaction Picker Modal */}
      <Modal visible={showReactions} transparent animationType="fade">
        <Pressable style={styles.modalOverlay} onPress={() => setShowReactions(false)}>
          <View style={styles.reactionPicker}>
            {REACTION_EMOJIS.map((emoji) => (
              <TouchableOpacity
                key={emoji}
                style={styles.emojiButton}
                onPress={() => { setShowReactions(false); onReact(emoji); }}
              >
                <Text style={styles.emojiText}>{emoji}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </Pressable>
      </Modal>
    </Pressable>
  );
};

const ChatRoomScreen: React.FC = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { roomId } = useLocalSearchParams<{ roomId: string }>();
  const { user } = useSelector((state: RootState) => state.auth);
  const flatListRef = useRef<FlatList>(null);

  const [message, setMessage] = useState('');
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<ChatMessage | null>(null);
  const [showMembers, setShowMembers] = useState(false);

  const roomIdNum = parseInt(roomId || '0', 10);

  const { data: room, isLoading: roomLoading } = useGetChatRoomByIdQuery(roomIdNum, { skip: !roomIdNum });
  const { data: messagesData, isLoading: messagesLoading, refetch: refetchMessages } = useGetChatMessagesQuery(
    { roomId: roomIdNum },
    { skip: !roomIdNum, pollingInterval: 5000 }
  );
  const { data: members } = useGetChatRoomMembersWithDetailsQuery(roomIdNum, { skip: !roomIdNum });

  const [sendMessage, { isLoading: sending }] = useSendChatMessageMutation();
  const [editMessage] = useEditChatMessageMutation();
  const [deleteMessage] = useDeleteChatMessageMutation();
  const [addReaction] = useAddReactionMutation();
  const [removeReaction] = useRemoveReactionMutation();
  const [pinMessage] = usePinMessageMutation();
  const [unpinMessage] = useUnpinMessageMutation();
  const [markAsRead] = useMarkChatRoomReadMutation();

  const messages = messagesData?.messages || [];

  // Get current user's role in the room
  const currentMember = members?.find((m) => m.user_id === parseInt(user?.id || '0', 10));
  const userRole: MemberRole = currentMember?.role || 'member';
  const canModerate = ['owner', 'admin', 'moderator'].includes(userRole);

  // Mark as read when entering
  useEffect(() => {
    if (roomIdNum) {
      markAsRead(roomIdNum);
    }
  }, [roomIdNum, markAsRead]);

  const handleSendMessage = async () => {
    if (!message.trim()) return;

    try {
      if (editingMessage) {
        await editMessage({ messageId: editingMessage.id, content: message.trim() }).unwrap();
        setEditingMessage(null);
      } else {
        await sendMessage({
          roomId: roomIdNum,
          content: message.trim(),
          reply_to_id: replyingTo?.id,
        }).unwrap();
        setReplyingTo(null);
      }
      setMessage('');
      refetchMessages();
    } catch (error) {
      Alert.alert('Error', 'Failed to send message');
    }
  };

  const handleReact = async (messageId: number, emoji: string) => {
    try {
      // Check if user already reacted with this emoji
      const msg = messages.find((m) => m.id === messageId);
      const existingReaction = msg?.reactions?.find(
        (r) => r.user_id === parseInt(user?.id || '0', 10) && r.emoji === emoji
      );

      if (existingReaction) {
        await removeReaction({ roomId: roomIdNum, messageId, emoji }).unwrap();
      } else {
        await addReaction({ roomId: roomIdNum, messageId, emoji }).unwrap();
      }
      refetchMessages();
    } catch (error) {
      Alert.alert('Error', 'Failed to add reaction');
    }
  };

  const handlePin = async (messageId: number, isPinned: boolean) => {
    try {
      if (isPinned) {
        await unpinMessage({ roomId: roomIdNum, messageId }).unwrap();
      } else {
        await pinMessage({ roomId: roomIdNum, messageId }).unwrap();
      }
      refetchMessages();
    } catch (error) {
      Alert.alert('Error', 'Failed to pin message');
    }
  };

  const handleDelete = async (messageId: number) => {
    Alert.alert('Delete Message', 'Are you sure you want to delete this message?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteMessage(messageId).unwrap();
            refetchMessages();
          } catch (error) {
            Alert.alert('Error', 'Failed to delete message');
          }
        },
      },
    ]);
  };

  const renderMessage = useCallback(
    ({ item }: { item: ChatMessage }) => (
      <MessageItem
        message={item}
        isOwnMessage={item.sender_id === parseInt(user?.id || '0', 10)}
        onReply={() => setReplyingTo(item)}
        onReact={(emoji) => handleReact(item.id, emoji)}
        onPin={() => handlePin(item.id, item.is_pinned)}
        onEdit={() => {
          setEditingMessage(item);
          setMessage(item.content);
        }}
        onDelete={() => handleDelete(item.id)}
        canModerate={canModerate}
        theme={theme}
      />
    ),
    [user?.id, canModerate, theme]
  );

  if (roomLoading || messagesLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <View style={styles.headerInfo}>
          <Text style={styles.headerTitle} numberOfLines={1}>{room?.name || 'Chat Room'}</Text>
          <Text style={styles.headerSubtitle}>
            {members?.length || 0} members • {room?.room_type || 'custom'}
          </Text>
        </View>
        <TouchableOpacity onPress={() => setShowMembers(true)}>
          <Ionicons name="people-outline" size={24} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* Messages List */}
      <FlatList
        ref={flatListRef}
        data={[...messages].reverse()}
        renderItem={renderMessage}
        keyExtractor={(item) => item.id.toString()}
        contentContainerStyle={styles.messagesList}
        inverted
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Ionicons name="chatbubbles-outline" size={48} color={theme.colors.textSecondary} />
            <Text style={styles.emptyText}>No messages yet</Text>
            <Text style={styles.emptySubtext}>Be the first to send a message!</Text>
          </View>
        }
      />

      {/* Reply Preview */}
      {replyingTo && (
        <View style={styles.replyBar}>
          <View style={styles.replyContent}>
            <Text style={styles.replyLabel}>Replying to {replyingTo.sender?.firstname}</Text>
            <Text style={styles.replyPreviewText} numberOfLines={1}>{replyingTo.content}</Text>
          </View>
          <TouchableOpacity onPress={() => setReplyingTo(null)}>
            <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        </View>
      )}

      {/* Edit Preview */}
      {editingMessage && (
        <View style={styles.replyBar}>
          <View style={styles.replyContent}>
            <Text style={[styles.replyLabel, { color: theme.colors.primary }]}>Editing message</Text>
          </View>
          <TouchableOpacity onPress={() => { setEditingMessage(null); setMessage(''); }}>
            <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        </View>
      )}

      {/* Input Area */}
      <View style={styles.inputContainer}>
        <TextInput
          style={styles.input}
          placeholder="Type a message..."
          placeholderTextColor={theme.colors.textSecondary}
          value={message}
          onChangeText={setMessage}
          multiline
          maxLength={2000}
        />
        <TouchableOpacity
          style={[styles.sendButton, !message.trim() && styles.sendButtonDisabled]}
          onPress={handleSendMessage}
          disabled={!message.trim() || sending}
        >
          {sending ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons name="send" size={20} color="#FFFFFF" />
          )}
        </TouchableOpacity>
      </View>

      {/* Members Modal */}
      <Modal visible={showMembers} animationType="slide" transparent>
        <View style={styles.membersModalOverlay}>
          <View style={styles.membersModal}>
            <View style={styles.membersModalHeader}>
              <Text style={styles.membersModalTitle}>Members ({members?.length || 0})</Text>
              <TouchableOpacity onPress={() => setShowMembers(false)}>
                <Ionicons name="close" size={24} color={theme.colors.text} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={members}
              keyExtractor={(item) => item.id.toString()}
              renderItem={({ item }) => (
                <View style={styles.memberItem}>
                  <Image
                    source={{ uri: item.user?.photo || `https://i.pravatar.cc/40?u=${item.user_id}` }}
                    style={styles.memberAvatar}
                  />
                  <View style={styles.memberInfo}>
                    <Text style={styles.memberName}>
                      {item.user?.firstname} {item.user?.lastname}
                      {item.nickname && ` (${item.nickname})`}
                    </Text>
                    <Text style={styles.memberRole}>{item.role}</Text>
                  </View>
                  {item.is_muted && <Ionicons name="volume-mute" size={16} color={theme.colors.textSecondary} />}
                </View>
              )}
            />
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const createStyles = (theme: ReturnType<typeof useAppTheme>) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: theme.colors.background,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingTop: Platform.OS === 'ios' ? 50 : 20,
      paddingBottom: 16,
      paddingHorizontal: 16,
      backgroundColor: theme.colors.primary,
      gap: 12,
    },
    backButton: {
      padding: 4,
    },
    headerInfo: {
      flex: 1,
    },
    headerTitle: {
      fontSize: 18,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    headerSubtitle: {
      fontSize: 12,
      color: 'rgba(255,255,255,0.8)',
    },
    messagesList: {
      paddingHorizontal: 16,
      paddingVertical: 8,
    },
    emptyContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingVertical: 60,
      transform: [{ scaleY: -1 }],
    },
    emptyText: {
      fontSize: 16,
      fontWeight: '600',
      color: theme.colors.text,
      marginTop: 12,
    },
    emptySubtext: {
      fontSize: 14,
      color: theme.colors.textSecondary,
      marginTop: 4,
    },
    replyBar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 8,
      backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6',
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
    },
    replyContent: {
      flex: 1,
    },
    replyLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    replyPreviewText: {
      fontSize: 14,
      color: theme.colors.text,
    },
    inputContainer: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: theme.colors.card,
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
      gap: 12,
    },
    input: {
      flex: 1,
      maxHeight: 100,
      paddingHorizontal: 16,
      paddingVertical: 12,
      backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6',
      borderRadius: 24,
      fontSize: 15,
      color: theme.colors.text,
    },
    sendButton: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: theme.colors.primary,
      justifyContent: 'center',
      alignItems: 'center',
    },
    sendButtonDisabled: {
      opacity: 0.5,
    },
    membersModalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.5)',
      justifyContent: 'flex-end',
    },
    membersModal: {
      backgroundColor: theme.colors.card,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      maxHeight: '70%',
      paddingBottom: 40,
    },
    membersModalHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: 20,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
    },
    membersModalTitle: {
      fontSize: 18,
      fontWeight: '700',
      color: theme.colors.text,
    },
    memberItem: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 20,
      paddingVertical: 12,
      gap: 12,
    },
    memberAvatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
    },
    memberInfo: {
      flex: 1,
    },
    memberName: {
      fontSize: 15,
      fontWeight: '600',
      color: theme.colors.text,
    },
    memberRole: {
      fontSize: 13,
      color: theme.colors.textSecondary,
      textTransform: 'capitalize',
    },
  });

const createMessageStyles = (theme: ReturnType<typeof useAppTheme>, isOwnMessage: boolean) =>
  StyleSheet.create({
    messageContainer: {
      flexDirection: 'row',
      marginVertical: 4,
      maxWidth: '85%',
      alignSelf: isOwnMessage ? 'flex-end' : 'flex-start',
    },
    ownMessageContainer: {
      flexDirection: 'row-reverse',
    },
    avatar: {
      width: 32,
      height: 32,
      borderRadius: 16,
      marginRight: 8,
    },
    messageBubble: {
      backgroundColor: theme.isDark ? 'rgba(255,255,255,0.1)' : '#F3F4F6',
      borderRadius: 16,
      padding: 12,
      borderTopLeftRadius: isOwnMessage ? 16 : 4,
      borderTopRightRadius: isOwnMessage ? 4 : 16,
    },
    ownMessageBubble: {
      backgroundColor: theme.colors.primary,
    },
    senderName: {
      fontSize: 12,
      fontWeight: '600',
      color: theme.colors.primary,
      marginBottom: 4,
    },
    replyPreview: {
      backgroundColor: theme.isDark ? 'rgba(0,0,0,0.2)' : 'rgba(0,0,0,0.05)',
      padding: 8,
      borderRadius: 8,
      marginBottom: 8,
      borderLeftWidth: 2,
      borderLeftColor: theme.colors.primary,
    },
    replyText: {
      fontSize: 12,
      color: theme.colors.textSecondary,
    },
    messageText: {
      fontSize: 15,
      color: theme.colors.text,
      lineHeight: 20,
    },
    ownMessageText: {
      color: '#FFFFFF',
    },
    messageFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 4,
      gap: 6,
    },
    timeText: {
      fontSize: 11,
      color: isOwnMessage ? 'rgba(255,255,255,0.7)' : theme.colors.textSecondary,
    },
    editedText: {
      fontSize: 11,
      fontStyle: 'italic',
      color: isOwnMessage ? 'rgba(255,255,255,0.7)' : theme.colors.textSecondary,
    },
    reactionsContainer: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      marginTop: 6,
      gap: 4,
    },
    reactionBadge: {
      backgroundColor: theme.isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.05)',
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 12,
    },
    reactionText: {
      fontSize: 12,
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.5)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    actionMenu: {
      backgroundColor: theme.colors.card,
      borderRadius: 16,
      padding: 8,
      minWidth: 180,
    },
    actionItem: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 12,
      paddingHorizontal: 16,
      gap: 12,
    },
    actionText: {
      fontSize: 15,
      color: theme.colors.text,
    },
    reactionPicker: {
      flexDirection: 'row',
      backgroundColor: theme.colors.card,
      borderRadius: 24,
      padding: 8,
    },
    emojiButton: {
      padding: 8,
    },
    emojiText: {
      fontSize: 24,
    },
  });

export default ChatRoomScreen;
