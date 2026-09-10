class PerformanceMetrics {
  final int id;
  final int userId;
  final String? userName;
  final int tasksCompleted;
  final int tasksPending;
  final int incidentsReported;
  final int incidentsResolved;
  final double attendanceRate;
  final int shiftsWorked;
  final int shiftsMissed;
  final double performanceScore;
  final String status;

  PerformanceMetrics({
    required this.id,
    required this.userId,
    this.userName,
    this.tasksCompleted = 0,
    this.tasksPending = 0,
    this.incidentsReported = 0,
    this.incidentsResolved = 0,
    this.attendanceRate = 0,
    this.shiftsWorked = 0,
    this.shiftsMissed = 0,
    this.performanceScore = 0,
    this.status = 'active',
  });

  factory PerformanceMetrics.fromJson(Map<String, dynamic> json) {
    final user = json['user'] as Map<String, dynamic>?;
    return PerformanceMetrics(
      id: json['id'] as int,
      userId: json['user_id'] as int,
      userName: user != null ? '${user['firstname'] ?? ''} ${user['lastname'] ?? ''}'.trim() : null,
      tasksCompleted: json['tasks_completed'] as int? ?? 0,
      tasksPending: json['tasks_pending'] as int? ?? 0,
      incidentsReported: json['incidents_reported'] as int? ?? 0,
      incidentsResolved: json['incidents_resolved'] as int? ?? 0,
      attendanceRate: (json['attendance_rate'] as num?)?.toDouble() ?? 0,
      shiftsWorked: json['shifts_worked'] as int? ?? 0,
      shiftsMissed: json['shifts_missed'] as int? ?? 0,
      performanceScore: (json['performance_score'] as num?)?.toDouble() ?? 0,
      status: json['status'] as String? ?? 'active',
    );
  }
}

class UnitPerformanceReport {
  final int unitId;
  final String unitName;
  final int memberCount;
  final double averagePerformanceScore;
  final List<PerformanceMetrics> members;

  UnitPerformanceReport({
    required this.unitId,
    required this.unitName,
    this.memberCount = 0,
    this.averagePerformanceScore = 0,
    this.members = const [],
  });

  factory UnitPerformanceReport.fromJson(Map<String, dynamic> json) {
    return UnitPerformanceReport(
      unitId: json['unit_id'] as int,
      unitName: json['unit_name'] as String? ?? '',
      memberCount: json['member_count'] as int? ?? 0,
      averagePerformanceScore: (json['average_performance_score'] as num?)?.toDouble() ?? 0,
      members: (json['members'] as List<dynamic>? ?? [])
          .map((m) => PerformanceMetrics.fromJson(m as Map<String, dynamic>))
          .toList(),
    );
  }
}
