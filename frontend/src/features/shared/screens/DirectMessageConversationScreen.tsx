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
  Pressable,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, router } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';
import {
  useGetConversationMessagesQuery,
  useSendDirectMessageMutation,
  useEditDirectMessageMutation,
  useDeleteDirectMessageMutation,
  useMarkConversationReadMutation,
  useToggleBlockConversationMutation,
  DirectMessage,
} from '../../../state/features/apiSlice';

interface MessageItemProps {
  message: DirectMessage;
  isOwnMessage: boolean;
  onEdit: () => void;
  onDelete: () => void;
  theme: ReturnType<typeof useAppTheme>;
}

const MessageItem: React.FC<MessageItemProps> = ({
  message,
  isOwnMessage,
  onEdit,
  onDelete,
  theme,
}) => {
  const [showActions, setShowActions] = useState(false);

  const formatTime = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const styles = createMessageStyles(theme, isOwnMessage);

  return (
    <Pressable
      onLongPress={() => isOwnMessage && setShowActions(true)}
      style={[styles.messageContainer, isOwnMessage && styles.ownMessageContainer]}
    >
      {!isOwnMessage && (
        <Image
          source={{ uri: message.sender?.photo || `https://i.pravatar.cc/40?u=${message.sender_id}` }}
          style={styles.avatar}
        />
      )}
      <View style={[styles.messageBubble, isOwnMessage && styles.ownMessageBubble]}>
        <Text style={[styles.messageText, isOwnMessage && styles.ownMessageText]}>
          {message.content}
        </Text>

        <View style={styles.messageFooter}>
          <Text style={styles.timeText}>{formatTime(message.created_at)}</Text>
          {message.is_edited && <Text style={styles.editedText}>edited</Text>}
          {message.is_encrypted && (
            <Ionicons name="lock-closed" size={10} color={isOwnMessage ? 'rgba(255,255,255,0.7)' : theme.colors.textSecondary} />
          )}
        </View>
      </View>

      {/* Action Menu Modal */}
      <Modal visible={showActions} transparent animationType="fade">
        <Pressable style={styles.modalOverlay} onPress={() => setShowActions(false)}>
          <View style={styles.actionMenu}>
            <TouchableOpacity style={styles.actionItem} onPress={() => { setShowActions(false); onEdit(); }}>
              <Ionicons name="pencil-outline" size={20} color={theme.colors.text} />
              <Text style={styles.actionText}>Edit</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.actionItem} onPress={() => { setShowActions(false); onDelete(); }}>
              <Ionicons name="trash-outline" size={20} color="#EF4444" />
              <Text style={[styles.actionText, { color: '#EF4444' }]}>Delete</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Modal>
    </Pressable>
  );
};

