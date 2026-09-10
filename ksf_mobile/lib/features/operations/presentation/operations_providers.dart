import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/auth_state.dart';
import '../../../core/models/operation.dart';
import '../data/operations_api.dart';

final operationsApiProvider = Provider<OperationsApi>((ref) => OperationsApi());

final operationsListProvider = FutureProvider.autoDispose<List<Operation>>((ref) {
  final role = ref.watch(authStateProvider).selectedRole;
  return ref.watch(operationsApiProvider).getOperations(role: role);
});
