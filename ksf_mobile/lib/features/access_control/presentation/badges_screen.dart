import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/badge.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../../core/widgets/status_badge.dart';
import 'badges_providers.dart';
import 'create_badge_screen.dart';

class BadgesScreen extends ConsumerWidget {
  const BadgesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final badgesAsync = ref.watch(badgesListProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Entry Badges')),
      floatingActionButton: FloatingActionButton.extended(
        icon: const Icon(Icons.badge_outlined),
        label: const Text('New badge'),
        onPressed: () async {
          final created = await Navigator.of(context).push<bool>(
            MaterialPageRoute(builder: (_) => const CreateBadgeScreen()),
          );
          if (created == true) ref.invalidate(badgesListProvider);
        },
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(badgesListProvider.future),
        child: badgesAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(
            icon: Icons.error_outline,
            title: 'Could not load badges',
            message: err.toString(),
            actionLabel: 'Retry',
            onAction: () => ref.invalidate(badgesListProvider),
            iconColor: AppColors.danger,
          ),
          data: (badges) {
            if (badges.isEmpty) {
              return const AppEmptyState(
                icon: Icons.badge_outlined,
                title: 'No badges issued yet',
              );
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: badges.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) => FadeSlideIn(
                delay: AppMotion.staggerStep * index,
                child: _BadgeCard(badge: badges[index]),
              ),
            );
          },
        ),
      ),
    );
  }
}

class _BadgeCard extends ConsumerWidget {
  const _BadgeCard({required this.badge});

  final EntryBadge badge;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Card(
      child: ListTile(
        leading: const Icon(Icons.badge_outlined),
        title: Text(badge.fullName),
        subtitle: Text('${badge.badgeNumber.isEmpty ? 'Pending #' : badge.badgeNumber} · ${badge.accessType}'),
        trailing: StatusBadge(label: badge.status, tone: _toneFor(badge.status)),
        onTap: () => _showActions(context, ref),
      ),
    );
  }

  BadgeTone _toneFor(String status) {
    switch (status) {
      case 'active':
        return BadgeTone.success;
      case 'revoked':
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
                await ref.read(badgesApiProvider).revoke(badge.id);
                ref.invalidate(badgesListProvider);
                if (sheetContext.mounted) Navigator.of(sheetContext).pop();
              },
            ),
            ListTile(
              leading: const Icon(Icons.check_circle_outline, color: AppColors.success),
              title: const Text('Activate'),
              onTap: () async {
                await ref.read(badgesApiProvider).activate(badge.id);
                ref.invalidate(badgesListProvider);
                if (sheetContext.mounted) Navigator.of(sheetContext).pop();
              },
            ),
            ListTile(
              leading: const Icon(Icons.report_outlined, color: AppColors.warning),
              title: const Text('Report lost'),
              onTap: () async {
                await ref.read(badgesApiProvider).reportLost(badge.id);
                ref.invalidate(badgesListProvider);
                if (sheetContext.mounted) Navigator.of(sheetContext).pop();
              },
            ),
          ],
        ),
      ),
    );
  }
}
