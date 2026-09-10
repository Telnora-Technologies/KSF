class Operation {
  final int id;
  final String name;
  final String venue;
  final String eventDate;
  final String status;
  final int operationalZoneId;

  Operation({
    required this.id,
    required this.name,
    required this.venue,
    required this.eventDate,
    required this.status,
    required this.operationalZoneId,
  });

  factory Operation.fromJson(Map<String, dynamic> json) {
    return Operation(
      id: json['id'] as int,
      name: json['name'] as String? ?? '',
      venue: json['venue'] as String? ?? '',
      eventDate: json['event_date'] as String? ?? '',
      status: json['status'] as String? ?? 'active',
      operationalZoneId: json['operational_zone_id'] as int? ?? 0,
    );
  }

  Map<String, dynamic> toJson() => {
        'name': name,
        'venue': venue,
        'event_date': eventDate,
        'operational_zone_id': operationalZoneId,
      };
}
