import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import { getStoredAuthToken } from '../api';

// WebSocket message types
export interface WebSocketMessage {
  type: string;
  data?: any;
  conversation_id?: number;
  sender_id?: number;
  timestamp?: string;
  is_typing?: boolean;
  user_id?: number;
  is_online?: boolean;
  // conversation_read ("seen") event
  name?: string;
  read_at?: string;
}

export interface ChatMessagePayload {
  id: number;
  conversation_id: number;
  sender_id: number;
  sender?: {
    id: number;
    name: string;
    user_name: string;
    avatar: string;
  };
  message: string;
  created_at: string;
}

interface UseWebSocketOptions {
  conversationId: number | null;
  token: string | undefined;
  baseUrl: string;
}

// Live messages kept in memory per open chat. The full history comes from the
// server's own message list; this only bridges the gap until that refreshes, so
// it never needs to grow without limit.
const MAX_LIVE_MESSAGES = 200;

/**
 * Hook to manage WebSocket connection for real-time chat.
 *
 * One socket at a time, for the open conversation only:
 *  - opening a chat (or switching chats) closes the previous socket first;
 *  - leaving the chat screen, signing out, or the app going to the background
 *    closes it, and coming back to the foreground reopens it;
 *  - a socket WE closed never triggers a reconnect, only an unexpected drop does;
 *  - every reconnect reads the newest sign-in token (the phone renews it roughly
 *    every 15 minutes), instead of reusing the one captured when the chat opened.
 */
