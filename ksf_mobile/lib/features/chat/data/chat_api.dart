import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/chat_conversation.dart';
import '../../../core/models/chat_message.dart';
import '../../../core/models/envelope.dart';
import '../../../core/models/user.dart';

class ChatApi {
  final _dio = ApiClient.instance.dio;

  Future<List<AppUser>> getChatUsers() async {
    final response = await _dio.get(Endpoints.chatUsers);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((u) => AppUser.fromJson(u as Map<String, dynamic>)).toList();
  }

  Future<List<ChatConversation>> getConversations() async {
    final response = await _dio.get(Endpoints.chatConversations);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((c) => ChatConversation.fromJson(c as Map<String, dynamic>)).toList();
  }

  Future<ChatConversation> createDirect(int userId) async {
    final response = await _dio.post(Endpoints.chatDirect, data: {'user_id': userId});
    return _parseConversation(response.data);
  }

  Future<ChatConversation> createGroup({required String name, required List<int> userIds}) async {
    final response = await _dio.post(Endpoints.chatGroups, data: {'name': name, 'user_ids': userIds});
    return _parseConversation(response.data);
  }

  Future<List<ChatMessage>> getMessages(int conversationId) async {
    final response = await _dio.get(Endpoints.chatMessages(conversationId));
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((m) => ChatMessage.fromJson(m as Map<String, dynamic>)).toList();
  }

  /// Reliable path for sending — the WebSocket is for real-time receive/typing,
  /// not guaranteed delivery, per the confirmed backend contract.
  Future<ChatMessage> sendMessage({required int conversationId, required String message}) async {
    final response = await _dio.post(Endpoints.chatMessages(conversationId), data: {'message': message});
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success || envelope.data == null) throw Exception(envelope.errorMessage);
    return ChatMessage.fromJson(envelope.data!);
  }

  Future<void> markRead(int conversationId) async {
    final response = await _dio.post(Endpoints.chatMarkRead(conversationId));
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  ChatConversation _parseConversation(dynamic raw) {
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      raw as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success || envelope.data == null) throw Exception(envelope.errorMessage);
    return ChatConversation.fromJson(envelope.data!);
  }
}
