import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/app_primary_button.dart';
import '../../../core/widgets/fade_slide_in.dart';
import 'rule_engine_providers.dart';

const _conditionTypes = ['blacklist_match', 'gps_anomaly', 'incident_frequency', 'missed_checkin'];

class RuleEngineScreen extends StatefulWidget {
  const RuleEngineScreen({super.key});

  @override
  State<RuleEngineScreen> createState() => _RuleEngineScreenState();
}

class _RuleEngineScreenState extends State<RuleEngineScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabController = TabController(length: 2, vsync: this);

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Rule Engine'),
        bottom: TabBar(controller: _tabController, tabs: const [Tab(text: 'Triggers'), Tab(text: 'Logs')]),
      ),
      body: TabBarView(controller: _tabController, children: const [_TriggersTab(), _LogsTab()]),
    );
  }
}

class _TriggersTab extends ConsumerWidget {
  const _TriggersTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final triggersAsync = ref.watch(triggersListProvider);
    return Scaffold(
      floatingActionButton: FloatingActionButton.small(
        onPressed: () => _showCreateSheet(context, ref),
        child: const Icon(Icons.add),
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(triggersListProvider.future),
        child: triggersAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(icon: Icons.error_outline, title: 'Could not load triggers', message: '$err'),
          data: (triggers) {
            if (triggers.isEmpty) {
              return const AppEmptyState(icon: Icons.rule_outlined, title: 'No triggers configured yet');
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: triggers.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) {
                final trigger = triggers[index];
                return FadeSlideIn(
                  delay: AppMotion.staggerStep * index,
                  child: Card(
                    child: SwitchListTile(
                      secondary: const Icon(Icons.rule_outlined),
                      title: Text(trigger.name),
                      subtitle: Text('${trigger.conditionType} · escalates to ${trigger.escalationTarget}'),
                      value: trigger.isActive,
                      onChanged: (value) async {
                        await ref.read(ruleEngineApiProvider).setTriggerActive(id: trigger.id, isActive: value);
                        ref.invalidate(triggersListProvider);
                      },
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

  void _showCreateSheet(BuildContext context, WidgetRef ref) {
    final name = TextEditingController();
    final threshold = TextEditingController();
    final escalation = TextEditingController();
    String conditionType = _conditionTypes.first;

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
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('New trigger', style: Theme.of(sheetContext).textTheme.titleLarge),
                const SizedBox(height: AppSpacing.lg),
                TextField(controller: name, decoration: const InputDecoration(labelText: 'Name')),
                const SizedBox(height: AppSpacing.md),
                DropdownButtonFormField<String>(
                  initialValue: conditionType,
                  decoration: const InputDecoration(labelText: 'Condition type'),
                  items: _conditionTypes.map((c) => DropdownMenuItem(value: c, child: Text(c))).toList(),
                  onChanged: (v) => setSheetState(() => conditionType = v ?? conditionType),
                ),
                const SizedBox(height: AppSpacing.md),
                TextField(controller: threshold, decoration: const InputDecoration(labelText: 'Threshold value')),
                const SizedBox(height: AppSpacing.md),
                TextField(
                  controller: escalation,
                  decoration: const InputDecoration(labelText: 'Escalation target (e.g. QRF, Gideon)'),
                ),
                const SizedBox(height: AppSpacing.lg),
                AppPrimaryButton(
                  label: 'Create trigger',
                  onPressed: () async {
                    if (name.text.trim().isEmpty) return;
                    await ref.read(ruleEngineApiProvider).createTrigger(
                          name: name.text.trim(),
                          conditionType: conditionType,
                          thresholdValue: threshold.text.trim(),
                          escalationTarget: escalation.text.trim(),
                        );
                    ref.invalidate(triggersListProvider);
                    if (sheetContext.mounted) Navigator.of(sheetContext).pop();
                  },
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _LogsTab extends ConsumerWidget {
  const _LogsTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final logsAsync = ref.watch(triggerLogsProvider);
    return RefreshIndicator(
      onRefresh: () => ref.refresh(triggerLogsProvider.future),
      child: logsAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, st) => AppEmptyState(icon: Icons.error_outline, title: 'Could not load logs', message: '$err'),
        data: (logs) {
          if (logs.isEmpty) {
            return const AppEmptyState(icon: Icons.history_outlined, title: 'No trigger activity yet');
          }
          return ListView.separated(
            padding: const EdgeInsets.all(AppSpacing.lg),
            itemCount: logs.length,
            separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
            itemBuilder: (context, index) {
              final log = logs[index];
              return FadeSlideIn(
                delay: AppMotion.staggerStep * index,
                child: Card(
                  child: ListTile(
                    leading: const Icon(Icons.notifications_active_outlined, color: AppColors.warning),
                    title: Text(log.triggerName ?? 'Trigger #${log.triggerId}'),
                    subtitle: Text('${log.details}\n${DateFormat('MMM d, h:mm a').format(log.createdAt)}'),
                    isThreeLine: true,
                  ),
                ),
              );
            },
          );
        },
      ),
    );
  }
}
