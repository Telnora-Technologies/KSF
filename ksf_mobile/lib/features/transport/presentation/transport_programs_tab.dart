import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/auth/auth_state.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/app_primary_button.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../../core/widgets/status_badge.dart';
import 'transport_providers.dart';

class TransportProgramsTab extends ConsumerWidget {
  const TransportProgramsTab({super.key});

  bool _isLead(WidgetRef ref) {
    final role = ref.read(authStateProvider).selectedRole;
    return role == 'transport_lead' || role == 'admin' || role == 'gideon';
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final programsAsync = ref.watch(programsListProvider);
    final isLead = _isLead(ref);

    return Scaffold(
      floatingActionButton: isLead
          ? FloatingActionButton.small(
              onPressed: () => _showCreateSheet(context, ref),
              child: const Icon(Icons.add),
            )
          : null,
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(programsListProvider.future),
        child: programsAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(
            icon: Icons.error_outline,
            title: 'Could not load programs',
            message: err.toString(),
            iconColor: AppColors.danger,
          ),
          data: (programs) {
            if (programs.isEmpty) {
              return const AppEmptyState(icon: Icons.event_outlined, title: 'No transport programs yet');
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: programs.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) {
                final program = programs[index];
                return FadeSlideIn(
                  delay: AppMotion.staggerStep * index,
                  child: Card(
                    child: ListTile(
                      leading: const Icon(Icons.event_outlined),
                      title: Text(program.name),
                      subtitle: Text(program.venueName),
                      trailing: StatusBadge(label: program.status, tone: _toneFor(program.status)),
                      onTap: isLead ? () => _showStatusSheet(context, ref, program.id) : null,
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

  BadgeTone _toneFor(String status) {
    switch (status) {
      case 'pickup_active':
      case 'return_active':
        return BadgeTone.success;
      case 'closed':
        return BadgeTone.neutral;
      default:
        return BadgeTone.info;
    }
  }

  void _showStatusSheet(BuildContext context, WidgetRef ref, int programId) {
    showModalBottomSheet(
      context: context,
      builder: (sheetContext) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final status in ['planned', 'pickup_active', 'return_active', 'closed'])
              ListTile(
                title: Text(status),
                onTap: () async {
                  await ref.read(transportApiProvider).updateProgramStatus(id: programId, status: status);
                  ref.invalidate(programsListProvider);
                  ref.invalidate(dashboardOverviewProvider);
                  if (sheetContext.mounted) Navigator.of(sheetContext).pop();
                },
              ),
          ],
        ),
      ),
    );
  }

  void _showCreateSheet(BuildContext context, WidgetRef ref) {
    final name = TextEditingController();
    final venueName = TextEditingController();
    final venueAddress = TextEditingController();
    final pickupWindow = TextEditingController();
    final returnWindow = TextEditingController();
    DateTime programDate = DateTime.now().add(const Duration(days: 1));

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (sheetContext) => StatefulBuilder(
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
                Text('New program', style: Theme.of(sheetContext).textTheme.titleLarge),
                const SizedBox(height: AppSpacing.lg),
                TextField(controller: name, decoration: const InputDecoration(labelText: 'Program name')),
                const SizedBox(height: AppSpacing.md),
                TextField(controller: venueName, decoration: const InputDecoration(labelText: 'Venue name')),
                const SizedBox(height: AppSpacing.md),
                TextField(controller: venueAddress, decoration: const InputDecoration(labelText: 'Venue address')),
                const SizedBox(height: AppSpacing.md),
                TextField(controller: pickupWindow, decoration: const InputDecoration(labelText: 'Pickup window (e.g. 08:00 - 09:30)')),
                const SizedBox(height: AppSpacing.md),
                TextField(controller: returnWindow, decoration: const InputDecoration(labelText: 'Return window')),
                const SizedBox(height: AppSpacing.md),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Program date'),
                  subtitle: Text(DateFormat('MMM d, yyyy').format(programDate)),
                  trailing: const Icon(Icons.edit_calendar_outlined),
                  onTap: () async {
                    final picked = await showDatePicker(
                      context: sheetContext,
                      initialDate: programDate,
                      firstDate: DateTime.now(),
                      lastDate: DateTime.now().add(const Duration(days: 365)),
                    );
                    if (picked != null) setSheetState(() => programDate = picked);
                  },
                ),
                const SizedBox(height: AppSpacing.lg),
                AppPrimaryButton(
                  label: 'Create program',
                  onPressed: () async {
                    if (name.text.trim().isEmpty) return;
                    await ref.read(transportApiProvider).createProgram(
                          name: name.text.trim(),
                          venueName: venueName.text.trim(),
                          venueAddress: venueAddress.text.trim(),
                          pickupWindow: pickupWindow.text.trim(),
                          returnWindow: returnWindow.text.trim(),
                          programDate: programDate.toUtc().toIso8601String(),
                        );
                    ref.invalidate(programsListProvider);
                    if (sheetContext.mounted) Navigator.of(sheetContext).pop();
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
