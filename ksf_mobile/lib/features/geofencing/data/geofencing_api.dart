import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/envelope.dart';
import '../../../core/models/geofence.dart';

class GeofencingApi {
  final _dio = ApiClient.instance.dio;

  Future<List<GeofenceZone>> getZones() async {
    final response = await _dio.get(Endpoints.geofenceZones);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((z) => GeofenceZone.fromJson(z as Map<String, dynamic>)).toList();
  }

  Future<void> createCircleZone({
    required String name,
    required String description,
    required double centerLatitude,
    required double centerLongitude,
    required double radius,
    bool isRestricted = false,
    bool alertOnEntry = true,
    bool alertOnExit = false,
  }) async {
    final response = await _dio.post(Endpoints.geofenceZones, data: {
      'name': name,
      'description': description,
      'type': 'circle',
      'center_latitude': centerLatitude,
      'center_longitude': centerLongitude,
      'radius': radius,
      'is_restricted': isRestricted,
      'alert_on_entry': alertOnEntry,
      'alert_on_exit': alertOnExit,
      'color': '#3D5AFE',
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<void> deleteZone(int id) async {
    final response = await _dio.delete(Endpoints.geofenceZone(id));
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<List<GeofenceAlert>> getUnacknowledgedAlerts() async {
    final response = await _dio.get(Endpoints.geofenceUnacknowledgedAlerts);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((a) => GeofenceAlert.fromJson(a as Map<String, dynamic>)).toList();
  }

  Future<void> acknowledgeAlert(int id) async {
    final response = await _dio.put(Endpoints.geofenceAcknowledgeAlert(id));
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }
}
