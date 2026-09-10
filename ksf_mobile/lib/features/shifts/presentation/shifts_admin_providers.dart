import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/shift.dart';
import '../data/shifts_api.dart';

final shiftsApiProvider = Provider<ShiftsApi>((ref) => ShiftsApi());

final allShiftsProvider = FutureProvider.autoDispose<List<Shift>>((ref) {
  return ref.watch(shiftsApiProvider).getAllShifts();
});

final onDutyPersonnelProvider = FutureProvider.autoDispose<List<Shift>>((ref) {
  return ref.watch(shiftsApiProvider).getOnDutyPersonnel();
});
