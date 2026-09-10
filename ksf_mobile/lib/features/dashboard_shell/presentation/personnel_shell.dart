import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/auth_state.dart';
import '../../auth/presentation/profile_screen.dart';
import '../../incidents/presentation/incidents_list_screen.dart';
import '../../qrf/presentation/qrf_screen.dart';
import '../../shifts/presentation/my_shifts_screen.dart';
import 'more_tools_screen.dart';

/// Bottom-nav shell for every role other than Admin/Gideon: shift check-in/out,
/// generic reports, a role-filtered "More" tools hub (Lost & Found, Lost Pass
/// Requests, and per-unit tools like Badges/VIP Passes/Traffic Control/My Unit),
/// and profile. Quick Response additionally gets its dedicated QRF workflow tab.
class PersonnelShell extends ConsumerStatefulWidget {
  const PersonnelShell({super.key});

  @override
  ConsumerState<PersonnelShell> createState() => _PersonnelShellState();
}

class _PersonnelShellState extends ConsumerState<PersonnelShell> {
  int _index = 0;

  @override
  Widget build(BuildContext context) {
    final isQrf = ref.watch(authStateProvider).selectedRole == 'quick_response';

    final screens = [
      const MyShiftsScreen(),
      const IncidentsListScreen(),
      if (isQrf) const QrfScreen(),
      const MoreToolsScreen(),
      const ProfileScreen(),
    ];

    final destinations = [
      const NavigationDestination(icon: Icon(Icons.schedule_outlined), label: 'My Shifts'),
      const NavigationDestination(icon: Icon(Icons.description_outlined), label: 'Reports'),
      if (isQrf) const NavigationDestination(icon: Icon(Icons.local_police_outlined), label: 'QRF'),
      const NavigationDestination(icon: Icon(Icons.apps_outlined), label: 'More'),
      const NavigationDestination(icon: Icon(Icons.person_outline), label: 'Profile'),
    ];

    final safeIndex = _index >= screens.length ? 0 : _index;

    return Scaffold(
      body: IndexedStack(index: safeIndex, children: screens),
      bottomNavigationBar: NavigationBar(
        selectedIndex: safeIndex,
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: destinations,
      ),
    );
  }
}
