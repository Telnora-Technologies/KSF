class LostPassRequest {
  final int id;
  final String passNumber;
  final String passType;
  final String description;
  final String status; // Pending, Approved, Rejected, Resolved
  final bool replacementIssued;
  final String approvalNotes;
  final String rejectionReason;
  final DateTime createdAt;
  final String? creatorName;

  LostPassRequest({
    required this.id,
    required this.passNumber,
    required this.passType,
    required this.description,
    this.status = 'Pending',
    this.replacementIssued = false,
    this.approvalNotes = '',
    this.rejectionReason = '',
    required this.createdAt,
    this.creatorName,
  });

  factory LostPassRequest.fromJson(Map<String, dynamic> json) {
    final creator = json['creator'] as Map<String, dynamic>?;
    return LostPassRequest(
      id: json['id'] as int,
      passNumber: json['pass_number'] as String? ?? '',
      passType: json['pass_type'] as String? ?? '',
      description: json['description'] as String? ?? '',
      status: json['status'] as String? ?? 'Pending',
      replacementIssued: json['replacement_issued'] as bool? ?? false,
      approvalNotes: json['approval_notes'] as String? ?? '',
      rejectionReason: json['rejection_reason'] as String? ?? '',
      createdAt: DateTime.parse(json['created_at'] as String),
      creatorName: creator != null ? '${creator['firstname'] ?? ''} ${creator['lastname'] ?? ''}'.trim() : null,
    );
  }
}
