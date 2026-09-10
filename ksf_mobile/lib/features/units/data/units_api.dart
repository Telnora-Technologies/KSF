import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/envelope.dart';
import '../../../core/models/unit.dart';
import '../../../core/models/user.dart';

class UnitsApi {
  final _dio = ApiClient.instance.dio;

  /// Backend returns {"total": int, "users": [...]}, not a bare array.
  Future<List<AppUser>> getUnitMembers(int unitId) async {
    final response = await _dio.get(Endpoints.unitMembers(unitId));
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success || envelope.data == null) throw Exception(envelope.errorMessage);
    final users = envelope.data!['users'] as List<dynamic>? ?? [];
    return users.map((u) => AppUser.fromJson(u as Map<String, dynamic>)).toList();
  }

  Future<List<Unit>> getUnits() async {
    final response = await _dio.get(Endpoints.units);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((u) => Unit.fromJson(u as Map<String, dynamic>)).toList();
  }

  Future<void> createUnit({required String name, required String description}) async {
    final response = await _dio.post(Endpoints.units, data: {
      'name': name,
      'description': description,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<void> assignUnitHead({required int unitId, required int userId}) async {
    final response = await _dio.post(Endpoints.assignUnitHead, data: {
      'unit_id': unitId,
      'user_id': userId,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<void> removeUnitHead(int unitId) async {
    final response = await _dio.delete(Endpoints.removeUnitHead(unitId));
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }
}
