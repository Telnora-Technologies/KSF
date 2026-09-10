import 'package:dio/dio.dart';

import '../auth/token_storage.dart';

/// Attaches the JWT to every outgoing request and clears it on 401 —
/// the backend has no refresh-token endpoint, so the app re-logs-in on 401
/// rather than attempting a token refresh.
class AuthInterceptor extends Interceptor {
  /// Set by the auth provider at app startup so the interceptor can trigger a
  /// redirect to the login screen without directly depending on go_router/Riverpod.
  static void Function()? onUnauthorized;

  @override
  void onRequest(RequestOptions options, RequestInterceptorHandler handler) async {
    final token = await TokenStorage.instance.readToken();
    if (token != null && token.isNotEmpty) {
      options.headers['Authorization'] = 'Bearer $token';
    }
    handler.next(options);
  }

  @override
  void onResponse(Response response, ResponseInterceptorHandler handler) {
    handler.next(response);
  }

  @override
  void onError(DioException err, ErrorInterceptorHandler handler) async {
    if (err.response?.statusCode == 401) {
      await TokenStorage.instance.clearToken();
      onUnauthorized?.call();
    }
    handler.next(err);
  }
}
