class Unit {
  final int id;
  final String name;
  final String description;
  final int? unitHeadId;
  final String? unitHeadName;
  final int userCount;

  Unit({
    required this.id,
    required this.name,
    this.description = '',
    this.unitHeadId,
    this.unitHeadName,
    this.userCount = 0,
  });

  factory Unit.fromJson(Map<String, dynamic> json) {
    final head = json['unit_head'] as Map<String, dynamic>?;
    return Unit(
      id: json['id'] as int,
      name: json['name'] as String? ?? '',
      description: json['description'] as String? ?? '',
      unitHeadId: json['unit_head_id'] as int?,
      unitHeadName: head != null ? '${head['firstname'] ?? ''} ${head['lastname'] ?? ''}'.trim() : null,
      userCount: json['user_count'] as int? ?? 0,
    );
  }
}
