import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/envelope.dart';
import '../../../core/models/workforce.dart';

class WorkforceApi {
  final _dio = ApiClient.instance.dio;

  Future<List<WorkforceEntry>> getAll() async {
    final response = await _dio.get(Endpoints.workforce);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((w) => WorkforceEntry.fromJson(w as Map<String, dynamic>)).toList();
  }

  Future<void> create({required int userId, required int departmentId, required int regionId}) async {
    final response = await _dio.post(Endpoints.workforce, data: {
      'user_id': userId,
      'department_id': departmentId,
      'workforce_region_id': regionId,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<List<WorkforceDepartment>> getDepartments() async {
    final response = await _dio.get(Endpoints.workforceDepartments);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((d) => WorkforceDepartment.fromJson(d as Map<String, dynamic>)).toList();
  }

  Future<void> createDepartment({required String name, required String expression, required int regionId}) async {
    final response = await _dio.post(Endpoints.workforceDepartments, data: {
      'name': name,
      'expression': expression,
      'region_id': regionId,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<List<WorkforceRegion>> getRegions() async {
    final response = await _dio.get(Endpoints.workforceRegions);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((r) => WorkforceRegion.fromJson(r as Map<String, dynamic>)).toList();
  }

  Future<void> createRegion({required String name, required String expression}) async {
    final response = await _dio.post(Endpoints.workforceRegions, data: {'name': name, 'expression': expression});
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }
}
