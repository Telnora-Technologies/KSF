/// Trimmed to the fields the mobile form actually surfaces: required fields
/// (first/last name, contact, access type, photo) plus a few high-value
/// optional ones. The backend model has ~30 optional demographic/hospitality/
/// motorcade fields not exposed here yet — this covers the core workflow.
class EntryBadge {
  final int id;
  final String badgeNumber;
  final String firstName;
  final String lastName;
  final String contactNumber;
  final String email;
  final String accessType;
  final String status;
  final String printStatus;
  final bool isLost;
  final DateTime? expiresAt;

  EntryBadge({
    required this.id,
    this.badgeNumber = '',
    required this.firstName,
    required this.lastName,
    required this.contactNumber,
    this.email = '',
    required this.accessType,
    this.status = 'active',
    this.printStatus = 'not_printed',
    this.isLost = false,
    this.expiresAt,
  });

  String get fullName => '$firstName $lastName'.trim();

  factory EntryBadge.fromJson(Map<String, dynamic> json) {
    return EntryBadge(
      id: json['id'] as int,
      badgeNumber: json['badge_number'] as String? ?? '',
      firstName: json['first_name'] as String? ?? '',
      lastName: json['last_name'] as String? ?? '',
      contactNumber: json['contact_number'] as String? ?? '',
      email: json['email'] as String? ?? '',
      accessType: json['access_type'] as String? ?? 'visitor',
      status: json['status'] as String? ?? 'active',
      printStatus: json['print_status'] as String? ?? 'not_printed',
      isLost: json['is_lost'] as bool? ?? false,
      expiresAt: json['expires_at'] != null ? DateTime.tryParse(json['expires_at'] as String) : null,
    );
  }
}
