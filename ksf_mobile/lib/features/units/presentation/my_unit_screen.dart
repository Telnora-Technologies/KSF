import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/auth_state.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../../core/widgets/logout_action.dart';
import '../../../core/widgets/notification_bell_action.dart';
import 'units_providers.dart';

/// For Unit Heads: finds the unit they lead (Units.unit_head_id == self)
/// then lists its members via GET /units/user/{unitId}.
class MyUnitScreen extends ConsumerWidget {
  const MyUnitScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final currentUserId = ref.watch(authStateProvider).user?.id;
    final unitsAsync = ref.watch(unitsListProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('My Unit'), actions: const [NotificationBellAction(), LogoutAction()]),
      body: unitsAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, st) => AppEmptyState(
          icon: Icons.error_outline,
          title: 'Could not load your unit',
          message: err.toString(),
          actionLabel: 'Retry',
          onAction: () => ref.invalidate(unitsListProvider),
          iconColor: AppColors.danger,
        ),
        data: (units) {
          final matches = units.where((u) => u.unitHeadId == currentUserId);
          final myUnit = matches.isEmpty ? null : matches.first;
          if (myUnit == null) {
            return const AppEmptyState(
              icon: Icons.groups_outlined,
              title: 'No unit assigned to you as head',
              message: 'Contact your administrator if this looks wrong.',
            );
          }
          return _MemberList(unitId: myUnit.id, unitName: myUnit.name);
        },
      ),
    );
  }
}

class _MemberList extends ConsumerWidget {
  const _MemberList({required this.unitId, required this.unitName});

  final int unitId;
  final String unitName;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final membersAsync = ref.watch(unitMembersProvider(unitId));

    return RefreshIndicator(
      onRefresh: () => ref.refresh(unitMembersProvider(unitId).future),
      child: membersAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, st) => AppEmptyState(
          icon: Icons.error_outline,
          title: 'Could not load members',
          message: err.toString(),
          iconColor: AppColors.danger,
        ),
        data: (members) {
          if (members.isEmpty) {
            return AppEmptyState(
              icon: Icons.person_off_outlined,
              title: 'No members in $unitName yet',
            );
          }
          return ListView(
            padding: const EdgeInsets.all(AppSpacing.lg),
            children: [
              Text(unitName, style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: AppSpacing.md),
              for (var i = 0; i < members.length; i++)
                Padding(
                  padding: const EdgeInsets.only(bottom: AppSpacing.sm),
                  child: FadeSlideIn(
                    delay: AppMotion.staggerStep * i,
                    child: Card(
                      child: ListTile(
                        leading: CircleAvatar(
                          backgroundColor: AppColors.accent.withValues(alpha: 0.12),
                          child: Text(
                            members[i].firstname.isNotEmpty ? members[i].firstname[0].toUpperCase() : '?',
                            style: const TextStyle(color: AppColors.accent, fontWeight: FontWeight.w700),
                          ),
                        ),
                        title: Text(members[i].fullName),
                        subtitle: Text(members[i].roleNames.join(', ')),
                      ),
                    ),
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}
