import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/incident.dart';
import '../../../core/models/operation.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/status_badge.dart';
import 'operations_providers.dart';

const _statusOptions = ['active', 'completed', 'archived', 'cancelled'];

class _OperationRow {
  final Operation operation;
  final int incidentCount;
  _OperationRow(this.operation, this.incidentCount);
}

/// Admin-facing analytics over past operations — KPIs, completion rates, and
/// a searchable/filterable history with per-operation incident and event
/// summary detail. Mirrors the equivalent screens already shipped on web and
/// the Expo app so all three clients offer the same reporting capability.
class OperationReportsScreen extends ConsumerStatefulWidget {
  const OperationReportsScreen({super.key});

  @override
  ConsumerState<OperationReportsScreen> createState() => _OperationReportsScreenState();
}

class _OperationReportsScreenState extends ConsumerState<OperationReportsScreen> {
  final _searchController = TextEditingController();
  String? _statusFilter;
  bool _loading = true;
  String? _error;
  List<_OperationRow> _rows = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final api = ref.read(operationsApiProvider);
      final hasFilters = _statusFilter != null || _searchController.text.isNotEmpty;
      final operations = hasFilters
          ? await api.searchOperations(name: _searchController.text, status: _statusFilter)
          : await api.getOperations(role: 'admin');

      final rows = await Future.wait(operations.map((op) async {
        try {
          final incidents = await api.getOperationIncidents(op.id);
          return _OperationRow(op, incidents.length);
        } catch (_) {
          return _OperationRow(op, 0);
        }
      }));

      if (!mounted) return;
      setState(() => _rows = rows);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  _Kpis get _kpis {
    final total = _rows.length;
    int countStatus(String s) => _rows.where((r) => r.operation.status.toLowerCase() == s).length;
    final completed = countStatus('completed');
    final archived = countStatus('archived');
    final assigned = _rows.where((r) => r.operation.gideonId != null).length;
    final withSummary = _rows.where((r) => r.operation.eventSummary != null).length;
    final totalIncidents = _rows.fold<int>(0, (sum, r) => sum + r.incidentCount);
    return _Kpis(
      total: total,
      active: countStatus('active'),
      completed: completed,
      archived: archived,
      cancelled: countStatus('cancelled'),
      assigned: assigned,
      unassigned: total - assigned,
      totalIncidents: totalIncidents,
      completionRate: total > 0 ? (completed + archived) / total : 0,
      summaryRate: total > 0 ? withSummary / total : 0,
    );
  }

  List<_OperationRow> get _topByIncidents {
    final withIncidents = _rows.where((r) => r.incidentCount > 0).toList()
      ..sort((a, b) => b.incidentCount.compareTo(a.incidentCount));
    return withIncidents.take(5).toList();
  }

