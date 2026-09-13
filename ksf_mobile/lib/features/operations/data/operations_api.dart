import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/envelope.dart';
import '../../../core/models/incident.dart';
import '../../../core/models/operation.dart';

class OperationsApi {
  final _dio = ApiClient.instance.dio;

  /// GET /operations is admin-only server-side; Gideon must use the
  /// Gideon-scoped GET /gideon/operations instead (confirmed via router —
  /// they're gated by different AuthMiddleware variants). Without this branch,
  /// a Gideon user hits a 403 on the plain endpoint.
  Future<List<Operation>> getOperations({String? role}) async {
    final path = role == 'gideon' ? Endpoints.gideonOperations : Endpoints.operations;
    final response = await _dio.get(path);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((o) => Operation.fromJson(o as Map<String, dynamic>)).toList();
  }

  Future<List<Operation>> searchOperations({
    String? name,
    String? venue,
    String? status,
    String? from,
    String? to,
  }) async {
    final response = await _dio.get(Endpoints.operationsSearch, queryParameters: {
      if (name != null && name.isNotEmpty) 'name': name,
      if (venue != null && venue.isNotEmpty) 'venue': venue,
      if (status != null && status.isNotEmpty) 'status': status,
      if (from != null && from.isNotEmpty) 'from': from,
      if (to != null && to.isNotEmpty) 'to': to,
    });
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((o) => Operation.fromJson(o as Map<String, dynamic>)).toList();
  }

  Future<List<Incident>> getOperationIncidents(int operationId) async {
    final response = await _dio.get(Endpoints.operationIncidents(operationId));
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((i) => Incident.fromJson(i as Map<String, dynamic>)).toList();
  }

  Future<Operation> createOperation(Operation operation) async {
    final response = await _dio.post(Endpoints.operations, data: operation.toJson());
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success || envelope.data == null) throw Exception(envelope.errorMessage);
    return Operation.fromJson(envelope.data!);
  }

  Future<void> archiveOperation(int operationId) async {
    final response = await _dio.patch(Endpoints.operationArchive(operationId));
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }
}
