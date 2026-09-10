import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/auth_state.dart';
import '../../transport/presentation/coordinator_shell.dart';
import '../../transport/presentation/transport_shell.dart';
import 'admin_shell.dart';
import 'personnel_shell.dart';

/// Switches on the active role to pick which shell to show. Admin and Gideon
/// get AdminShell; Transport Lead/Dispatcher get the transport operations
/// shell; Transport Coordinator gets their single-route view; every other
/// role gets PersonnelShell.
class RoleDashboardRouter extends ConsumerWidget {
  const RoleDashboardRouter({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final authState = ref.watch(authStateProvider);
    final role = authState.selectedRole ?? 'unknown';

    if (role == 'admin' || role == 'gideon') {
      return const AdminShell();
    }
    if (role == 'transport_lead' || role == 'transport_dispatcher') {
      return const TransportShell();
    }
    if (role == 'transport_coordinator') {
      return const CoordinatorShell();
    }

    return const PersonnelShell();
  }
}