  void _showDetail(_OperationRow row) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (_) => _OperationDetailSheet(row: row),
    );
  }

  @override
  Widget build(BuildContext context) {
    final kpis = _kpis;
    final topByIncidents = _topByIncidents;
    final maxIncidents = topByIncidents.isNotEmpty ? topByIncidents.first.incidentCount : 1;

    return Scaffold(
      appBar: AppBar(title: const Text('Operation Reports')),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : _error != null
                ? AppEmptyState(
                    icon: Icons.error_outline,
                    title: 'Could not load reports',
                    message: _error,
                    actionLabel: 'Retry',
                    onAction: _load,
                    iconColor: AppColors.danger,
                  )
                : ListView(
                    padding: const EdgeInsets.all(AppSpacing.lg),
                    children: [
                      _buildFilters(),
                      const SizedBox(height: AppSpacing.lg),
                      _buildKpiGrid(kpis),
                      const SizedBox(height: AppSpacing.lg),
                      _buildRateCard('Completion Rate', 'Completed / Archived', kpis.completionRate, AppColors.accent),
                      const SizedBox(height: AppSpacing.sm),
                      _buildRateCard('Event Summary Completion', 'Summaries submitted', kpis.summaryRate, AppColors.success),
                      const SizedBox(height: AppSpacing.lg),
                      Text('Top Operations by Incidents', style: Theme.of(context).textTheme.titleMedium),
                      const SizedBox(height: AppSpacing.sm),
                      if (topByIncidents.isEmpty)
                        Text(
                          'No incidents recorded for the current filter.',
                          style: TextStyle(color: Theme.of(context).hintColor),
                        )
                      else
                        ...topByIncidents.map((row) => _buildIncidentBar(row, maxIncidents)),
                      const SizedBox(height: AppSpacing.xl),
                      Text('Operations Summary', style: Theme.of(context).textTheme.titleMedium),
                      const SizedBox(height: AppSpacing.sm),
                      if (_rows.isEmpty)
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: AppSpacing.xl),
                          child: Text(
                            'No operations match the current filters.',
                            textAlign: TextAlign.center,
                            style: TextStyle(color: Theme.of(context).hintColor),
                          ),
                        )
                      else
                        ..._rows.map((row) => _buildOperationTile(row)),
                    ],
                  ),
      ),
    );
  }

  Widget _buildFilters() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        TextField(
          controller: _searchController,
          decoration: InputDecoration(
            hintText: 'Search by name or venue',
            prefixIcon: const Icon(Icons.search),
            suffixIcon: _searchController.text.isEmpty
                ? null
                : IconButton(
                    icon: const Icon(Icons.close),
                    onPressed: () {
                      _searchController.clear();
                      _load();
                    },
                  ),
          ),
          onSubmitted: (_) => _load(),
        ),
        const SizedBox(height: AppSpacing.sm),
        Wrap(
          spacing: AppSpacing.sm,
          children: [
            ChoiceChip(
              label: const Text('All'),
              selected: _statusFilter == null,
              onSelected: (_) {
                setState(() => _statusFilter = null);
                _load();
              },
            ),
            for (final s in _statusOptions)
              ChoiceChip(
                label: Text(s[0].toUpperCase() + s.substring(1)),
                selected: _statusFilter == s,
                onSelected: (_) {
                  setState(() => _statusFilter = s);
                  _load();
                },
              ),
          ],
        ),
      ],
    );
  }

  Widget _buildKpiGrid(_Kpis kpis) {
    final items = <(String, String, IconData, Color?)>[
      ('Total', '${kpis.total}', Icons.list_alt_outlined, null),
      ('Active', '${kpis.active}', Icons.bolt_outlined, AppColors.success),
      ('Completed', '${kpis.completed}', Icons.check_circle_outline, AppColors.accent),
      ('Archived', '${kpis.archived}', Icons.archive_outlined, AppColors.neutral),
      ('Cancelled', '${kpis.cancelled}', Icons.cancel_outlined, AppColors.danger),
      ('Assigned', '${kpis.assigned}', Icons.person_pin_outlined, null),
      ('Unassigned', '${kpis.unassigned}', Icons.person_off_outlined, null),
      ('Incidents', '${kpis.totalIncidents}', Icons.report_gmailerrorred_outlined, AppColors.warning),
    ];
    return GridView.count(
      shrinkWrap: true,
      physics: const NeverScrollableScrollPhysics(),
      crossAxisCount: 2,
      mainAxisSpacing: AppSpacing.md,
      crossAxisSpacing: AppSpacing.md,
      childAspectRatio: 1.6,
      children: items
          .map((i) => _StatCard(label: i.$1, value: i.$2, icon: i.$3, color: i.$4))
          .toList(),
    );
  }

  Widget _buildRateCard(String title, String subtitle, double rate, Color color) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.md),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(title, style: Theme.of(context).textTheme.titleSmall),
                Text('${(rate * 100).round()}%', style: Theme.of(context).textTheme.titleSmall),
              ],
            ),
            const SizedBox(height: AppSpacing.xs),
            Text(subtitle, style: Theme.of(context).textTheme.bodySmall?.copyWith(color: Theme.of(context).hintColor)),
            const SizedBox(height: AppSpacing.sm),
            ClipRRect(
              borderRadius: BorderRadius.circular(999),
              child: LinearProgressIndicator(value: rate, minHeight: 8, color: color, backgroundColor: color.withValues(alpha: 0.15)),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildIncidentBar(_OperationRow row, int maxIncidents) {
    return Padding(
      padding: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: Row(
        children: [
          SizedBox(
            width: 100,
            child: Text(row.operation.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: Theme.of(context).textTheme.bodySmall),
          ),
          Expanded(
            child: ClipRRect(
              borderRadius: BorderRadius.circular(999),
              child: LinearProgressIndicator(
                value: row.incidentCount / maxIncidents,
                minHeight: 10,
                color: AppColors.danger,
                backgroundColor: AppColors.dangerSoft,
              ),
            ),
          ),
          const SizedBox(width: AppSpacing.sm),
          Text('${row.incidentCount}', style: Theme.of(context).textTheme.titleSmall),
        ],
      ),
    );
  }

  Widget _buildOperationTile(_OperationRow row) {
    final op = row.operation;
    return Card(
      margin: const EdgeInsets.only(bottom: AppSpacing.sm),
      child: ListTile(
        onTap: () => _showDetail(row),
        title: Text(op.name),
        subtitle: Text('${op.venue} · ${op.eventDate}'),
        trailing: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            StatusBadge(label: op.status.toUpperCase(), tone: _toneFor(op.status)),
            const SizedBox(height: AppSpacing.xs),
            Text('${row.incidentCount} incident(s)', style: Theme.of(context).textTheme.bodySmall),
          ],
        ),
      ),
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

class _Kpis {
  final int total, active, completed, archived, cancelled, assigned, unassigned, totalIncidents;
  final double completionRate, summaryRate;
  _Kpis({
    required this.total,
    required this.active,
    required this.completed,
    required this.archived,
    required this.cancelled,
    required this.assigned,
    required this.unassigned,
    required this.totalIncidents,
    required this.completionRate,
    required this.summaryRate,
  });
}

class _StatCard extends StatelessWidget {
  const _StatCard({required this.label, required this.value, required this.icon, this.color});

  final String label;
  final String value;
  final IconData icon;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.md),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(icon, color: color ?? AppColors.accent),
            const SizedBox(height: AppSpacing.xs),
            Text(value, style: Theme.of(context).textTheme.titleLarge),
            Text(label, style: Theme.of(context).textTheme.bodySmall),
          ],
        ),
      ),
    );
  }
}

