class Operation {
  final int id;
  final String name;
  final String venue;
  final String eventDate;
  final String status;
  final int operationalZoneId;
  final String? zoneName;
  final int? gideonId;
  final Map<String, dynamic>? eventSummary;

  Operation({
    required this.id,
    required this.name,
    required this.venue,
    required this.eventDate,
    required this.status,
    required this.operationalZoneId,
    this.zoneName,
    this.gideonId,
    this.eventSummary,
  });

  factory Operation.fromJson(Map<String, dynamic> json) {
    final zone = json['operational_zone'] as Map<String, dynamic>?;
    final summary = json['event_summary'];
    return Operation(
      id: json['id'] as int,
      name: json['name'] as String? ?? '',
      venue: json['venue'] as String? ?? '',
      eventDate: json['event_date'] as String? ?? '',
      status: json['status'] as String? ?? 'active',
      operationalZoneId: json['operational_zone_id'] as int? ?? 0,
      zoneName: zone?['name'] as String?,
      gideonId: json['gideon_id'] as int?,
      eventSummary: (summary is Map<String, dynamic> && summary.isNotEmpty) ? summary : null,
    );
  }

  Map<String, dynamic> toJson() => {
        'name': name,
        'venue': venue,
        'event_date': eventDate,
        'operational_zone_id': operationalZoneId,
      };
}
