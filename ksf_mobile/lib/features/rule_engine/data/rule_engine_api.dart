import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/envelope.dart';
import '../../../core/models/rule_engine.dart';

class RuleEngineApi {
  final _dio = ApiClient.instance.dio;

  Future<List<RuleTrigger>> getTriggers() async {
    final response = await _dio.get(Endpoints.ruleTriggers);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((t) => RuleTrigger.fromJson(t as Map<String, dynamic>)).toList();
  }

  Future<void> createTrigger({
    required String name,
    required String conditionType,
    required String thresholdValue,
    required String escalationTarget,
  }) async {
    final response = await _dio.post(Endpoints.ruleTriggers, data: {
      'name': name,
      'condition_type': conditionType,
      'threshold_value': thresholdValue,
      'escalation_target': escalationTarget,
      'is_active': true,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<void> setTriggerActive({required int id, required bool isActive}) async {
    final response = await _dio.put(Endpoints.ruleTrigger(id), data: {'is_active': isActive});
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<List<TriggerLogEntry>> getLogs() async {
    final response = await _dio.get(Endpoints.ruleLogs);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((l) => TriggerLogEntry.fromJson(l as Map<String, dynamic>)).toList();
  }
}
