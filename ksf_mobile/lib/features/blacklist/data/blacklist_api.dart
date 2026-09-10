import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/blacklist_entry.dart';
import '../../../core/models/envelope.dart';

class BlacklistApi {
  final _dio = ApiClient.instance.dio;

  Future<List<BlacklistEntry>> getAll() async {
    final response = await _dio.get(Endpoints.blacklist);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((e) => BlacklistEntry.fromJson(e as Map<String, dynamic>)).toList();
  }

  Future<void> create({
    required String name,
    required String reason,
    required String blacklistType,
    String identification = '',
    String contact = '',
    String threatLevel = 'Low',
    String notes = '',
  }) async {
    final response = await _dio.post(Endpoints.blacklist, data: {
      'name': name,
      'reason': reason,
      'blacklist_type': blacklistType,
      'identification': identification,
      'contact': contact,
      'threat_level': threatLevel,
      'notes': notes,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<void> remove(int id) async {
    final response = await _dio.delete(Endpoints.blacklistEntry(id));
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }
}
