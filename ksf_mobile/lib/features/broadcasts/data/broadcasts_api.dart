import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/broadcast.dart';
import '../../../core/models/envelope.dart';

class BroadcastsApi {
  final _dio = ApiClient.instance.dio;

  Future<List<Broadcast>> getBroadcasts() async {
    final response = await _dio.get(Endpoints.broadcast);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((b) => Broadcast.fromJson(b as Map<String, dynamic>)).toList();
  }

  /// [unitId] 0 (or null) broadcasts to everyone unless [targets] narrows it down.
  Future<void> createBroadcast({
    required String title,
    required String type,
    required String message,
    int unitId = 0,
    List<BroadcastTarget> targets = const [],
  }) async {
    final response = await _dio.post(Endpoints.broadcast, data: {
      'title': title,
      'type': type,
      'message': message,
      'unit_id': unitId,
      if (targets.isNotEmpty) 'targets': targets.map((t) => t.toJson()).toList(),
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }
}