export function useWebSocket({
  conversationId,
  token,
  baseUrl,
}: UseWebSocketOptions) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectAttempts = useRef(0);
  const maxReconnectAttempts = 5;
  const reconnectDelay = useRef(1000);
  // Bumped every time we close or replace the socket, so a late event from an
  // older socket can tell it is no longer the current one and does nothing.
  const generation = useRef(0);
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const conversationRef = useRef(conversationId);
  conversationRef.current = conversationId;

  const [isConnected, setIsConnected] = useState(false);
  const [newMessages, setNewMessages] = useState<ChatMessagePayload[]>([]);
  const [typingUsers, setTypingUsers] = useState<Set<number>>(new Set());
  const [onlineUsers, setOnlineUsers] = useState<Set<number>>(new Set());
  // Who has read which conversation, from "conversation_read" events: conversation id ->
  // reader id -> {name, read_at}. Kept per conversation so a late event from an older
  // socket can never be mixed into the chat that is open now.
  const [readsByConversation, setReadsByConversation] = useState<
    Record<number, Record<number, { name: string; read_at: string }>>
  >({});

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimer.current) {
      clearTimeout(reconnectTimer.current);
      reconnectTimer.current = null;
    }
  }, []);

  // Close whatever socket is open, on purpose: no reconnect follows.
  const close = useCallback(() => {
    generation.current += 1;
    clearReconnectTimer();
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      try {
        ws.close();
      } catch {
        // already closed
      }
    }
    setIsConnected(false);
    setTypingUsers(new Set());
  }, [clearReconnectTimer]);

  // Open a socket for the current conversation (closing any older one first).
  const open = useCallback(async () => {
    const conversation = conversationRef.current;
    if (!conversation) return;
    if (AppState.currentState !== 'active') return;

    close();
    const myGeneration = generation.current;

    // The newest token we have: the stored one is renewed in the background.
    let currentToken = tokenRef.current;
    try {
      currentToken = (await getStoredAuthToken()) || currentToken;
    } catch {
      // fall back to the token we were given
    }
    if (myGeneration !== generation.current || !currentToken) return;

    // Replace http/https with ws/wss
    const protocol = baseUrl.startsWith('https') ? 'wss' : 'ws';
    const urlWithoutProtocol = baseUrl
      .replace(/^https?:\/\//, '')
      .replace(/\/api\/v1.*$/, '');
    const url = `${protocol}://${urlWithoutProtocol}/api/v1/chat/ws?conversation_id=${conversation}`;

    try {
      // The backend authenticates the websocket at the HTTP upgrade request
      // itself (AuthMiddleware reads the Authorization header, same as every
      // other endpoint) - there is no post-connect "auth" message on the
      // server side. React Native's WebSocket extends the standard constructor
      // with a third `options.headers` argument for exactly this; TypeScript's
      // ambient WebSocket type is the browser's 2-argument signature, hence the
      // cast.
      const WebSocketCtor = WebSocket as unknown as new (
        url: string,
        protocols: undefined,
        options: { headers: Record<string, string> }
      ) => WebSocket;
      const ws = new WebSocketCtor(url, undefined, {
        headers: { Authorization: `Bearer ${currentToken}` },
      });
      wsRef.current = ws;

      const isCurrent = () => myGeneration === generation.current;

      ws.onopen = () => {
        if (!isCurrent()) return;
        setIsConnected(true);
        reconnectAttempts.current = 0;
        reconnectDelay.current = 1000;
      };

      ws.onmessage = (event) => {
        if (!isCurrent()) return;
        try {
          const message: WebSocketMessage = JSON.parse(event.data);

          switch (message.type) {
            case 'new_message':
              if (message.data) {
                setNewMessages((prev) => [...prev, message.data].slice(-MAX_LIVE_MESSAGES));
              }
              break;

            case 'typing_indicator':
              setTypingUsers((prev) => {
                const updated = new Set(prev);
                if (message.is_typing) {
                  updated.add(message.user_id || 0);
                } else {
                  updated.delete(message.user_id || 0);
                }
                return updated;
              });
              break;

            case 'user_online_status':
              setOnlineUsers((prev) => {
                const updated = new Set(prev);
                if (message.is_online) {
                  updated.add(message.user_id || 0);
                } else {
                  updated.delete(message.user_id || 0);
                }
                return updated;
              });
              break;

            case 'conversation_read': {
              const convId = message.conversation_id;
              const readerId = message.user_id;
              const readAt = message.read_at;
              if (!convId || !readerId || !readAt) break;
              setReadsByConversation((prev) => {
                const existing = prev[convId]?.[readerId];
                // Only ever move forward.
                if (existing && new Date(existing.read_at).getTime() >= new Date(readAt).getTime()) return prev;
                return {
                  ...prev,
                  [convId]: { ...(prev[convId] || {}), [readerId]: { name: message.name || '', read_at: readAt } },
                };
              });
              break;
            }

            case 'pong':
              // Heartbeat response
              break;

            default:
              break;
          }
        } catch (error) {
          if (__DEV__) console.error('Error parsing WebSocket message:', error);
        }
      };

      ws.onerror = (error) => {
        // Not user-facing: onclose fires right after this for every error
        // (per the WebSocket spec) and already retries silently.
        if (__DEV__) console.error('WebSocket error:', error);
      };

      ws.onclose = () => {
        // A socket we closed ourselves (or replaced) is not a failure.
        if (!isCurrent()) return;
        wsRef.current = null;
        setIsConnected(false);
        setTypingUsers(new Set());

        if (AppState.currentState !== 'active') return; // reopened on resume

        if (reconnectAttempts.current < maxReconnectAttempts) {
          reconnectAttempts.current += 1;
          const delay = reconnectDelay.current;
          reconnectDelay.current = Math.min(reconnectDelay.current * 2, 30000);
          clearReconnectTimer();
          reconnectTimer.current = setTimeout(() => {
            reconnectTimer.current = null;
            if (isCurrent()) open();
          }, delay);
        } else {
          // Only tell the person once every retry has genuinely failed.
          Alert.alert('Connection Error', 'Failed to connect to chat server');
        }
      };
    } catch (error) {
      if (__DEV__) console.error('WebSocket connection error:', error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseUrl, close, clearReconnectTimer]);

  // Disconnect from WebSocket (on purpose).
  const disconnect = useCallback(() => {
    close();
  }, [close]);

  // Send message
  const sendMessage = useCallback((message: string) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'message',
        data: { message },
        conversation_id: conversationId,
      }));
    }
  }, [conversationId]);

  // Send typing indicator
  const sendTypingIndicator = useCallback((isTyping: boolean) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'typing',
        data: {
          conversation_id: conversationId,
          is_typing: isTyping,
        },
      }));
    }
  }, [conversationId]);

  // Open when a conversation is chosen, close when it changes, is cleared, or
  // the screen goes away. Keyed on conversationId and on whether we have a token
  // at all - not on the token's value: the sign-in token is renewed silently
  // about every 15 minutes, and reacting to that would tear down a perfectly
  // good connection (the effect below refreshes its credentials in place).
  const hasToken = !!token;
  useEffect(() => {
    if (conversationId && hasToken) {
      reconnectAttempts.current = 0;
      reconnectDelay.current = 1000;
      open();
    } else {
      close();
    }
    return () => {
      close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, hasToken]);

  // Background: close the socket (the phone would only keep it half-alive and
  // keep parsing messages); foreground: reconnect.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        if (conversationRef.current && tokenRef.current && !wsRef.current) {
          reconnectAttempts.current = 0;
          reconnectDelay.current = 1000;
          open();
        }
      } else {
        close();
      }
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, close]);

  // Keep an already-open connection's credentials fresh: the server retires an
  // old sign-in token a couple of minutes after issuing a replacement.
  useEffect(() => {
    if (token && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'reauth', data: { token } }));
    }
  }, [token]);

  // Heartbeat to keep connection alive
  useEffect(() => {
    if (!isConnected) return;

    const interval = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({
          type: 'ping',
        }));
      }
    }, 30000); // Every 30 seconds

    return () => clearInterval(interval);
  }, [isConnected]);

  // Callers should invoke this when switching to a different conversation -
  // newMessages otherwise keeps accumulating and would leak a previous
  // conversation's live messages into the next one.
  const clearMessages = useCallback(() => setNewMessages([]), []);

  return {
    isConnected,
    newMessages,
    typingUsers,
    onlineUsers,
    readsByConversation,
    sendMessage,
    sendTypingIndicator,
    clearMessages,
    disconnect,
  };
}
