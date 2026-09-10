import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/app_primary_button.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../../core/widgets/status_badge.dart';
import 'blacklist_providers.dart';

/// Admin, Gideon, or Monitoring & Evaluation only (backend-enforced via
/// AuthMiddlewareAdminOrGideonOrMonitoring on the whole /blacklist router).
class BlacklistScreen extends ConsumerWidget {
  const BlacklistScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final entriesAsync = ref.watch(blacklistListProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Blacklist')),
      floatingActionButton: FloatingActionButton.extended(
        icon: const Icon(Icons.person_off_outlined),
        label: const Text('Add entry'),
        onPressed: () => _showCreateSheet(context, ref),
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(blacklistListProvider.future),
        child: entriesAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(
            icon: Icons.error_outline,
            title: 'Could not load blacklist',
            message: err.toString(),
            actionLabel: 'Retry',
            onAction: () => ref.invalidate(blacklistListProvider),
            iconColor: AppColors.danger,
          ),
          data: (entries) {
            if (entries.isEmpty) {
              return const AppEmptyState(icon: Icons.verified_user_outlined, title: 'Blacklist is empty');
            }
            return ListView.builder(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: entries.length + 1,
              itemBuilder: (context, index) {
                if (index == 0) {
                  return Padding(
                    padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                    child: Text(
                      'Long-press an entry to remove it',
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(color: Theme.of(context).hintColor),
                    ),
                  );
                }
                final entry = entries[index - 1];
                return Padding(
                  padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                  child: FadeSlideIn(
                    delay: AppMotion.staggerStep * (index - 1),
                    child: Card(
                      child: ListTile(
                        leading: const Icon(Icons.person_off_outlined, color: AppColors.danger),
                        title: Text(entry.name),
                        subtitle: Text('${entry.blacklistType} · ${entry.reason}'),
                        trailing: StatusBadge(
                          label: entry.threatLevel,
                          tone: _toneFor(entry.threatLevel),
                        ),
                        onLongPress: () async {
                          await ref.read(blacklistApiProvider).remove(entry.id);
                          ref.invalidate(blacklistListProvider);
                        },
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

  BadgeTone _toneFor(String threatLevel) {
    switch (threatLevel) {
      case 'Critical':
      case 'High':
        return BadgeTone.danger;
      case 'Medium':
        return BadgeTone.warning;
      default:
        return BadgeTone.neutral;
    }
  }

  void _showCreateSheet(BuildContext context, WidgetRef ref) {
    final name = TextEditingController();
    final reason = TextEditingController();
    final contact = TextEditingController();
    String blacklistType = 'person';
    String threatLevel = 'Low';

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
              Text('Add to blacklist', style: Theme.of(sheetContext).textTheme.titleLarge),
              const SizedBox(height: AppSpacing.lg),
              TextField(controller: name, decoration: const InputDecoration(labelText: 'Name')),
              const SizedBox(height: AppSpacing.md),
              TextField(controller: contact, decoration: const InputDecoration(labelText: 'Contact (optional)')),
              const SizedBox(height: AppSpacing.md),
              TextField(controller: reason, decoration: const InputDecoration(labelText: 'Reason'), maxLines: 2),
              const SizedBox(height: AppSpacing.md),
              Wrap(
                spacing: AppSpacing.sm,
                children: ['person', 'vehicle', 'company'].map((type) {
                  return ChoiceChip(
                    label: Text(type),
                    selected: blacklistType == type,
                    onSelected: (_) => setSheetState(() => blacklistType = type),
                  );
                }).toList(),
              ),
              const SizedBox(height: AppSpacing.md),
              Wrap(
                spacing: AppSpacing.sm,
                children: ['Low', 'Medium', 'High', 'Critical'].map((level) {
                  return ChoiceChip(
                    label: Text(level),
                    selected: threatLevel == level,
                    onSelected: (_) => setSheetState(() => threatLevel = level),
                  );
                }).toList(),
              ),
              const SizedBox(height: AppSpacing.lg),
              AppPrimaryButton(
                label: 'Add to blacklist',
                onPressed: () async {
                  if (name.text.trim().isEmpty || reason.text.trim().isEmpty) return;
                  await ref.read(blacklistApiProvider).create(
                        name: name.text.trim(),
                        reason: reason.text.trim(),
                        blacklistType: blacklistType,
                        contact: contact.text.trim(),
                        threatLevel: threatLevel,
                      );
                  ref.invalidate(blacklistListProvider);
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
