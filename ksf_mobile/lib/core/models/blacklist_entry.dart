class BlacklistEntry {
  final int id;
  final String name;
  final String identification;
  final String contact;
  final String blacklistType; // person, vehicle, company
  final String reason;
  final String threatLevel; // Low, Medium, High, Critical
  final String notes;
  final bool isActive;
  final DateTime createdAt;

  BlacklistEntry({
    required this.id,
    required this.name,
    this.identification = '',
    this.contact = '',
    required this.blacklistType,
    required this.reason,
    this.threatLevel = 'Low',
    this.notes = '',
    this.isActive = true,
    required this.createdAt,
  });

  factory BlacklistEntry.fromJson(Map<String, dynamic> json) {
    return BlacklistEntry(
      id: json['id'] as int,
      name: json['name'] as String? ?? '',
      identification: json['identification'] as String? ?? '',
      contact: json['contact'] as String? ?? '',
      blacklistType: json['blacklist_type'] as String? ?? 'person',
      reason: json['reason'] as String? ?? '',
      threatLevel: json['threat_level'] as String? ?? 'Low',
      notes: json['notes'] as String? ?? '',
      isActive: json['is_active'] as bool? ?? true,
      createdAt: DateTime.parse(json['created_at'] as String),
    );
  }
}
