import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/app_primary_button.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../../core/widgets/logout_action.dart';
import '../../../core/widgets/notification_bell_action.dart';
import '../../users_admin/presentation/users_admin_providers.dart';
import 'units_providers.dart';

class UnitsScreen extends ConsumerWidget {
  const UnitsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final unitsAsync = ref.watch(unitsListProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Units'), actions: const [NotificationBellAction(), LogoutAction()]),
      floatingActionButton: FloatingActionButton.extended(
        icon: const Icon(Icons.add),
        label: const Text('New unit'),
        onPressed: () => _showCreateUnitSheet(context, ref),
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(unitsListProvider.future),
        child: unitsAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(
            icon: Icons.error_outline,
            title: 'Could not load units',
            message: err.toString(),
            actionLabel: 'Retry',
            onAction: () => ref.invalidate(unitsListProvider),
            iconColor: AppColors.danger,
          ),
          data: (units) {
            if (units.isEmpty) {
              return const AppEmptyState(
                icon: Icons.groups_outlined,
                title: 'No units yet',
                message: 'Tap "New unit" to create the first operational unit.',
              );
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: units.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) {
                final unit = units[index];
                return FadeSlideIn(
                  delay: AppMotion.staggerStep * index,
                  child: Card(
                    child: ListTile(
                      title: Text(unit.name),
                      subtitle: Text(
                        unit.unitHeadName != null
                            ? 'Head: ${unit.unitHeadName} · ${unit.userCount} members'
                            : 'No unit head assigned · ${unit.userCount} members',
                      ),
                      trailing: TextButton(
                        onPressed: () => _showAssignHeadSheet(context, ref, unit.id),
                        child: Text(unit.unitHeadId == null ? 'Assign head' : 'Change head'),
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

  void _showCreateUnitSheet(BuildContext context, WidgetRef ref) {
    final nameController = TextEditingController();
    final descController = TextEditingController();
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
            Text('New unit', style: Theme.of(sheetContext).textTheme.titleLarge),
            const SizedBox(height: AppSpacing.lg),
            TextField(controller: nameController, decoration: const InputDecoration(labelText: 'Unit name')),
            const SizedBox(height: AppSpacing.md),
            TextField(controller: descController, decoration: const InputDecoration(labelText: 'Description')),
            const SizedBox(height: AppSpacing.lg),
            AppPrimaryButton(
              label: 'Create',
              onPressed: () async {
                if (nameController.text.trim().isEmpty) return;
                await ref.read(unitsApiProvider).createUnit(
                      name: nameController.text.trim(),
                      description: descController.text.trim(),
                    );
                ref.invalidate(unitsListProvider);
                if (sheetContext.mounted) Navigator.of(sheetContext).pop();
              },
            ),
          ],
        ),
      ),
    );
  }

  void _showAssignHeadSheet(BuildContext context, WidgetRef ref, int unitId) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (sheetContext) => Consumer(
        builder: (context, sheetRef, _) {
          final usersAsync = sheetRef.watch(allUsersProvider);
          return SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text('Assign unit head', style: Theme.of(context).textTheme.titleLarge),
                  const SizedBox(height: AppSpacing.md),
                  ConstrainedBox(
                    constraints: const BoxConstraints(maxHeight: 360),
                    child: usersAsync.when(
                      loading: () => const Center(child: CircularProgressIndicator()),
                      error: (err, st) => Text('$err'),
                      data: (users) => ListView.builder(
                        shrinkWrap: true,
                        itemCount: users.length,
                        itemBuilder: (context, index) {
                          final user = users[index];
                          return ListTile(
                            title: Text(user.fullName),
                            subtitle: Text(user.roleNames.join(', ')),
                            onTap: () async {
                              await sheetRef
                                  .read(unitsApiProvider)
                                  .assignUnitHead(unitId: unitId, userId: user.id);
                              sheetRef.invalidate(unitsListProvider);
                              if (context.mounted) Navigator.of(context).pop();
                            },
                          );
                        },
                      ),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}
