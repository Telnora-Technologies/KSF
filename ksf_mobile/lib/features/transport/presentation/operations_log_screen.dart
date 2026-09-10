import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/fade_slide_in.dart';
import 'transport_providers.dart';

/// Audit trail of transport unit actions — Transport Lead/Admin only
/// (enforced server-side).
class OperationsLogScreen extends ConsumerWidget {
  const OperationsLogScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final logAsync = ref.watch(operationsLogProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Operations Log')),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(operationsLogProvider.future),
        child: logAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(
            icon: Icons.error_outline,
            title: 'Could not load log',
            message: err.toString(),
            iconColor: AppColors.danger,
          ),
          data: (entries) {
            if (entries.isEmpty) {
              return const AppEmptyState(icon: Icons.history_outlined, title: 'No activity logged yet');
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: entries.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) {
                final entry = entries[index];
                return FadeSlideIn(
                  delay: AppMotion.staggerStep * index,
                  child: Card(
                    child: ListTile(
                      leading: const Icon(Icons.history_outlined),
                      title: Text('${entry.action} · ${entry.entityType}'),
                      subtitle: Text(
                        '${entry.entityName.isNotEmpty ? '${entry.entityName} · ' : ''}'
                        '${entry.userName ?? 'Unknown'} · ${DateFormat('MMM d, h:mm a').format(entry.createdAt)}',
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
