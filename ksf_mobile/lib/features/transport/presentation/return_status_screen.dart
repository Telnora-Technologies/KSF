import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/auth_state.dart';
import '../../../core/models/transport_extras.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/status_badge.dart';
import 'transport_providers.dart';

class ReturnStatusScreen extends ConsumerWidget {
  const ReturnStatusScreen({super.key, required this.routeId});

  final int routeId;

  bool _isLead(WidgetRef ref) {
    final role = ref.read(authStateProvider).selectedRole;
    return role == 'transport_lead' || role == 'admin' || role == 'gideon';
  }

  bool _isLeadOrDispatcher(WidgetRef ref) {
    final role = ref.read(authStateProvider).selectedRole;
    return role == 'transport_lead' || role == 'transport_dispatcher' || role == 'admin' || role == 'gideon';
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Scaffold(
      appBar: AppBar(title: const Text('Return Transport')),
      floatingActionButton: _isLead(ref)
          ? FloatingActionButton.small(
              onPressed: () => _showAssignVehicleSheet(context, ref),
              child: const Icon(Icons.add),
            )
          : null,
      body: FutureBuilder<ReturnStatus>(
        future: ref.read(transportApiProvider).getReturnStatus(routeId),
        builder: (context, snapshot) {
          if (!snapshot.hasData) {
            if (snapshot.hasError) {
              return AppEmptyState(
                icon: Icons.error_outline,
                title: 'No return data submitted yet',
                message: '${snapshot.error}',
              );
            }
            return const Center(child: CircularProgressIndicator());
          }
          final status = snapshot.data!;
          return ListView(
            padding: const EdgeInsets.all(AppSpacing.lg),
            children: [
              Text(status.routeName, style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: AppSpacing.md),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  _Metric(label: 'Expected', value: '${status.returnExpectedCount}'),
                  _Metric(label: 'Extra riders', value: '${status.extraRidersCount}'),
                  _Metric(label: 'Total demand', value: '${status.totalReturnDemand}'),
                ],
              ),
              const SizedBox(height: AppSpacing.md),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  _Metric(label: 'Available capacity', value: '${status.availableCapacity}'),
                  _Metric(
                    label: 'Capacity gap',
                    value: '${status.capacityGap}',
                    color: status.capacityGap < 0 ? AppColors.danger : AppColors.success,
                  ),
                ],
              ),
              if (status.submittedBy != null) ...[
                const SizedBox(height: AppSpacing.md),
                Text('Submitted by ${status.submittedBy}', style: Theme.of(context).textTheme.bodySmall),
              ],
              const SizedBox(height: AppSpacing.lg),
              Text('Assigned vehicles', style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: AppSpacing.sm),
              if (status.assignedVehicles.isEmpty)
                const Text('No vehicles assigned for return yet')
              else
                for (final v in status.assignedVehicles)
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.directions_bus_outlined),
                      title: Text('${v['plate_number'] ?? ''} · ${v['driver_name'] ?? ''}'),
                      trailing: _isLeadOrDispatcher(ref)
                          ? DropdownButton<String>(
                              value: v['status'] as String? ?? 'assigned',
                              items: ['assigned', 'return_loading', 'return_departed', 'return_completed']
                                  .map((s) => DropdownMenuItem(value: s, child: Text(s)))
                                  .toList(),
                              onChanged: (newStatus) async {
                                if (newStatus == null) return;
                                await ref.read(transportApiProvider).updateReturnVehicleStatus(
                                      assignmentId: v['id'] as int,
                                      status: newStatus,
                                    );
                              },
                            )
                          : StatusBadge(label: '${v['status'] ?? 'assigned'}', tone: BadgeTone.info),
                    ),
                  ),
            ],
          );
        },
      ),
    );
  }

  void _showAssignVehicleSheet(BuildContext context, WidgetRef ref) {
    showModalBottomSheet(
      context: context,
      builder: (sheetContext) => Consumer(
        builder: (context, sheetRef, _) {
          final vehiclesAsync = sheetRef.watch(vehiclesListProvider);
          return SafeArea(
            child: vehiclesAsync.when(
              loading: () => const Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()),
              error: (err, st) => Text('$err'),
              data: (vehicles) => ListView.builder(
                shrinkWrap: true,
                itemCount: vehicles.length,
                itemBuilder: (context, index) {
                  final vehicle = vehicles[index];
                  return ListTile(
                    title: Text(vehicle.plateNumber),
                    onTap: () async {
                      // Despite the field name, the backend resolves this by route ID,
                      // not the ReturnTransport record's own primary key (confirmed via
                      // usecase.AssignReturnVehicle -> repository.GetReturnTransportByRoute).
                      await sheetRef.read(transportApiProvider).assignReturnVehicle(
                            returnTransportId: routeId,
                            vehicleId: vehicle.id,
                          );
                      if (sheetContext.mounted) Navigator.of(sheetContext).pop();
                    },
                  );
                },
              ),
            ),
          );
        },
      ),
    );
  }
}

class _Metric extends StatelessWidget {
  const _Metric({required this.label, required this.value, this.color});

  final String label;
  final String value;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Text(value, style: Theme.of(context).textTheme.titleLarge?.copyWith(color: color)),
        Text(label, style: Theme.of(context).textTheme.bodySmall),
      ],
    );
  }
}
