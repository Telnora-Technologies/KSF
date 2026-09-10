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
import '../../users_admin/presentation/users_admin_providers.dart';
import 'create_shift_screen.dart';
import 'shifts_admin_providers.dart';

class ShiftsAdminScreen extends ConsumerStatefulWidget {
  const ShiftsAdminScreen({super.key});

  @override
  ConsumerState<ShiftsAdminScreen> createState() => _ShiftsAdminScreenState();
}

class _ShiftsAdminScreenState extends ConsumerState<ShiftsAdminScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabController = TabController(length: 2, vsync: this);

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    ref.watch(allUsersProvider); // warm cache for assignment picker

    return Scaffold(
      appBar: AppBar(
        title: const Text('Shifts'),
        actions: const [NotificationBellAction(), LogoutAction()],
        bottom: TabBar(
          controller: _tabController,
          tabs: const [Tab(text: 'All Shifts'), Tab(text: 'On Duty')],
        ),
      ),
      floatingActionButton: FloatingActionButton.extended(
        icon: const Icon(Icons.add),
        label: const Text('New shift'),
        onPressed: () async {
          final created = await Navigator.of(context).push<bool>(
            MaterialPageRoute(builder: (_) => const CreateShiftScreen()),
          );
          if (created == true) {
            ref.invalidate(allShiftsProvider);
            ref.invalidate(onDutyPersonnelProvider);
          }
        },
      ),
      body: TabBarView(
        controller: _tabController,
        children: [
          _AllShiftsTab(),
          _OnDutyTab(),
        ],
      ),
    );
  }
}

class _AllShiftsTab extends ConsumerWidget {
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final shiftsAsync = ref.watch(allShiftsProvider);
    return RefreshIndicator(
      onRefresh: () => ref.refresh(allShiftsProvider.future),
      child: shiftsAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, st) => AppEmptyState(
          icon: Icons.error_outline,
          title: 'Could not load shifts',
          message: err.toString(),
          actionLabel: 'Retry',
          onAction: () => ref.invalidate(allShiftsProvider),
          iconColor: AppColors.danger,
        ),
        data: (shifts) {
          if (shifts.isEmpty) {
            return const AppEmptyState(
              icon: Icons.schedule_outlined,
              title: 'No shifts scheduled',
              message: 'Tap "New shift" to schedule the first duty.',
            );
          }
          return ListView.separated(
            padding: const EdgeInsets.all(AppSpacing.lg),
            itemCount: shifts.length,
            separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
            itemBuilder: (context, index) => FadeSlideIn(
              delay: AppMotion.staggerStep * index,
              child: _ShiftCard(shift: shifts[index]),
            ),
          );
        },
      ),
    );
  }
}

class _OnDutyTab extends ConsumerWidget {
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final onDutyAsync = ref.watch(onDutyPersonnelProvider);
    return RefreshIndicator(
      onRefresh: () => ref.refresh(onDutyPersonnelProvider.future),
      child: onDutyAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, st) => AppEmptyState(
          icon: Icons.error_outline,
          title: 'Could not load on-duty personnel',
          message: err.toString(),
          actionLabel: 'Retry',
          onAction: () => ref.invalidate(onDutyPersonnelProvider),
          iconColor: AppColors.danger,
        ),
        data: (shifts) {
          if (shifts.isEmpty) {
            return const AppEmptyState(
              icon: Icons.person_off_outlined,
              title: 'Nobody is currently on duty',
            );
          }
          return ListView.separated(
            padding: const EdgeInsets.all(AppSpacing.lg),
            itemCount: shifts.length,
            separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
            itemBuilder: (context, index) => FadeSlideIn(
              delay: AppMotion.staggerStep * index,
              child: _ShiftCard(shift: shifts[index]),
            ),
          );
        },
      ),
    );
  }
}

class _ShiftCard extends StatelessWidget {
  const _ShiftCard({required this.shift});

  final Shift shift;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: ListTile(
        title: Text(shift.name?.isNotEmpty == true ? shift.name! : (shift.assignedPersonnelName ?? 'Unassigned')),
        subtitle: Text(
          '${DateFormat('MMM d, h:mm a').format(shift.startTime)} – ${DateFormat('h:mm a').format(shift.endTime)}'
          '${shift.dutyLocation != null && shift.dutyLocation!.isNotEmpty ? ' · ${shift.dutyLocation}' : ''}',
        ),
        trailing: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            StatusBadge(label: shift.status, tone: _toneFor(shift.status)),
            if (shift.isLateCheckIn)
              const Padding(
                padding: EdgeInsets.only(top: 4),
                child: Text('Late check-in', style: TextStyle(color: AppColors.warning, fontSize: 11)),
              ),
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
