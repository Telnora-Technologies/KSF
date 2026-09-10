import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/performance.dart';
import '../data/performance_api.dart';

final performanceApiProvider = Provider<PerformanceApi>((ref) => PerformanceApi());

final allUnitsPerformanceProvider = FutureProvider.autoDispose<List<UnitPerformanceReport>>((ref) {
  return ref.watch(performanceApiProvider).getAllUnitsPerformance();
});
