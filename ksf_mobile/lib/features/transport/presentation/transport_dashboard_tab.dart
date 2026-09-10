import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import 'transport_providers.dart';

class TransportDashboardTab extends ConsumerWidget {
  const TransportDashboardTab({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final programsAsync = ref.watch(programsListProvider);
    final selectedProgramId = ref.watch(selectedProgramIdProvider);
    final overviewAsync = ref.watch(dashboardOverviewProvider);

    return ListView(
      padding: const EdgeInsets.all(AppSpacing.lg),
      children: [
        programsAsync.when(
          loading: () => const LinearProgressIndicator(),
          error: (err, st) => Text('Could not load programs: $err'),
          data: (programs) {
            if (programs.isEmpty) {
              return const AppEmptyState(icon: Icons.event_outlined, title: 'No programs yet');
            }
            return DropdownButtonFormField<int>(
              initialValue: selectedProgramId ?? programs.first.id,
              decoration: const InputDecoration(labelText: 'Program'),
              items: programs.map((p) => DropdownMenuItem(value: p.id, child: Text(p.name))).toList(),
              onChanged: (v) => ref.read(selectedProgramIdProvider.notifier).state = v,
            );
          },
        ),
        const SizedBox(height: AppSpacing.lg),
        overviewAsync.when(
          loading: () => const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator())),
          error: (err, st) => Text('Could not load dashboard: $err', style: const TextStyle(color: AppColors.danger)),
          data: (overview) {
            if (overview == null) {
              return const AppEmptyState(icon: Icons.dashboard_outlined, title: 'Select a program to see its overview');
            }
            return GridView.count(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              crossAxisCount: 2,
              mainAxisSpacing: AppSpacing.md,
              crossAxisSpacing: AppSpacing.md,
              childAspectRatio: 1.4,
              children: [
                _StatCard(label: 'Routes', value: '${overview.totalRoutes}', icon: Icons.route_outlined),
                _StatCard(
                  label: 'Coverage',
                  value: '${overview.coveragePercentage.toStringAsFixed(0)}%',
                  icon: Icons.pie_chart_outline,
                ),
                _StatCard(
                  label: 'Attendance',
                  value: '${overview.totalConfirmedAttendance}/${overview.totalExpectedAttendance}',
                  icon: Icons.groups_outlined,
                ),
                _StatCard(label: 'Active Vehicles', value: '${overview.activeVehicles}', icon: Icons.directions_bus_outlined),
                _StatCard(
                  label: 'Routes Needing Action',
                  value: '${overview.routesRequiringAction}',
                  icon: Icons.warning_amber_rounded,
                  color: overview.routesRequiringAction > 0 ? AppColors.warning : AppColors.success,
                ),
                _StatCard(
                  label: 'Open Alerts',
                  value: '${overview.openAlerts}',
                  icon: Icons.notification_important_outlined,
                  color: overview.openAlerts > 0 ? AppColors.danger : AppColors.success,
                ),
              ],
            );
          },
        ),
      ],
    );
  }
}

class _StatCard extends StatelessWidget {
  const _StatCard({required this.label, required this.value, required this.icon, this.color});

  final String label;
  final String value;
  final IconData icon;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.md),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, color: color ?? AppColors.accent),
            const SizedBox(height: AppSpacing.xs),
            Text(value, style: Theme.of(context).textTheme.titleLarge),
            Text(label, style: Theme.of(context).textTheme.bodySmall),
          ],
        ),
      ),
    );
  }
}
