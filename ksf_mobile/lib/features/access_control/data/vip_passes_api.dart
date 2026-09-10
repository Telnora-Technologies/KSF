import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/envelope.dart';
import '../../../core/models/vip_pass.dart';

class VipPassesApi {
  final _dio = ApiClient.instance.dio;

  Future<List<VipPass>> getAll() async {
    final response = await _dio.get(Endpoints.vipPasses);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((p) => VipPass.fromJson(p as Map<String, dynamic>)).toList();
  }

  Future<VipPass> create({
    required String firstName,
    required String lastName,
    required String contactNumber,
    String email = '',
    String photo = '',
  }) async {
    final response = await _dio.post(Endpoints.vipPasses, data: {
      'first_name': firstName,
      'last_name': lastName,
      'contact_number': contactNumber,
      'email': email,
      'photo': photo,
    });
    return _parseOne(response.data);
  }

  Future<void> revoke(int id) => _post(Endpoints.vipPassRevoke(id));
  Future<void> activate(int id) => _post(Endpoints.vipPassActivate(id));
  Future<void> reportLost(int id) => _post(Endpoints.vipPassReportLost(id));

  Future<void> _post(String path) async {
    final response = await _dio.post(path);
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  VipPass _parseOne(dynamic raw) {
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      raw as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success || envelope.data == null) throw Exception(envelope.errorMessage);
    return VipPass.fromJson(envelope.data!);
  }
}
