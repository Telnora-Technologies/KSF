import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/auth_state.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/app_primary_button.dart';
import '../../../core/widgets/fade_slide_in.dart';
import 'transport_providers.dart';

class TransportFleetTab extends ConsumerWidget {
  const TransportFleetTab({super.key});

  bool _isLead(WidgetRef ref) {
    final role = ref.read(authStateProvider).selectedRole;
    return role == 'transport_lead' || role == 'admin' || role == 'gideon';
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final vehiclesAsync = ref.watch(vehiclesListProvider);
    final isLead = _isLead(ref);

    return Scaffold(
      floatingActionButton: isLead
          ? FloatingActionButton.small(
              onPressed: () => _showCreateSheet(context, ref),
              child: const Icon(Icons.add),
            )
          : null,
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(vehiclesListProvider.future),
        child: vehiclesAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(
            icon: Icons.error_outline,
            title: 'Could not load fleet',
            message: err.toString(),
            iconColor: AppColors.danger,
          ),
          data: (vehicles) {
            if (vehicles.isEmpty) {
              return const AppEmptyState(icon: Icons.directions_bus_outlined, title: 'No vehicles in the fleet yet');
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: vehicles.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) {
                final vehicle = vehicles[index];
                return FadeSlideIn(
                  delay: AppMotion.staggerStep * index,
                  child: Card(
                    child: ListTile(
                      leading: Icon(
                        Icons.directions_bus_outlined,
                        color: vehicle.isActive ? AppColors.success : AppColors.neutral,
                      ),
                      title: Text(vehicle.plateNumber),
                      subtitle: Text('${vehicle.make} ${vehicle.model} · ${vehicle.capacity} seats'
                          '${vehicle.driverName != null ? ' · ${vehicle.driverName}' : ''}'),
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

  void _showCreateSheet(BuildContext context, WidgetRef ref) {
    final plateNumber = TextEditingController();
    final make = TextEditingController();
    final model = TextEditingController();
    final capacity = TextEditingController();
    String vehicleType = 'bus';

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
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('New vehicle', style: Theme.of(sheetContext).textTheme.titleLarge),
              const SizedBox(height: AppSpacing.lg),
              TextField(controller: plateNumber, decoration: const InputDecoration(labelText: 'Plate number')),
              const SizedBox(height: AppSpacing.md),
              Wrap(
                spacing: AppSpacing.sm,
                children: ['bus', 'van', 'car', 'truck'].map((type) {
                  return ChoiceChip(
                    label: Text(type),
                    selected: vehicleType == type,
                    onSelected: (_) => setSheetState(() => vehicleType = type),
                  );
                }).toList(),
              ),
              const SizedBox(height: AppSpacing.md),
              TextField(controller: make, decoration: const InputDecoration(labelText: 'Make')),
              const SizedBox(height: AppSpacing.md),
              TextField(controller: model, decoration: const InputDecoration(labelText: 'Model')),
              const SizedBox(height: AppSpacing.md),
              TextField(
                controller: capacity,
                decoration: const InputDecoration(labelText: 'Seat capacity'),
                keyboardType: TextInputType.number,
              ),
              const SizedBox(height: AppSpacing.lg),
              AppPrimaryButton(
                label: 'Add vehicle',
                onPressed: () async {
                  if (plateNumber.text.trim().isEmpty) return;
                  await ref.read(transportApiProvider).createVehicle(
                        plateNumber: plateNumber.text.trim(),
                        vehicleType: vehicleType,
                        make: make.text.trim(),
                        model: model.text.trim(),
                        capacity: int.tryParse(capacity.text.trim()) ?? 0,
                      );
                  ref.invalidate(vehiclesListProvider);
                  if (sheetContext.mounted) Navigator.of(sheetContext).pop();
                },
              ),
            ],
          ),
        ),
      ),
    );
  }
}
