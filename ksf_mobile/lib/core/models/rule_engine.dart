class RuleTrigger {
  final int id;
  final String name;
  final String conditionType;
  final String thresholdValue;
  final String escalationTarget;
  final bool isActive;

  RuleTrigger({
    required this.id,
    required this.name,
    required this.conditionType,
    this.thresholdValue = '',
    this.escalationTarget = '',
    this.isActive = true,
  });

  factory RuleTrigger.fromJson(Map<String, dynamic> json) {
    return RuleTrigger(
      id: json['id'] as int,
      name: json['name'] as String? ?? '',
      conditionType: json['condition_type'] as String? ?? '',
      thresholdValue: json['threshold_value'] as String? ?? '',
      escalationTarget: json['escalation_target'] as String? ?? '',
      isActive: json['is_active'] as bool? ?? true,
    );
  }
}

class TriggerLogEntry {
  final int id;
  final DateTime createdAt;
  final int triggerId;
  final String? triggerName;
  final String details;

  TriggerLogEntry({
    required this.id,
    required this.createdAt,
    required this.triggerId,
    this.triggerName,
    this.details = '',
  });

  factory TriggerLogEntry.fromJson(Map<String, dynamic> json) {
    final trigger = json['trigger'] as Map<String, dynamic>?;
    return TriggerLogEntry(
      id: json['id'] as int,
      createdAt: DateTime.parse(json['created_at'] as String),
      triggerId: json['trigger_id'] as int,
      triggerName: trigger != null ? trigger['name'] as String? : null,
      details: json['details'] as String? ?? '',
    );
  }
}
