class GeofenceZone {
  final int id;
  final String name;
  final String description;
  final String type; // circle, polygon
  final String status; // active, inactive
  final double? centerLatitude;
  final double? centerLongitude;
  final double? radius;
  final bool isRestricted;
  final bool alertOnEntry;
  final bool alertOnExit;

  GeofenceZone({
    required this.id,
    required this.name,
    this.description = '',
    this.type = 'circle',
    this.status = 'active',
    this.centerLatitude,
    this.centerLongitude,
    this.radius,
    this.isRestricted = false,
    this.alertOnEntry = false,
    this.alertOnExit = false,
  });

  factory GeofenceZone.fromJson(Map<String, dynamic> json) {
    return GeofenceZone(
      id: json['id'] as int,
      name: json['name'] as String? ?? '',
      description: json['description'] as String? ?? '',
      type: json['type'] as String? ?? 'circle',
      status: json['status'] as String? ?? 'active',
      centerLatitude: (json['center_latitude'] as num?)?.toDouble(),
      centerLongitude: (json['center_longitude'] as num?)?.toDouble(),
      radius: (json['radius'] as num?)?.toDouble(),
      isRestricted: json['is_restricted'] as bool? ?? false,
      alertOnEntry: json['alert_on_entry'] as bool? ?? false,
      alertOnExit: json['alert_on_exit'] as bool? ?? false,
    );
  }
}

class GeofenceAlert {
  final int id;
  final int geofenceId;
  final String? geofenceName;
  final int userId;
  final String? userName;
  final String eventType; // entry, exit
  final bool isAcknowledged;
  final DateTime createdAt;

  GeofenceAlert({
    required this.id,
    required this.geofenceId,
    this.geofenceName,
    required this.userId,
    this.userName,
    required this.eventType,
    this.isAcknowledged = false,
    required this.createdAt,
  });

  factory GeofenceAlert.fromJson(Map<String, dynamic> json) {
    final geofence = json['geofence'] as Map<String, dynamic>?;
    final user = json['user'] as Map<String, dynamic>?;
    return GeofenceAlert(
      id: json['id'] as int,
      geofenceId: json['geofence_id'] as int,
      geofenceName: geofence != null ? geofence['name'] as String? : null,
      userId: json['user_id'] as int,
      userName: user != null ? '${user['firstname'] ?? ''} ${user['lastname'] ?? ''}'.trim() : null,
      eventType: json['event_type'] as String? ?? 'entry',
      isAcknowledged: json['is_acknowledged'] as bool? ?? false,
      createdAt: DateTime.parse(json['created_at'] as String),
    );
  }
}
