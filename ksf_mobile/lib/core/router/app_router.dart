import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../features/auth/presentation/login_screen.dart';
import '../../features/dashboard_shell/presentation/role_dashboard_router.dart';
import '../../features/role_selection/presentation/role_selection_screen.dart';
import '../auth/auth_state.dart';
import 'app_page_transition.dart';

final routerProvider = Provider<GoRouter>((ref) {
  return GoRouter(
    initialLocation: '/login',
    refreshListenable: _AuthChangeNotifier(ref),
    redirect: (context, state) {
      final authState = ref.read(authStateProvider);
      final loggingIn = state.matchedLocation == '/login';
      final selectingRole = state.matchedLocation == '/role-select';

      if (authState.status == AuthStatus.unknown) {
        return null; // wait for _restoreSession to resolve
      }
      if (authState.status == AuthStatus.unauthenticated) {
        return loggingIn ? null : '/login';
      }
      // authenticated from here on
      if (authState.needsRoleSelection) {
        return selectingRole ? null : '/role-select';
      }
      if (loggingIn || selectingRole) {
        return '/dashboard';
      }
      return null;
    },
    routes: [
      GoRoute(
        path: '/login',
        pageBuilder: (context, state) =>
            buildPageTransition(child: const LoginScreen(), state: state),
      ),
      GoRoute(
        path: '/role-select',
        pageBuilder: (context, state) =>
            buildPageTransition(child: const RoleSelectionScreen(), state: state),
      ),
      GoRoute(
        path: '/dashboard',
        pageBuilder: (context, state) =>
            buildPageTransition(child: const RoleDashboardRouter(), state: state),
      ),
    ],
  );
});

/// Bridges Riverpod's authStateProvider to go_router's Listenable-based refresh.
class _AuthChangeNotifier extends ChangeNotifier {
  _AuthChangeNotifier(Ref ref) {
    ref.listen(authStateProvider, (previous, next) => notifyListeners());
  }
}
