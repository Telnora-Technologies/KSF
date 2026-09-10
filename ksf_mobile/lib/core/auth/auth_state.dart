import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../api/auth_interceptor.dart';
import '../models/user.dart';
import 'auth_repository.dart';
import 'token_storage.dart';

enum AuthStatus { unknown, authenticated, unauthenticated }

class AuthState {
  final AuthStatus status;
  final AppUser? user;
  final String? selectedRole;

  const AuthState({
    this.status = AuthStatus.unknown,
    this.user,
    this.selectedRole,
  });

  bool get needsRoleSelection =>
      status == AuthStatus.authenticated &&
      selectedRole == null &&
      (user?.roleNames.length ?? 0) > 1;

  AuthState copyWith({AuthStatus? status, AppUser? user, String? selectedRole}) {
    return AuthState(
      status: status ?? this.status,
      user: user ?? this.user,
      selectedRole: selectedRole ?? this.selectedRole,
    );
  }
}

class AuthNotifier extends StateNotifier<AuthState> {
  AuthNotifier(this._repository) : super(const AuthState()) {
    AuthInterceptor.onUnauthorized = _handleUnauthorized;
    _restoreSession();
  }

  final AuthRepository _repository;

  Future<void> _restoreSession() async {
    final token = await TokenStorage.instance.readToken();
    if (token == null || token.isEmpty) {
      state = state.copyWith(status: AuthStatus.unauthenticated);
      return;
    }
    try {
      final user = await _repository.fetchCurrentUser();
      final role = user.roleNames.length == 1 ? user.roleNames.first : null;
      state = AuthState(status: AuthStatus.authenticated, user: user, selectedRole: role);
    } catch (_) {
      state = state.copyWith(status: AuthStatus.unauthenticated);
    }
  }

  Future<void> login(String userName, String password) async {
    final result = await _repository.login(userName: userName, password: password);
    final role = result.user.roleNames.length == 1 ? result.user.roleNames.first : null;
    state = AuthState(status: AuthStatus.authenticated, user: result.user, selectedRole: role);
  }

  void selectRole(String role) {
    state = state.copyWith(selectedRole: role);
  }

  /// Sends a multi-role user back to the role-selection screen.
  void switchRole() {
    state = AuthState(status: state.status, user: state.user, selectedRole: null);
  }

  Future<void> logout() async {
    await _repository.logout();
    state = const AuthState(status: AuthStatus.unauthenticated);
  }

  void _handleUnauthorized() {
    state = const AuthState(status: AuthStatus.unauthenticated);
  }
}

final authRepositoryProvider = Provider<AuthRepository>((ref) => AuthRepository());

final rolesListProvider = FutureProvider.autoDispose((ref) {
  return ref.watch(authRepositoryProvider).fetchRoles();
});

final authStateProvider = StateNotifierProvider<AuthNotifier, AuthState>((ref) {
  return AuthNotifier(ref.watch(authRepositoryProvider));
});
