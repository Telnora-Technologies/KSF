import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/app_primary_button.dart';
import '../../../core/widgets/fade_slide_in.dart';
import 'geofencing_providers.dart';

class GeofencingScreen extends StatefulWidget {
  const GeofencingScreen({super.key});

  @override
  State<GeofencingScreen> createState() => _GeofencingScreenState();
}

class _GeofencingScreenState extends State<GeofencingScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabController = TabController(length: 2, vsync: this);

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Geofencing'),
        bottom: TabBar(controller: _tabController, tabs: const [Tab(text: 'Zones'), Tab(text: 'Alerts')]),
      ),
      body: TabBarView(controller: _tabController, children: const [_ZonesTab(), _AlertsTab()]),
    );
  }
}

class _ZonesTab extends ConsumerWidget {
  const _ZonesTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final zonesAsync = ref.watch(geofenceZonesProvider);
    return Scaffold(
      floatingActionButton: FloatingActionButton.small(
        onPressed: () => _showCreateSheet(context, ref),
        child: const Icon(Icons.add),
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(geofenceZonesProvider.future),
        child: zonesAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(icon: Icons.error_outline, title: 'Could not load zones', message: '$err'),
          data: (zones) {
            if (zones.isEmpty) {
              return const AppEmptyState(icon: Icons.fence_outlined, title: 'No geofence zones yet');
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
                        Icons.fence_outlined,
                        color: zone.isRestricted ? AppColors.danger : AppColors.accent,
                      ),
                      title: Text(zone.name),
                      subtitle: Text(zone.description.isNotEmpty ? zone.description : zone.type),
                      onLongPress: () async {
                        await ref.read(geofencingApiProvider).deleteZone(zone.id);
                        ref.invalidate(geofenceZonesProvider);
                      },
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
    final name = TextEditingController();
    final description = TextEditingController();
    final lat = TextEditingController();
    final lng = TextEditingController();
    final radius = TextEditingController(text: '100');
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
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('New geofence zone (circle)', style: Theme.of(sheetContext).textTheme.titleLarge),
              const SizedBox(height: AppSpacing.lg),
              TextField(controller: name, decoration: const InputDecoration(labelText: 'Name')),
              const SizedBox(height: AppSpacing.md),
              TextField(controller: description, decoration: const InputDecoration(labelText: 'Description')),
              const SizedBox(height: AppSpacing.md),
              TextField(
                controller: lat,
                decoration: const InputDecoration(labelText: 'Center latitude'),
                keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
              ),
              const SizedBox(height: AppSpacing.md),
              TextField(
                controller: lng,
                decoration: const InputDecoration(labelText: 'Center longitude'),
                keyboardType: const TextInputType.numberWithOptions(decimal: true, signed: true),
              ),
              const SizedBox(height: AppSpacing.md),
              TextField(
                controller: radius,
                decoration: const InputDecoration(labelText: 'Radius (meters)'),
                keyboardType: TextInputType.number,
              ),
              const SizedBox(height: AppSpacing.lg),
              AppPrimaryButton(
                label: 'Create zone',
                onPressed: () async {
                  final latVal = double.tryParse(lat.text.trim());
                  final lngVal = double.tryParse(lng.text.trim());
                  final radiusVal = double.tryParse(radius.text.trim());
                  if (name.text.trim().isEmpty || latVal == null || lngVal == null || radiusVal == null) return;
                  await ref.read(geofencingApiProvider).createCircleZone(
                        name: name.text.trim(),
                        description: description.text.trim(),
                        centerLatitude: latVal,
                        centerLongitude: lngVal,
                        radius: radiusVal,
                      );
                  ref.invalidate(geofenceZonesProvider);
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

class _AlertsTab extends ConsumerWidget {
  const _AlertsTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final alertsAsync = ref.watch(unacknowledgedAlertsProvider);
    return RefreshIndicator(
      onRefresh: () => ref.refresh(unacknowledgedAlertsProvider.future),
      child: alertsAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, st) => AppEmptyState(icon: Icons.error_outline, title: 'Could not load alerts', message: '$err'),
        data: (alerts) {
          if (alerts.isEmpty) {
            return const AppEmptyState(icon: Icons.check_circle_outline, title: 'No unacknowledged alerts');
          }
          return ListView.separated(
            padding: const EdgeInsets.all(AppSpacing.lg),
            itemCount: alerts.length,
            separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
            itemBuilder: (context, index) {
              final alert = alerts[index];
              return FadeSlideIn(
                delay: AppMotion.staggerStep * index,
                child: Card(
                  child: ListTile(
                    leading: Icon(
                      alert.eventType == 'entry' ? Icons.login : Icons.logout,
                      color: AppColors.warning,
                    ),
                    title: Text('${alert.userName ?? 'User'} · ${alert.eventType}'),
                    subtitle: Text(
                      '${alert.geofenceName ?? 'Zone'}\n${DateFormat('MMM d, h:mm a').format(alert.createdAt)}',
                    ),
                    isThreeLine: true,
                    trailing: TextButton(
                      onPressed: () async {
                        await ref.read(geofencingApiProvider).acknowledgeAlert(alert.id);
                        ref.invalidate(unacknowledgedAlertsProvider);
                      },
                      child: const Text('Acknowledge'),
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
