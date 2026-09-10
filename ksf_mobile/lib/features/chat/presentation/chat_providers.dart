import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/chat_conversation.dart';
import '../../../core/models/user.dart';
import '../data/chat_api.dart';

final chatApiProvider = Provider<ChatApi>((ref) => ChatApi());

final conversationsListProvider = FutureProvider.autoDispose<List<ChatConversation>>((ref) {
  return ref.watch(chatApiProvider).getConversations();
});

final chatUsersProvider = FutureProvider.autoDispose<List<AppUser>>((ref) {
  return ref.watch(chatApiProvider).getChatUsers();
});
