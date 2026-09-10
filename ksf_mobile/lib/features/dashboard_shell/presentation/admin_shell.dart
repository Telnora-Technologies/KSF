import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../broadcasts/presentation/broadcasts_screen.dart';
import '../../operations/presentation/operations_screen.dart';
import '../../shifts/presentation/shifts_admin_screen.dart';
import '../../units/presentation/units_screen.dart';
import '../../users_admin/presentation/users_list_screen.dart';
import 'admin_more_screen.dart';

/// Bottom-nav shell for Super Admin and Gideon — the two roles central to the
/// requirements doc, with real screens wired to the (now-complete) backend.
class AdminShell extends ConsumerStatefulWidget {
  const AdminShell({super.key});

  @override
  ConsumerState<AdminShell> createState() => _AdminShellState();
}

class _AdminShellState extends ConsumerState<AdminShell> {
  int _index = 0;

  static const _screens = [
    UsersListScreen(),
    UnitsScreen(),
    OperationsScreen(),
    BroadcastsScreen(),
    ShiftsAdminScreen(),
    AdminMoreScreen(),
  ];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: IndexedStack(index: _index, children: _screens),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.people_outline), label: 'Users'),
          NavigationDestination(icon: Icon(Icons.groups_outlined), label: 'Units'),
          NavigationDestination(icon: Icon(Icons.flag_outlined), label: 'Ops'),
          NavigationDestination(icon: Icon(Icons.campaign_outlined), label: 'Broadcasts'),
          NavigationDestination(icon: Icon(Icons.schedule_outlined), label: 'Shifts'),
          NavigationDestination(icon: Icon(Icons.apps_outlined), label: 'More'),
        ],
      ),
    );
  }
}
