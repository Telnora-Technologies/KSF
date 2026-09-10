import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/envelope.dart';
import '../../../core/models/user.dart';

class UsersAdminApi {
  final _dio = ApiClient.instance.dio;

  Future<List<AppUser>> getAllUsers() async {
    final response = await _dio.get(Endpoints.adminUsers);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((u) => AppUser.fromJson(u as Map<String, dynamic>)).toList();
  }

  /// Admin-created users don't require a photo — the user uploads their own
  /// after first login (backend enforces this split via ValidateAdminCreateUser).
  Future<AppUser> createUser({
    required String firstname,
    required String lastname,
    String othername = '',
    required String userName,
    required String password,
    required String contact,
    String? email,
    String? rank,
    required List<int> roleIds,
  }) async {
    final response = await _dio.post(Endpoints.adminRegister, data: {
      'firstname': firstname,
      'lastname': lastname,
      'othername': othername,
      'user_name': userName,
      'password': password,
      'contact': contact,
      'photo': '',
      if (email != null && email.isNotEmpty) 'email': email,
      if (rank != null && rank.isNotEmpty) 'rank': rank,
      'roles': roleIds,
    });
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success || envelope.data == null) throw Exception(envelope.errorMessage);
    return AppUser.fromJson(envelope.data!);
  }

  Future<void> updateUserRoles({required int userId, required List<int> roleIds}) async {
    final response = await _dio.patch(Endpoints.adminUserRoles(userId), data: {'roles': roleIds});
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<void> deleteUser(int userId) async {
    final response = await _dio.delete(Endpoints.adminUpdateUser(userId));
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }
}
