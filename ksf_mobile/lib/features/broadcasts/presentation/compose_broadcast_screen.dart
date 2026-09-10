import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/broadcast.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_primary_button.dart';
import '../../units/presentation/units_providers.dart';
import 'broadcasts_providers.dart';

enum _Audience { everyone, units }

class ComposeBroadcastScreen extends ConsumerStatefulWidget {
  const ComposeBroadcastScreen({super.key});

  @override
  ConsumerState<ComposeBroadcastScreen> createState() => _ComposeBroadcastScreenState();
}

class _ComposeBroadcastScreenState extends ConsumerState<ComposeBroadcastScreen> {
  final _formKey = GlobalKey<FormState>();
  final _title = TextEditingController();
  final _message = TextEditingController();
  String _type = 'text';
  _Audience _audience = _Audience.everyone;
  final Set<int> _selectedUnitIds = {};
  bool _unitHeadsOnly = false;
  bool _isSubmitting = false;
  String? _error;

  @override
  void dispose() {
    _title.dispose();
    _message.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    if (_audience == _Audience.units && _selectedUnitIds.isEmpty) {
      setState(() => _error = 'Select at least one unit');
      return;
    }
    setState(() {
      _isSubmitting = true;
      _error = null;
    });
    try {
      final targets = _audience == _Audience.units
          ? _selectedUnitIds
              .map((unitId) => BroadcastTarget(unitId: unitId, unitHeadsOnly: _unitHeadsOnly))
              .toList()
          : <BroadcastTarget>[];
      await ref.read(broadcastsApiProvider).createBroadcast(
            title: _title.text.trim(),
            type: _type,
            message: _message.text.trim(),
            unitId: _audience == _Audience.units && _selectedUnitIds.length == 1
                ? _selectedUnitIds.first
                : 0,
            targets: targets,
          );
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _isSubmitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final unitsAsync = ref.watch(unitsListProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Compose broadcast')),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(AppSpacing.lg),
          children: [
            TextFormField(
              controller: _title,
              decoration: const InputDecoration(labelText: 'Title'),
              validator: (v) => (v == null || v.isEmpty) ? 'Required' : null,
            ),
            const SizedBox(height: AppSpacing.md),
            TextFormField(
              controller: _message,
              decoration: const InputDecoration(labelText: 'Message'),
              maxLines: 4,
              validator: (v) => (v == null || v.isEmpty) ? 'Required' : null,
            ),
            const SizedBox(height: AppSpacing.lg),
            Text('Type', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: AppSpacing.sm),
            SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'text', label: Text('Text'), icon: Icon(Icons.short_text)),
                ButtonSegment(value: 'audio', label: Text('Audio'), icon: Icon(Icons.graphic_eq)),
                ButtonSegment(value: 'emergency', label: Text('Emergency'), icon: Icon(Icons.warning_amber_rounded)),
              ],
              selected: {_type},
              onSelectionChanged: (s) => setState(() => _type = s.first),
            ),
            if (_type == 'audio') ...[
              const SizedBox(height: AppSpacing.sm),
              Text(
                'Audio recording isn\'t available yet in this build — audio broadcasts need '
                'a recorded clip, not typed text.',
                style: Theme.of(context).textTheme.bodySmall?.copyWith(color: AppColors.warning),
              ),
            ],
            const SizedBox(height: AppSpacing.lg),
            Text('Audience', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: AppSpacing.sm),
            SegmentedButton<_Audience>(
              segments: const [
                ButtonSegment(value: _Audience.everyone, label: Text('Everyone')),
                ButtonSegment(value: _Audience.units, label: Text('Specific units')),
              ],
              selected: {_audience},
              onSelectionChanged: (s) => setState(() => _audience = s.first),
            ),
            if (_audience == _Audience.units) ...[
              const SizedBox(height: AppSpacing.md),
              unitsAsync.when(
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (err, st) => Text('$err'),
                data: (units) => Wrap(
                  spacing: AppSpacing.sm,
                  runSpacing: AppSpacing.sm,
                  children: units.map((unit) {
                    final selected = _selectedUnitIds.contains(unit.id);
                    return FilterChip(
                      label: Text(unit.name),
                      selected: selected,
                      onSelected: (value) {
                        setState(() {
                          if (value) {
                            _selectedUnitIds.add(unit.id);
                          } else {
                            _selectedUnitIds.remove(unit.id);
                          }
                        });
                      },
                    );
                  }).toList(),
                ),
              ),
              const SizedBox(height: AppSpacing.sm),
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                value: _unitHeadsOnly,
                title: const Text('Unit heads only'),
                onChanged: (v) => setState(() => _unitHeadsOnly = v ?? false),
              ),
            ],
            if (_error != null) ...[
              const SizedBox(height: AppSpacing.lg),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(AppSpacing.md),
                decoration: BoxDecoration(color: AppColors.dangerSoft, borderRadius: BorderRadius.circular(12)),
                child: Text(_error!, style: const TextStyle(color: AppColors.danger)),
              ),
            ],
            const SizedBox(height: AppSpacing.xl),
            AppPrimaryButton(
              label: 'Send broadcast',
              isLoading: _isSubmitting,
              onPressed: _type == 'audio' ? null : _submit,
            ),
          ],
        ),
      ),
    );
  }
}
