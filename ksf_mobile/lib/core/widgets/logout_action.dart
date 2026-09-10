import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../auth/auth_state.dart';

/// A standard logout IconButton for AppBar `actions:` — used across every
/// top-level tab screen so the user can always sign out from wherever they are.
class LogoutAction extends ConsumerWidget {
  const LogoutAction({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return IconButton(
      icon: const Icon(Icons.logout),
      tooltip: 'Logout',
      onPressed: () => ref.read(authStateProvider.notifier).logout(),
    );
  }
}
