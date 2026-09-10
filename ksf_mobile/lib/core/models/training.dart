class TrainingRecord {
  final int id;
  final String title;
  final String type; // text, audio, video, document
  final String message;
  final String? creatorName;
  final DateTime createdAt;

  TrainingRecord({
    required this.id,
    required this.title,
    required this.type,
    required this.message,
    this.creatorName,
    required this.createdAt,
  });

  factory TrainingRecord.fromJson(Map<String, dynamic> json) {
    final creator = json['creator'] as Map<String, dynamic>?;
    return TrainingRecord(
      id: json['id'] as int,
      title: json['title'] as String? ?? '',
      type: json['type'] as String? ?? 'text',
      message: json['message'] as String? ?? '',
      creatorName: creator != null ? '${creator['firstname'] ?? ''} ${creator['lastname'] ?? ''}'.trim() : null,
      createdAt: DateTime.parse(json['created_at'] as String),
    );
  }
}
