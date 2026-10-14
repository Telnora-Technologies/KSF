import { useCallback, useEffect, useRef, useState } from 'react';

// Web counterpart of frontend/src/hooks/useWebSocket.ts (the phone app's chat
// websocket hook) - same message protocol, same reconnect backoff, same
// heartbeat. The one real difference: a browser's native WebSocket can never
// attach a custom Authorization header to the handshake request (the phone's
// React Native WebSocket can, and still does), so this authenticates by
// putting the token in the connection URL as a "token" query parameter
// instead - the backend's FetchUserFromTokenOrQuery accepts either.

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

export function useWebSocket({ conversationId, token, baseUrl }: UseWebSocketOptions) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectAttempts = useRef(0);
  const maxReconnectAttempts = 5;
  const reconnectDelay = useRef(1000);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const wsUrl = useCallback(() => {
    if (!conversationId || !token) return null;
    // In dev, API_BASE_URL is a relative "/api/v1" (proxied by Vite) with no
    // host to build a ws:// URL from - fall back to the page's own origin,
    // same host the proxy is already forwarding REST calls from.
    const absoluteBase = /^https?:\/\//.test(baseUrl) ? baseUrl : `${window.location.origin}${baseUrl}`;
    const protocol = absoluteBase.startsWith('https') ? 'wss' : 'ws';
    const hostAndPath = absoluteBase.replace(/^https?:\/\//, '').replace(/\/api\/v1.*$/, '');
    return `${protocol}://${hostAndPath}/api/v1/chat/ws?conversation_id=${conversationId}&token=${encodeURIComponent(token)}`;
  }, [conversationId, token, baseUrl]);

  const connect = useCallback(() => {
    const url = wsUrl();
    if (!url) return;

    try {
      const ws = new WebSocket(url);

      ws.onopen = () => {
        setIsConnected(true);
        reconnectAttempts.current = 0;
        reconnectDelay.current = 1000;
      };

      ws.onmessage = (event) => {
        try {
          const message: WebSocketMessage = JSON.parse(event.data);
          switch (message.type) {
            case 'new_message':
              if (message.data) {
                setNewMessages((prev) => [...prev, message.data]);
              }
              break;
            case 'typing_indicator':
              setTypingUsers((prev) => {
                const updated = new Set(prev);
                if (message.is_typing) updated.add(message.user_id || 0);
                else updated.delete(message.user_id || 0);
                return updated;
              });
              break;
            case 'user_online_status':
              setOnlineUsers((prev) => {
                const updated = new Set(prev);
                if (message.is_online) updated.add(message.user_id || 0);
                else updated.delete(message.user_id || 0);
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
              break;
            default:
              break;
          }
        } catch {
          // malformed frame - ignore, the connection itself is still fine
        }
      };

      ws.onerror = () => {
        // onclose fires right after for every error case and already retries
        // silently below, so nothing user-facing happens here specifically.
      };

      ws.onclose = () => {
        setIsConnected(false);
        if (reconnectAttempts.current < maxReconnectAttempts) {
          reconnectAttempts.current += 1;
          const delay = reconnectDelay.current;
          reconnectDelay.current = Math.min(reconnectDelay.current * 2, 30000);
          reconnectTimer.current = setTimeout(connect, delay);
        }
      };

      wsRef.current = ws;
    } catch {
      // Swallow - the REST polling fallback already in place keeps the chat
      // usable even if a live connection can never be established at all.
    }
  }, [wsUrl]);

  const disconnect = useCallback(() => {
    if (reconnectTimer.current) {
      clearTimeout(reconnectTimer.current);
      reconnectTimer.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
      setIsConnected(false);
    }
  }, []);

  const sendTypingIndicator = useCallback(
    (isTyping: boolean) => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: 'typing', data: { conversation_id: conversationId, is_typing: isTyping } })
        );
      }
    },
    [conversationId]
  );

  // Auto-connect/reconnect when the conversation changes. Token is
  // deliberately excluded from the dependency list, same reasoning as the
  // phone's hook: a routine token refresh shouldn't tear down a perfectly
  // good connection.
  useEffect(() => {
    if (conversationId && token) {
      connect();
    } else {
      disconnect();
    }
    return () => {
      // Don't disconnect on cleanup - allows reconnection across re-renders,
      // same as the phone hook.
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  useEffect(() => disconnect, [disconnect]);

  useEffect(() => {
    if (!isConnected) return;
    const interval = setInterval(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'ping' }));
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [isConnected]);

  const clearMessages = useCallback(() => setNewMessages([]), []);

  return {
    isConnected,
    newMessages,
    typingUsers,
    onlineUsers,
    readsByConversation,
    sendTypingIndicator,
    clearMessages,
    disconnect,
  };
}
