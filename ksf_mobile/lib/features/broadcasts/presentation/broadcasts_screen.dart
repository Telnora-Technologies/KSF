import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../../core/widgets/logout_action.dart';
import '../../../core/widgets/notification_bell_action.dart';
import '../../../core/widgets/status_badge.dart';
import '../../units/presentation/units_providers.dart';
import 'broadcasts_providers.dart';
import 'compose_broadcast_screen.dart';

class BroadcastsScreen extends ConsumerWidget {
  const BroadcastsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final broadcastsAsync = ref.watch(broadcastsListProvider);
    ref.watch(unitsListProvider); // warm the cache for the composer

    return Scaffold(
      appBar: AppBar(title: const Text('Broadcasts'), actions: const [NotificationBellAction(), LogoutAction()]),
      floatingActionButton: FloatingActionButton.extended(
        icon: const Icon(Icons.campaign_outlined),
        label: const Text('Compose'),
        onPressed: () async {
          final sent = await Navigator.of(context).push<bool>(
            MaterialPageRoute(builder: (_) => const ComposeBroadcastScreen()),
          );
          if (sent == true) ref.invalidate(broadcastsListProvider);
        },
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(broadcastsListProvider.future),
        child: broadcastsAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(
            icon: Icons.error_outline,
            title: 'Could not load broadcasts',
            message: err.toString(),
            actionLabel: 'Retry',
            onAction: () => ref.invalidate(broadcastsListProvider),
            iconColor: AppColors.danger,
          ),
          data: (broadcasts) {
            if (broadcasts.isEmpty) {
              return const AppEmptyState(
                icon: Icons.campaign_outlined,
                title: 'No broadcasts yet',
                message: 'Compose an announcement to reach your organization.',
              );
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: broadcasts.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) {
                final b = broadcasts[index];
                return FadeSlideIn(
                  delay: AppMotion.staggerStep * index,
                  child: Card(
                    child: ListTile(
                      leading: Icon(
                        b.type == 'audio'
                            ? Icons.graphic_eq
                            : (b.type == 'emergency' ? Icons.warning_amber_rounded : Icons.campaign_outlined),
                        color: b.type == 'emergency' ? AppColors.danger : AppColors.accent,
                      ),
                      title: Text(b.title),
                      subtitle: Text(
                        '${b.message.length > 80 ? '${b.message.substring(0, 80)}…' : b.message}\n'
                        '${DateFormat('MMM d, h:mm a').format(b.createdAt)}',
                      ),
                      isThreeLine: true,
                      trailing: StatusBadge(
                        label: b.unitId == 0 ? 'ALL' : 'UNIT ${b.unitId}',
                        tone: b.type == 'emergency' ? BadgeTone.danger : BadgeTone.info,
                      ),
                    ),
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
