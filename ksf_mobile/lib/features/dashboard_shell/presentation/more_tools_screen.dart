import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/auth_state.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../access_control/presentation/badges_screen.dart';
import '../../access_control/presentation/vip_passes_screen.dart';
import '../../ai_assistance/presentation/ai_assistant_screen.dart';
import '../../chat/presentation/conversations_list_screen.dart';
import '../../lost_and_found/presentation/lost_and_found_screen.dart';
import '../../lost_pass_request/presentation/lost_pass_request_screen.dart';
import '../../traffic_control/presentation/traffic_control_screen.dart';
import '../../training/presentation/training_screen.dart';
import '../../units/presentation/my_unit_screen.dart';

class _ToolTile {
  final String label;
  final IconData icon;
  final Widget screen;
  const _ToolTile(this.label, this.icon, this.screen);
}

/// Secondary-tools hub, filtered by the active role — keeps the bottom nav to
/// a few frequent actions while every unit-specific tool still gets a home.
class MoreToolsScreen extends ConsumerWidget {
  const MoreToolsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final role = ref.watch(authStateProvider).selectedRole;

    final tiles = <_ToolTile>[
      const _ToolTile('Chat', Icons.chat_bubble_outline, ConversationsListScreen()),
      const _ToolTile('Lost & Found', Icons.inventory_2_outlined, LostAndFoundScreen()),
      const _ToolTile('Lost Pass Requests', Icons.badge_outlined, LostPassRequestScreen()),
      const _ToolTile('Training', Icons.school_outlined, TrainingScreen()),
      const _ToolTile('AI Assistant', Icons.smart_toy_outlined, AiAssistantScreen()),
      if (role == 'access_control') ...[
        const _ToolTile('Entry Badges', Icons.badge_outlined, BadgesScreen()),
        const _ToolTile('VIP Passes', Icons.star_outline, VipPassesScreen()),
      ],
      if (role == 'traffic_unit')
        const _ToolTile('Traffic Control', Icons.traffic_outlined, TrafficControlScreen()),
      if (role == 'unit_head') const _ToolTile('My Unit', Icons.groups_outlined, MyUnitScreen()),
    ];

    return Scaffold(
      appBar: AppBar(title: const Text('More')),
      body: GridView.count(
        padding: const EdgeInsets.all(AppSpacing.lg),
        crossAxisCount: 2,
        mainAxisSpacing: AppSpacing.md,
        crossAxisSpacing: AppSpacing.md,
        childAspectRatio: 1.2,
        children: tiles
            .map((tile) => _ToolCard(
                  label: tile.label,
                  icon: tile.icon,
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => tile.screen),
                  ),
                ))
            .toList(),
      ),
    );
  }
}

class _ToolCard extends StatelessWidget {
  const _ToolCard({required this.label, required this.icon, required this.onTap});

  final String label;
  final IconData icon;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.md),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(
                  color: AppColors.accent.withValues(alpha: 0.1),
                  shape: BoxShape.circle,
                ),
                child: Icon(icon, color: AppColors.accent),
              ),
              const SizedBox(height: AppSpacing.sm),
              Text(label, textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodyMedium),
            ],
          ),
        ),
      ),
    );
  }
}
