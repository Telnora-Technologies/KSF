import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/incident.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../../core/widgets/logout_action.dart';
import '../../../core/widgets/notification_bell_action.dart';
import '../../../core/widgets/status_badge.dart';
import '../data/qrf_api.dart';
import 'qrf_providers.dart';

/// QRF's dedicated incident-response workflow: accept -> en route -> on scene -> close,
/// each step recorded server-side with a timestamp.
class QrfScreen extends ConsumerStatefulWidget {
  const QrfScreen({super.key});

  @override
  ConsumerState<QrfScreen> createState() => _QrfScreenState();
}

class _QrfScreenState extends ConsumerState<QrfScreen> {
  final Set<int> _submittingIds = {};

  Future<void> _run(int incidentId, Future<void> Function() action) async {
    setState(() => _submittingIds.add(incidentId));
    try {
      await action();
      ref.invalidate(qrfAssignedProvider);
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))));
      }
    } finally {
      if (mounted) setState(() => _submittingIds.remove(incidentId));
    }
  }

  @override
  Widget build(BuildContext context) {
    final assignedAsync = ref.watch(qrfAssignedProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('QRF Response'), actions: const [NotificationBellAction(), LogoutAction()]),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(qrfAssignedProvider.future),
        child: assignedAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(
            icon: Icons.error_outline,
            title: 'Could not load assigned incidents',
            message: err.toString(),
            actionLabel: 'Retry',
            onAction: () => ref.invalidate(qrfAssignedProvider),
            iconColor: AppColors.danger,
          ),
          data: (incidents) {
            if (incidents.isEmpty) {
              return const AppEmptyState(
                icon: Icons.local_police_outlined,
                title: 'No incidents assigned',
                message: 'You have no active QRF assignments right now.',
              );
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: incidents.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) => FadeSlideIn(
                delay: AppMotion.staggerStep * index,
                child: _QrfIncidentCard(
                  incident: incidents[index],
                  isSubmitting: _submittingIds.contains(incidents[index].id),
                  onRun: (action) => _run(incidents[index].id, action),
                ),
              ),
            );
          },
        ),
      ),
    );
  }
}

class _QrfIncidentCard extends ConsumerWidget {
  const _QrfIncidentCard({required this.incident, required this.isSubmitting, required this.onRun});

  final Incident incident;
  final bool isSubmitting;
  final void Function(Future<void> Function()) onRun;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final api = ref.read(qrfApiProvider);

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.md),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(child: Text(incident.type, style: theme.textTheme.titleMedium)),
                StatusBadge(label: incident.qrfStatus, tone: _toneFor(incident.qrfStatus)),
              ],
            ),
            const SizedBox(height: 4),
            Text(incident.description, style: theme.textTheme.bodyMedium),
            if (incident.incidentLocation != null) ...[
              const SizedBox(height: 4),
              Row(
                children: [
                  Icon(Icons.place_outlined, size: 14, color: theme.hintColor),
                  const SizedBox(width: 4),
                  Expanded(
                    child: Text(
                      incident.incidentLocation!.address,
                      style: theme.textTheme.bodySmall?.copyWith(color: theme.hintColor),
                    ),
                  ),
                ],
              ),
            ],
            const SizedBox(height: AppSpacing.md),
            _buildAction(context, api),
          ],
        ),
      ),
    );
  }

  Widget _buildAction(BuildContext context, QrfApi api) {
    final Widget button;
    switch (incident.qrfStatus) {
      case 'Pending':
        button = FilledButton.icon(
          onPressed: isSubmitting ? null : () => onRun(() => api.accept(incident.id)),
          icon: const Icon(Icons.check),
          label: const Text('Accept'),
        );
        break;
      case 'Accepted':
        button = FilledButton.icon(
          onPressed: isSubmitting ? null : () => onRun(() => api.markEnRoute(incident.id)),
          icon: const Icon(Icons.directions_car_outlined),
          label: const Text('Mark En Route'),
        );
        break;
      case 'EnRoute':
        button = FilledButton.icon(
          onPressed: isSubmitting ? null : () => onRun(() => api.markOnScene(incident.id)),
          icon: const Icon(Icons.location_on_outlined),
          label: const Text('Mark On Scene'),
        );
        break;
      case 'OnScene':
        button = FilledButton.icon(
          style: FilledButton.styleFrom(backgroundColor: AppColors.success),
          onPressed: isSubmitting ? null : () => onRun(() => api.close(incidentId: incident.id)),
          icon: const Icon(Icons.task_alt),
          label: const Text('Close Incident'),
        );
        break;
      default:
        return const SizedBox.shrink();
    }
    return SizedBox(
      width: double.infinity,
      child: isSubmitting
          ? const Center(child: Padding(padding: EdgeInsets.all(8), child: CircularProgressIndicator(strokeWidth: 2)))
          : button,
    );
  }

  BadgeTone _toneFor(String status) {
    switch (status) {
      case 'Pending':
        return BadgeTone.warning;
      case 'Accepted':
      case 'EnRoute':
        return BadgeTone.info;
      case 'OnScene':
        return BadgeTone.success;
      case 'Completed':
        return BadgeTone.neutral;
      default:
        return BadgeTone.neutral;
    }
  }
}
