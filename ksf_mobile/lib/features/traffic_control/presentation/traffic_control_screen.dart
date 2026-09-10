import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/app_primary_button.dart';
import '../../../core/widgets/fade_slide_in.dart';
import 'traffic_control_providers.dart';

class TrafficControlScreen extends StatefulWidget {
  const TrafficControlScreen({super.key});

  @override
  State<TrafficControlScreen> createState() => _TrafficControlScreenState();
}

class _TrafficControlScreenState extends State<TrafficControlScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabController = TabController(length: 3, vsync: this);

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Traffic Control'),
        bottom: TabBar(
          controller: _tabController,
          tabs: const [Tab(text: 'Plate Check'), Tab(text: 'Vehicles'), Tab(text: 'Parking')],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: const [_PlateCheckTab(), _VehiclesTab(), _ParkingZonesTab()],
      ),
    );
  }
}

class _PlateCheckTab extends ConsumerStatefulWidget {
  const _PlateCheckTab();

  @override
  ConsumerState<_PlateCheckTab> createState() => _PlateCheckTabState();
}

class _PlateCheckTabState extends ConsumerState<_PlateCheckTab> {
  final _plateController = TextEditingController();
  bool _isSearching = false;
  Map<String, dynamic>? _result;
  String? _notFoundMessage;

  Future<void> _search() async {
    final plate = _plateController.text.trim();
    if (plate.isEmpty) return;
    setState(() {
      _isSearching = true;
      _result = null;
      _notFoundMessage = null;
    });
    final result = await ref.read(trafficControlApiProvider).checkPlate(plate);
    setState(() {
      _isSearching = false;
      if (result == null) {
        _notFoundMessage = 'No record found for "$plate"';
      } else {
        _result = result;
      }
    });
  }

  @override
  void dispose() {
    _plateController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final vehicle = _result?['vehicle'] as Map<String, dynamic>?;
    final owner = _result?['owner'] as Map<String, dynamic>?;

    return ListView(
      padding: const EdgeInsets.all(AppSpacing.lg),
      children: [
        TextField(
          controller: _plateController,
          decoration: const InputDecoration(labelText: 'Plate number', prefixIcon: Icon(Icons.search)),
          textCapitalization: TextCapitalization.characters,
          onSubmitted: (_) => _search(),
        ),
        const SizedBox(height: AppSpacing.lg),
        AppPrimaryButton(label: 'Check plate', isLoading: _isSearching, onPressed: _search),
        const SizedBox(height: AppSpacing.xl),
        if (_notFoundMessage != null)
          AppEmptyState(icon: Icons.search_off, title: _notFoundMessage!),
        if (vehicle != null)
          Card(
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.md),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('${vehicle['make'] ?? ''} ${vehicle['model'] ?? ''}'.trim(),
                      style: Theme.of(context).textTheme.titleMedium),
                  Text('Plate: ${vehicle['plate_number'] ?? ''}'),
                  if (vehicle['color'] != null) Text('Color: ${vehicle['color']}'),
                  if (owner != null) ...[
                    const Divider(height: AppSpacing.lg),
                    Text('Owner', style: Theme.of(context).textTheme.titleSmall),
                    Text(owner['name']?.toString() ?? 'Unknown'),
                    if (owner['contact'] != null) Text(owner['contact'].toString()),
                  ],
                ],
              ),
            ),
          ),
      ],
    );
  }
}

class _VehiclesTab extends ConsumerWidget {
  const _VehiclesTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final vehiclesAsync = ref.watch(vehiclesListProvider);

    return Scaffold(
      floatingActionButton: FloatingActionButton.small(
        onPressed: () => _showCreateSheet(context, ref),
        child: const Icon(Icons.add),
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(vehiclesListProvider.future),
        child: vehiclesAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(
            icon: Icons.error_outline,
            title: 'Could not load vehicles',
            message: err.toString(),
            iconColor: AppColors.danger,
          ),
          data: (vehicles) {
            if (vehicles.isEmpty) {
              return const AppEmptyState(icon: Icons.directions_car_outlined, title: 'No vehicles registered yet');
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: vehicles.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) {
                final v = vehicles[index];
                return FadeSlideIn(
                  delay: AppMotion.staggerStep * index,
                  child: Card(
                    child: ListTile(
                      leading: const Icon(Icons.directions_car_outlined),
                      title: Text(v.plateNumber),
                      subtitle: Text('${v.make} ${v.model} · ${v.color}'.trim()),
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
    final plate = TextEditingController();
    final make = TextEditingController();
    final model = TextEditingController();
    final color = TextEditingController();
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (sheetContext) => Padding(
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
            TextField(controller: plate, decoration: const InputDecoration(labelText: 'Plate number')),
            const SizedBox(height: AppSpacing.md),
            TextField(controller: make, decoration: const InputDecoration(labelText: 'Make')),
            const SizedBox(height: AppSpacing.md),
            TextField(controller: model, decoration: const InputDecoration(labelText: 'Model')),
            const SizedBox(height: AppSpacing.md),
            TextField(controller: color, decoration: const InputDecoration(labelText: 'Color')),
            const SizedBox(height: AppSpacing.lg),
            AppPrimaryButton(
              label: 'Register vehicle',
              onPressed: () async {
                if (plate.text.trim().isEmpty) return;
                await ref.read(trafficControlApiProvider).createVehicle(
                      plateNumber: plate.text.trim(),
                      make: make.text.trim(),
                      model: model.text.trim(),
                      color: color.text.trim(),
                    );
                ref.invalidate(vehiclesListProvider);
                if (sheetContext.mounted) Navigator.of(sheetContext).pop();
              },
            ),
          ],
        ),
      ),
    );
  }
}

class _ParkingZonesTab extends ConsumerWidget {
  const _ParkingZonesTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final zonesAsync = ref.watch(parkingZonesListProvider);

    return RefreshIndicator(
      onRefresh: () => ref.refresh(parkingZonesListProvider.future),
      child: zonesAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, st) => AppEmptyState(
          icon: Icons.error_outline,
          title: 'Could not load parking zones',
          message: err.toString(),
          iconColor: AppColors.danger,
        ),
        data: (zones) {
          if (zones.isEmpty) {
            return const AppEmptyState(icon: Icons.local_parking_outlined, title: 'No parking zones configured');
          }
          return ListView.separated(
            padding: const EdgeInsets.all(AppSpacing.lg),
            itemCount: zones.length,
            separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
            itemBuilder: (context, index) {
              final zone = zones[index];
              return FadeSlideIn(
                delay: AppMotion.staggerStep * index,
                child: Card(
                  child: ListTile(
                    leading: Icon(
                      Icons.local_parking_outlined,
                      color: zone.isOpen ? AppColors.success : AppColors.danger,
                    ),
                    title: Text(zone.name),
                    subtitle: Text('${zone.address} · ${zone.occupied}/${zone.capacity} occupied'),
                    trailing: Switch(
                      value: zone.isOpen,
                      onChanged: (open) async {
                        await ref.read(trafficControlApiProvider).setZoneOpen(zoneId: zone.id, open: open);
                        ref.invalidate(parkingZonesListProvider);
                      },
                    ),
                  ),
                ),
              );
            },
          );
        },
      ),
    );
  }
}
