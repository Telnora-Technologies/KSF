import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/auth_state.dart';
import '../../../core/models/shift.dart';
import 'shifts_admin_providers.dart';

final myShiftsProvider = FutureProvider.autoDispose<List<Shift>>((ref) async {
  final user = ref.watch(authStateProvider).user;
  if (user == null) return [];
  return ref.watch(shiftsApiProvider).getMyShifts(user.id);
});
