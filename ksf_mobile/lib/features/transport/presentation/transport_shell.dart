import 'package:flutter/material.dart';

import '../../../core/widgets/logout_action.dart';
import '../../../core/widgets/notification_bell_action.dart';
import 'transport_alerts_tab.dart';
import 'transport_dashboard_tab.dart';
import 'transport_fleet_tab.dart';
import 'transport_more_tab.dart';
import 'transport_programs_tab.dart';
import 'transport_routes_tab.dart';

/// Bottom-nav shell for Transport Lead and Transport Dispatcher. Create/assign
/// actions are gated to Lead within each tab; Dispatcher can view everything
/// and update statuses. Covers the core operational flow (dashboard, programs,
/// routes + vehicle/coordinator assignment, fleet, alerts) — Operations Log,
/// Shifts/Roster, and Return Transport are a scoped-out fast-follow.
class TransportShell extends StatefulWidget {
  const TransportShell({super.key});

  @override
  State<TransportShell> createState() => _TransportShellState();
}

class _TransportShellState extends State<TransportShell> {
  int _index = 0;

  static const _tabs = [
    TransportDashboardTab(),
    TransportProgramsTab(),
    TransportRoutesTab(),
    TransportFleetTab(),
    TransportAlertsTab(),
    TransportMoreTab(),
  ];

  static const _titles = ['Dashboard', 'Programs', 'Routes', 'Fleet', 'Alerts', 'More'];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(_titles[_index]),
        actions: const [NotificationBellAction(), LogoutAction()],
      ),
      body: IndexedStack(index: _index, children: _tabs),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: const [
          NavigationDestination(icon: Icon(Icons.dashboard_outlined), label: 'Dashboard'),
          NavigationDestination(icon: Icon(Icons.event_outlined), label: 'Programs'),
          NavigationDestination(icon: Icon(Icons.route_outlined), label: 'Routes'),
          NavigationDestination(icon: Icon(Icons.directions_bus_outlined), label: 'Fleet'),
          NavigationDestination(icon: Icon(Icons.notification_important_outlined), label: 'Alerts'),
          NavigationDestination(icon: Icon(Icons.apps_outlined), label: 'More'),
        ],
      ),
    );
  }
}
