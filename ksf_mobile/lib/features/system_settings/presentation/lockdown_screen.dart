import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../data/system_settings_api.dart';

final systemSettingsApiProvider = Provider<SystemSettingsApi>((ref) => SystemSettingsApi());

final lockdownStatusProvider = FutureProvider.autoDispose<bool>((ref) {
  return ref.watch(systemSettingsApiProvider).getLockdownStatus();
});

class LockdownScreen extends ConsumerWidget {
  const LockdownScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final statusAsync = ref.watch(lockdownStatusProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('System Lockdown')),
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.xl),
          child: statusAsync.when(
            loading: () => const CircularProgressIndicator(),
            error: (err, st) => Text('Could not load status: $err', style: const TextStyle(color: AppColors.danger)),
            data: (isLockedDown) => Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(
                  isLockedDown ? Icons.lock_outline : Icons.lock_open_outlined,
                  size: 64,
                  color: isLockedDown ? AppColors.danger : AppColors.success,
                ),
                const SizedBox(height: AppSpacing.lg),
                Text(
                  isLockedDown ? 'System is in LOCKDOWN' : 'System is operating normally',
                  style: Theme.of(context).textTheme.titleLarge,
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: AppSpacing.sm),
                Text(
                  isLockedDown
                      ? 'Only Admin, Gideon, and Unit Heads can access the system while locked down.'
                      : 'All authenticated users have normal access.',
                  style: Theme.of(context).textTheme.bodyMedium,
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: AppSpacing.xl),
                FilledButton(
                  style: isLockedDown ? null : FilledButton.styleFrom(backgroundColor: AppColors.danger),
                  onPressed: () async {
                    final confirmed = await showDialog<bool>(
                      context: context,
                      builder: (dialogContext) => AlertDialog(
                        title: Text(isLockedDown ? 'Lift lockdown?' : 'Lock down the system?'),
                        content: Text(
                          isLockedDown
                              ? 'This restores normal access for all users.'
                              : 'This immediately restricts access to Admin, Gideon, and Unit Heads only.',
                        ),
                        actions: [
                          TextButton(onPressed: () => Navigator.of(dialogContext).pop(false), child: const Text('Cancel')),
                          FilledButton(onPressed: () => Navigator.of(dialogContext).pop(true), child: const Text('Confirm')),
                        ],
                      ),
                    );
                    if (confirmed == true) {
                      await ref.read(systemSettingsApiProvider).setLockdown(!isLockedDown);
                      ref.invalidate(lockdownStatusProvider);
                    }
                  },
                  child: Text(isLockedDown ? 'Lift lockdown' : 'Activate lockdown'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