const DirectMessageConversationScreen: React.FC = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { conversationId, userId } = useLocalSearchParams<{ conversationId?: string; userId?: string }>();
  const { user } = useSelector((state: RootState) => state.auth);
  const flatListRef = useRef<FlatList>(null);

  const [message, setMessage] = useState('');
  const [editingMessage, setEditingMessage] = useState<DirectMessage | null>(null);
  const [showMenu, setShowMenu] = useState(false);

  const conversationIdNum = parseInt(conversationId || '0', 10);

  const { data: conversationData, isLoading, refetch: refetchMessages } = useGetConversationMessagesQuery(
    { conversationId: conversationIdNum },
    { skip: !conversationIdNum, pollingInterval: 3000 }
  );

  const [sendMessage, { isLoading: sending }] = useSendDirectMessageMutation();
  const [editMessage] = useEditDirectMessageMutation();
  const [deleteMessage] = useDeleteDirectMessageMutation();
  const [markAsRead] = useMarkConversationReadMutation();
  const [toggleBlock] = useToggleBlockConversationMutation();

  const conversation = conversationData?.conversation;
  const messages = conversationData?.messages || [];
  const otherUser = conversation?.other_user;

  // Mark as read when entering
  useEffect(() => {
    if (conversationIdNum) {
      markAsRead(conversationIdNum);
    }
  }, [conversationIdNum, markAsRead]);

  const handleSendMessage = async () => {
    if (!message.trim()) return;

    try {
      if (editingMessage) {
        await editMessage({ messageId: editingMessage.id, content: message.trim() }).unwrap();
        setEditingMessage(null);
      } else {
        await sendMessage({
          user_id: otherUser?.id || parseInt(userId || '0', 10),
          content: message.trim(),
          is_encrypted: true,
        }).unwrap();
      }
      setMessage('');
      refetchMessages();
    } catch (error) {
      Alert.alert('Error', 'Failed to send message');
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

  const handleBlockToggle = async () => {
    try {
      const result = await toggleBlock(conversationIdNum).unwrap();
      Alert.alert('Success', result.is_blocked ? 'User blocked' : 'User unblocked');
      setShowMenu(false);
    } catch (error) {
      Alert.alert('Error', 'Failed to toggle block status');
    }
  };

  const renderMessage = useCallback(
    ({ item }: { item: DirectMessage }) => (
      <MessageItem
        message={item}
        isOwnMessage={item.sender_id === parseInt(user?.id || '0', 10)}
        onEdit={() => {
          setEditingMessage(item);
          setMessage(item.content);
        }}
        onDelete={() => handleDelete(item.id)}
        theme={theme}
      />
    ),
    [user?.id, theme]
  );

  if (isLoading) {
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
        <Image
          source={{ uri: otherUser?.photo || `https://i.pravatar.cc/40?u=${otherUser?.id}` }}
          style={styles.headerAvatar}
        />
        <View style={styles.headerInfo}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {otherUser?.firstname} {otherUser?.lastname}
          </Text>
          <Text style={styles.headerSubtitle}>
            {conversation?.is_blocked ? 'Blocked' : 'Direct Message'}
          </Text>
        </View>
        <TouchableOpacity onPress={() => setShowMenu(true)}>
          <Ionicons name="ellipsis-vertical" size={24} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      {/* Blocked Banner */}
      {conversation?.is_blocked && (
        <View style={styles.blockedBanner}>
          <Ionicons name="ban" size={16} color="#FFFFFF" />
          <Text style={styles.blockedText}>
            {conversation.blocked_by === parseInt(user?.id || '0', 10)
              ? 'You blocked this user'
              : 'This user blocked you'}
          </Text>
        </View>
      )}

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
            <Ionicons name="chatbubble-outline" size={48} color={theme.colors.textSecondary} />
            <Text style={styles.emptyText}>No messages yet</Text>
            <Text style={styles.emptySubtext}>Send a message to start the conversation</Text>
          </View>
        }
      />

      {/* Edit Preview */}
      {editingMessage && (
        <View style={styles.editBar}>
          <View style={styles.editContent}>
            <Text style={[styles.editLabel, { color: theme.colors.primary }]}>Editing message</Text>
          </View>
          <TouchableOpacity onPress={() => { setEditingMessage(null); setMessage(''); }}>
            <Ionicons name="close" size={20} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        </View>
      )}

      {/* Input Area */}
      {!conversation?.is_blocked ? (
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
      ) : (
        <View style={styles.blockedInput}>
          <Text style={styles.blockedInputText}>You can't reply to this conversation</Text>
        </View>
      )}

      {/* Menu Modal */}
      <Modal visible={showMenu} transparent animationType="fade">
        <Pressable style={styles.menuOverlay} onPress={() => setShowMenu(false)}>
          <View style={styles.menuContainer}>
            <TouchableOpacity style={styles.menuItem} onPress={handleBlockToggle}>
              <Ionicons
                name={conversation?.is_blocked ? "shield-checkmark-outline" : "ban"}
                size={20}
                color={conversation?.is_blocked ? "#22C55E" : "#EF4444"}
              />
              <Text style={[styles.menuItemText, { color: conversation?.is_blocked ? "#22C55E" : "#EF4444" }]}>
                {conversation?.is_blocked ? 'Unblock User' : 'Block User'}
              </Text>
            </TouchableOpacity>
          </View>
        </Pressable>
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
    headerAvatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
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
    blockedBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#EF4444',
      paddingVertical: 8,
      gap: 8,
    },
    blockedText: {
      fontSize: 13,
      fontWeight: '600',
      color: '#FFFFFF',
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
    editBar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 8,
      backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6',
      borderTopWidth: 1,
      borderTopColor: theme.colors.border,
    },
    editContent: {
      flex: 1,
    },
    editLabel: {
      fontSize: 12,
      fontWeight: '600',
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
    blockedInput: {
      paddingVertical: 16,
      paddingHorizontal: 20,
      backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6',
      alignItems: 'center',
    },
    blockedInputText: {
      fontSize: 14,
      color: theme.colors.textSecondary,
    },
    menuOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.5)',
      justifyContent: 'center',
      alignItems: 'center',
    },
    menuContainer: {
      backgroundColor: theme.colors.card,
      borderRadius: 16,
      padding: 8,
      minWidth: 200,
    },
    menuItem: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 14,
      paddingHorizontal: 16,
      gap: 12,
    },
    menuItemText: {
      fontSize: 15,
      fontWeight: '500',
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
  });

export default DirectMessageConversationScreen;
