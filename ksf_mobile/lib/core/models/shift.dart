class Shift {
  final int id;
  final String? name;
  final String? unit;
  final String? dutyLocation;
  final DateTime startTime;
  final DateTime endTime;
  final int? assignedPersonnelId;
  final String? assignedPersonnelName;
  final String status;
  final DateTime? checkInTime;
  final DateTime? checkOutTime;
  final double hoursWorked;
  final bool isLateCheckIn;
  final bool isEarlyCheckOut;

  Shift({
    required this.id,
    this.name,
    this.unit,
    this.dutyLocation,
    required this.startTime,
    required this.endTime,
    this.assignedPersonnelId,
    this.assignedPersonnelName,
    required this.status,
    this.checkInTime,
    this.checkOutTime,
    this.hoursWorked = 0,
    this.isLateCheckIn = false,
    this.isEarlyCheckOut = false,
  });

  factory Shift.fromJson(Map<String, dynamic> json) {
    final personnel = json['assigned_personnel'] as Map<String, dynamic>?;
    return Shift(
      id: json['id'] as int,
      name: json['name'] as String?,
      unit: json['unit'] as String?,
      dutyLocation: json['duty_location'] as String?,
      startTime: DateTime.parse(json['start_time'] as String),
      endTime: DateTime.parse(json['end_time'] as String),
      assignedPersonnelId: json['assigned_personnel_id'] as int?,
      assignedPersonnelName:
          personnel != null ? '${personnel['firstname'] ?? ''} ${personnel['lastname'] ?? ''}'.trim() : null,
      status: json['status'] as String? ?? 'Upcoming',
      checkInTime: json['check_in_time'] != null ? DateTime.parse(json['check_in_time'] as String) : null,
      checkOutTime: json['check_out_time'] != null ? DateTime.parse(json['check_out_time'] as String) : null,
      hoursWorked: (json['hours_worked'] as num?)?.toDouble() ?? 0,
      isLateCheckIn: json['is_late_check_in'] as bool? ?? false,
      isEarlyCheckOut: json['is_early_check_out'] as bool? ?? false,
    );
  }
}
