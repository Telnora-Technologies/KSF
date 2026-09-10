import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/unit.dart';
import '../../../core/models/user.dart';
import '../data/units_api.dart';

final unitsApiProvider = Provider<UnitsApi>((ref) => UnitsApi());

final unitsListProvider = FutureProvider.autoDispose<List<Unit>>((ref) {
  return ref.watch(unitsApiProvider).getUnits();
});

final unitMembersProvider = FutureProvider.autoDispose.family<List<AppUser>, int>((ref, unitId) {
  return ref.watch(unitsApiProvider).getUnitMembers(unitId);
});
