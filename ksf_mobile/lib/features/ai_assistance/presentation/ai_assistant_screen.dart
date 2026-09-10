import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../data/ai_assistance_api.dart';

final aiAssistanceApiProvider = Provider<AiAssistanceApi>((ref) => AiAssistanceApi());

/// Simple single-query assistant — the backend's /ai/history endpoint is a
/// not-yet-implemented stub (always returns an empty array), so there's no
/// persisted conversation to show; this is query-in, answer-out per request.
class AiAssistantScreen extends ConsumerStatefulWidget {
  const AiAssistantScreen({super.key});

  @override
  ConsumerState<AiAssistantScreen> createState() => _AiAssistantScreenState();
}

class _AiAssistantScreenState extends ConsumerState<AiAssistantScreen> {
  final _queryController = TextEditingController();
  bool _isLoading = false;
  String? _answer;
  String? _error;

  @override
  void dispose() {
    _queryController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final query = _queryController.text.trim();
    if (query.isEmpty) return;
    setState(() {
      _isLoading = true;
      _answer = null;
      _error = null;
    });
    try {
      final result = await ref.read(aiAssistanceApiProvider).query(query);
      setState(() => _answer = result.answer);
    } catch (e) {
      setState(() => _error = e.toString().replaceFirst('Exception: ', ''));
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('AI Assistant')),
      body: Padding(
        padding: const EdgeInsets.all(AppSpacing.lg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TextField(
              controller: _queryController,
              decoration: const InputDecoration(hintText: 'Ask a question about operations, reports, shifts…'),
              maxLines: 3,
              onSubmitted: (_) => _submit(),
            ),
            const SizedBox(height: AppSpacing.md),
            FilledButton.icon(
              onPressed: _isLoading ? null : _submit,
              icon: _isLoading
                  ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : const Icon(Icons.send),
              label: const Text('Ask'),
            ),
            const SizedBox(height: AppSpacing.xl),
            if (_error != null)
              Text(_error!, style: const TextStyle(color: AppColors.danger)),
            if (_answer != null)
              Expanded(
                child: SingleChildScrollView(
                  child: Card(
                    child: Padding(
                      padding: const EdgeInsets.all(AppSpacing.md),
                      child: Text(_answer!),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
