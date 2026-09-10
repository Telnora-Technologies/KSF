class ChatMessageSender {
  final int id;
  final String name;
  final String? avatar;

  ChatMessageSender({required this.id, required this.name, this.avatar});

  factory ChatMessageSender.fromJson(Map<String, dynamic> json) {
    // Two shapes seen: the REST ChatMessage.sender (full Users object with
    // firstname/lastname) and the WS new_message.data.sender (trimmed {id,name,...}).
    final name = json['name'] as String? ??
        '${json['firstname'] ?? ''} ${json['lastname'] ?? ''}'.trim();
    return ChatMessageSender(
      id: json['id'] as int,
      name: name,
      avatar: json['avatar'] as String? ?? json['photo'] as String?,
    );
  }
}

class ChatMessage {
  final int id;
  final int conversationId;
  final int senderId;
  final ChatMessageSender? sender;
  final String message;
  final DateTime createdAt;

  ChatMessage({
    required this.id,
    required this.conversationId,
    required this.senderId,
    this.sender,
    required this.message,
    required this.createdAt,
  });

  factory ChatMessage.fromJson(Map<String, dynamic> json) {
    return ChatMessage(
      id: json['id'] as int,
      conversationId: json['conversation_id'] as int,
      senderId: json['sender_id'] as int,
      sender: json['sender'] != null ? ChatMessageSender.fromJson(json['sender'] as Map<String, dynamic>) : null,
      message: json['message'] as String? ?? '',
      createdAt: DateTime.parse(json['created_at'] as String),
    );
  }
}
