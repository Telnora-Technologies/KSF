import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  Image,
  ActivityIndicator,
  TextInput,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';
import {
  useGetConversationsQuery,
  useGetChattableUsersQuery,
  useGetTeamMembersQuery,
  useStartOrGetConversationMutation,
  Conversation,
  ChattableUser,
} from '../../../state/features/apiSlice';
import { ScreenContainer } from '../components/ScreenContainer';
import { AppHeader } from '../components/AppHeader';

interface ConversationItemProps {
  conversation: Conversation;
  unreadCount: number;
  onPress: () => void;
  theme: ReturnType<typeof useAppTheme>;
}

const ConversationItem: React.FC<ConversationItemProps> = ({ conversation, unreadCount, onPress, theme }) => {
  const styles = createItemStyles(theme);
  
  const otherUser = conversation.other_user;
  const lastMessage = conversation.last_message;
  
  const formatTime = (dateString?: string) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    const now = new Date();
    const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
    
    if (diffDays === 0) {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } else if (diffDays === 1) {
      return 'Yesterday';
    } else if (diffDays < 7) {
      return date.toLocaleDateString([], { weekday: 'short' });
    } else {
      return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
    }
  };

  return (
    <TouchableOpacity style={styles.container} onPress={onPress}>
      <View style={styles.avatarContainer}>
        <Image
          source={{ uri: otherUser?.photo || `https://i.pravatar.cc/50?u=${otherUser?.id}` }}
          style={styles.avatar}
        />
        {/* Online indicator could be added here */}
      </View>
      <View style={styles.content}>
        <View style={styles.topRow}>
          <Text style={styles.name} numberOfLines={1}>
            {otherUser?.firstname} {otherUser?.lastname}
          </Text>
          <Text style={styles.time}>{formatTime(lastMessage?.created_at)}</Text>
        </View>
        <View style={styles.bottomRow}>
          <Text style={[styles.lastMessage, unreadCount > 0 && styles.unreadMessage]} numberOfLines={1}>
            {lastMessage?.content || 'Start a conversation'}
          </Text>
          {unreadCount > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
            </View>
          )}
        </View>
      </View>
      {conversation.is_blocked && (
        <Ionicons name="ban" size={16} color="#EF4444" style={styles.blockedIcon} />
      )}
    </TouchableOpacity>
  );
};

interface UserItemProps {
  user: ChattableUser;
  onPress: () => void;
  theme: ReturnType<typeof useAppTheme>;
}

const UserItem: React.FC<UserItemProps> = ({ user, onPress, theme }) => {
  const styles = createItemStyles(theme);

  return (
    <TouchableOpacity style={styles.container} onPress={onPress}>
      <View style={styles.avatarContainer}>
        <Image
          source={{ uri: user.photo || `https://i.pravatar.cc/50?u=${user.id}` }}
          style={styles.avatar}
        />
        {user.is_online && <View style={styles.onlineIndicator} />}
      </View>
      <View style={styles.content}>
        <Text style={styles.name} numberOfLines={1}>
          {user.firstname} {user.lastname}
        </Text>
        <Text style={styles.lastMessage} numberOfLines={1}>
          {user.role ? user.role.replace('ROLE_', '').replace(/_/g, ' ') : ''}
          {user.unit_name ? ` • ${user.unit_name}` : ''}
        </Text>
      </View>
      <Ionicons name="chatbubble-outline" size={20} color={theme.colors.primary} />
    </TouchableOpacity>
  );
};

