import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/models/operation.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_primary_button.dart';
import 'operations_providers.dart';

class CreateOperationScreen extends ConsumerStatefulWidget {
  const CreateOperationScreen({super.key});

  @override
  ConsumerState<CreateOperationScreen> createState() => _CreateOperationScreenState();
}

class _CreateOperationScreenState extends ConsumerState<CreateOperationScreen> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _venue = TextEditingController();
  final _zoneId = TextEditingController();
  DateTime _eventDate = DateTime.now().add(const Duration(days: 1));
  bool _isSubmitting = false;
  String? _error;

  static final _backendDateFormat = DateFormat("yyyy-MM-dd HH:mm:ss.SSS");

  Future<void> _pickDate() async {
    final date = await showDatePicker(
      context: context,
      initialDate: _eventDate,
      firstDate: DateTime.now().subtract(const Duration(days: 1)),
      lastDate: DateTime.now().add(const Duration(days: 365 * 2)),
    );
    if (date == null || !mounted) return;
    final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(_eventDate));
    if (time == null) return;
    setState(() {
      _eventDate = DateTime(date.year, date.month, date.day, time.hour, time.minute);
    });
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _isSubmitting = true;
      _error = null;
    });
    try {
      final operation = Operation(
        id: 0,
        name: _name.text.trim(),
        venue: _venue.text.trim(),
        eventDate: _backendDateFormat.format(_eventDate),
        status: 'active',
        operationalZoneId: int.tryParse(_zoneId.text.trim()) ?? 0,
      );
      await ref.read(operationsApiProvider).createOperation(operation);
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _isSubmitting = false);
    }
  }

  @override
  void dispose() {
    _name.dispose();
    _venue.dispose();
    _zoneId.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('New operation')),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(AppSpacing.lg),
          children: [
            TextFormField(
              controller: _name,
              decoration: const InputDecoration(labelText: 'Operation name'),
              validator: (v) => (v == null || v.isEmpty) ? 'Required' : null,
            ),
            const SizedBox(height: AppSpacing.md),
            TextFormField(
              controller: _venue,
              decoration: const InputDecoration(labelText: 'Venue'),
              validator: (v) => (v == null || v.isEmpty) ? 'Required' : null,
            ),
            const SizedBox(height: AppSpacing.md),
            TextFormField(
              controller: _zoneId,
              decoration: const InputDecoration(labelText: 'Operational zone ID'),
              keyboardType: TextInputType.number,
              validator: (v) => (v == null || int.tryParse(v) == null) ? 'Enter a valid zone ID' : null,
            ),
            const SizedBox(height: AppSpacing.md),
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Event date & time'),
              subtitle: Text(DateFormat('EEE, MMM d, yyyy · h:mm a').format(_eventDate)),
              trailing: const Icon(Icons.edit_calendar_outlined),
              onTap: _pickDate,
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
            AppPrimaryButton(label: 'Create operation', isLoading: _isSubmitting, onPressed: _submit),
          ],
        ),
      ),
    );
  }
}
