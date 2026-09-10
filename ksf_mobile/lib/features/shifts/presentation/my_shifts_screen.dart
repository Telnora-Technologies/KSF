import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/models/shift.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../../core/widgets/logout_action.dart';
import '../../../core/widgets/notification_bell_action.dart';
import '../../../core/widgets/status_badge.dart';
import 'my_shifts_providers.dart';
import 'shifts_admin_providers.dart';

class MyShiftsScreen extends ConsumerStatefulWidget {
  const MyShiftsScreen({super.key});

  @override
  ConsumerState<MyShiftsScreen> createState() => _MyShiftsScreenState();
}

class _MyShiftsScreenState extends ConsumerState<MyShiftsScreen> {
  final Set<int> _submittingIds = {};

  Future<void> _confirmAndRun({
    required BuildContext context,
    required String title,
    required String message,
    required Future<void> Function() action,
    required int shiftId,
  }) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(title),
        content: Text(message),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialogContext).pop(false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.of(dialogContext).pop(true), child: const Text('Confirm')),
        ],
      ),
    );
    if (confirmed != true) return;

    setState(() => _submittingIds.add(shiftId));
    try {
      await action();
      ref.invalidate(myShiftsProvider);
      ref.invalidate(onDutyPersonnelProvider);
      ref.invalidate(allShiftsProvider);
    } catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))),
        );
      }
    } finally {
      if (mounted) setState(() => _submittingIds.remove(shiftId));
    }
  }

  @override
  Widget build(BuildContext context) {
    final shiftsAsync = ref.watch(myShiftsProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('My Shifts'), actions: const [NotificationBellAction(), LogoutAction()]),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(myShiftsProvider.future),
        child: shiftsAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(
            icon: Icons.error_outline,
            title: 'Could not load your shifts',
            message: err.toString(),
            actionLabel: 'Retry',
            onAction: () => ref.invalidate(myShiftsProvider),
            iconColor: AppColors.danger,
          ),
          data: (shifts) {
            if (shifts.isEmpty) {
              return const AppEmptyState(
                icon: Icons.schedule_outlined,
                title: 'No shifts assigned',
                message: 'Your upcoming duty shifts will show up here once assigned.',
              );
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: shifts.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) => FadeSlideIn(
                delay: AppMotion.staggerStep * index,
                child: _MyShiftCard(
                  shift: shifts[index],
                  isSubmitting: _submittingIds.contains(shifts[index].id),
                  onStart: () => _confirmAndRun(
                    context: context,
                    title: 'Start shift?',
                    message: 'This records your check-in time now and marks you On Duty.',
                    shiftId: shifts[index].id,
                    action: () => ref.read(shiftsApiProvider).startShift(shifts[index].id),
                  ),
                  onEnd: () => _confirmAndRun(
                    context: context,
                    title: 'End shift?',
                    message: 'This records your check-out time now and marks you Off Duty.',
                    shiftId: shifts[index].id,
                    action: () => ref.read(shiftsApiProvider).endShift(shifts[index].id),
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
  }
}

class _MyShiftCard extends StatelessWidget {
  const _MyShiftCard({
    required this.shift,
    required this.isSubmitting,
    required this.onStart,
    required this.onEnd,
  });

  final Shift shift;
  final bool isSubmitting;
  final VoidCallback onStart;
  final VoidCallback onEnd;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final timeRange =
        '${DateFormat('EEE, MMM d').format(shift.startTime)} · ${DateFormat('h:mm a').format(shift.startTime)}'
        ' – ${DateFormat('h:mm a').format(shift.endTime)}';

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.md),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    shift.name?.isNotEmpty == true ? shift.name! : 'Shift',
                    style: theme.textTheme.titleMedium,
                  ),
                ),
                StatusBadge(label: shift.status, tone: _toneFor(shift.status)),
              ],
            ),
            const SizedBox(height: AppSpacing.xs),
            Text(timeRange, style: theme.textTheme.bodyMedium?.copyWith(color: theme.hintColor)),
            if (shift.dutyLocation != null && shift.dutyLocation!.isNotEmpty) ...[
              const SizedBox(height: 2),
              Row(
                children: [
                  Icon(Icons.place_outlined, size: 14, color: theme.hintColor),
                  const SizedBox(width: 4),
                  Text(shift.dutyLocation!, style: theme.textTheme.bodySmall?.copyWith(color: theme.hintColor)),
                ],
              ),
            ],
            if (shift.status == 'Completed') ...[
              const SizedBox(height: AppSpacing.sm),
              Wrap(
                spacing: AppSpacing.sm,
                children: [
                  Text('${shift.hoursWorked.toStringAsFixed(1)}h worked', style: theme.textTheme.bodySmall),
                  if (shift.isLateCheckIn)
                    const Text('Late check-in', style: TextStyle(color: AppColors.warning, fontSize: 12)),
                  if (shift.isEarlyCheckOut)
                    const Text('Left early', style: TextStyle(color: AppColors.warning, fontSize: 12)),
                ],
              ),
            ],
            if (shift.status == 'Upcoming' || shift.status == 'Active') ...[
              const SizedBox(height: AppSpacing.md),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: isSubmitting ? null : (shift.status == 'Upcoming' ? onStart : onEnd),
                  icon: isSubmitting
                      ? const SizedBox(
                          width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                      : Icon(shift.status == 'Upcoming' ? Icons.play_arrow : Icons.stop),
                  label: Text(shift.status == 'Upcoming' ? 'Start Shift' : 'End Shift'),
                  style: shift.status == 'Active'
                      ? FilledButton.styleFrom(backgroundColor: AppColors.danger)
                      : null,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  BadgeTone _toneFor(String status) {
    switch (status) {
      case 'Active':
        return BadgeTone.success;
      case 'Completed':
        return BadgeTone.info;
      case 'Cancelled':
      case 'MissedCheckIn':
        return BadgeTone.danger;
      default:
        return BadgeTone.neutral;
    }
  }
}
