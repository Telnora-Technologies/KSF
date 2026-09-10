enum NotificationType { newReport, newAssignment, shiftReminder, broadcast, operationalUpdate, message, unknown }

NotificationType _typeFromString(String value) {
  switch (value) {
    case 'new_report':
      return NotificationType.newReport;
    case 'new_assignment':
      return NotificationType.newAssignment;
    case 'shift_reminder':
      return NotificationType.shiftReminder;
    case 'broadcast':
      return NotificationType.broadcast;
    case 'operational_update':
      return NotificationType.operationalUpdate;
    case 'message':
      return NotificationType.message;
    default:
      return NotificationType.unknown;
  }
}

class AppNotification {
  final int id;
  final NotificationType type;
  final String title;
  final String body;
  final String? referenceType;
  final int? referenceId;
  final bool isRead;
  final DateTime createdAt;

  AppNotification({
    required this.id,
    required this.type,
    required this.title,
    required this.body,
    this.referenceType,
    this.referenceId,
    required this.isRead,
    required this.createdAt,
  });

  factory AppNotification.fromJson(Map<String, dynamic> json) {
    return AppNotification(
      id: json['id'] as int,
      type: _typeFromString(json['type'] as String? ?? ''),
      title: json['title'] as String? ?? '',
      body: json['body'] as String? ?? '',
      referenceType: json['reference_type'] as String?,
      referenceId: json['reference_id'] as int?,
      isRead: json['is_read'] as bool? ?? false,
      createdAt: DateTime.parse(json['created_at'] as String),
    );
  }
}
