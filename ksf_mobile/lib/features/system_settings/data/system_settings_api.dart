import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/envelope.dart';

class SystemSettingsApi {
  final _dio = ApiClient.instance.dio;

  Future<bool> getLockdownStatus() async {
    final response = await _dio.get(Endpoints.systemLockdown);
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success || envelope.data == null) throw Exception(envelope.errorMessage);
    return envelope.data!['lockdown'] as bool? ?? false;
  }

  Future<void> setLockdown(bool lockdown) async {
    final response = await _dio.post(Endpoints.systemLockdown, data: {'lockdown': lockdown});
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }
}
