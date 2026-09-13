import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/auth_state.dart';
import '../../../core/models/operation.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../../core/widgets/logout_action.dart';
import '../../../core/widgets/notification_bell_action.dart';
import '../../../core/widgets/status_badge.dart';
import 'create_operation_screen.dart';
import 'operation_reports_screen.dart';
import 'operations_providers.dart';

class OperationsScreen extends ConsumerStatefulWidget {
  const OperationsScreen({super.key});

  @override
  ConsumerState<OperationsScreen> createState() => _OperationsScreenState();
}

class _OperationsScreenState extends ConsumerState<OperationsScreen> {
  final _searchController = TextEditingController();
  List<Operation>? _searchResults;

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _runSearch(String query) async {
    if (query.isEmpty) {
      setState(() => _searchResults = null);
      return;
    }
    final results = await ref.read(operationsApiProvider).searchOperations(name: query);
    setState(() => _searchResults = results);
  }

  bool get _isAdmin => ref.read(authStateProvider).selectedRole == 'admin';

  @override
  Widget build(BuildContext context) {
    final operationsAsync = ref.watch(operationsListProvider);
    final isAdmin = _isAdmin;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Operations'),
        actions: [
          if (isAdmin)
            IconButton(
              icon: const Icon(Icons.bar_chart_outlined),
              tooltip: 'Operation Reports',
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const OperationReportsScreen()),
              ),
            ),
          const NotificationBellAction(),
          const LogoutAction(),
        ],
      ),
      floatingActionButton: isAdmin
          ? FloatingActionButton.extended(
              icon: const Icon(Icons.add),
              label: const Text('New operation'),
              onPressed: () async {
                final created = await Navigator.of(context).push<bool>(
                  MaterialPageRoute(builder: (_) => const CreateOperationScreen()),
                );
                if (created == true) ref.invalidate(operationsListProvider);
              },
            )
          : null,
      body: Column(
        children: [
          if (isAdmin) ...[
            Padding(
              padding: const EdgeInsets.all(AppSpacing.lg),
              child: TextField(
                controller: _searchController,
                decoration: InputDecoration(
                  hintText: 'Search operations by name',
                  prefixIcon: const Icon(Icons.search),
                  suffixIcon: _searchController.text.isEmpty
                      ? null
                      : IconButton(
                          icon: const Icon(Icons.close),
                          onPressed: () {
                            _searchController.clear();
                            setState(() => _searchResults = null);
                          },
                        ),
                ),
                onChanged: (v) => setState(() {}),
                onSubmitted: _runSearch,
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
              child: Align(
                alignment: Alignment.centerLeft,
                child: Text(
                  'Long-press an operation to archive it',
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(color: Theme.of(context).hintColor),
                ),
              ),
            ),
          ] else
            const SizedBox(height: AppSpacing.lg),
          const SizedBox(height: AppSpacing.sm),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () => ref.refresh(operationsListProvider.future),
              child: _searchResults != null
                  ? _buildList(_searchResults!, isAdmin)
                  : operationsAsync.when(
                      loading: () => const Center(child: CircularProgressIndicator()),
                      error: (err, st) => AppEmptyState(
                        icon: Icons.error_outline,
                        title: 'Could not load operations',
                        message: err.toString(),
                        actionLabel: 'Retry',
                        onAction: () => ref.invalidate(operationsListProvider),
                        iconColor: AppColors.danger,
                      ),
                      data: (ops) => _buildList(ops, isAdmin),
                    ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildList(List<Operation> operations, bool isAdmin) {
    if (operations.isEmpty) {
      return AppEmptyState(
        icon: Icons.flag_outlined,
        title: 'No operations found',
        message: isAdmin ? 'Create an operation to start tracking a mission.' : null,
      );
    }
    return ListView.separated(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
      itemCount: operations.length,
      separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
      itemBuilder: (context, index) {
        final op = operations[index];
        return FadeSlideIn(
          delay: AppMotion.staggerStep * index,
          child: Card(
            child: ListTile(
              title: Text(op.name),
              subtitle: Text('${op.venue} · ${op.eventDate}'),
              trailing: StatusBadge(
                label: op.status.toUpperCase(),
                tone: _toneFor(op.status),
              ),
              onLongPress: (isAdmin && op.status != 'archived')
                  ? () async {
                      await ref.read(operationsApiProvider).archiveOperation(op.id);
                      ref.invalidate(operationsListProvider);
                    }
                  : null,
            ),
          ),
        );
      },
    );
  }

  BadgeTone _toneFor(String status) {
    switch (status) {
      case 'active':
        return BadgeTone.success;
      case 'completed':
        return BadgeTone.info;
      case 'archived':
        return BadgeTone.neutral;
      case 'cancelled':
        return BadgeTone.danger;
      default:
        return BadgeTone.neutral;
    }
  }
}
