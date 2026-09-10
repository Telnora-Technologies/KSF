import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/app_primary_button.dart';
import '../../../core/widgets/fade_slide_in.dart';
import '../../../core/widgets/status_badge.dart';
import '../../users_admin/presentation/users_admin_providers.dart';
import 'workforce_providers.dart';

class WorkforceScreen extends StatefulWidget {
  const WorkforceScreen({super.key});

  @override
  State<WorkforceScreen> createState() => _WorkforceScreenState();
}

class _WorkforceScreenState extends State<WorkforceScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabController = TabController(length: 3, vsync: this);

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Workforce'),
        bottom: TabBar(
          controller: _tabController,
          tabs: const [Tab(text: 'Entries'), Tab(text: 'Departments'), Tab(text: 'Regions')],
        ),
      ),
      body: TabBarView(
        controller: _tabController,
        children: const [_EntriesTab(), _DepartmentsTab(), _RegionsTab()],
      ),
    );
  }
}

class _EntriesTab extends ConsumerWidget {
  const _EntriesTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final entriesAsync = ref.watch(workforceListProvider);
    return Scaffold(
      floatingActionButton: FloatingActionButton.small(
        onPressed: () => _showCreateEntrySheet(context, ref),
        child: const Icon(Icons.add),
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(workforceListProvider.future),
        child: entriesAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(icon: Icons.error_outline, title: 'Could not load workforce', message: '$err'),
          data: (entries) {
            if (entries.isEmpty) {
              return const AppEmptyState(icon: Icons.badge_outlined, title: 'No workforce entries yet');
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: entries.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) {
                final entry = entries[index];
                return FadeSlideIn(
                  delay: AppMotion.staggerStep * index,
                  child: Card(
                    child: ListTile(
                      leading: const Icon(Icons.badge_outlined),
                      title: Text(entry.userName ?? entry.label),
                      subtitle: Text('${entry.departmentName ?? ''} · ${entry.regionName ?? ''}'),
                      trailing: StatusBadge(
                        label: entry.isActive ? 'Active' : 'Inactive',
                        tone: entry.isActive ? BadgeTone.success : BadgeTone.neutral,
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

  void _showCreateEntrySheet(BuildContext context, WidgetRef ref) {
    int? userId;
    int? departmentId;
    int? regionId;
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (sheetContext) => Consumer(
        builder: (context, sheetRef, _) {
          final usersAsync = sheetRef.watch(allUsersProvider);
          final deptsAsync = sheetRef.watch(workforceDepartmentsProvider);
          final regionsAsync = sheetRef.watch(workforceRegionsProvider);
          return StatefulBuilder(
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
                    Text('New workforce entry', style: Theme.of(sheetContext).textTheme.titleLarge),
                    const SizedBox(height: AppSpacing.lg),
                    usersAsync.when(
                      loading: () => const CircularProgressIndicator(),
                      error: (err, st) => Text('$err'),
                      data: (users) => DropdownButtonFormField<int>(
                        initialValue: userId,
                        decoration: const InputDecoration(labelText: 'User'),
                        items: users.map((u) => DropdownMenuItem(value: u.id, child: Text(u.fullName))).toList(),
                        onChanged: (v) => setSheetState(() => userId = v),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    deptsAsync.when(
                      loading: () => const CircularProgressIndicator(),
                      error: (err, st) => Text('$err'),
                      data: (depts) => DropdownButtonFormField<int>(
                        initialValue: departmentId,
                        decoration: const InputDecoration(labelText: 'Department'),
                        items: depts.map((d) => DropdownMenuItem(value: d.id, child: Text(d.name))).toList(),
                        onChanged: (v) => setSheetState(() => departmentId = v),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    regionsAsync.when(
                      loading: () => const CircularProgressIndicator(),
                      error: (err, st) => Text('$err'),
                      data: (regions) => DropdownButtonFormField<int>(
                        initialValue: regionId,
                        decoration: const InputDecoration(labelText: 'Region'),
                        items: regions.map((r) => DropdownMenuItem(value: r.id, child: Text(r.name))).toList(),
                        onChanged: (v) => setSheetState(() => regionId = v),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.lg),
                    AppPrimaryButton(
                      label: 'Create entry',
                      onPressed: () async {
                        if (userId == null || departmentId == null || regionId == null) return;
                        await sheetRef.read(workforceApiProvider).create(
                              userId: userId!,
                              departmentId: departmentId!,
                              regionId: regionId!,
                            );
                        sheetRef.invalidate(workforceListProvider);
                        if (sheetContext.mounted) Navigator.of(sheetContext).pop();
                      },
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

class _DepartmentsTab extends ConsumerWidget {
  const _DepartmentsTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final deptsAsync = ref.watch(workforceDepartmentsProvider);
    return Scaffold(
      floatingActionButton: FloatingActionButton.small(
        onPressed: () => _showCreateSheet(context, ref),
        child: const Icon(Icons.add),
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(workforceDepartmentsProvider.future),
        child: deptsAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(icon: Icons.error_outline, title: 'Could not load departments', message: '$err'),
          data: (depts) {
            if (depts.isEmpty) {
              return const AppEmptyState(icon: Icons.apartment_outlined, title: 'No departments yet');
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: depts.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) => Card(
                child: ListTile(leading: const Icon(Icons.apartment_outlined), title: Text(depts[index].name), subtitle: Text(depts[index].expression)),
              ),
            );
          },
        ),
      ),
    );
  }

  void _showCreateSheet(BuildContext context, WidgetRef ref) {
    final name = TextEditingController();
    final expression = TextEditingController();
    int? regionId;
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (sheetContext) => Consumer(
        builder: (context, sheetRef, _) {
          final regionsAsync = sheetRef.watch(workforceRegionsProvider);
          return StatefulBuilder(
            builder: (sheetContext, setSheetState) => Padding(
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
                  Text('New department', style: Theme.of(sheetContext).textTheme.titleLarge),
                  const SizedBox(height: AppSpacing.lg),
                  TextField(controller: name, decoration: const InputDecoration(labelText: 'Name')),
                  const SizedBox(height: AppSpacing.md),
                  TextField(controller: expression, decoration: const InputDecoration(labelText: 'Expression (code)')),
                  const SizedBox(height: AppSpacing.md),
                  regionsAsync.when(
                    loading: () => const CircularProgressIndicator(),
                    error: (err, st) => Text('$err'),
                    data: (regions) => DropdownButtonFormField<int>(
                      initialValue: regionId,
                      decoration: const InputDecoration(labelText: 'Region'),
                      items: regions.map((r) => DropdownMenuItem(value: r.id, child: Text(r.name))).toList(),
                      onChanged: (v) => setSheetState(() => regionId = v),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.lg),
                  AppPrimaryButton(
                    label: 'Create department',
                    onPressed: () async {
                      if (name.text.trim().isEmpty || expression.text.trim().isEmpty || regionId == null) return;
                      await sheetRef.read(workforceApiProvider).createDepartment(
                            name: name.text.trim(),
                            expression: expression.text.trim(),
                            regionId: regionId!,
                          );
                      sheetRef.invalidate(workforceDepartmentsProvider);
                      if (sheetContext.mounted) Navigator.of(sheetContext).pop();
                    },
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

class _RegionsTab extends ConsumerWidget {
  const _RegionsTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final regionsAsync = ref.watch(workforceRegionsProvider);
    return Scaffold(
      floatingActionButton: FloatingActionButton.small(
        onPressed: () => _showCreateSheet(context, ref),
        child: const Icon(Icons.add),
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(workforceRegionsProvider.future),
        child: regionsAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(icon: Icons.error_outline, title: 'Could not load regions', message: '$err'),
          data: (regions) {
            if (regions.isEmpty) {
              return const AppEmptyState(icon: Icons.map_outlined, title: 'No regions yet');
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: regions.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) => Card(
                child: ListTile(leading: const Icon(Icons.map_outlined), title: Text(regions[index].name), subtitle: Text(regions[index].expression)),
              ),
            );
          },
        ),
      ),
    );
  }

  void _showCreateSheet(BuildContext context, WidgetRef ref) {
    final name = TextEditingController();
    final expression = TextEditingController();
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (sheetContext) => Padding(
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
            Text('New region', style: Theme.of(sheetContext).textTheme.titleLarge),
            const SizedBox(height: AppSpacing.lg),
            TextField(controller: name, decoration: const InputDecoration(labelText: 'Name')),
            const SizedBox(height: AppSpacing.md),
            TextField(controller: expression, decoration: const InputDecoration(labelText: 'Expression (code)')),
            const SizedBox(height: AppSpacing.lg),
            AppPrimaryButton(
              label: 'Create region',
              onPressed: () async {
                if (name.text.trim().isEmpty || expression.text.trim().isEmpty) return;
                await ref.read(workforceApiProvider).createRegion(
                      name: name.text.trim(),
                      expression: expression.text.trim(),
                    );
                ref.invalidate(workforceRegionsProvider);
                if (sheetContext.mounted) Navigator.of(sheetContext).pop();
              },
            ),
          ],
        ),
      ),
    );
  }
}
