/// App configuration, driven by --dart-define so the same build can point at
/// different backends without a hardcoded URL (unlike the existing RN app).
///
/// Usage:
///   flutter run --dart-define=API_BASE_URL=http://10.0.2.2:8080/api/v1   (Android emulator)
///   flutter run --dart-define=API_BASE_URL=http://localhost:8080/api/v1  (iOS simulator)
class Env {
  // Defaults to localhost, which is correct for web, Windows/macOS desktop, and
  // iOS simulator. Android emulator needs its special loopback address instead —
  // ALWAYS pass --dart-define=API_BASE_URL=http://10.0.2.2:8080/api/v1 when
  // targeting it, since 10.0.2.2 resolves to nothing anywhere else.
  static const String apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://localhost:8080/api/v1',
  );

  static String get wsBaseUrl {
    if (apiBaseUrl.startsWith('https://')) {
      return apiBaseUrl.replaceFirst('https://', 'wss://');
    }
    return apiBaseUrl.replaceFirst('http://', 'ws://');
  }
}
