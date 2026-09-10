import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/lost_found_item.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/app_primary_button.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../../core/widgets/photo_picker_field.dart';
import '../../../core/widgets/status_badge.dart';
import 'lost_and_found_providers.dart';

class LostAndFoundScreen extends ConsumerWidget {
  const LostAndFoundScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final itemsAsync = ref.watch(lostAndFoundListProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Lost & Found')),
      floatingActionButton: FloatingActionButton.extended(
        icon: const Icon(Icons.inventory_2_outlined),
        label: const Text('Log item'),
        onPressed: () => _showCreateSheet(context, ref),
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(lostAndFoundListProvider.future),
        child: itemsAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(
            icon: Icons.error_outline,
            title: 'Could not load items',
            message: err.toString(),
            actionLabel: 'Retry',
            onAction: () => ref.invalidate(lostAndFoundListProvider),
            iconColor: AppColors.danger,
          ),
          data: (items) {
            if (items.isEmpty) {
              return const AppEmptyState(icon: Icons.inventory_2_outlined, title: 'No items logged yet');
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: items.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) {
                final item = items[index];
                return FadeSlideIn(
                  delay: AppMotion.staggerStep * index,
                  child: Card(
                    child: ListTile(
                      leading: const Icon(Icons.inventory_2_outlined),
                      title: Text(item.type),
                      subtitle: Text(item.description),
                      trailing: StatusBadge(
                        label: item.isClaimed ? 'Claimed' : 'Unclaimed',
                        tone: item.isClaimed ? BadgeTone.success : BadgeTone.warning,
                      ),
                      onTap: item.isClaimed ? null : () => _showClaimSheet(context, ref, item),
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

  void _showClaimSheet(BuildContext context, WidgetRef ref, LostFoundItem item) {
    final name = TextEditingController();
    final phone = TextEditingController();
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
            Text('Claim item', style: Theme.of(sheetContext).textTheme.titleLarge),
            const SizedBox(height: AppSpacing.lg),
            TextField(controller: name, decoration: const InputDecoration(labelText: "Claimant's name")),
            const SizedBox(height: AppSpacing.md),
            TextField(controller: phone, decoration: const InputDecoration(labelText: 'Phone number')),
            const SizedBox(height: AppSpacing.lg),
            AppPrimaryButton(
              label: 'Confirm claim',
              onPressed: () async {
                if (name.text.trim().isEmpty || phone.text.trim().isEmpty) return;
                await ref.read(lostAndFoundApiProvider).claim(
                      id: item.id,
                      name: name.text.trim(),
                      phone: phone.text.trim(),
                    );
                ref.invalidate(lostAndFoundListProvider);
                if (sheetContext.mounted) Navigator.of(sheetContext).pop();
              },
            ),
          ],
        ),
      ),
    );
  }

  void _showCreateSheet(BuildContext context, WidgetRef ref) {
    final type = TextEditingController();
    final description = TextEditingController();
    final address = TextEditingController();
    String photo = '';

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
              Text('Log found item', style: Theme.of(sheetContext).textTheme.titleLarge),
              const SizedBox(height: AppSpacing.lg),
              TextField(controller: type, decoration: const InputDecoration(labelText: 'Item type (e.g. Phone)')),
              const SizedBox(height: AppSpacing.md),
              TextField(controller: description, decoration: const InputDecoration(labelText: 'Description'), maxLines: 2),
              const SizedBox(height: AppSpacing.md),
              TextField(controller: address, decoration: const InputDecoration(labelText: 'Location found (optional)')),
              const SizedBox(height: AppSpacing.md),
              PhotoPickerField(onChanged: (b64) => setSheetState(() => photo = b64)),
              const SizedBox(height: AppSpacing.lg),
              AppPrimaryButton(
                label: 'Log item',
                onPressed: () async {
                  if (type.text.trim().isEmpty || description.text.trim().isEmpty || photo.isEmpty) return;
                  await ref.read(lostAndFoundApiProvider).create(
                        type: type.text.trim(),
                        description: description.text.trim(),
                        photo: photo,
                        addressName: address.text.trim(),
                      );
                  ref.invalidate(lostAndFoundListProvider);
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