class _OperationDetailSheet extends ConsumerStatefulWidget {
  const _OperationDetailSheet({required this.row});
  final _OperationRow row;

  @override
  ConsumerState<_OperationDetailSheet> createState() => _OperationDetailSheetState();
}

class _OperationDetailSheetState extends ConsumerState<_OperationDetailSheet> {
  bool _loading = true;
  List<Incident> _incidents = [];

  @override
  void initState() {
    super.initState();
    _loadIncidents();
  }

  Future<void> _loadIncidents() async {
    try {
      final incidents = await ref.read(operationsApiProvider).getOperationIncidents(widget.row.operation.id);
      if (!mounted) return;
      setState(() => _incidents = incidents);
    } catch (_) {
      // Detail sheet degrades gracefully — the list count already came from
      // the parent screen's own fetch, so a retry failure here just leaves
      // the incidents section empty rather than blocking the sheet.
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final op = widget.row.operation;
    return DraggableScrollableSheet(
      initialChildSize: 0.7,
      minChildSize: 0.4,
      maxChildSize: 0.95,
      expand: false,
      builder: (context, scrollController) => ListView(
        controller: scrollController,
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          Text(op.name, style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: AppSpacing.xs),
          Text('${op.venue} · ${op.eventDate}', style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: Theme.of(context).hintColor)),
          const SizedBox(height: AppSpacing.sm),
          Text('Event Summary', style: Theme.of(context).textTheme.titleSmall),
          const SizedBox(height: AppSpacing.xs),
          if (op.eventSummary == null || op.eventSummary!.isEmpty)
            Text('No event summary has been submitted for this operation yet.', style: TextStyle(color: Theme.of(context).hintColor))
          else
            Card(
              child: Padding(
                padding: const EdgeInsets.all(AppSpacing.md),
                child: Column(
                  children: op.eventSummary!.entries
                      .map((e) => Padding(
                            padding: const EdgeInsets.symmetric(vertical: 2),
                            child: Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(_titleCase(e.key), style: Theme.of(context).textTheme.bodyMedium),
                                Flexible(
                                  child: Text('${e.value}', textAlign: TextAlign.end, style: Theme.of(context).textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                                ),
                              ],
                            ),
                          ))
                      .toList(),
                ),
              ),
            ),
          const SizedBox(height: AppSpacing.lg),
          Text('Incidents', style: Theme.of(context).textTheme.titleSmall),
          const SizedBox(height: AppSpacing.xs),
          if (_loading)
            const Padding(padding: EdgeInsets.all(AppSpacing.lg), child: Center(child: CircularProgressIndicator()))
          else if (_incidents.isEmpty)
            Text('No incidents recorded for this operation.', style: TextStyle(color: Theme.of(context).hintColor))
          else
            ..._incidents.map((incident) => Card(
                  margin: const EdgeInsets.only(bottom: AppSpacing.sm),
                  child: Padding(
                    padding: const EdgeInsets.all(AppSpacing.md),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Expanded(child: Text(incident.type, style: Theme.of(context).textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600))),
                            StatusBadge(label: incident.severity.toUpperCase(), tone: _severityTone(incident.severity)),
                          ],
                        ),
                        const SizedBox(height: AppSpacing.xs),
                        Text(incident.description, style: Theme.of(context).textTheme.bodySmall),
                        const SizedBox(height: AppSpacing.xs),
                        Text('Status: ${incident.status}', style: Theme.of(context).textTheme.bodySmall?.copyWith(color: Theme.of(context).hintColor)),
                      ],
                    ),
                  ),
                )),
        ],
      ),
    );
  }

  BadgeTone _severityTone(String severity) {
    switch (severity) {
      case 'critical':
        return BadgeTone.danger;
      case 'moderate':
        return BadgeTone.warning;
      default:
        return BadgeTone.neutral;
    }
  }

  String _titleCase(String key) {
    return key
        .split('_')
        .map((w) => w.isEmpty ? w : '${w[0].toUpperCase()}${w.substring(1)}')
        .join(' ');
  }
}
