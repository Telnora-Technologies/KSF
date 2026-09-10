import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/envelope.dart';
import '../../../core/models/incident.dart';

class IncidentsApi {
  final _dio = ApiClient.instance.dio;

  Future<List<Incident>> getMyIncidents() async {
    final response = await _dio.get(Endpoints.incident);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((i) => Incident.fromJson(i as Map<String, dynamic>)).toList();
  }

  Future<Incident> createIncident({
    required String type,
    required String description,
    required String severity,
    required IncidentLocation location,
  }) async {
    final response = await _dio.post(Endpoints.incident, data: {
      'type': type,
      'description': description,
      'severity': severity,
      'incident_location': location.toJson(),
    });
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success || envelope.data == null) throw Exception(envelope.errorMessage);
    return Incident.fromJson(envelope.data!);
  }

  Future<void> updateStatus({required int incidentId, required String status}) async {
    final response = await _dio.put(Endpoints.incidentStatus(incidentId), data: {'status': status});
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }
}
