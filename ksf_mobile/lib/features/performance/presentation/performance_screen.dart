import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/fade_slide_in.dart';
import 'performance_providers.dart';

class PerformanceScreen extends ConsumerWidget {
  const PerformanceScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final reportsAsync = ref.watch(allUnitsPerformanceProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Performance')),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(allUnitsPerformanceProvider.future),
        child: reportsAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(
            icon: Icons.error_outline,
            title: 'Could not load performance data',
            message: err.toString(),
            iconColor: AppColors.danger,
          ),
          data: (reports) {
            if (reports.isEmpty) {
              return const AppEmptyState(icon: Icons.insights_outlined, title: 'No performance data yet');
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: reports.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) {
                final report = reports[index];
                return FadeSlideIn(
                  delay: AppMotion.staggerStep * index,
                  child: Card(
                    child: ExpansionTile(
                      leading: const Icon(Icons.insights_outlined),
                      title: Text(report.unitName),
                      subtitle: Text(
                        '${report.memberCount} members · avg score ${report.averagePerformanceScore.toStringAsFixed(0)}',
                      ),
                      children: [
                        for (final member in report.members)
                          ListTile(
                            title: Text(member.userName ?? 'Member'),
                            subtitle: Text(
                              'Score ${member.performanceScore.toStringAsFixed(0)} · '
                              'Attendance ${member.attendanceRate.toStringAsFixed(0)}%',
                            ),
                          ),
                      ],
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
}