const DirectMessagesScreen: React.FC = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);

  const [activeTab, setActiveTab] = useState<'conversations' | 'team' | 'all'>('conversations');
  const [searchQuery, setSearchQuery] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);

  const { data: conversationsData, isLoading: conversationsLoading, refetch: refetchConversations } = 
    useGetConversationsQuery();
  const { data: teamMembers, isLoading: teamLoading } = useGetTeamMembersQuery();
  const { data: allUsersData, isLoading: allUsersLoading } = useGetChattableUsersQuery(
    { search: searchQuery, limit: 50 },
    { skip: activeTab !== 'all' }
  );

  const [startConversation, { isLoading: startingConversation }] = useStartOrGetConversationMutation();

  const conversations = conversationsData?.conversations || [];

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refetchConversations();
    setIsRefreshing(false);
  };

  const handleStartConversation = async (userId: number) => {
    try {
      const conversation = await startConversation({ user_id: userId }).unwrap();
      router.push({ pathname: '/(app)/directMessageConversation', params: { conversationId: conversation.id.toString() } });
    } catch (error) {
      console.error('Failed to start conversation:', error);
    }
  };

  const handleConversationPress = (conversation: Conversation) => {
    router.push({ pathname: '/(app)/directMessageConversation', params: { conversationId: conversation.id.toString() } });
  };

  const renderConversation = useCallback(
    ({ item }: { item: { conversation: Conversation; unread_count: number } }) => (
      <ConversationItem
        conversation={item.conversation}
        unreadCount={item.unread_count}
        onPress={() => handleConversationPress(item.conversation)}
        theme={theme}
      />
    ),
    [theme]
  );

  const renderUser = useCallback(
    ({ item }: { item: ChattableUser }) => (
      <UserItem
        user={item}
        onPress={() => handleStartConversation(item.id)}
        theme={theme}
      />
    ),
    [theme]
  );

  const isLoading = 
    (activeTab === 'conversations' && conversationsLoading) ||
    (activeTab === 'team' && teamLoading) ||
    (activeTab === 'all' && allUsersLoading);

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader
        title="Messages"
        subtitle="Direct conversations"
        icon="chatbubbles"
        showBackButton
        userAvatar={user?.avatar}
      />

      {/* Tabs */}
      <View style={styles.tabContainer}>
        {(['conversations', 'team', 'all'] as const).map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[styles.tab, activeTab === tab && styles.activeTab]}
            onPress={() => setActiveTab(tab)}
          >
            <Text style={[styles.tabText, activeTab === tab && styles.activeTabText]}>
              {tab === 'conversations' ? 'Chats' : tab === 'team' ? 'Team' : 'All Users'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Search (only for all users tab) */}
      {activeTab === 'all' && (
        <View style={styles.searchContainer}>
          <Ionicons name="search" size={20} color={theme.colors.textSecondary} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search users..."
            placeholderTextColor={theme.colors.textSecondary}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={20} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Content */}
      {isLoading || startingConversation ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      ) : (
        <>
          {activeTab === 'conversations' && (
            <FlatList
              data={conversations}
              renderItem={renderConversation}
              keyExtractor={(item) => item.conversation.id.toString()}
              contentContainerStyle={styles.listContent}
              refreshControl={
                <RefreshControl refreshing={isRefreshing} onRefresh={handleRefresh} />
              }
              ListEmptyComponent={
                <View style={styles.emptyContainer}>
                  <Ionicons name="chatbubbles-outline" size={48} color={theme.colors.textSecondary} />
                  <Text style={styles.emptyTitle}>No conversations yet</Text>
                  <Text style={styles.emptySubtitle}>Start a chat with your team members</Text>
                </View>
              }
            />
          )}

          {activeTab === 'team' && (
            <FlatList
              data={teamMembers}
              renderItem={renderUser}
              keyExtractor={(item) => item.id.toString()}
              contentContainerStyle={styles.listContent}
              ListEmptyComponent={
                <View style={styles.emptyContainer}>
                  <Ionicons name="people-outline" size={48} color={theme.colors.textSecondary} />
                  <Text style={styles.emptyTitle}>No team members</Text>
                  <Text style={styles.emptySubtitle}>You're not assigned to a unit yet</Text>
                </View>
              }
            />
          )}

          {activeTab === 'all' && (
            <FlatList
              data={allUsersData?.users || []}
              renderItem={renderUser}
              keyExtractor={(item) => item.id.toString()}
              contentContainerStyle={styles.listContent}
              ListEmptyComponent={
                <View style={styles.emptyContainer}>
                  <Ionicons name="search-outline" size={48} color={theme.colors.textSecondary} />
                  <Text style={styles.emptyTitle}>No users found</Text>
                  <Text style={styles.emptySubtitle}>Try a different search term</Text>
                </View>
              }
            />
          )}
        </>
      )}
    </ScreenContainer>
  );
};

const createStyles = (theme: ReturnType<typeof useAppTheme>) =>
  StyleSheet.create({
    tabContainer: {
      flexDirection: 'row',
      paddingHorizontal: 16,
      paddingVertical: 12,
      gap: 8,
    },
    tab: {
      flex: 1,
      paddingVertical: 10,
      borderRadius: 12,
      backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6',
      alignItems: 'center',
    },
    activeTab: {
      backgroundColor: theme.colors.primary,
    },
    tabText: {
      fontSize: 14,
      fontWeight: '600',
      color: theme.colors.textSecondary,
    },
    activeTabText: {
      color: '#FFFFFF',
    },
    searchContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      marginHorizontal: 16,
      marginBottom: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6',
      borderRadius: 12,
      gap: 8,
    },
    searchInput: {
      flex: 1,
      fontSize: 15,
      color: theme.colors.text,
    },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    listContent: {
      paddingHorizontal: 16,
      paddingBottom: 20,
    },
    emptyContainer: {
      alignItems: 'center',
      paddingVertical: 60,
    },
    emptyTitle: {
      fontSize: 16,
      fontWeight: '600',
      color: theme.colors.text,
      marginTop: 12,
    },
    emptySubtitle: {
      fontSize: 14,
      color: theme.colors.textSecondary,
      marginTop: 4,
    },
  });

const createItemStyles = (theme: ReturnType<typeof useAppTheme>) =>
  StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.border,
      gap: 12,
    },
    avatarContainer: {
      position: 'relative',
    },
    avatar: {
      width: 50,
      height: 50,
      borderRadius: 25,
    },
    onlineIndicator: {
      position: 'absolute',
      bottom: 2,
      right: 2,
      width: 12,
      height: 12,
      borderRadius: 6,
      backgroundColor: '#22C55E',
      borderWidth: 2,
      borderColor: theme.colors.background,
    },
    content: {
      flex: 1,
    },
    topRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 4,
    },
    name: {
      flex: 1,
      fontSize: 15,
      fontWeight: '600',
      color: theme.colors.text,
    },
    time: {
      fontSize: 12,
      color: theme.colors.textSecondary,
      marginLeft: 8,
    },
    bottomRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    lastMessage: {
      flex: 1,
      fontSize: 14,
      color: theme.colors.textSecondary,
    },
    unreadMessage: {
      fontWeight: '600',
      color: theme.colors.text,
    },
    badge: {
      minWidth: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: theme.colors.primary,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 6,
      marginLeft: 8,
    },
    badgeText: {
      fontSize: 11,
      fontWeight: '700',
      color: '#FFFFFF',
    },
    blockedIcon: {
      marginLeft: 8,
    },
  });

export default DirectMessagesScreen;
