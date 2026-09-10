import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/envelope.dart';
import '../../../core/models/incident.dart';

class QrfApi {
  final _dio = ApiClient.instance.dio;

  Future<List<Incident>> getAssigned() async {
    final response = await _dio.get(Endpoints.qrfAssigned);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((i) => Incident.fromJson(i as Map<String, dynamic>)).toList();
  }

  Future<void> accept(int incidentId) => _post(Endpoints.qrfAccept(incidentId));
  Future<void> markEnRoute(int incidentId) => _post(Endpoints.qrfEnroute(incidentId));
  Future<void> markOnScene(int incidentId) => _post(Endpoints.qrfOnScene(incidentId));

  Future<void> close({
    required int incidentId,
    String resolutionType = 'Resolved',
    String notes = '',
    String actionTaken = '',
    String outcome = '',
  }) async {
    final response = await _dio.post(Endpoints.qrfClose(incidentId), data: {
      'resolution_type': resolutionType,
      'notes': notes,
      'action_taken': actionTaken,
      'outcome': outcome,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<void> _post(String path) async {
    final response = await _dio.post(path);
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }
}
