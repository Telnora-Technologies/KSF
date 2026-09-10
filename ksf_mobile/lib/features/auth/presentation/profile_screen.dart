import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/auth_state.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_primary_button.dart';

class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final authState = ref.watch(authStateProvider);
    final user = authState.user;
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Profile')),
      body: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          Center(
            child: Column(
              children: [
                CircleAvatar(
                  radius: 40,
                  backgroundColor: AppColors.accent.withValues(alpha: 0.12),
                  backgroundImage: user?.photo.isNotEmpty == true ? NetworkImage(user!.photo) : null,
                  child: user?.photo.isNotEmpty != true
                      ? Text(
                          user?.firstname.isNotEmpty == true ? user!.firstname[0].toUpperCase() : '?',
                          style: const TextStyle(fontSize: 28, color: AppColors.accent, fontWeight: FontWeight.w700),
                        )
                      : null,
                ),
                const SizedBox(height: AppSpacing.md),
                Text(user?.fullName ?? '', style: theme.textTheme.titleLarge),
                Text(user?.userName ?? '', style: theme.textTheme.bodyMedium?.copyWith(color: theme.hintColor)),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.xl),
          Card(
            child: Column(
              children: [
                ListTile(
                  leading: const Icon(Icons.badge_outlined),
                  title: const Text('Roles'),
                  subtitle: Text(
                    (user?.roleNames ?? []).map(_displayName).join(', ').ifEmpty('None assigned'),
                  ),
                ),
                if (authState.selectedRole != null)
                  ListTile(
                    leading: const Icon(Icons.check_circle_outline),
                    title: const Text('Active role'),
                    subtitle: Text(_displayName(authState.selectedRole!)),
                    trailing: (user?.roleNames.length ?? 0) > 1
                        ? TextButton(
                            onPressed: () => ref.read(authStateProvider.notifier).switchRole(),
                            child: const Text('Switch'),
                          )
                        : null,
                  ),
                if (user?.rank != null && user!.rank!.isNotEmpty)
                  ListTile(leading: const Icon(Icons.military_tech_outlined), title: const Text('Rank'), subtitle: Text(user.rank!)),
                if (user?.email != null && user!.email!.isNotEmpty)
                  ListTile(leading: const Icon(Icons.email_outlined), title: const Text('Email'), subtitle: Text(user.email!)),
                ListTile(
                  leading: const Icon(Icons.phone_outlined),
                  title: const Text('Contact'),
                  subtitle: Text(user?.contact ?? ''),
                ),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.lg),
          Card(
            child: ListTile(
              leading: const Icon(Icons.lock_outline),
              title: const Text('Change password'),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => _showChangePasswordSheet(context, ref),
            ),
          ),
          const SizedBox(height: AppSpacing.lg),
          OutlinedButton.icon(
            onPressed: () => ref.read(authStateProvider.notifier).logout(),
            icon: const Icon(Icons.logout, color: AppColors.danger),
            label: const Text('Logout', style: TextStyle(color: AppColors.danger)),
          ),
        ],
      ),
    );
  }

  String _displayName(String role) {
    return role
        .split('_')
        .map((w) => w.isEmpty ? w : '${w[0].toUpperCase()}${w.substring(1)}')
        .join(' ');
  }

  void _showChangePasswordSheet(BuildContext context, WidgetRef ref) {
    final oldController = TextEditingController();
    final newController = TextEditingController();
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (sheetContext) => _ChangePasswordSheet(oldController: oldController, newController: newController),
    );
  }
}

class _ChangePasswordSheet extends ConsumerStatefulWidget {
  const _ChangePasswordSheet({required this.oldController, required this.newController});

  final TextEditingController oldController;
  final TextEditingController newController;

  @override
  ConsumerState<_ChangePasswordSheet> createState() => _ChangePasswordSheetState();
}

class _ChangePasswordSheetState extends ConsumerState<_ChangePasswordSheet> {
  bool _isSubmitting = false;
  String? _error;

  Future<void> _submit() async {
    if (widget.oldController.text.isEmpty || widget.newController.text.length < 6) {
      setState(() => _error = 'Enter your current password and a new password (6+ characters)');
      return;
    }
    setState(() {
      _isSubmitting = true;
      _error = null;
    });
    try {
      await ref.read(authRepositoryProvider).changePassword(
            oldPassword: widget.oldController.text,
            newPassword: widget.newController.text,
          );
      if (mounted) {
        Navigator.of(context).pop();
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Password changed successfully')),
        );
      }
    } catch (e) {
      setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _isSubmitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(
        left: AppSpacing.lg,
        right: AppSpacing.lg,
        top: AppSpacing.lg,
        bottom: MediaQuery.of(context).viewInsets.bottom + AppSpacing.lg,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Change password', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: AppSpacing.lg),
          TextField(
            controller: widget.oldController,
            obscureText: true,
            decoration: const InputDecoration(labelText: 'Current password'),
          ),
          const SizedBox(height: AppSpacing.md),
          TextField(
            controller: widget.newController,
            obscureText: true,
            decoration: const InputDecoration(labelText: 'New password'),
          ),
          if (_error != null) ...[
            const SizedBox(height: AppSpacing.md),
            Text(_error!, style: const TextStyle(color: AppColors.danger)),
          ],
          const SizedBox(height: AppSpacing.lg),
          AppPrimaryButton(label: 'Update password', isLoading: _isSubmitting, onPressed: _submit),
        ],
      ),
    );
  }
}

extension _StringExt on String {
  String ifEmpty(String fallback) => isEmpty ? fallback : this;
}
