import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/auth_state.dart';
import '../../../core/models/transport.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/app_primary_button.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../../core/widgets/status_badge.dart';
import '../../users_admin/presentation/users_admin_providers.dart';
import 'return_status_screen.dart';
import 'transport_providers.dart';

class TransportRoutesTab extends ConsumerWidget {
  const TransportRoutesTab({super.key});

  bool _isLead(WidgetRef ref) {
    final role = ref.read(authStateProvider).selectedRole;
    return role == 'transport_lead' || role == 'admin' || role == 'gideon';
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final routesAsync = ref.watch(routesListProvider);
    final isLead = _isLead(ref);

    return Scaffold(
      floatingActionButton: isLead
          ? FloatingActionButton.small(
              onPressed: () => _showCreateSheet(context, ref),
              child: const Icon(Icons.add),
            )
          : null,
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(routesListProvider.future),
        child: routesAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(
            icon: Icons.error_outline,
            title: 'Could not load routes',
            message: err.toString(),
            iconColor: AppColors.danger,
          ),
          data: (routes) {
            if (routes.isEmpty) {
              return const AppEmptyState(icon: Icons.route_outlined, title: 'No routes yet');
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: routes.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) {
                final route = routes[index];
                return FadeSlideIn(
                  delay: AppMotion.staggerStep * index,
                  child: Card(
                    child: ListTile(
                      leading: const Icon(Icons.route_outlined),
                      title: Text(route.name),
                      subtitle: Text('${route.meetingPointAddress} · ${route.expectedAttendance} expected'),
                      trailing: StatusBadge(label: route.status, tone: _toneFor(route.status)),
                      onTap: () => Navigator.of(context).push(
                        MaterialPageRoute(builder: (_) => RouteDetailScreen(routeId: route.id)),
                      ),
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
      case 'active':
      case 'return':
        return BadgeTone.success;
      case 'completed':
        return BadgeTone.neutral;
      default:
        return BadgeTone.info;
    }
  }

  void _showCreateSheet(BuildContext context, WidgetRef ref) {
    final name = TextEditingController();
    final address = TextEditingController();
    final pickupWindow = TextEditingController();
    final attendance = TextEditingController();
    int? programId;

    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (sheetContext) => Consumer(
        builder: (context, sheetRef, _) {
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
                    Text('New route', style: Theme.of(sheetContext).textTheme.titleLarge),
                    const SizedBox(height: AppSpacing.lg),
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
                    TextField(controller: name, decoration: const InputDecoration(labelText: 'Route name')),
                    const SizedBox(height: AppSpacing.md),
                    TextField(controller: address, decoration: const InputDecoration(labelText: 'Meeting point address')),
                    const SizedBox(height: AppSpacing.md),
                    TextField(controller: pickupWindow, decoration: const InputDecoration(labelText: 'Pickup window')),
                    const SizedBox(height: AppSpacing.md),
                    TextField(
                      controller: attendance,
                      decoration: const InputDecoration(labelText: 'Expected attendance'),
                      keyboardType: TextInputType.number,
                    ),
                    const SizedBox(height: AppSpacing.lg),
                    AppPrimaryButton(
                      label: 'Create route',
                      onPressed: () async {
                        if (name.text.trim().isEmpty || programId == null) return;
                        await sheetRef.read(transportApiProvider).createRoute(
                              name: name.text.trim(),
                              programId: programId!,
                              meetingPointAddress: address.text.trim(),
                              pickupTimeWindow: pickupWindow.text.trim(),
                              expectedAttendance: int.tryParse(attendance.text.trim()) ?? 0,
                            );
                        sheetRef.invalidate(routesListProvider);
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

class RouteDetailScreen extends ConsumerWidget {
  const RouteDetailScreen({super.key, required this.routeId});

  final int routeId;

  bool _isLeadOrDispatcher(WidgetRef ref) {
    final role = ref.read(authStateProvider).selectedRole;
    return role == 'transport_lead' || role == 'transport_dispatcher' || role == 'admin' || role == 'gideon';
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Scaffold(
      appBar: AppBar(title: const Text('Route details')),
      body: FutureBuilder<RouteDetail>(
        future: ref.read(transportApiProvider).getRouteDetail(routeId),
        builder: (context, snapshot) {
          if (!snapshot.hasData) {
            if (snapshot.hasError) {
              return AppEmptyState(icon: Icons.error_outline, title: 'Could not load route', message: '${snapshot.error}');
            }
            return const Center(child: CircularProgressIndicator());
          }
          final detail = snapshot.data!;
          return ListView(
            padding: const EdgeInsets.all(AppSpacing.lg),
            children: [
              Text(detail.route.name, style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: AppSpacing.xs),
              Text(detail.route.meetingPointAddress),
              const SizedBox(height: AppSpacing.md),
              Row(
                children: [
                  StatusBadge(label: detail.route.status, tone: BadgeTone.info),
                  const SizedBox(width: AppSpacing.sm),
                  Text('Confirmed: ${detail.latestConfirmedCount} / ${detail.route.expectedAttendance}'),
                ],
              ),
              const SizedBox(height: AppSpacing.lg),
              Text('Coordinator', style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: AppSpacing.sm),
              if (detail.coordinator != null)
                Card(
                  child: ListTile(
                    leading: const Icon(Icons.person_outline),
                    title: Text('${detail.coordinator!['firstname'] ?? ''} ${detail.coordinator!['lastname'] ?? ''}'),
                  ),
                )
              else if (_isLeadOrDispatcher(ref))
                OutlinedButton.icon(
                  onPressed: () => _showAssignCoordinatorSheet(context, ref),
                  icon: const Icon(Icons.person_add_outlined),
                  label: const Text('Assign coordinator'),
                )
              else
                const Text('No coordinator assigned'),
              const SizedBox(height: AppSpacing.lg),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('Vehicles', style: Theme.of(context).textTheme.titleMedium),
                  if (_isLeadOrDispatcher(ref))
                    TextButton.icon(
                      onPressed: () => _showAssignVehicleSheet(context, ref),
                      icon: const Icon(Icons.add),
                      label: const Text('Assign'),
                    ),
                ],
              ),
              if (detail.vehicles.isEmpty)
                const Text('No vehicles assigned yet')
              else
                for (final v in detail.vehicles)
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.directions_bus_outlined),
                      title: Text('${v['plate_number'] ?? ''} · ${v['driver_name'] ?? 'No driver'}'),
                      trailing: StatusBadge(label: '${v['current_status'] ?? 'assigned'}', tone: BadgeTone.info),
                    ),
                  ),
              const SizedBox(height: AppSpacing.lg),
              OutlinedButton.icon(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => ReturnStatusScreen(routeId: routeId)),
                ),
                icon: const Icon(Icons.keyboard_return),
                label: const Text('View return transport'),
              ),
            ],
          );
        },
      ),
    );
  }

  void _showAssignCoordinatorSheet(BuildContext context, WidgetRef ref) {
    showModalBottomSheet(
      context: context,
      builder: (sheetContext) => Consumer(
        builder: (context, sheetRef, _) {
          final usersAsync = sheetRef.watch(allUsersProvider);
          return SafeArea(
            child: usersAsync.when(
              loading: () => const Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()),
              error: (err, st) => Text('$err'),
              data: (users) {
                final coordinators = users.where((u) => u.roleNames.contains('transport_coordinator')).toList();
                if (coordinators.isEmpty) {
                  return const Padding(
                    padding: EdgeInsets.all(24),
                    child: Text('No users with the Transport Coordinator role found'),
                  );
                }
                return ListView.builder(
                  shrinkWrap: true,
                  itemCount: coordinators.length,
                  itemBuilder: (context, index) {
                    final user = coordinators[index];
                    return ListTile(
                      title: Text(user.fullName),
                      onTap: () async {
                        await sheetRef.read(transportApiProvider).assignCoordinator(
                              routeId: routeId,
                              coordinatorId: user.id,
                            );
                        if (sheetContext.mounted) Navigator.of(sheetContext).pop();
                      },
                    );
                  },
                );
              },
            ),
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
              data: (vehicles) {
                if (vehicles.isEmpty) {
                  return const Padding(padding: EdgeInsets.all(24), child: Text('No vehicles in the fleet yet'));
                }
                return ListView.builder(
                  shrinkWrap: true,
                  itemCount: vehicles.length,
                  itemBuilder: (context, index) {
                    final vehicle = vehicles[index];
                    return ListTile(
                      title: Text(vehicle.plateNumber),
                      subtitle: Text('${vehicle.make} ${vehicle.model} · ${vehicle.capacity} seats'),
                      onTap: () async {
                        await sheetRef.read(transportApiProvider).assignVehicleToRoute(
                              routeId: routeId,
                              vehicleId: vehicle.id,
                            );
                        if (sheetContext.mounted) Navigator.of(sheetContext).pop();
                      },
                    );
                  },
                );
              },
            ),
          );
        },
      ),
    );
  }
}
