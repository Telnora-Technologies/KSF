import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/app_notification.dart';
import '../../../core/models/envelope.dart';

class NotificationsApi {
  final _dio = ApiClient.instance.dio;

  Future<List<AppNotification>> getAll({bool unreadOnly = false}) async {
    final response = await _dio.get(
      Endpoints.notifications,
      queryParameters: unreadOnly ? {'unread': 'true'} : null,
    );
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((n) => AppNotification.fromJson(n as Map<String, dynamic>)).toList();
  }

  Future<void> markRead(int id) async {
    final response = await _dio.patch(Endpoints.notificationRead(id));
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<void> markAllRead() async {
    final response = await _dio.patch(Endpoints.notificationsReadAll);
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  /// Registers this device for push — currently unused since the backend has
  /// no FCM/APNs sender behind PushToken yet (table-only). Wired here so the
  /// registration call is ready the moment a real sender exists.
  Future<void> registerPushToken({required String token, required String platform}) async {
    final response = await _dio.post(Endpoints.notificationsPushToken, data: {
      'token': token,
      'platform': platform,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }
}
