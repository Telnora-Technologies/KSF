import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/auth_state.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/fade_slide_in.dart';

const _roleIcons = <String, IconData>{
  'gideon': Icons.military_tech_outlined,
  'admin': Icons.admin_panel_settings_outlined,
  'unit_head': Icons.groups_outlined,
  'team_member': Icons.badge_outlined,
  'monitoring_evaluation': Icons.insights_outlined,
  'surveillance': Icons.visibility_outlined,
  'traffic_unit': Icons.traffic_outlined,
  'crowd_control': Icons.groups_2_outlined,
  'access_control': Icons.lock_outline,
  'quick_response': Icons.emergency_outlined,
  'transport_lead': Icons.local_shipping_outlined,
  'transport_dispatcher': Icons.support_agent_outlined,
  'transport_coordinator': Icons.route_outlined,
};

/// Shown when a logged-in user holds more than one role — mirrors the RN
/// app's roleSelector: pick which "hat" to operate under this session.
class RoleSelectionScreen extends ConsumerWidget {
  const RoleSelectionScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final user = ref.watch(authStateProvider).user;
    final roles = user?.roleNames ?? [];

    return Scaffold(
      appBar: AppBar(title: const Text('Select your role')),
      body: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          FadeSlideIn(
            duration: AppMotion.medium,
            child: Text(
              'You hold more than one role. Choose which one to use right now.',
              style: theme.textTheme.bodyMedium?.copyWith(color: theme.hintColor),
            ),
          ),
          const SizedBox(height: AppSpacing.lg),
          for (var i = 0; i < roles.length; i++)
            Padding(
              padding: const EdgeInsets.only(bottom: AppSpacing.sm),
              child: FadeSlideIn(
                delay: AppMotion.staggerStep * i,
                child: _RoleCard(
                  role: roles[i],
                  onTap: () => ref.read(authStateProvider.notifier).selectRole(roles[i]),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _RoleCard extends StatefulWidget {
  const _RoleCard({required this.role, required this.onTap});

  final String role;
  final VoidCallback onTap;

  @override
  State<_RoleCard> createState() => _RoleCardState();
}

class _RoleCardState extends State<_RoleCard> {
  double _scale = 1;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final icon = _roleIcons[widget.role] ?? Icons.security_outlined;

    return GestureDetector(
      onTapDown: (_) => setState(() => _scale = 0.98),
      onTapUp: (_) => setState(() => _scale = 1),
      onTapCancel: () => setState(() => _scale = 1),
      onTap: widget.onTap,
      child: AnimatedScale(
        scale: _scale,
        duration: AppMotion.fast,
        child: Card(
          child: Padding(
            padding: const EdgeInsets.all(AppSpacing.md),
            child: Row(
              children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: BoxDecoration(
                    color: AppColors.accent.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Icon(icon, color: AppColors.accent, size: 22),
                ),
                const SizedBox(width: AppSpacing.md),
                Expanded(
                  child: Text(_displayName(widget.role), style: theme.textTheme.titleMedium),
                ),
                Icon(Icons.chevron_right, color: theme.hintColor),
              ],
            ),
          ),
        ),
      ),
    );
  }

  String _displayName(String role) {
    return role
        .split('_')
        .map((w) => w.isEmpty ? w : '${w[0].toUpperCase()}${w.substring(1)}')
        .join(' ');
  }
}
