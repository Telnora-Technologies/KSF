class VipPass {
  final int id;
  final String passNumber;
  final String firstName;
  final String lastName;
  final String contactNumber;
  final String email;
  final String status;
  final String printStatus;
  final bool isLost;
  final DateTime? expiresAt;

  VipPass({
    required this.id,
    this.passNumber = '',
    required this.firstName,
    required this.lastName,
    required this.contactNumber,
    this.email = '',
    this.status = 'active',
    this.printStatus = 'not_printed',
    this.isLost = false,
    this.expiresAt,
  });

  String get fullName => '$firstName $lastName'.trim();

  factory VipPass.fromJson(Map<String, dynamic> json) {
    return VipPass(
      id: json['id'] as int,
      passNumber: json['pass_number'] as String? ?? '',
      firstName: json['first_name'] as String? ?? '',
      lastName: json['last_name'] as String? ?? '',
      contactNumber: json['contact_number'] as String? ?? '',
      email: json['email'] as String? ?? '',
      status: json['status'] as String? ?? 'active',
      printStatus: json['print_status'] as String? ?? 'not_printed',
      isLost: json['is_lost'] as bool? ?? false,
      expiresAt: json['expires_at'] != null ? DateTime.tryParse(json['expires_at'] as String) : null,
    );
  }
}
