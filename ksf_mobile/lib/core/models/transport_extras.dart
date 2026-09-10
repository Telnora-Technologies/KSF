class TransportOperationsLogEntry {
  final int id;
  final DateTime createdAt;
  final String? userName;
  final String action;
  final String entityType;
  final String entityName;
  final String details;

  TransportOperationsLogEntry({
    required this.id,
    required this.createdAt,
    this.userName,
    required this.action,
    required this.entityType,
    this.entityName = '',
    this.details = '',
  });

  factory TransportOperationsLogEntry.fromJson(Map<String, dynamic> json) {
    final user = json['user'] as Map<String, dynamic>?;
    return TransportOperationsLogEntry(
      id: json['id'] as int,
      createdAt: DateTime.parse(json['created_at'] as String),
      userName: user != null ? '${user['firstname'] ?? ''} ${user['lastname'] ?? ''}'.trim() : null,
      action: json['action'] as String? ?? '',
      entityType: json['entity_type'] as String? ?? '',
      entityName: json['entity_name'] as String? ?? '',
      details: json['details'] as String? ?? '',
    );
  }
}

class TransportShift {
  final int id;
  final int userId;
  final String? userName;
  final int programId;
  final String? programName;
  final DateTime startTime;
  final DateTime endTime;
  final String shiftType; // pickup, return, full
  final String notes;
  final DateTime? checkInTime;
  final DateTime? checkOutTime;
  final bool isActive;

  TransportShift({
    required this.id,
    required this.userId,
    this.userName,
    required this.programId,
    this.programName,
    required this.startTime,
    required this.endTime,
    required this.shiftType,
    this.notes = '',
    this.checkInTime,
    this.checkOutTime,
    this.isActive = true,
  });

  factory TransportShift.fromJson(Map<String, dynamic> json) {
    final user = json['user'] as Map<String, dynamic>?;
    final program = json['program'] as Map<String, dynamic>?;
    return TransportShift(
      id: json['id'] as int,
      userId: json['user_id'] as int,
      userName: user != null ? '${user['firstname'] ?? ''} ${user['lastname'] ?? ''}'.trim() : null,
      programId: json['program_id'] as int,
      programName: program != null ? program['name'] as String? : null,
      startTime: DateTime.parse(json['start_time'] as String),
      endTime: DateTime.parse(json['end_time'] as String),
      shiftType: json['shift_type'] as String? ?? 'full',
      notes: json['notes'] as String? ?? '',
      checkInTime: json['check_in_time'] != null ? DateTime.tryParse(json['check_in_time'] as String) : null,
      checkOutTime: json['check_out_time'] != null ? DateTime.tryParse(json['check_out_time'] as String) : null,
      isActive: json['is_active'] as bool? ?? true,
    );
  }
}

class ReturnStatus {
  final int routeId;
  final String routeName;
  final int returnExpectedCount;
  final int extraRidersCount;
  final int totalReturnDemand;
  final int availableCapacity;
  final int capacityGap;
  final String? submittedBy;
  final List<Map<String, dynamic>> assignedVehicles;

  ReturnStatus({
    required this.routeId,
    required this.routeName,
    this.returnExpectedCount = 0,
    this.extraRidersCount = 0,
    this.totalReturnDemand = 0,
    this.availableCapacity = 0,
    this.capacityGap = 0,
    this.submittedBy,
    this.assignedVehicles = const [],
  });

  factory ReturnStatus.fromJson(Map<String, dynamic> json) {
    return ReturnStatus(
      routeId: json['route_id'] as int,
      routeName: json['route_name'] as String? ?? '',
      returnExpectedCount: json['return_expected_count'] as int? ?? 0,
      extraRidersCount: json['extra_riders_count'] as int? ?? 0,
      totalReturnDemand: json['total_return_demand'] as int? ?? 0,
      availableCapacity: json['available_capacity'] as int? ?? 0,
      capacityGap: json['capacity_gap'] as int? ?? 0,
      submittedBy: json['submitted_by'] as String?,
      assignedVehicles: (json['assigned_vehicles'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>(),
    );
  }
}
