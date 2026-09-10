class WorkforceRegion {
  final int id;
  final String name;
  final String expression;

  WorkforceRegion({required this.id, required this.name, required this.expression});

  factory WorkforceRegion.fromJson(Map<String, dynamic> json) {
    return WorkforceRegion(
      id: json['id'] as int,
      name: json['name'] as String? ?? '',
      expression: json['expression'] as String? ?? '',
    );
  }
}

class WorkforceDepartment {
  final int id;
  final String name;
  final String expression;
  final int regionId;

  WorkforceDepartment({required this.id, required this.name, required this.expression, required this.regionId});

  factory WorkforceDepartment.fromJson(Map<String, dynamic> json) {
    return WorkforceDepartment(
      id: json['id'] as int,
      name: json['name'] as String? ?? '',
      expression: json['expression'] as String? ?? '',
      regionId: json['region_id'] as int? ?? 0,
    );
  }
}

class WorkforceEntry {
  final int id;
  final String label;
  final String? userName;
  final int userId;
  final String? departmentName;
  final int departmentId;
  final String? regionName;
  final int regionId;
  final bool isActive;

  WorkforceEntry({
    required this.id,
    this.label = '',
    this.userName,
    required this.userId,
    this.departmentName,
    required this.departmentId,
    this.regionName,
    required this.regionId,
    this.isActive = true,
  });

  factory WorkforceEntry.fromJson(Map<String, dynamic> json) {
    final user = json['user'] as Map<String, dynamic>?;
    final department = json['department'] as Map<String, dynamic>?;
    // Backend serializes this field without a json tag name, so it falls back
    // to the Go struct field name "WorkForceRegion" instead of snake_case.
    final region = json['WorkForceRegion'] as Map<String, dynamic>?;
    return WorkforceEntry(
      id: json['id'] as int,
      label: json['label'] as String? ?? '',
      userName: user != null ? '${user['firstname'] ?? ''} ${user['lastname'] ?? ''}'.trim() : null,
      userId: json['user_id'] as int? ?? 0,
      departmentName: department != null ? department['name'] as String? : null,
      departmentId: json['department_id'] as int? ?? 0,
      regionName: region != null ? region['name'] as String? : null,
      regionId: json['workforce_region_id'] as int? ?? 0,
      isActive: json['is_active'] as bool? ?? true,
    );
  }
}
