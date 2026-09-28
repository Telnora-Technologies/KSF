import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';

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

/**
 * Hook to manage WebSocket connection for real-time chat
 */
export function useWebSocket({
  conversationId,
  token,
  baseUrl,
}: UseWebSocketOptions) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectAttempts = useRef(0);
  const maxReconnectAttempts = 5;
  const reconnectDelay = useRef(1000);

  const [isConnected, setIsConnected] = useState(false);
  const [newMessages, setNewMessages] = useState<ChatMessagePayload[]>([]);
  const [typingUsers, setTypingUsers] = useState<Set<number>>(new Set());
  const [onlineUsers, setOnlineUsers] = useState<Set<number>>(new Set());

  // Build WebSocket URL
  const wsUrl = useCallback(() => {
    if (!conversationId || !token) return null;

    // Replace http/https with ws/wss
    const protocol = baseUrl.startsWith('https') ? 'wss' : 'ws';
    const urlWithoutProtocol = baseUrl
      .replace(/^https?:\/\//, '')
      .replace(/\/api\/v1.*$/, '');

    return `${protocol}://${urlWithoutProtocol}/api/v1/chat/ws?conversation_id=${conversationId}`;
  }, [conversationId, token, baseUrl]);

  // Connect to WebSocket
  const connect = useCallback(() => {
    const url = wsUrl();
    if (!url || !token) return;

    try {
      // The backend authenticates the websocket at the HTTP upgrade request
      // itself (AuthMiddleware reads the Authorization header, same as every
      // other endpoint) — there is no post-connect "auth" message on the
      // server side to receive one. A plain `new WebSocket(url)` never sends
      // an Authorization header at all (browsers forbid custom handshake
      // headers entirely), so every connection was rejected with 401 before
      // this ever reached the chat logic. React Native's WebSocket extends
      // the standard constructor with a third `options.headers` argument
      // specifically for cases like this.
      // TypeScript's ambient WebSocket type is the browser's 2-argument
      // signature; React Native's runtime accepts a third options argument
      // that isn't reflected in that type, hence the cast.
      const WebSocketCtor = WebSocket as unknown as new (
        url: string,
        protocols: undefined,
        options: { headers: Record<string, string> }
      ) => WebSocket;
      const ws = new WebSocketCtor(url, undefined, {
        headers: { Authorization: `Bearer ${token}` },
      });

      ws.onopen = () => {
        console.log('WebSocket connected');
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

            case 'pong':
              // Heartbeat response
              break;

            default:
              console.log('Unknown message type:', message.type);
          }
        } catch (error) {
          console.error('Error parsing WebSocket message:', error);
        }
      };

      ws.onerror = (error) => {
        // Not user-facing: onclose fires right after this for every error
        // (per the WebSocket spec) and already retries silently, so alerting
        // here as well meant a single flaky moment could pop up to 5 blocking
        // dialogs in a row while the app was quietly reconnecting on its own.
        console.error('WebSocket error:', error);
      };

      ws.onclose = () => {
        console.log('WebSocket disconnected');
        setIsConnected(false);

        // Attempt to reconnect
        if (reconnectAttempts.current < maxReconnectAttempts) {
          reconnectAttempts.current += 1;
          const delay = reconnectDelay.current;
          reconnectDelay.current = Math.min(reconnectDelay.current * 2, 30000);

          console.log(
            `Attempting to reconnect (${reconnectAttempts.current}/${maxReconnectAttempts}) in ${delay}ms`
          );
          setTimeout(() => {
            connect();
          }, delay);
        } else {
          // Only tell the person once every retry has genuinely failed, not
          // on each individual attempt.
          Alert.alert('Connection Error', 'Failed to connect to chat server');
        }
      };

      wsRef.current = ws;
    } catch (error) {
      console.error('WebSocket connection error:', error);
    }
  }, [wsUrl, token]);

  // Disconnect from WebSocket
  const disconnect = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
      setIsConnected(false);
    }
  }, []);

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

  // Auto-connect when conversation changes. Deliberately keyed on
  // conversationId alone - token is excluded on purpose. The phone's own
  // session renewal silently rotates the sign-in token roughly every 15
  // minutes (a normal, expected event, not a sign-out), and connect/disconnect
  // are recreated whenever that happens (connect closes over token to send it
  // at handshake) - reacting to that here would tear down and reopen a
  // perfectly good connection every time instead of just refreshing its
  // credentials in place, which the effect below does instead.
  useEffect(() => {
    if (conversationId && token) {
      connect();
    } else {
      disconnect();
    }

    return () => {
      // Don't disconnect on cleanup to allow reconnection on re-render
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  // Keep an already-open connection's credentials fresh. Without this, a
  // long-lived chat connection would still be checking the token it opened
  // with, which the server retires a couple of minutes after issuing a
  // replacement - so the connection would get force-closed as if the person
  // had signed out, roughly every 15-19 minutes, even though they never did.
  useEffect(() => {
    if (token && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'reauth', data: { token } }));
    }
  }, [token]);

  // Heartbeat to keep connection alive
  useEffect(() => {
    if (!isConnected) return;

    const interval = setInterval(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({
          type: 'ping',
        }));
      }
    }, 30000); // Every 30 seconds

    return () => clearInterval(interval);
  }, [isConnected]);

  // Callers should invoke this when switching to a different conversation —
  // newMessages otherwise keeps accumulating across reconnects and would
  // leak a previous conversation's live messages into the next one.
  const clearMessages = useCallback(() => setNewMessages([]), []);

  return {
    isConnected,
    newMessages,
    typingUsers,
    onlineUsers,
    sendMessage,
    sendTypingIndicator,
    clearMessages,
    disconnect,
  };
}
