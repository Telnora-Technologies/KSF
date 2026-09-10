import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/app_notification.dart';
import '../data/notifications_api.dart';

final notificationsApiProvider = Provider<NotificationsApi>((ref) => NotificationsApi());

/// Foreground polling every 30s while any screen is watching this provider —
/// no firebase_messaging yet since the backend has no FCM/APNs sender behind
/// PushToken (table-only), so a reliable in-app inbox is the real mechanism.
final notificationsProvider = StreamProvider.autoDispose<List<AppNotification>>((ref) async* {
  final api = ref.watch(notificationsApiProvider);
  while (true) {
    try {
      yield await api.getAll();
    } catch (_) {
      // keep polling even if a single fetch fails (e.g. transient network blip)
    }
    await Future.delayed(const Duration(seconds: 30));
  }
});

final unreadNotificationCountProvider = Provider.autoDispose<int>((ref) {
  final notifications = ref.watch(notificationsProvider).valueOrNull ?? [];
  return notifications.where((n) => !n.isRead).length;
});
