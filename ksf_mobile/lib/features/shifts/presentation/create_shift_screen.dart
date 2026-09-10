import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_primary_button.dart';
import '../../users_admin/presentation/users_admin_providers.dart';
import 'shifts_admin_providers.dart';

class CreateShiftScreen extends ConsumerStatefulWidget {
  const CreateShiftScreen({super.key});

  @override
  ConsumerState<CreateShiftScreen> createState() => _CreateShiftScreenState();
}

class _CreateShiftScreenState extends ConsumerState<CreateShiftScreen> {
  final _name = TextEditingController();
  final _unit = TextEditingController();
  final _dutyLocation = TextEditingController();
  DateTime _start = DateTime.now().add(const Duration(hours: 1));
  DateTime _end = DateTime.now().add(const Duration(hours: 9));
  int? _assignedPersonnelId;
  bool _isSubmitting = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _unit.dispose();
    _dutyLocation.dispose();
    super.dispose();
  }

  Future<void> _pickDateTime(bool isStart) async {
    final initial = isStart ? _start : _end;
    final date = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: DateTime.now().subtract(const Duration(days: 1)),
      lastDate: DateTime.now().add(const Duration(days: 365)),
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(initial));
    if (time == null) return;
    setState(() {
      final picked = DateTime(date.year, date.month, date.day, time.hour, time.minute);
      if (isStart) {
        _start = picked;
      } else {
        _end = picked;
      }
    });
  }

  Future<void> _submit() async {
    if (!_end.isAfter(_start)) {
      setState(() => _error = 'End time must be after start time');
      return;
    }
    setState(() {
      _isSubmitting = true;
      _error = null;
    });
    try {
      await ref.read(shiftsApiProvider).createShift(
            name: _name.text.trim().isEmpty ? null : _name.text.trim(),
            unit: _unit.text.trim().isEmpty ? null : _unit.text.trim(),
            dutyLocation: _dutyLocation.text.trim().isEmpty ? null : _dutyLocation.text.trim(),
            startTime: _start,
            endTime: _end,
            assignedPersonnelId: _assignedPersonnelId,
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
    final usersAsync = ref.watch(allUsersProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('New shift')),
      body: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          TextField(
            controller: _name,
            decoration: const InputDecoration(labelText: 'Shift name (e.g. Morning)'),
          ),
          const SizedBox(height: AppSpacing.md),
          TextField(controller: _unit, decoration: const InputDecoration(labelText: 'Unit')),
          const SizedBox(height: AppSpacing.md),
          TextField(controller: _dutyLocation, decoration: const InputDecoration(labelText: 'Duty location')),
          const SizedBox(height: AppSpacing.md),
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Start time'),
            subtitle: Text(DateFormat('MMM d, h:mm a').format(_start)),
            trailing: const Icon(Icons.edit_calendar_outlined),
            onTap: () => _pickDateTime(true),
          ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('End time'),
            subtitle: Text(DateFormat('MMM d, h:mm a').format(_end)),
            trailing: const Icon(Icons.edit_calendar_outlined),
            onTap: () => _pickDateTime(false),
          ),
          const SizedBox(height: AppSpacing.md),
          Text('Assign personnel (optional)', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: AppSpacing.sm),
          usersAsync.when(
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (err, st) => Text('$err'),
            data: (users) => DropdownButtonFormField<int>(
              initialValue: _assignedPersonnelId,
              hint: const Text('No one assigned yet'),
              items: users
                  .map((u) => DropdownMenuItem(value: u.id, child: Text(u.fullName)))
                  .toList(),
              onChanged: (v) => setState(() => _assignedPersonnelId = v),
            ),
          ),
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
          AppPrimaryButton(label: 'Create shift', isLoading: _isSubmitting, onPressed: _submit),
        ],
      ),
    );
  }
}
