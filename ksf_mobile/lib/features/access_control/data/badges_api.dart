import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/badge.dart';
import '../../../core/models/envelope.dart';

class BadgesApi {
  final _dio = ApiClient.instance.dio;

  Future<List<EntryBadge>> getAll() async {
    final response = await _dio.get(Endpoints.badges);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((b) => EntryBadge.fromJson(b as Map<String, dynamic>)).toList();
  }

  Future<EntryBadge> create({
    required String firstName,
    required String lastName,
    required String contactNumber,
    required String accessType,
    String email = '',
    String photo = '',
  }) async {
    final response = await _dio.post(Endpoints.badges, data: {
      'first_name': firstName,
      'last_name': lastName,
      'contact_number': contactNumber,
      'access_type': accessType,
      'email': email,
      'photo': photo,
    });
    return _parseOne(response.data);
  }

  Future<void> revoke(int id) => _post(Endpoints.badgeRevoke(id));
  Future<void> activate(int id) => _post(Endpoints.badgeActivate(id));
  Future<void> reportLost(int id) => _post(Endpoints.badgeReportLost(id));

  Future<void> _post(String path) async {
    final response = await _dio.post(path);
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  EntryBadge _parseOne(dynamic raw) {
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      raw as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success || envelope.data == null) throw Exception(envelope.errorMessage);
    return EntryBadge.fromJson(envelope.data!);
  }
}
