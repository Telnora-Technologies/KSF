import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/auth_state.dart';
import '../../../core/models/lost_pass_request.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/app_primary_button.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../../core/widgets/status_badge.dart';
import 'lost_pass_request_providers.dart';

/// create/list/mine are open to any authenticated user; approve/reject/resolve
/// require admin, gideon, or unit_head (enforced server-side too).
class LostPassRequestScreen extends ConsumerStatefulWidget {
  const LostPassRequestScreen({super.key});

  @override
  ConsumerState<LostPassRequestScreen> createState() => _LostPassRequestScreenState();
}

class _LostPassRequestScreenState extends ConsumerState<LostPassRequestScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabController;

  bool get _canApprove {
    final role = ref.read(authStateProvider).selectedRole;
    return role == 'admin' || role == 'gideon' || role == 'unit_head';
  }

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: _canApprove ? 2 : 1, vsync: this);
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final canApprove = _canApprove;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Lost Pass Requests'),
        bottom: canApprove
            ? TabBar(controller: _tabController, tabs: const [Tab(text: 'My Requests'), Tab(text: 'All Requests')])
            : null,
      ),
      floatingActionButton: FloatingActionButton.extended(
        icon: const Icon(Icons.add),
        label: const Text('Report lost pass'),
        onPressed: () => _showCreateSheet(context),
      ),
      body: canApprove
          ? TabBarView(controller: _tabController, children: const [_MyRequestsTab(), _AllRequestsTab()])
          : const _MyRequestsTab(),
    );
  }

  void _showCreateSheet(BuildContext context) {
    final passNumber = TextEditingController();
    final passType = TextEditingController();
    final description = TextEditingController();
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (sheetContext) => Consumer(
        builder: (context, sheetRef, _) => Padding(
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
              Text('Report a lost pass', style: Theme.of(sheetContext).textTheme.titleLarge),
              const SizedBox(height: AppSpacing.lg),
              TextField(controller: passNumber, decoration: const InputDecoration(labelText: 'Pass number')),
              const SizedBox(height: AppSpacing.md),
              TextField(controller: passType, decoration: const InputDecoration(labelText: 'Pass type')),
              const SizedBox(height: AppSpacing.md),
              TextField(
                controller: description,
                decoration: const InputDecoration(labelText: 'Description of what happened'),
                maxLines: 3,
              ),
              const SizedBox(height: AppSpacing.lg),
              AppPrimaryButton(
                label: 'Submit report',
                onPressed: () async {
                  if (passNumber.text.trim().isEmpty || passType.text.trim().isEmpty) return;
                  await sheetRef.read(lostPassRequestApiProvider).create(
                        passNumber: passNumber.text.trim(),
                        passType: passType.text.trim(),
                        description: description.text.trim(),
                      );
                  sheetRef.invalidate(myLostPassRequestsProvider);
                  sheetRef.invalidate(allLostPassRequestsProvider);
                  if (sheetContext.mounted) Navigator.of(sheetContext).pop();
                },
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _MyRequestsTab extends ConsumerWidget {
  const _MyRequestsTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final requestsAsync = ref.watch(myLostPassRequestsProvider);
    return RefreshIndicator(
      onRefresh: () => ref.refresh(myLostPassRequestsProvider.future),
      child: requestsAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, st) => AppEmptyState(
          icon: Icons.error_outline,
          title: 'Could not load requests',
          message: err.toString(),
          iconColor: AppColors.danger,
        ),
        data: (requests) {
          if (requests.isEmpty) {
            return const AppEmptyState(icon: Icons.badge_outlined, title: "You haven't reported any lost passes");
          }
          return ListView.separated(
            padding: const EdgeInsets.all(AppSpacing.lg),
            itemCount: requests.length,
            separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
            itemBuilder: (context, index) => FadeSlideIn(
              delay: AppMotion.staggerStep * index,
              child: _RequestCard(request: requests[index]),
            ),
          );
        },
      ),
    );
  }
}

class _AllRequestsTab extends ConsumerWidget {
  const _AllRequestsTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final requestsAsync = ref.watch(allLostPassRequestsProvider);
    return RefreshIndicator(
      onRefresh: () => ref.refresh(allLostPassRequestsProvider.future),
      child: requestsAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, st) => AppEmptyState(
          icon: Icons.error_outline,
          title: 'Could not load requests',
          message: err.toString(),
          iconColor: AppColors.danger,
        ),
        data: (requests) {
          if (requests.isEmpty) {
            return const AppEmptyState(icon: Icons.badge_outlined, title: 'No requests filed');
          }
          return ListView.separated(
            padding: const EdgeInsets.all(AppSpacing.lg),
            itemCount: requests.length,
            separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
            itemBuilder: (context, index) =>
                FadeSlideIn(delay: AppMotion.staggerStep * index, child: _RequestCard(request: requests[index], showActions: true)),
          );
        },
      ),
    );
  }
}

class _RequestCard extends ConsumerWidget {
  const _RequestCard({required this.request, this.showActions = false});

  final LostPassRequest request;
  final bool showActions;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.md),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text('${request.passType} · ${request.passNumber}',
                      style: Theme.of(context).textTheme.titleMedium),
                ),
                StatusBadge(label: request.status, tone: _toneFor(request.status)),
              ],
            ),
            const SizedBox(height: 4),
            Text(request.description),
            if (request.creatorName != null) ...[
              const SizedBox(height: 4),
              Text('By ${request.creatorName}',
                  style: Theme.of(context).textTheme.bodySmall?.copyWith(color: Theme.of(context).hintColor)),
            ],
            if (showActions && request.status == 'Pending') ...[
              const SizedBox(height: AppSpacing.sm),
              Wrap(
                spacing: AppSpacing.sm,
                children: [
                  FilledButton(
                    onPressed: () async {
                      await ref.read(lostPassRequestApiProvider).approve(request.id);
                      ref.invalidate(allLostPassRequestsProvider);
                    },
                    child: const Text('Approve'),
                  ),
                  OutlinedButton(
                    onPressed: () async {
                      await ref.read(lostPassRequestApiProvider).reject(request.id);
                      ref.invalidate(allLostPassRequestsProvider);
                    },
                    child: const Text('Reject'),
                  ),
                ],
              ),
            ],
            if (showActions && request.status == 'Approved') ...[
              const SizedBox(height: AppSpacing.sm),
              FilledButton(
                onPressed: () async {
                  await ref.read(lostPassRequestApiProvider).resolve(request.id);
                  ref.invalidate(allLostPassRequestsProvider);
                },
                child: const Text('Mark resolved (replacement issued)'),
              ),
            ],
          ],
        ),
      ),
    );
  }

  BadgeTone _toneFor(String status) {
    switch (status) {
      case 'Approved':
        return BadgeTone.info;
      case 'Rejected':
        return BadgeTone.danger;
      case 'Resolved':
        return BadgeTone.success;
      default:
        return BadgeTone.warning;
    }
  }
}
