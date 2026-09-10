class IncidentLocation {
  final double longitude;
  final double latitude;
  final String address;
  final String region;

  IncidentLocation({
    this.longitude = 0,
    this.latitude = 0,
    required this.address,
    required this.region,
  });

  factory IncidentLocation.fromJson(Map<String, dynamic> json) {
    return IncidentLocation(
      longitude: (json['longitude'] as num?)?.toDouble() ?? 0,
      latitude: (json['latitude'] as num?)?.toDouble() ?? 0,
      address: json['address'] as String? ?? '',
      region: json['region'] as String? ?? '',
    );
  }

  Map<String, dynamic> toJson() => {
        'longitude': longitude,
        'latitude': latitude,
        'address': address,
        'region': region,
      };
}

class Incident {
  final int id;
  final String incidentCode;
  final String type;
  final String description;
  final IncidentLocation? incidentLocation;
  final String severity;
  final String status;
  final String qrfStatus;
  final DateTime createdAt;
  final String? creatorName;
  final int? operationId;

  Incident({
    required this.id,
    this.incidentCode = '',
    required this.type,
    required this.description,
    this.incidentLocation,
    required this.severity,
    this.status = 'Open',
    this.qrfStatus = 'Pending',
    required this.createdAt,
    this.creatorName,
    this.operationId,
  });

  factory Incident.fromJson(Map<String, dynamic> json) {
    final creator = json['creator'] as Map<String, dynamic>?;
    return Incident(
      id: json['id'] as int,
      incidentCode: json['incident_code'] as String? ?? '',
      type: json['type'] as String? ?? '',
      description: json['description'] as String? ?? '',
      incidentLocation: json['incident_location'] != null
          ? IncidentLocation.fromJson(json['incident_location'] as Map<String, dynamic>)
          : null,
      severity: json['severity'] as String? ?? 'minor',
      status: json['status'] as String? ?? 'Open',
      qrfStatus: json['qrf_status'] as String? ?? 'Pending',
      createdAt: DateTime.parse(json['created_at'] as String),
      creatorName: creator != null ? '${creator['firstname'] ?? ''} ${creator['lastname'] ?? ''}'.trim() : null,
      operationId: json['operation_id'] as int?,
    );
  }
}
