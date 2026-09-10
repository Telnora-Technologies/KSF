import 'package:flutter/material.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../ai_assistance/presentation/ai_assistant_screen.dart';
import '../../blacklist/presentation/blacklist_screen.dart';
import '../../chat/presentation/conversations_list_screen.dart';
import '../../geofencing/presentation/geofencing_screen.dart';
import '../../performance/presentation/performance_screen.dart';
import '../../rule_engine/presentation/rule_engine_screen.dart';
import '../../system_settings/presentation/lockdown_screen.dart';
import '../../training/presentation/training_screen.dart';
import '../../workforce/presentation/workforce_screen.dart';

/// Secondary-tools hub for Admin/Gideon — every lower-traffic module now has
/// a home here rather than crowding the main bottom nav.
class AdminMoreScreen extends StatelessWidget {
  const AdminMoreScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final tiles = <_ToolTile>[
      _ToolTile('Chat', Icons.chat_bubble_outline, const ConversationsListScreen()),
      _ToolTile('Blacklist', Icons.person_off_outlined, const BlacklistScreen()),
      _ToolTile('Performance', Icons.insights_outlined, const PerformanceScreen()),
      _ToolTile('Training', Icons.school_outlined, const TrainingScreen()),
      _ToolTile('Workforce', Icons.badge_outlined, const WorkforceScreen()),
      _ToolTile('System Lockdown', Icons.lock_outline, const LockdownScreen()),
      _ToolTile('Rule Engine', Icons.rule_outlined, const RuleEngineScreen()),
      _ToolTile('Geofencing', Icons.fence_outlined, const GeofencingScreen()),
      _ToolTile('AI Assistant', Icons.smart_toy_outlined, const AiAssistantScreen()),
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

class _ToolTile {
  final String label;
  final IconData icon;
  final Widget screen;
  _ToolTile(this.label, this.icon, this.screen);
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
