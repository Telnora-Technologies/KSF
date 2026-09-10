import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/app_primary_button.dart';
import '../../../core/widgets/logout_action.dart';
import '../../../core/widgets/notification_bell_action.dart';
import 'transport_providers.dart';

/// Transport Coordinator's entire job in one screen, per the backend's stated
/// principle: "Field staff report facts. The Transport Unit makes decisions."
/// They see only their own assigned route and submit live counts against it.
class CoordinatorRouteScreen extends ConsumerStatefulWidget {
  const CoordinatorRouteScreen({super.key});

  @override
  ConsumerState<CoordinatorRouteScreen> createState() => _CoordinatorRouteScreenState();
}

class _CoordinatorRouteScreenState extends ConsumerState<CoordinatorRouteScreen> {
  final _countController = TextEditingController();
  final _notesController = TextEditingController();
  final _returnExpectedController = TextEditingController();
  final _returnExtraController = TextEditingController();
  final _returnNotesController = TextEditingController();
  String _routeStatus = 'loading';
  bool _isSubmitting = false;
  bool _isSubmittingReturn = false;

  @override
  void dispose() {
    _countController.dispose();
    _notesController.dispose();
    _returnExpectedController.dispose();
    _returnExtraController.dispose();
    _returnNotesController.dispose();
    super.dispose();
  }

  Future<void> _submitReturn(int routeId) async {
    final expected = int.tryParse(_returnExpectedController.text.trim());
    if (expected == null) return;
    setState(() => _isSubmittingReturn = true);
    try {
      await ref.read(transportApiProvider).submitReturnData(
            routeId: routeId,
            returnExpectedCount: expected,
            extraRidersCount: int.tryParse(_returnExtraController.text.trim()) ?? 0,
            notes: _returnNotesController.text.trim(),
          );
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Return data submitted')));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))));
      }
    } finally {
      if (mounted) setState(() => _isSubmittingReturn = false);
    }
  }

  Future<void> _submit(int routeId) async {
    final count = int.tryParse(_countController.text.trim());
    if (count == null) return;
    setState(() => _isSubmitting = true);
    try {
      await ref.read(transportApiProvider).submitCoordinatorData(
            routeId: routeId,
            confirmedLiveCount: count,
            routeStatus: _routeStatus,
            notes: _notesController.text.trim(),
          );
      ref.invalidate(myRouteProvider);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Update submitted')));
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.toString().replaceFirst('Exception: ', ''))));
      }
    } finally {
      if (mounted) setState(() => _isSubmitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final routeAsync = ref.watch(myRouteProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('My Route'), actions: const [NotificationBellAction(), LogoutAction()]),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(myRouteProvider.future),
        child: routeAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(
            icon: Icons.route_outlined,
            title: 'No route assigned yet',
            message: 'Your Transport Lead will assign you to a route.',
          ),
          data: (route) {
            return ListView(
              padding: const EdgeInsets.all(AppSpacing.lg),
              children: [
                Text(route.routeName, style: Theme.of(context).textTheme.titleLarge),
                Text(route.programName, style: Theme.of(context).textTheme.bodyMedium),
                const SizedBox(height: AppSpacing.sm),
                Text(route.meetingPointAddress),
                Text('Pickup window: ${route.pickupTimeWindow}'),
                Text('Expected: ${route.expectedAttendance}'),
                if (route.lastSubmittedCount != null) Text('Last submitted count: ${route.lastSubmittedCount}'),
                const SizedBox(height: AppSpacing.xl),
                Text('Submit update', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: AppSpacing.sm),
                TextField(
                  controller: _countController,
                  decoration: const InputDecoration(labelText: 'Confirmed live count'),
                  keyboardType: TextInputType.number,
                ),
                const SizedBox(height: AppSpacing.md),
                Wrap(
                  spacing: AppSpacing.sm,
                  children: ['loading', 'departed_pickup', 'delayed', 'issue'].map((status) {
                    return ChoiceChip(
                      label: Text(status),
                      selected: _routeStatus == status,
                      onSelected: (_) => setState(() => _routeStatus = status),
                    );
                  }).toList(),
                ),
                const SizedBox(height: AppSpacing.md),
                TextField(
                  controller: _notesController,
                  decoration: const InputDecoration(labelText: 'Notes (optional)'),
                  maxLines: 2,
                ),
                const SizedBox(height: AppSpacing.lg),
                AppPrimaryButton(
                  label: 'Submit update',
                  isLoading: _isSubmitting,
                  onPressed: () => _submit(route.routeId),
                ),
                const SizedBox(height: AppSpacing.xxl),
                const Divider(),
                const SizedBox(height: AppSpacing.md),
                Text('Return transport', style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: AppSpacing.sm),
                TextField(
                  controller: _returnExpectedController,
                  decoration: const InputDecoration(labelText: 'Return expected count'),
                  keyboardType: TextInputType.number,
                ),
                const SizedBox(height: AppSpacing.md),
                TextField(
                  controller: _returnExtraController,
                  decoration: const InputDecoration(labelText: 'Extra riders (optional)'),
                  keyboardType: TextInputType.number,
                ),
                const SizedBox(height: AppSpacing.md),
                TextField(
                  controller: _returnNotesController,
                  decoration: const InputDecoration(labelText: 'Notes (optional)'),
                  maxLines: 2,
                ),
                const SizedBox(height: AppSpacing.lg),
                AppPrimaryButton(
                  label: 'Submit return data',
                  isLoading: _isSubmittingReturn,
                  onPressed: () => _submitReturn(route.routeId),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}
