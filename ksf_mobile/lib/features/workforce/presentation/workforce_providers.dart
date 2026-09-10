import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/workforce.dart';
import '../data/workforce_api.dart';

final workforceApiProvider = Provider<WorkforceApi>((ref) => WorkforceApi());

final workforceListProvider = FutureProvider.autoDispose<List<WorkforceEntry>>((ref) {
  return ref.watch(workforceApiProvider).getAll();
});

final workforceDepartmentsProvider = FutureProvider.autoDispose<List<WorkforceDepartment>>((ref) {
  return ref.watch(workforceApiProvider).getDepartments();
});

final workforceRegionsProvider = FutureProvider.autoDispose<List<WorkforceRegion>>((ref) {
  return ref.watch(workforceApiProvider).getRegions();
});
