class Broadcast {
  final int id;
  final String title;
  final String type; // text, audio, emergency
  final String message;
  final int unitId;
  final DateTime createdAt;
  final String? creatorName;

  Broadcast({
    required this.id,
    required this.title,
    required this.type,
    required this.message,
    required this.unitId,
    required this.createdAt,
    this.creatorName,
  });

  factory Broadcast.fromJson(Map<String, dynamic> json) {
    final creator = json['creator'] as Map<String, dynamic>?;
    return Broadcast(
      id: json['id'] as int,
      title: json['title'] as String? ?? '',
      type: json['type'] as String? ?? 'text',
      message: json['message'] as String? ?? '',
      unitId: json['unit_id'] as int? ?? 0,
      createdAt: DateTime.parse(json['created_at'] as String),
      creatorName: creator != null ? '${creator['firstname'] ?? ''} ${creator['lastname'] ?? ''}'.trim() : null,
    );
  }
}

class BroadcastTarget {
  final int? unitId;
  final int? userId;
  final bool unitHeadsOnly;

  BroadcastTarget({this.unitId, this.userId, this.unitHeadsOnly = false});

  Map<String, dynamic> toJson() => {
        if (unitId != null) 'unit_id': unitId,
        if (userId != null) 'user_id': userId,
        'unit_heads_only': unitHeadsOnly,
      };
}
