import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/models/app_notification.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../broadcasts/presentation/broadcasts_screen.dart';
import '../../chat/presentation/conversations_list_screen.dart';
import '../../incidents/presentation/incidents_list_screen.dart';
import '../../operations/presentation/operations_screen.dart';
import '../../shifts/presentation/my_shifts_screen.dart';
import 'notifications_providers.dart';

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final notificationsAsync = ref.watch(notificationsProvider);
    final unreadCount = ref.watch(unreadNotificationCountProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Notifications'),
        actions: [
          if (unreadCount > 0)
            TextButton(
              onPressed: () async {
                await ref.read(notificationsApiProvider).markAllRead();
                ref.invalidate(notificationsProvider);
              },
              child: const Text('Mark all read'),
            ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async => ref.invalidate(notificationsProvider),
        child: notificationsAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(
            icon: Icons.error_outline,
            title: 'Could not load notifications',
            message: err.toString(),
            actionLabel: 'Retry',
            onAction: () => ref.invalidate(notificationsProvider),
            iconColor: AppColors.danger,
          ),
          data: (notifications) {
            if (notifications.isEmpty) {
              return const AppEmptyState(
                icon: Icons.notifications_none_outlined,
                title: "You're all caught up",
                message: 'New reports, assignments, broadcasts, and messages will show up here.',
              );
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: notifications.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) {
                final notification = notifications[index];
                return FadeSlideIn(
                  delay: AppMotion.staggerStep * index,
                  child: _NotificationTile(
                    notification: notification,
                    onTap: () async {
                      if (!notification.isRead) {
                        await ref.read(notificationsApiProvider).markRead(notification.id);
                        ref.invalidate(notificationsProvider);
                      }
                      if (context.mounted) _navigateToTarget(context, notification);
                    },
                  ),
                );
              },
            );
          },
        ),
      ),
    );
  }
}

/// Deep-links a tapped notification to the screen that actually shows its
/// target — keyed off reference_type, which is more precise than
/// notification.type alone (e.g. new_assignment covers both "shift" and
/// "incident" reference types at different backend hook points).
void _navigateToTarget(BuildContext context, AppNotification notification) {
  final Widget? destination = switch (notification.referenceType) {
    'shift' => const MyShiftsScreen(),
    'incident' => const IncidentsListScreen(),
    'operation' => const OperationsScreen(),
    'broadcast' => const BroadcastsScreen(),
    'chat_message' => const ConversationsListScreen(),
    _ => null,
  };
  if (destination != null) {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => destination));
  }
}

class _NotificationTile extends StatelessWidget {
  const _NotificationTile({required this.notification, required this.onTap});

  final AppNotification notification;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      color: notification.isRead ? null : AppColors.accentSoft,
      child: ListTile(
        onTap: onTap,
        leading: Icon(_iconFor(notification.type), color: _colorFor(notification.type)),
        title: Text(
          notification.title,
          style: theme.textTheme.titleSmall?.copyWith(
            fontWeight: notification.isRead ? FontWeight.normal : FontWeight.w700,
          ),
        ),
        subtitle: Text(
          '${notification.body}\n${DateFormat('MMM d, h:mm a').format(notification.createdAt)}',
        ),
        isThreeLine: true,
        trailing: notification.isRead
            ? null
            : Container(
                width: 10,
                height: 10,
                decoration: const BoxDecoration(color: AppColors.accent, shape: BoxShape.circle),
              ),
      ),
    );
  }

  IconData _iconFor(NotificationType type) {
    switch (type) {
      case NotificationType.newReport:
        return Icons.description_outlined;
      case NotificationType.newAssignment:
        return Icons.assignment_outlined;
      case NotificationType.shiftReminder:
        return Icons.schedule_outlined;
      case NotificationType.broadcast:
        return Icons.campaign_outlined;
      case NotificationType.operationalUpdate:
        return Icons.flag_outlined;
      case NotificationType.message:
        return Icons.chat_bubble_outline;
      case NotificationType.unknown:
        return Icons.notifications_none_outlined;
    }
  }

  Color _colorFor(NotificationType type) {
    switch (type) {
      case NotificationType.broadcast:
        return AppColors.warning;
      case NotificationType.shiftReminder:
        return AppColors.warning;
      default:
        return AppColors.accent;
    }
  }
}
