import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/auth_state.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../../core/widgets/status_badge.dart';
import 'transport_providers.dart';

class TransportAlertsTab extends ConsumerWidget {
  const TransportAlertsTab({super.key});

  bool _isLead(WidgetRef ref) {
    final role = ref.read(authStateProvider).selectedRole;
    return role == 'transport_lead' || role == 'admin' || role == 'gideon';
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final programId = ref.watch(selectedProgramIdProvider);
    final alertsAsync = ref.watch(alertsForSelectedProgramProvider);
    final isLead = _isLead(ref);

    if (programId == null) {
      return const AppEmptyState(
        icon: Icons.notification_important_outlined,
        title: 'Select a program on the Dashboard tab first',
      );
    }

    return RefreshIndicator(
      onRefresh: () => ref.refresh(alertsForSelectedProgramProvider.future),
      child: alertsAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, st) => AppEmptyState(
          icon: Icons.error_outline,
          title: 'Could not load alerts',
          message: err.toString(),
          iconColor: AppColors.danger,
        ),
        data: (alerts) {
          if (alerts.isEmpty) {
            return const AppEmptyState(icon: Icons.check_circle_outline, title: 'No alerts for this program');
          }
          return ListView.separated(
            padding: const EdgeInsets.all(AppSpacing.lg),
            itemCount: alerts.length,
            separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
            itemBuilder: (context, index) {
              final alert = alerts[index];
              return FadeSlideIn(
                delay: AppMotion.staggerStep * index,
                child: Card(
                  child: ListTile(
                    leading: Icon(Icons.warning_amber_rounded, color: _severityColor(alert.severity)),
                    title: Text(alert.title),
                    subtitle: Text(alert.description),
                    trailing: alert.isResolved
                        ? const StatusBadge(label: 'Resolved', tone: BadgeTone.success)
                        : isLead
                            ? TextButton(
                                onPressed: () async {
                                  await ref.read(transportApiProvider).resolveAlert(id: alert.id);
                                  ref.invalidate(alertsForSelectedProgramProvider);
                                },
                                child: const Text('Resolve'),
                              )
                            : const StatusBadge(label: 'Open', tone: BadgeTone.warning),
                  ),
                ),
              );
            },
          );
        },
      ),
    );
  }

  Color _severityColor(String severity) {
    switch (severity) {
      case 'critical':
      case 'high':
        return AppColors.danger;
      case 'medium':
        return AppColors.warning;
      default:
        return AppColors.neutral;
    }
  }
}
