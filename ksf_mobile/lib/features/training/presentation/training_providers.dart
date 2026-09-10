import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/auth/auth_state.dart';
import '../../../core/models/training.dart';
import '../data/training_api.dart';

final trainingApiProvider = Provider<TrainingApi>((ref) => TrainingApi());

final trainingListProvider = FutureProvider.autoDispose<List<TrainingRecord>>((ref) {
  final role = ref.watch(authStateProvider).selectedRole;
  final api = ref.watch(trainingApiProvider);
  return (role == 'admin') ? api.getAllTraining() : api.getMyTraining();
});
