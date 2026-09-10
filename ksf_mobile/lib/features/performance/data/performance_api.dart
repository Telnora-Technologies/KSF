import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/envelope.dart';
import '../../../core/models/performance.dart';

class PerformanceApi {
  final _dio = ApiClient.instance.dio;

  Future<PerformanceMetrics> getMemberPerformance(int userId) async {
    final response = await _dio.get(Endpoints.performanceMember(userId));
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success || envelope.data == null) throw Exception(envelope.errorMessage);
    return PerformanceMetrics.fromJson(envelope.data!);
  }

  Future<UnitPerformanceReport> getUnitPerformance(int unitId) async {
    final response = await _dio.get(Endpoints.performanceUnit(unitId));
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success || envelope.data == null) throw Exception(envelope.errorMessage);
    return UnitPerformanceReport.fromJson(envelope.data!);
  }

  Future<List<UnitPerformanceReport>> getAllUnitsPerformance() async {
    final response = await _dio.get(Endpoints.performanceAllUnits);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((u) => UnitPerformanceReport.fromJson(u as Map<String, dynamic>)).toList();
  }
}
