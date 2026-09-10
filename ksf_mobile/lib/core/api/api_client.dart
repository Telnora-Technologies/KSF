import 'package:dio/dio.dart';

import '../config/env.dart';
import 'auth_interceptor.dart';

/// Single shared Dio instance for the whole app. Every module's *_api.dart
/// service class takes this in its constructor rather than creating its own.
class ApiClient {
  ApiClient._internal();
  static final ApiClient instance = ApiClient._internal();

  late final Dio dio = _buildDio();

  Dio _buildDio() {
    final dio = Dio(
      BaseOptions(
        baseUrl: Env.apiBaseUrl,
        connectTimeout: const Duration(seconds: 20),
        receiveTimeout: const Duration(seconds: 20),
        headers: {'Content-Type': 'application/json'},
        // The backend uses success:false with 200/400 status codes for many
        // "expected" errors — don't let Dio throw before we've read the envelope.
        validateStatus: (status) => status != null && status < 500,
      ),
    );
    dio.interceptors.add(AuthInterceptor());
    return dio;
  }
}
