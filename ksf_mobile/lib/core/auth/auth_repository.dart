import '../api/api_client.dart';
import '../api/endpoints.dart';
import '../models/envelope.dart';
import '../models/user.dart';
import 'token_storage.dart';

class LoginResult {
  final AppUser user;
  final String token;
  LoginResult({required this.user, required this.token});
}

/// Talks to the auth/user endpoints. Unwraps envelope.data.{user,token} exactly
/// as confirmed against the Go handler (pkg/users/api/users_handler.go Login).
class AuthRepository {
  final _dio = ApiClient.instance.dio;

  Future<LoginResult> login({required String userName, required String password}) async {
    final response = await _dio.post(Endpoints.authLogin, data: {
      'user_name': userName,
      'password': password,
    });
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success || envelope.data == null) {
      throw Exception(envelope.errorMessage);
    }
    final data = envelope.data!;
    final user = AppUser.fromJson(data['user'] as Map<String, dynamic>);
    final token = data['token'] as String;
    await TokenStorage.instance.saveToken(token);
    return LoginResult(user: user, token: token);
  }

  /// Fetches the canonical role-name list at runtime rather than hardcoding
  /// role strings client-side (resolves the monitoring_evaluation vs MONITORING
  /// naming question by not guessing at all).
  Future<List<String>> fetchRoleNames() async {
    final roles = await fetchRoles();
    return roles.map((r) => r.name).toList();
  }

  Future<List<RoleInfo>> fetchRoles() async {
    final response = await _dio.get(Endpoints.authRoles);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success || envelope.data == null) {
      throw Exception(envelope.errorMessage);
    }
    return envelope.data!.map((r) => RoleInfo.fromJson(r as Map<String, dynamic>)).toList();
  }

  Future<AppUser> fetchCurrentUser() async {
    final response = await _dio.get(Endpoints.user);
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success || envelope.data == null) {
      throw Exception(envelope.errorMessage);
    }
    return AppUser.fromJson(envelope.data!);
  }

  Future<void> changePassword({required String oldPassword, required String newPassword}) async {
    final response = await _dio.patch(Endpoints.userPassword, data: {
      'old_password': oldPassword,
      'new_password': newPassword,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<void> logout() async {
    try {
      await _dio.post(Endpoints.authLogout);
    } finally {
      await TokenStorage.instance.clearToken();
    }
  }
}
