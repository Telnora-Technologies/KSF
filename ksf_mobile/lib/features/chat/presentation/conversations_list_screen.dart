import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/auth/auth_state.dart';
import '../../../core/models/chat_conversation.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/theme/app_motion.dart';
import '../../../core/theme/app_spacing.dart';
import '../../../core/widgets/app_empty_state.dart';
import '../../../core/widgets/fade_slide_in.dart';
import 'chat_providers.dart';
import 'chat_thread_screen.dart';
import 'new_chat_screen.dart';

class ConversationsListScreen extends ConsumerWidget {
  const ConversationsListScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final conversationsAsync = ref.watch(conversationsListProvider);
    final selfId = ref.watch(authStateProvider).user?.id ?? 0;

    return Scaffold(
      appBar: AppBar(title: const Text('Chat')),
      floatingActionButton: FloatingActionButton.extended(
        icon: const Icon(Icons.add_comment_outlined),
        label: const Text('New chat'),
        onPressed: () async {
          final started = await Navigator.of(context).push<bool>(
            MaterialPageRoute(builder: (_) => const NewChatScreen()),
          );
          if (started == true) ref.invalidate(conversationsListProvider);
        },
      ),
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(conversationsListProvider.future),
        child: conversationsAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, st) => AppEmptyState(
            icon: Icons.error_outline,
            title: 'Could not load conversations',
            message: err.toString(),
            actionLabel: 'Retry',
            onAction: () => ref.invalidate(conversationsListProvider),
            iconColor: AppColors.danger,
          ),
          data: (conversations) {
            if (conversations.isEmpty) {
              return const AppEmptyState(
                icon: Icons.chat_bubble_outline,
                title: 'No conversations yet',
                message: 'Tap "New chat" to message someone.',
              );
            }
            return ListView.separated(
              padding: const EdgeInsets.all(AppSpacing.lg),
              itemCount: conversations.length,
              separatorBuilder: (context, index) => const SizedBox(height: AppSpacing.sm),
              itemBuilder: (context, index) {
                final conversation = conversations[index];
                return FadeSlideIn(
                  delay: AppMotion.staggerStep * index,
                  child: _ConversationTile(conversation: conversation, selfId: selfId),
                );
              },
            );
          },
        ),
      ),
    );
  }
}

class _ConversationTile extends StatelessWidget {
  const _ConversationTile({required this.conversation, required this.selfId});

  final ChatConversation conversation;
  final int selfId;

  @override
  Widget build(BuildContext context) {
    final name = conversation.displayName(selfId);

    return Card(
      child: ListTile(
        leading: CircleAvatar(
          backgroundColor: AppColors.accent.withValues(alpha: 0.12),
          child: Icon(
            conversation.type == 'group' ? Icons.groups_outlined : Icons.person_outline,
            color: AppColors.accent,
          ),
        ),
        title: Text(name),
        subtitle: conversation.lastMessageAt != null
            ? Text(DateFormat('MMM d, h:mm a').format(conversation.lastMessageAt!))
            : const Text('No messages yet'),
        onTap: () => Navigator.of(context).push(
          MaterialPageRoute(builder: (_) => ChatThreadScreen(conversation: conversation)),
        ),
      ),
    );
  }
}
