import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/vip_pass.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../../core/widgets/status_badge.dart';
import 'create_vip_pass_screen.dart';
import 'vip_passes_providers.dart';

class VipPassesScreen extends ConsumerWidget {
  const VipPassesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final passesAsync = ref.watch(vipPassesListProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('VIP Passes')),
      floatingActionButton: FloatingActionButton.extended(
        icon: const Icon(Icons.star_outline),
        label: const Text('New pass'),
        onPressed: () async {
          final created = await Navigator.of(context).push<bool>(
            MaterialPageRoute(builder: (_) => const CreateVipPassScreen()),
          );
          if (created == true) ref.invalidate(vipPassesListProvider);
        },
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(vipPassesListProvider.future),
        child: passesAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(
            icon: Icons.error_outline,
            title: 'Could not load VIP passes',
            message: err.toString(),
            actionLabel: 'Retry',
            onAction: () => ref.invalidate(vipPassesListProvider),
            iconColor: AppColors.danger,
          ),
          data: (passes) {
            if (passes.isEmpty) {
              return const AppEmptyState(icon: Icons.star_outline, title: 'No VIP passes issued yet');
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: passes.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) => FadeSlideIn(
                delay: AppMotion.staggerStep * index,
                child: _VipPassCard(pass: passes[index]),
              ),
            );
          },
        ),
      ),
    );
  }
}

class _VipPassCard extends ConsumerWidget {
  const _VipPassCard({required this.pass});

  final VipPass pass;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Card(
      child: ListTile(
        leading: const Icon(Icons.star_outline, color: AppColors.warning),
        title: Text(pass.fullName),
        subtitle: Text(pass.passNumber.isEmpty ? 'Pending #' : pass.passNumber),
        trailing: StatusBadge(label: pass.status, tone: _toneFor(pass.status)),
        onTap: () => _showActions(context, ref),
      ),
    );
  }

  BadgeTone _toneFor(String status) {
    switch (status) {
      case 'active':
        return BadgeTone.success;
      case 'revoked':
      case 'suspended':
        return BadgeTone.danger;
      case 'expired':
        return BadgeTone.neutral;
      default:
        return BadgeTone.warning;
    }
  }

  void _showActions(BuildContext context, WidgetRef ref) {
    showModalBottomSheet(
      context: context,
      builder: (sheetContext) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.block, color: AppColors.danger),
              title: const Text('Revoke'),
              onTap: () async {
                await ref.read(vipPassesApiProvider).revoke(pass.id);
                ref.invalidate(vipPassesListProvider);
                if (sheetContext.mounted) Navigator.of(sheetContext).pop();
              },
            ),
            ListTile(
              leading: const Icon(Icons.check_circle_outline, color: AppColors.success),
              title: const Text('Activate'),
              onTap: () async {
                await ref.read(vipPassesApiProvider).activate(pass.id);
                ref.invalidate(vipPassesListProvider);
                if (sheetContext.mounted) Navigator.of(sheetContext).pop();
              },
            ),
            ListTile(
              leading: const Icon(Icons.report_outlined, color: AppColors.warning),
              title: const Text('Report lost'),
              onTap: () async {
                await ref.read(vipPassesApiProvider).reportLost(pass.id);
                ref.invalidate(vipPassesListProvider);
                if (sheetContext.mounted) Navigator.of(sheetContext).pop();
              },
            ),
          ],
        ),
      ),
    );
  }
}
