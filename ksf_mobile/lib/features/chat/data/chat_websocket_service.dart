import 'dart:async';
import 'dart:convert';

import 'package:web_socket_channel/io.dart';
import 'package:web_socket_channel/web_socket_channel.dart';

import '../../../core/auth/token_storage.dart';
import '../../../core/config/env.dart';

sealed class ChatWsEvent {}

class NewMessageEvent extends ChatWsEvent {
  final int conversationId;
  final Map<String, dynamic> data;
  NewMessageEvent(this.conversationId, this.data);
}

class TypingIndicatorEvent extends ChatWsEvent {
  final int conversationId;
  final int userId;
  TypingIndicatorEvent(this.conversationId, this.userId);
}

class UserOnlineStatusEvent extends ChatWsEvent {
  final int userId;
  final bool online;
  UserOnlineStatusEvent(this.userId, this.online);
}

/// Connects to GET /chat/ws?conversation_id={id}. The whole /chat subrouter
/// (including the WS upgrade route) sits behind the Go AuthMiddleware, so the
/// Authorization header must be present at the handshake itself — this uses
/// IOWebSocketChannel.connect(headers:) for that. Do NOT copy the pattern of
/// sending {type:'auth',token} as the first post-connect message; it does not
/// satisfy this backend's middleware, which checks the upgrade request itself.
class ChatWebSocketService {
  WebSocketChannel? _channel;
  StreamController<ChatWsEvent>? _eventsController;
  StreamSubscription? _subscription;

  Stream<ChatWsEvent> get events => _eventsController?.stream ?? const Stream.empty();

  Future<void> connect(int conversationId) async {
    await disconnect();
    final token = await TokenStorage.instance.readToken();
    final uri = Uri.parse('${Env.wsBaseUrl}${_wsPath(conversationId)}');

    _eventsController = StreamController<ChatWsEvent>.broadcast();
    _channel = IOWebSocketChannel.connect(
      uri,
      headers: token != null ? {'Authorization': 'Bearer $token'} : null,
      pingInterval: const Duration(seconds: 25),
    );

    _subscription = _channel!.stream.listen(
      (raw) => _handleFrame(raw, conversationId),
      onError: (_) {},
      onDone: () {},
    );
  }

  String _wsPath(int conversationId) => '/chat/ws?conversation_id=$conversationId';

  void _handleFrame(dynamic raw, int conversationId) {
    try {
      final frame = jsonDecode(raw as String) as Map<String, dynamic>;
      switch (frame['type']) {
        case 'new_message':
          _eventsController?.add(NewMessageEvent(conversationId, frame['data'] as Map<String, dynamic>));
          break;
        case 'typing_indicator':
          final userId = frame['user_id'] as int? ?? (frame['data'] as Map?)?['user_id'] as int?;
          if (userId != null) _eventsController?.add(TypingIndicatorEvent(conversationId, userId));
          break;
        case 'user_online_status':
          final data = frame['data'] as Map<String, dynamic>?;
          if (data != null) {
            _eventsController?.add(UserOnlineStatusEvent(data['user_id'] as int, data['online'] as bool? ?? false));
          }
          break;
      }
    } catch (_) {
      // ignore malformed frames (e.g. pong)
    }
  }

  void sendTyping() {
    _channel?.sink.add(jsonEncode({'type': 'typing'}));
  }

  Future<void> disconnect() async {
    await _subscription?.cancel();
    await _channel?.sink.close();
    await _eventsController?.close();
    _channel = null;
    _subscription = null;
    _eventsController = null;
  }
}
