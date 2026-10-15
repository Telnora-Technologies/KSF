import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageSquarePlus,
  Send,
  Users,
  ArrowLeft,
  X,
  Check,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useWebSocket } from '../../hooks/useWebSocket';
import { cn } from '../../utils/cn';
import {
  EffectiveSeen,
  directSeenText,
  effectiveSeen,
  groupSeenText,
  lastSeenOwnMessageId,
  tickLabel,
  tickState,
} from '../../utils/chatSeen';
import { SeenSheet, TickBadge } from '../../components/chat/SeenTicks';
import {
  chatApi,
  API_BASE_URL,
  ApiChatConversation,
  ApiChatMessage,
  ApiChatParticipant,
} from '../../services/api';

const getStoredToken = () =>
  localStorage.getItem('ksf_auth_token') || sessionStorage.getItem('ksf_auth_token') || undefined;

// Team Chat - the web equivalent of the phone app's ChatScreen
// (frontend/src/features/shared/chat/ChatScreen.tsx), backed by the same
// pkg/chat REST endpoints (GetChatUsers/GetConversations/CreateDirect/
// CreateGroup/GetMessages/SendMessage/MarkConversationRead) plus, now, the
// same live chat websocket the phone app uses (hooks/useWebSocket.ts,
// authenticating with the token as a query parameter instead of a header -
// see that file and backend FetchUserFromTokenOrQuery for why). REST message
// polling stays on as a slower fallback for whenever the socket isn't
// connected yet, same as the phone screen's own pattern.
const CONVERSATIONS_POLL_MS = 15000;
const MESSAGES_POLL_MS_CONNECTED = 30000;
const MESSAGES_POLL_MS_DISCONNECTED = 4000;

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

const getConversationTitle = (conversation: ApiChatConversation, currentUserId?: number) => {
  if (conversation.type === 'group') {
    return conversation.name || 'Group chat';
  }
  const other = conversation.members.find((m) => m.id !== currentUserId);
  return other?.name || 'Direct chat';
};

const getConversationSubtitle = (conversation: ApiChatConversation, currentUserId?: number) => {
  if (conversation.last_message?.message) {
    return conversation.last_message.message;
  }
  if (conversation.type === 'group') {
    return `${conversation.members.length} members`;
  }
  const other = conversation.members.find((m) => m.id !== currentUserId);
  return other?.user_name || 'No messages yet';
};

