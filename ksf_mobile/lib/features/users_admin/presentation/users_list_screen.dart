import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../../core/widgets/logout_action.dart';
import '../../../core/widgets/notification_bell_action.dart';
import '../../../core/widgets/skeleton_box.dart';
import '../../../core/widgets/status_badge.dart';
import 'create_user_screen.dart';
import 'users_admin_providers.dart';

class UsersListScreen extends ConsumerWidget {
  const UsersListScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final usersAsync = ref.watch(allUsersProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Users'), actions: const [NotificationBellAction(), LogoutAction()]),
      floatingActionButton: FloatingActionButton.extended(
        icon: const Icon(Icons.person_add_outlined),
        label: const Text('New user'),
        onPressed: () async {
          final created = await Navigator.of(context).push<bool>(
            MaterialPageRoute(builder: (_) => const CreateUserScreen()),
          );
          if (created == true) ref.invalidate(allUsersProvider);
        },
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(allUsersProvider.future),
        child: usersAsync.when(
          loading: () => ListView.separated(
            padding: const EdgeInsets.all(AppSpacing.lg),
            itemCount: 6,
            separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
            itemBuilder: (context, index) => const _UserRowSkeleton(),
          ),
          error: (err, st) => AppEmptyState(
            icon: Icons.error_outline,
            title: 'Could not load users',
            message: err.toString(),
            actionLabel: 'Retry',
            onAction: () => ref.invalidate(allUsersProvider),
            iconColor: AppColors.danger,
          ),
          data: (users) {
            if (users.isEmpty) {
              return const AppEmptyState(
                icon: Icons.people_outline,
                title: 'No users yet',
                message: 'Tap "New user" to create the first account.',
              );
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: users.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) {
                final user = users[index];
                return FadeSlideIn(
                  delay: AppMotion.staggerStep * index,
                  child: Card(
                    child: ListTile(
                      contentPadding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: 4),
                      leading: CircleAvatar(
                        backgroundColor: AppColors.accent.withValues(alpha: 0.12),
                        child: Text(
                          user.firstname.isNotEmpty ? user.firstname[0].toUpperCase() : '?',
                          style: const TextStyle(color: AppColors.accent, fontWeight: FontWeight.w700),
                        ),
                      ),
                      title: Text(user.fullName.isEmpty ? user.userName : user.fullName),
                      subtitle: Text(user.roleNames.join(', ')),
                      trailing: StatusBadge(
                        label: (user.status ?? 'active').toUpperCase(),
                        tone: (user.status ?? 'active') == 'active'
                            ? BadgeTone.success
                            : (user.status == 'suspended' ? BadgeTone.danger : BadgeTone.neutral),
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
}

class _UserRowSkeleton extends StatelessWidget {
  const _UserRowSkeleton();

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.md),
        child: Row(
          children: [
            const SkeletonBox(width: 40, height: 40, borderRadius: 20),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: const [
                  SkeletonBox(width: 140, height: 14),
                  SizedBox(height: 6),
                  SkeletonBox(width: 90, height: 12),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
