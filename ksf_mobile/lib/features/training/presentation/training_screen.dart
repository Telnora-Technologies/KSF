import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/auth/auth_state.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/app_primary_button.dart';
import '../../../core/widgets/fade_slide_in.dart';
import 'training_providers.dart';

class TrainingScreen extends ConsumerWidget {
  const TrainingScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final trainingAsync = ref.watch(trainingListProvider);
    final isAdmin = ref.watch(authStateProvider).selectedRole == 'admin';

    return Scaffold(
      appBar: AppBar(title: const Text('Training')),
      floatingActionButton: isAdmin
          ? FloatingActionButton.extended(
              icon: const Icon(Icons.add),
              label: const Text('New material'),
              onPressed: () => _showCreateSheet(context, ref),
            )
          : null,
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(trainingListProvider.future),
        child: trainingAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(
            icon: Icons.error_outline,
            title: 'Could not load training material',
            message: err.toString(),
            iconColor: AppColors.danger,
          ),
          data: (records) {
            if (records.isEmpty) {
              return const AppEmptyState(icon: Icons.school_outlined, title: 'No training material yet');
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: records.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) {
                final record = records[index];
                return FadeSlideIn(
                  delay: AppMotion.staggerStep * index,
                  child: Card(
                    child: ListTile(
                      leading: Icon(_iconFor(record.type)),
                      title: Text(record.title),
                      subtitle: Text(
                        record.type == 'text'
                            ? record.message
                            : '${record.type} · ${DateFormat('MMM d, yyyy').format(record.createdAt)}',
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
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

  IconData _iconFor(String type) {
    switch (type) {
      case 'audio':
        return Icons.graphic_eq;
      case 'video':
        return Icons.play_circle_outline;
      case 'document':
        return Icons.description_outlined;
      default:
        return Icons.article_outlined;
    }
  }

  void _showCreateSheet(BuildContext context, WidgetRef ref) {
    final title = TextEditingController();
    final message = TextEditingController();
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
            Text('New training material', style: Theme.of(sheetContext).textTheme.titleLarge),
            const SizedBox(height: AppSpacing.sm),
            Text(
              'Only text content is supported in this build.',
              style: Theme.of(sheetContext).textTheme.bodySmall?.copyWith(color: AppColors.warning),
            ),
            const SizedBox(height: AppSpacing.lg),
            TextField(controller: title, decoration: const InputDecoration(labelText: 'Title')),
            const SizedBox(height: AppSpacing.md),
            TextField(
              controller: message,
              decoration: const InputDecoration(labelText: 'Content'),
              maxLines: 5,
            ),
            const SizedBox(height: AppSpacing.lg),
            AppPrimaryButton(
              label: 'Publish',
              onPressed: () async {
                if (title.text.trim().isEmpty || message.text.trim().isEmpty) return;
                await ref.read(trainingApiProvider).createTextTraining(
                      title: title.text.trim(),
                      message: message.text.trim(),
                    );
                ref.invalidate(trainingListProvider);
                if (sheetContext.mounted) Navigator.of(sheetContext).pop();
              },
            ),
          ],
        ),
      ),
    );
  }
}
