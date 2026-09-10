import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/auth/auth_state.dart';
import '../../../core/models/transport_extras.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/app_primary_button.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../users_admin/presentation/users_admin_providers.dart';
import 'transport_providers.dart';

/// Shift roster for transport staff (distinct from the org-wide shifts module
/// — this is transport-specific: pickup/return/full duty per program).
class TransportShiftsScreen extends ConsumerStatefulWidget {
  const TransportShiftsScreen({super.key});

  @override
  ConsumerState<TransportShiftsScreen> createState() => _TransportShiftsScreenState();
}

class _TransportShiftsScreenState extends ConsumerState<TransportShiftsScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabController = TabController(length: 2, vsync: this);

  bool get _isLead {
    final role = ref.read(authStateProvider).selectedRole;
    return role == 'transport_lead' || role == 'admin' || role == 'gideon';
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Shifts & Roster'),
        bottom: TabBar(controller: _tabController, tabs: const [Tab(text: 'My Shifts'), Tab(text: 'By Program')]),
      ),
      floatingActionButton: _isLead
          ? FloatingActionButton.small(onPressed: () => _showCreateSheet(context), child: const Icon(Icons.add))
          : null,
      body: TabBarView(
        controller: _tabController,
        children: const [_MyTransportShiftsTab(), _ProgramShiftsTab()],
      ),
    );
  }

  void _showCreateSheet(BuildContext context) {
    int? userId;
    int? programId;
    DateTime start = DateTime.now().add(const Duration(hours: 1));
    DateTime end = DateTime.now().add(const Duration(hours: 9));
    String shiftType = 'full';

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (sheetContext) => Consumer(
        builder: (context, sheetRef, _) {
          final usersAsync = sheetRef.watch(allUsersProvider);
          final programsAsync = sheetRef.watch(programsListProvider);
          return StatefulBuilder(
            builder: (sheetContext, setSheetState) => Padding(
              padding: EdgeInsets.only(
                left: AppSpacing.lg,
                right: AppSpacing.lg,
                top: AppSpacing.lg,
                bottom: MediaQuery.of(sheetContext).viewInsets.bottom + AppSpacing.lg,
              ),
              child: SingleChildScrollView(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text('New shift', style: Theme.of(sheetContext).textTheme.titleLarge),
                    const SizedBox(height: AppSpacing.lg),
                    usersAsync.when(
                      loading: () => const CircularProgressIndicator(),
                      error: (err, st) => Text('$err'),
                      data: (users) {
                        final transportUsers = users
                            .where((u) => u.roleNames.any((r) => r.startsWith('transport_')))
                            .toList();
                        return DropdownButtonFormField<int>(
                          initialValue: userId,
                          decoration: const InputDecoration(labelText: 'Staff member'),
                          items: transportUsers.map((u) => DropdownMenuItem(value: u.id, child: Text(u.fullName))).toList(),
                          onChanged: (v) => setSheetState(() => userId = v),
                        );
                      },
                    ),
                    const SizedBox(height: AppSpacing.md),
                    programsAsync.when(
                      loading: () => const CircularProgressIndicator(),
                      error: (err, st) => Text('$err'),
                      data: (programs) => DropdownButtonFormField<int>(
                        initialValue: programId,
                        decoration: const InputDecoration(labelText: 'Program'),
                        items: programs.map((p) => DropdownMenuItem(value: p.id, child: Text(p.name))).toList(),
                        onChanged: (v) => setSheetState(() => programId = v),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    Wrap(
                      spacing: AppSpacing.sm,
                      children: ['pickup', 'return', 'full'].map((type) {
                        return ChoiceChip(
                          label: Text(type),
                          selected: shiftType == type,
                          onSelected: (_) => setSheetState(() => shiftType = type),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: AppSpacing.lg),
                    AppPrimaryButton(
                      label: 'Create shift',
                      onPressed: () async {
                        if (userId == null || programId == null) return;
                        await sheetRef.read(transportApiProvider).createTransportShift(
                              userId: userId!,
                              programId: programId!,
                              startTime: start,
                              endTime: end,
                              shiftType: shiftType,
                            );
                        sheetRef.invalidate(myTransportShiftsProvider);
                        sheetRef.invalidate(transportShiftsForSelectedProgramProvider);
                        if (sheetContext.mounted) Navigator.of(sheetContext).pop();
                      },
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

class _MyTransportShiftsTab extends ConsumerWidget {
  const _MyTransportShiftsTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final shiftsAsync = ref.watch(myTransportShiftsProvider);
    return RefreshIndicator(
      onRefresh: () => ref.refresh(myTransportShiftsProvider.future),
      child: shiftsAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, st) => AppEmptyState(icon: Icons.error_outline, title: 'Could not load shifts', message: '$err'),
        data: (shifts) {
          if (shifts.isEmpty) {
            return const AppEmptyState(icon: Icons.schedule_outlined, title: 'No transport shifts assigned');
          }
          return ListView.separated(
            padding: const EdgeInsets.all(AppSpacing.lg),
            itemCount: shifts.length,
            separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
            itemBuilder: (context, index) =>
                FadeSlideIn(delay: AppMotion.staggerStep * index, child: _ShiftCard(shift: shifts[index], selfCheckIn: true)),
          );
        },
      ),
    );
  }
}

class _ProgramShiftsTab extends ConsumerWidget {
  const _ProgramShiftsTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final programId = ref.watch(selectedProgramIdProvider);
    final shiftsAsync = ref.watch(transportShiftsForSelectedProgramProvider);

    if (programId == null) {
      return const AppEmptyState(icon: Icons.event_outlined, title: 'Select a program on the Dashboard tab first');
    }

    return RefreshIndicator(
      onRefresh: () => ref.refresh(transportShiftsForSelectedProgramProvider.future),
      child: shiftsAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, st) => AppEmptyState(icon: Icons.error_outline, title: 'Could not load shifts', message: '$err'),
        data: (shifts) {
          if (shifts.isEmpty) {
            return const AppEmptyState(icon: Icons.schedule_outlined, title: 'No shifts for this program yet');
          }
          return ListView.separated(
            padding: const EdgeInsets.all(AppSpacing.lg),
            itemCount: shifts.length,
            separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
            itemBuilder: (context, index) =>
                FadeSlideIn(delay: AppMotion.staggerStep * index, child: _ShiftCard(shift: shifts[index], selfCheckIn: false)),
          );
        },
      ),
    );
  }
}

class _ShiftCard extends ConsumerWidget {
  const _ShiftCard({required this.shift, required this.selfCheckIn});

  final TransportShift shift;
  final bool selfCheckIn;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Card(
      child: ListTile(
        leading: const Icon(Icons.schedule_outlined),
        title: Text('${shift.userName ?? 'Staff'} · ${shift.shiftType}'),
        subtitle: Text(
          '${DateFormat('MMM d, h:mm a').format(shift.startTime)} – ${DateFormat('h:mm a').format(shift.endTime)}'
          '${shift.programName != null ? ' · ${shift.programName}' : ''}',
        ),
        trailing: selfCheckIn
            ? (shift.checkInTime == null
                ? TextButton(
                    onPressed: () async {
                      await ref.read(transportApiProvider).checkInOutShift(shiftId: shift.id, checkIn: true);
                      ref.invalidate(myTransportShiftsProvider);
                    },
                    child: const Text('Check in'),
                  )
                : (shift.checkOutTime == null
                    ? TextButton(
                        onPressed: () async {
                          await ref.read(transportApiProvider).checkInOutShift(shiftId: shift.id, checkIn: false);
                          ref.invalidate(myTransportShiftsProvider);
                        },
                        child: const Text('Check out'),
                      )
                    : const Icon(Icons.check_circle, color: AppColors.success)))
            : null,
      ),
    );
  }
}
