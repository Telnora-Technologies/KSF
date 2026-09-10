import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_primary_button.dart';
import '../../../core/widgets/photo_picker_field.dart';
import 'badges_providers.dart';

class CreateBadgeScreen extends ConsumerStatefulWidget {
  const CreateBadgeScreen({super.key});

  @override
  ConsumerState<CreateBadgeScreen> createState() => _CreateBadgeScreenState();
}

class _CreateBadgeScreenState extends ConsumerState<CreateBadgeScreen> {
  final _formKey = GlobalKey<FormState>();
  final _firstName = TextEditingController();
  final _lastName = TextEditingController();
  final _contactNumber = TextEditingController();
  final _email = TextEditingController();
  String _accessType = 'visitor';
  String _photo = '';
  bool _isSubmitting = false;
  String? _error;

  @override
  void dispose() {
    _firstName.dispose();
    _lastName.dispose();
    _contactNumber.dispose();
    _email.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    if (_photo.isEmpty) {
      setState(() => _error = 'A photo is required to issue a badge');
      return;
    }
    setState(() {
      _isSubmitting = true;
      _error = null;
    });
    try {
      await ref.read(badgesApiProvider).create(
            firstName: _firstName.text.trim(),
            lastName: _lastName.text.trim(),
            contactNumber: _contactNumber.text.trim(),
            accessType: _accessType,
            email: _email.text.trim(),
            photo: _photo,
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
    return Scaffold(
      appBar: AppBar(title: const Text('New badge')),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(AppSpacing.lg),
          children: [
            TextFormField(
              controller: _firstName,
              decoration: const InputDecoration(labelText: 'First name'),
              validator: (v) => (v == null || v.isEmpty) ? 'Required' : null,
            ),
            const SizedBox(height: AppSpacing.md),
            TextFormField(
              controller: _lastName,
              decoration: const InputDecoration(labelText: 'Last name'),
              validator: (v) => (v == null || v.isEmpty) ? 'Required' : null,
            ),
            const SizedBox(height: AppSpacing.md),
            TextFormField(
              controller: _contactNumber,
              decoration: const InputDecoration(labelText: 'Contact number'),
              validator: (v) => (v == null || v.isEmpty) ? 'Required' : null,
            ),
            const SizedBox(height: AppSpacing.md),
            TextFormField(
              controller: _email,
              decoration: const InputDecoration(labelText: 'Email (optional)'),
            ),
            const SizedBox(height: AppSpacing.lg),
            Text('Access type', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: AppSpacing.sm),
            Wrap(
              spacing: AppSpacing.sm,
              children: ['visitor', 'contractor', 'vendor', 'temporary', 'emergency'].map((type) {
                return ChoiceChip(
                  label: Text(type),
                  selected: _accessType == type,
                  onSelected: (_) => setState(() => _accessType = type),
                );
              }).toList(),
            ),
            const SizedBox(height: AppSpacing.lg),
            PhotoPickerField(onChanged: (b64) => setState(() => _photo = b64)),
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
            AppPrimaryButton(label: 'Issue badge', isLoading: _isSubmitting, onPressed: _submit),
          ],
        ),
      ),
    );
  }
}
