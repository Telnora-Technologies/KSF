import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import 'chat_providers.dart';
import 'chat_thread_screen.dart';

class NewChatScreen extends ConsumerWidget {
  const NewChatScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final usersAsync = ref.watch(chatUsersProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('New chat')),
      body: usersAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, st) => AppEmptyState(
          icon: Icons.error_outline,
          title: 'Could not load users',
          message: err.toString(),
          iconColor: AppColors.danger,
        ),
        data: (users) {
          if (users.isEmpty) {
            return const AppEmptyState(icon: Icons.people_outline, title: 'No one else to message yet');
          }
          return ListView.separated(
            padding: const EdgeInsets.all(AppSpacing.lg),
            itemCount: users.length,
            separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
            itemBuilder: (context, index) {
              final user = users[index];
              return Card(
                child: ListTile(
                  leading: CircleAvatar(
                    backgroundColor: AppColors.accent.withValues(alpha: 0.12),
                    child: Text(
                      user.firstname.isNotEmpty ? user.firstname[0].toUpperCase() : '?',
                      style: const TextStyle(color: AppColors.accent, fontWeight: FontWeight.w700),
                    ),
                  ),
                  title: Text(user.fullName),
                  subtitle: Text(user.roleNames.join(', ')),
                  onTap: () async {
                    final conversation = await ref.read(chatApiProvider).createDirect(user.id);
                    if (context.mounted) {
                      Navigator.of(context).pushReplacement(
                        MaterialPageRoute(builder: (_) => ChatThreadScreen(conversation: conversation)),
                      );
                    }
                  },
                ),
              );
            },
          );
        },
      ),
    );
  }
}
