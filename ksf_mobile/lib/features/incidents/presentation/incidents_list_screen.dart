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
import 'create_incident_screen.dart';
import 'incidents_providers.dart';

/// Generic incident/report list — every unit role files reports through this
/// one shared module (distinct per-unit report types are out of gap-closure
/// scope), but each report correctly stamps who submitted it server-side.
class IncidentsListScreen extends ConsumerWidget {
  const IncidentsListScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final incidentsAsync = ref.watch(myIncidentsProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Reports'), actions: const [NotificationBellAction(), LogoutAction()]),
      floatingActionButton: FloatingActionButton.extended(
        icon: const Icon(Icons.add_box_outlined),
        label: const Text('New report'),
        onPressed: () async {
          final created = await Navigator.of(context).push<bool>(
            MaterialPageRoute(builder: (_) => const CreateIncidentScreen()),
          );
          if (created == true) ref.invalidate(myIncidentsProvider);
        },
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(myIncidentsProvider.future),
        child: incidentsAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(
            icon: Icons.error_outline,
            title: 'Could not load reports',
            message: err.toString(),
            actionLabel: 'Retry',
            onAction: () => ref.invalidate(myIncidentsProvider),
            iconColor: AppColors.danger,
          ),
          data: (incidents) {
            if (incidents.isEmpty) {
              return const AppEmptyState(
                icon: Icons.description_outlined,
                title: 'No reports filed yet',
                message: 'Tap "New report" to file your first incident report.',
              );
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: incidents.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) {
                final incident = incidents[index];
                return FadeSlideIn(
                  delay: AppMotion.staggerStep * index,
                  child: Card(
                    child: ListTile(
                      leading: Icon(
                        Icons.warning_amber_rounded,
                        color: _severityColor(incident.severity),
                      ),
                      title: Text(incident.type),
                      subtitle: Text(
                        '${incident.description}\n${DateFormat('MMM d, h:mm a').format(incident.createdAt)}',
                      ),
                      isThreeLine: true,
                      trailing: StatusBadge(label: incident.status, tone: _statusTone(incident.status)),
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

  Color _severityColor(String severity) {
    switch (severity) {
      case 'critical':
        return AppColors.danger;
      case 'moderate':
        return AppColors.warning;
      default:
        return AppColors.neutral;
    }
  }

  BadgeTone _statusTone(String status) {
    switch (status) {
      case 'Open':
        return BadgeTone.warning;
      case 'In Progress':
        return BadgeTone.info;
      case 'Resolved':
      case 'Closed':
        return BadgeTone.success;
      default:
        return BadgeTone.neutral;
    }
  }
}