const TeamChat: React.FC = () => {
  const { user } = useAuth();
  const currentUserId = user?.id ? Number(user.id) : undefined;

  const [conversations, setConversations] = useState<ApiChatConversation[]>([]);
  const [conversationsLoading, setConversationsLoading] = useState(true);
  const [conversationsError, setConversationsError] = useState(false);

  const [selectedConversationId, setSelectedConversationId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ApiChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);

  const [composerText, setComposerText] = useState('');
  const [sending, setSending] = useState(false);

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [groupMode, setGroupMode] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [chatUsers, setChatUsers] = useState<ApiChatParticipant[]>([]);
  const [chatUsersLoading, setChatUsersLoading] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [selectedUserIds, setSelectedUserIds] = useState<number[]>([]);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  // Group chat: the message whose "who has seen it" sheet is open.
  const [seenSheet, setSeenSheet] = useState<EffectiveSeen | null>(null);
  // Bumped when the tab becomes visible again, so a message that arrived while the tab was
  // hidden is marked as read the moment the person is really looking at it.
  const [visibleTick, setVisibleTick] = useState(0);

  const {
    isConnected: isLiveConnected,
    newMessages: liveMessages,
    typingUsers: liveTypingUsers,
    readsByConversation,
    sendTypingIndicator,
    clearMessages: clearLiveMessages,
  } = useWebSocket({
    conversationId: selectedConversationId,
    token: getStoredToken(),
    baseUrl: API_BASE_URL,
  });

  const fetchConversations = useCallback(async () => {
    try {
      const res = await chatApi.getChatConversations();
      if (res.success) {
        setConversations(res.data || []);
        setConversationsError(false);
      }
    } catch {
      setConversationsError(true);
    } finally {
      setConversationsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConversations();
    const interval = setInterval(fetchConversations, CONVERSATIONS_POLL_MS);
    return () => clearInterval(interval);
  }, [fetchConversations]);

  const fetchMessages = useCallback(async (conversationId: number, showLoading: boolean) => {
    if (showLoading) setMessagesLoading(true);
    try {
      const res = await chatApi.getChatMessages(conversationId);
      if (res.success) {
        setMessages(res.data || []);
      }
    } catch {
      // keep whatever was last loaded; a transient failure shouldn't blank the thread
    } finally {
      if (showLoading) setMessagesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedConversationId) {
      setMessages([]);
      return;
    }
    fetchMessages(selectedConversationId, true);
    const pollMs = isLiveConnected ? MESSAGES_POLL_MS_CONNECTED : MESSAGES_POLL_MS_DISCONNECTED;
    const interval = setInterval(() => fetchMessages(selectedConversationId, false), pollMs);
    return () => clearInterval(interval);
  }, [selectedConversationId, fetchMessages, isLiveConnected]);

  // Live messages accumulate across reconnects - clear them whenever the
  // selected conversation changes so switching chats doesn't leak a
  // previous conversation's live messages into the next one (same as the
  // phone screen).
  useEffect(() => {
    clearLiveMessages();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedConversationId]);

  // Merge REST history with live-delivered messages, de-duplicating by id -
  // a message the current user just sent arrives back over the socket too.
  const combinedMessages = useMemo(() => {
    const byId = new Map<number, ApiChatMessage>();
    for (const m of messages) byId.set(m.id, m);
    for (const m of liveMessages) {
      // Keep the seen details the REST copy already has; the live copy has none.
      if (m.conversation_id === selectedConversationId) {
        byId.set(m.id, { ...(byId.get(m.id) || {}), ...(m as unknown as ApiChatMessage) });
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
  }, [messages, liveMessages, selectedConversationId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [combinedMessages]);

  const selectedConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConversationId) || null,
    [conversations, selectedConversationId]
  );

  // ---- "Seen" ----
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

  // Opening a chat marks it read (handleSelectConversation). This also marks it read when a
  // new message from someone else arrives while the chat is open AND the tab is visible - never
  // while the tab is hidden; it catches up when the tab comes back.
  const latestIncomingId = useMemo(() => {
    let latest = 0;
    for (const m of combinedMessages) {
      if (m.conversation_id === selectedConversationId && m.sender_id !== currentUserId && m.id > latest) latest = m.id;
    }
    return latest;
  }, [combinedMessages, selectedConversationId, currentUserId]);
  const markedIncomingRef = useRef<{ conversationId: number; messageId: number } | null>(null);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        markedIncomingRef.current = null;
        setVisibleTick((n) => n + 1);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  useEffect(() => {
    if (!selectedConversationId || !latestIncomingId) return;
    if (document.visibilityState !== 'visible') return;
    const done = markedIncomingRef.current;
    if (done && done.conversationId === selectedConversationId && done.messageId === latestIncomingId) return;
    markedIncomingRef.current = { conversationId: selectedConversationId, messageId: latestIncomingId };
    chatApi.markChatConversationRead(selectedConversationId)
      .then(() => {
        setConversations((prev) =>
          prev.map((c) => (c.id === selectedConversationId ? { ...c, unread_count: 0 } : c))
        );
      })
      .catch(() => undefined);
  }, [selectedConversationId, latestIncomingId, visibleTick]);

  // Matches ChatScreen.tsx's typingNames exactly.
  const typingNames = useMemo(() => {
    if (!selectedConversation || liveTypingUsers.size === 0) return '';
    return selectedConversation.members
      .filter((m) => m.id !== currentUserId && liveTypingUsers.has(m.id))
      .map((m) => m.name.split(' ')[0])
      .join(', ');
  }, [selectedConversation, liveTypingUsers, currentUserId]);

  // Deleting a chat only removes it from this person's own list; the others keep theirs.
  const handleDeleteConversation = async (conversation: ApiChatConversation) => {
    const title = getConversationTitle(conversation, currentUserId);
    if (!window.confirm(`Delete your chat with ${title}? The other people still have it, and it comes back if someone sends a new message.`)) return;
    try {
      const res = await chatApi.deleteChatConversation(conversation.id);
      if (res.success) {
        setConversations((prev) => prev.filter((c) => c.id !== conversation.id));
        setSelectedConversationId(null);
      }
    } catch {
      window.alert('Could not delete the chat. Please try again.');
    }
  };

  const handleSelectConversation = (conversation: ApiChatConversation) => {
    setSelectedConversationId(conversation.id);
    if (conversation.unread_count > 0) {
      chatApi.markChatConversationRead(conversation.id)
        .then(() => {
          setConversations((prev) =>
            prev.map((c) => (c.id === conversation.id ? { ...c, unread_count: 0 } : c))
          );
        })
        .catch(() => undefined);
    }
  };

  // Matches ChatScreen.tsx's handleComposerChange exactly: tell the socket
  // we're typing, then stop after 3s of no further changes.
  const typingStopTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleComposerChange = (text: string) => {
    setComposerText(text);
    if (!selectedConversationId || !isLiveConnected) return;
    sendTypingIndicator(true);
    if (typingStopTimeout.current) clearTimeout(typingStopTimeout.current);
    typingStopTimeout.current = setTimeout(() => sendTypingIndicator(false), 3000);
  };

  const handleSendMessage = async () => {
    if (!selectedConversationId || !composerText.trim() || sending) return;
    const text = composerText.trim();
    setComposerText('');
    if (typingStopTimeout.current) clearTimeout(typingStopTimeout.current);
    if (isLiveConnected) sendTypingIndicator(false);
    setSending(true);
    try {
      const res = await chatApi.sendChatMessage(selectedConversationId, text);
      if (res.success) {
        setMessages((prev) => [...prev, res.data]);
        fetchConversations();
      }
    } catch {
      setComposerText(text);
    } finally {
      setSending(false);
    }
  };

  const openCreateModal = () => {
    setCreateModalOpen(true);
    setGroupMode(false);
    setGroupName('');
    setSelectedUserIds([]);
    setUserSearch('');
    setCreateError(null);
    if (chatUsers.length === 0) {
      setChatUsersLoading(true);
      chatApi.getChatUsers()
        .then((res) => {
          if (res.success) setChatUsers(res.data || []);
        })
        .catch(() => undefined)
        .finally(() => setChatUsersLoading(false));
    }
  };

  const closeCreateModal = () => setCreateModalOpen(false);

  const toggleSelectedUser = (userId: number) => {
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleStartDirectChat = async (participant: ApiChatParticipant) => {
    setCreating(true);
    setCreateError(null);
    try {
      const res = await chatApi.createDirectChat(participant.id);
      if (res.success) {
        await fetchConversations();
        setSelectedConversationId(res.data.id);
        closeCreateModal();
      }
    } catch (err: any) {
      setCreateError(err?.message || 'Unable to start chat');
    } finally {
      setCreating(false);
    }
  };

  const handleCreateGroup = async () => {
    if (!groupName.trim()) {
      setCreateError('Enter a name for the group chat.');
      return;
    }
    if (selectedUserIds.length === 0) {
      setCreateError('Select at least one member.');
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const res = await chatApi.createGroupChat({ name: groupName.trim(), user_ids: selectedUserIds });
      if (res.success) {
        await fetchConversations();
        setSelectedConversationId(res.data.id);
        closeCreateModal();
      }
    } catch (err: any) {
      setCreateError(err?.message || 'Unable to create group');
    } finally {
      setCreating(false);
    }
  };

  // Every typed word must appear in the name or username (any order, capitals ignored): "obi mia" finds "Mia Obi".
  const searchWords = userSearch.toLowerCase().split(/\s+/).filter(Boolean);
  const filteredChatUsers = chatUsers.filter((u) => {
    if (searchWords.length === 0) return true;
    const hay = `${u.name || ''} ${u.user_name || ''}`.toLowerCase();
    return searchWords.every((w) => hay.includes(w));
  });

  const totalUnread = conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0);

  return (
    <div className="h-full flex flex-col bg-white">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-6 py-4 border-b border-gray-200">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Chats</h1>
          {totalUnread > 0 && (
            <p className="text-sm text-gray-500">{totalUnread} unread message{totalUnread === 1 ? '' : 's'}</p>
          )}
        </div>
        <button
          onClick={openCreateModal}
          data-tour="chat.new_button"
          className="self-start flex items-center gap-2 bg-primary-500 hover:bg-primary-600 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
        >
          <MessageSquarePlus className="w-4 h-4" />
          New chat
        </button>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Conversation list */}
        <div className={cn(
          'w-full md:w-80 border-r border-gray-200 flex flex-col overflow-y-auto',
          selectedConversationId ? 'hidden md:flex' : 'flex'
        )}>
          {conversationsLoading ? (
            <div className="p-6 text-center text-sm text-gray-400">Loading conversations...</div>
          ) : conversationsError ? (
            <div className="p-6 text-center text-sm text-red-500">
              Unable to load chats.
              <button onClick={() => fetchConversations()} className="block mx-auto mt-2 text-primary-600 hover:underline">
                Retry
              </button>
            </div>
          ) : conversations.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-[17px] font-semibold text-gray-500">No chats yet</p>
              <p className="text-sm text-gray-400 mt-1">Start a direct chat or create a group if your role allows it.</p>
            </div>
          ) : (
            conversations.map((conversation) => {
              const title = getConversationTitle(conversation, currentUserId);
              const subtitle = getConversationSubtitle(conversation, currentUserId);
              const active = conversation.id === selectedConversationId;
              return (
                <button
                  key={conversation.id}
                  onClick={() => handleSelectConversation(conversation)}
                  className={cn(
                    'flex items-start gap-3 px-4 py-3 border-b border-gray-100 text-left hover:bg-gray-50 transition-colors',
                    active && 'bg-primary-50'
                  )}
                >
                  <div className="w-10 h-10 rounded-full bg-primary-500 text-white flex items-center justify-center font-semibold shrink-0">
                    {title.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-gray-900 truncate">{title}</span>
                      <span className="text-xs text-gray-400 shrink-0">
                        {formatRelativeTime(conversation.last_message_at || conversation.updated_at)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <span className="text-xs text-gray-500 truncate">{subtitle}</span>
                      {conversation.unread_count > 0 && (
                        <span className="shrink-0 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-semibold flex items-center justify-center">
                          {conversation.unread_count > 99 ? '99+' : conversation.unread_count}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Thread */}
        <div className={cn('flex-1 flex-col', selectedConversationId ? 'flex' : 'hidden md:flex')}>
          {!selectedConversation ? (
            <div className="flex-1 flex items-center justify-center text-gray-400 text-sm">
              Select a conversation to view messages
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-200">
                <button
                  onClick={() => setSelectedConversationId(null)}
                  className="md:hidden p-1 rounded hover:bg-gray-100 text-gray-600"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div>
                  <div className="text-sm font-semibold text-gray-900">
                    {getConversationTitle(selectedConversation, currentUserId)}
                  </div>
                  <div className="text-xs text-gray-500">
                    {typingNames
                      ? `${typingNames} typing…`
                      : selectedConversation.type === 'group'
                      ? `${selectedConversation.members.length} members`
                      : selectedConversation.members.find((m) => m.id !== currentUserId)?.user_name || 'Direct chat'}
                  </div>
                </div>
                <button
                  onClick={() => handleDeleteConversation(selectedConversation)}
                  className="ml-auto p-2 rounded hover:bg-gray-100 text-gray-500 hover:text-red-600"
                  title="Delete chat"
                  aria-label="Delete this chat"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-gray-50">
                {messagesLoading ? (
                  <div className="text-center text-sm text-gray-400">Loading messages...</div>
                ) : combinedMessages.length === 0 ? (
                  <div className="text-center">
                    <p className="text-[17px] font-semibold text-gray-500">No messages yet</p>
                    <p className="text-sm text-gray-400 mt-1">Send the first message to start the conversation.</p>
                  </div>
                ) : (
                  combinedMessages.map((message) => {
                    const own = message.sender_id === currentUserId;
                    const isGroupChat = selectedConversation.type === 'group';
                    const seen = own ? effectiveSeen(message, seenMembers, liveReads) : null;
                    const tick = seen ? tickState(seen.count, seen.total) : null;
                    return (
                      <div key={message.id} className={cn('flex', own ? 'justify-end' : 'justify-start')}>
                        <div className={cn('max-w-[75%] flex flex-col', own ? 'items-end' : 'items-start')}>
                        <div className={cn(
                          'rounded-2xl px-4 py-2',
                          own ? 'bg-primary-500 text-white rounded-br-sm' : 'bg-white border border-gray-200 text-gray-900 rounded-bl-sm'
                        )}>
                          {!own && selectedConversation.type === 'group' && (
                            <div className="text-xs font-semibold text-primary-600 mb-0.5">
                              {message.sender?.name || 'Unknown'}
                            </div>
                          )}
                          <div className="text-sm whitespace-pre-wrap break-words">{message.message}</div>
                          <div className={cn('flex items-center justify-end gap-1.5 mt-1 text-[10px]', own ? 'text-white/70' : 'text-gray-400')}>
                            <span>{formatRelativeTime(message.created_at)}</span>
                            {seen && tick && (
                              <span data-tour={combinedMessages.filter((m) => m.sender_id === currentUserId).pop()?.id === message.id ? 'chat.seen_ticks' : undefined} className="inline-flex"><TickBadge state={tick} label={tickLabel(tick, seen, isGroupChat)} /></span>
                            )}
                          </div>
                        </div>
                        {seen && tick && isGroupChat && seen.count > 0 && (
                          <button
                            type="button"
                            data-tour="chat.seen_by"
                            onClick={() => setSeenSheet(seen)}
                            className="min-h-[44px] px-2 -mt-1 text-xs font-medium text-gray-600 hover:text-gray-900 underline-offset-2 hover:underline"
                          >
                            {groupSeenText(seen)}
                          </button>
                        )}
                        {seen && !isGroupChat && message.id === lastSeenId && (
                          <div className="mt-0.5 text-xs text-gray-600">{directSeenText(seen)}</div>
                        )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              <div className="flex items-end gap-2 px-4 py-3 border-t border-gray-200">
                <textarea
                  value={composerText}
                  onChange={(e) => handleComposerChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  placeholder="Type a message"
                  maxLength={5000}
                  rows={1}
                  className="flex-1 resize-none border border-gray-300 rounded-xl px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
                <button
                  onClick={handleSendMessage}
                  disabled={!composerText.trim() || sending}
                  className="shrink-0 w-10 h-10 rounded-full bg-primary-500 hover:bg-primary-600 disabled:opacity-40 text-white flex items-center justify-center transition-colors"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {seenSheet && <SeenSheet seen={seenSheet} onClose={() => setSeenSheet(null)} />}

      {createModalOpen && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-md max-h-[85vh] flex flex-col shadow-xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
              <h2 className="text-lg font-semibold text-gray-900">Start chat</h2>
              <button onClick={closeCreateModal} className="p-1 rounded hover:bg-gray-100 text-gray-500">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 pt-4">
              <div className="flex bg-gray-100 rounded-lg p-1">
                <button
                  onClick={() => { setGroupMode(false); setCreateError(null); }}
                  className={cn('flex-1 py-1.5 rounded-md text-sm font-medium transition-colors', !groupMode ? 'bg-white shadow text-gray-900' : 'text-gray-500')}
                >
                  Direct
                </button>
                <button
                  onClick={() => { setGroupMode(true); setCreateError(null); }}
                  className={cn('flex-1 py-1.5 rounded-md text-sm font-medium transition-colors flex items-center justify-center gap-1', groupMode ? 'bg-white shadow text-gray-900' : 'text-gray-500')}
                >
                  <Users className="w-3.5 h-3.5" />
                  Group
                </button>
              </div>

              {groupMode && (
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Group name"
                  className="w-full mt-3 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              )}

              <div className="relative mt-3">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search people"
                  className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
                />
              </div>

              {createError && <p className="text-xs text-red-500 mt-2">{createError}</p>}
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-3">
              {chatUsersLoading ? (
                <div className="text-center text-sm text-gray-400 py-6">Loading people...</div>
              ) : filteredChatUsers.length === 0 ? (
                <div className="text-center text-sm text-gray-400 py-6">No matches</div>
              ) : (
                <div className="space-y-1">
                  {filteredChatUsers.map((person) => {
                    const selected = selectedUserIds.includes(person.id);
                    return (
                      <button
                        key={person.id}
                        onClick={() => (groupMode ? toggleSelectedUser(person.id) : handleStartDirectChat(person))}
                        disabled={creating}
                        className={cn(
                          'w-full flex items-center gap-3 px-2 py-2 rounded-lg text-left transition-colors hover:bg-gray-50',
                          selected && 'bg-primary-50'
                        )}
                      >
                        <div className="w-9 h-9 rounded-full bg-gray-700 text-white flex items-center justify-center text-sm font-semibold shrink-0">
                          {(person.name || '?').charAt(0).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-gray-900 truncate">{person.name}</div>
                          <div className="text-xs text-gray-500 truncate">@{person.user_name}</div>
                        </div>
                        {groupMode && (
                          <div className={cn(
                            'w-5 h-5 rounded border flex items-center justify-center shrink-0',
                            selected ? 'bg-primary-500 border-primary-500' : 'border-gray-300'
                          )}>
                            {selected && <Check className="w-3.5 h-3.5 text-white" />}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {groupMode && (
              <div className="px-5 py-4 border-t border-gray-100">
                <button
                  onClick={handleCreateGroup}
                  disabled={creating}
                  className="w-full bg-primary-500 hover:bg-primary-600 disabled:opacity-50 text-white rounded-lg py-2.5 text-sm font-semibold transition-colors"
                >
                  {creating ? 'Creating...' : 'Create group chat'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default TeamChat;
