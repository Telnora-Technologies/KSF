import 'user.dart';

class ChatConversationMember {
  final int userId;
  final AppUser? user;
  final DateTime? lastReadAt;

  ChatConversationMember({required this.userId, this.user, this.lastReadAt});

  factory ChatConversationMember.fromJson(Map<String, dynamic> json) {
    return ChatConversationMember(
      userId: json['user_id'] as int,
      user: json['user'] != null ? AppUser.fromJson(json['user'] as Map<String, dynamic>) : null,
      lastReadAt: json['last_read_at'] != null ? DateTime.tryParse(json['last_read_at'] as String) : null,
    );
  }
}

class ChatConversation {
  final int id;
  final String type; // direct, group
  final String? name;
  final int createdById;
  final DateTime? lastMessageAt;
  final List<ChatConversationMember> members;

  ChatConversation({
    required this.id,
    required this.type,
    this.name,
    required this.createdById,
    this.lastMessageAt,
    this.members = const [],
  });

  /// For a direct conversation, the other participant (not self).
  AppUser? otherMember(int selfUserId) {
    final others = members.where((m) => m.userId != selfUserId && m.user != null);
    return others.isEmpty ? null : others.first.user;
  }

  String displayName(int selfUserId) {
    if (type == 'group') return name?.isNotEmpty == true ? name! : 'Group chat';
    return otherMember(selfUserId)?.fullName ?? 'Direct message';
  }

  factory ChatConversation.fromJson(Map<String, dynamic> json) {
    return ChatConversation(
      id: json['id'] as int,
      type: json['type'] as String? ?? 'direct',
      name: json['name'] as String?,
      createdById: json['created_by_id'] as int? ?? 0,
      lastMessageAt: json['last_message_at'] != null ? DateTime.tryParse(json['last_message_at'] as String) : null,
      members: (json['members'] as List<dynamic>? ?? [])
          .map((m) => ChatConversationMember.fromJson(m as Map<String, dynamic>))
          .toList(),
    );
  }
}
