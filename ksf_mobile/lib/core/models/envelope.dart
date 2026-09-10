/// Matches the backend's standard response envelope exactly
/// (utils/http/response.go generalResponse):
///   { "success": bool, "data": any, "message": string, "token": string,
///     "error": any, "metadata": any }
///
/// Note: several backend error paths return HTTP 200/400 with `success:false`
/// rather than a distinct error shape — always check `success`, not just the
/// HTTP status code.
class Envelope<T> {
  final bool success;
  final T? data;
  final String? message;
  final String? token;
  final dynamic error;
  final dynamic metadata;

  Envelope({
    required this.success,
    this.data,
    this.message,
    this.token,
    this.error,
    this.metadata,
  });

  factory Envelope.fromJson(
    Map<String, dynamic> json,
    T Function(dynamic json)? fromJsonT,
  ) {
    final rawData = json['data'];
    return Envelope<T>(
      success: json['success'] as bool? ?? false,
      data: rawData == null ? null : (fromJsonT != null ? fromJsonT(rawData) : rawData as T),
      message: json['message'] as String?,
      token: json['token'] as String?,
      error: json['error'],
      metadata: json['metadata'],
    );
  }

  /// The message to surface to the user when [success] is false.
  String get errorMessage => message ?? error?.toString() ?? 'An unknown error occurred';
}
