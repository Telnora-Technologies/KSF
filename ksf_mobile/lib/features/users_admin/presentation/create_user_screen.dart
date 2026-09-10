import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/auth_state.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_primary_button.dart';
import 'users_admin_providers.dart';

class CreateUserScreen extends ConsumerStatefulWidget {
  const CreateUserScreen({super.key});

  @override
  ConsumerState<CreateUserScreen> createState() => _CreateUserScreenState();
}

class _CreateUserScreenState extends ConsumerState<CreateUserScreen> {
  final _formKey = GlobalKey<FormState>();
  final _firstname = TextEditingController();
  final _lastname = TextEditingController();
  final _userName = TextEditingController();
  final _password = TextEditingController();
  final _contact = TextEditingController();
  final _email = TextEditingController();
  final _rank = TextEditingController();
  final Set<int> _selectedRoleIds = {};
  bool _isSubmitting = false;
  String? _error;

  @override
  void dispose() {
    _firstname.dispose();
    _lastname.dispose();
    _userName.dispose();
    _password.dispose();
    _contact.dispose();
    _email.dispose();
    _rank.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    if (_selectedRoleIds.isEmpty) {
      setState(() => _error = 'Select at least one role');
      return;
    }
    setState(() {
      _isSubmitting = true;
      _error = null;
    });
    try {
      await ref.read(usersAdminApiProvider).createUser(
            firstname: _firstname.text.trim(),
            lastname: _lastname.text.trim(),
            userName: _userName.text.trim(),
            password: _password.text,
            contact: _contact.text.trim(),
            email: _email.text.trim().isEmpty ? null : _email.text.trim(),
            rank: _rank.text.trim().isEmpty ? null : _rank.text.trim(),
            roleIds: _selectedRoleIds.toList(),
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
    final rolesAsync = ref.watch(rolesListProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('New user')),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(AppSpacing.lg),
          children: [
            TextFormField(
              controller: _firstname,
              decoration: const InputDecoration(labelText: 'First name'),
              validator: (v) => (v == null || v.isEmpty) ? 'Required' : null,
            ),
            const SizedBox(height: AppSpacing.md),
            TextFormField(
              controller: _lastname,
              decoration: const InputDecoration(labelText: 'Last name'),
              validator: (v) => (v == null || v.isEmpty) ? 'Required' : null,
            ),
            const SizedBox(height: AppSpacing.md),
            TextFormField(
              controller: _userName,
              decoration: const InputDecoration(labelText: 'Username'),
              validator: (v) => (v == null || v.length < 3) ? 'At least 3 characters' : null,
            ),
            const SizedBox(height: AppSpacing.md),
            TextFormField(
              controller: _password,
              decoration: const InputDecoration(labelText: 'Temporary password'),
              obscureText: true,
              validator: (v) => (v == null || v.isEmpty) ? 'Required' : null,
            ),
            const SizedBox(height: AppSpacing.md),
            TextFormField(
              controller: _contact,
              decoration: const InputDecoration(labelText: 'Phone number'),
              validator: (v) => (v == null || v.isEmpty) ? 'Required' : null,
            ),
            const SizedBox(height: AppSpacing.md),
            TextFormField(
              controller: _email,
              decoration: const InputDecoration(labelText: 'Email (optional)'),
            ),
            const SizedBox(height: AppSpacing.md),
            TextFormField(
              controller: _rank,
              decoration: const InputDecoration(labelText: 'Rank (optional)'),
            ),
            const SizedBox(height: AppSpacing.lg),
            Text('Roles', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: AppSpacing.sm),
            rolesAsync.when(
              loading: () => const Padding(
                padding: EdgeInsets.symmetric(vertical: AppSpacing.lg),
                child: Center(child: CircularProgressIndicator()),
              ),
              error: (err, st) => Text('Could not load roles: $err'),
              data: (roles) => Wrap(
                spacing: AppSpacing.sm,
                runSpacing: AppSpacing.sm,
                children: roles.map((role) {
                  final selected = _selectedRoleIds.contains(role.id);
                  return FilterChip(
                    label: Text(_displayName(role.name)),
                    selected: selected,
                    onSelected: (value) {
                      setState(() {
                        if (value) {
                          _selectedRoleIds.add(role.id);
                        } else {
                          _selectedRoleIds.remove(role.id);
                        }
                      });
                    },
                  );
                }).toList(),
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: AppSpacing.lg),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(AppSpacing.md),
                decoration: BoxDecoration(
                  color: AppColors.dangerSoft,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Text(_error!, style: const TextStyle(color: AppColors.danger)),
              ),
            ],
            const SizedBox(height: AppSpacing.xl),
            AppPrimaryButton(label: 'Create user', isLoading: _isSubmitting, onPressed: _submit),
            const SizedBox(height: AppSpacing.xl),
          ],
        ),
      ),
    );
  }

  String _displayName(String role) {
    return role
        .split('_')
        .map((w) => w.isEmpty ? w : '${w[0].toUpperCase()}${w.substring(1)}')
        .join(' ');
  }
}
