import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/envelope.dart';
import '../../../core/models/lost_found_item.dart';

class LostAndFoundApi {
  final _dio = ApiClient.instance.dio;

  Future<List<LostFoundItem>> getAll() async {
    final response = await _dio.get(Endpoints.lostAndFound);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((i) => LostFoundItem.fromJson(i as Map<String, dynamic>)).toList();
  }

  Future<void> create({
    required String type,
    required String description,
    required String photo,
    String addressName = '',
  }) async {
    final response = await _dio.post(Endpoints.lostAndFound, data: {
      'type': type,
      'description': description,
      'photo': photo,
      'address': {'name': addressName, 'longitude': 0, 'latitude': 0},
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<void> claim({required int id, required String name, required String phone}) async {
    final response = await _dio.post(Endpoints.lostAndFoundClaim(id), data: {'name': name, 'phone': phone});
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }
}
