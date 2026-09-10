import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/incident.dart';
import '../data/qrf_api.dart';

final qrfApiProvider = Provider<QrfApi>((ref) => QrfApi());

final qrfAssignedProvider = FutureProvider.autoDispose<List<Incident>>((ref) {
  return ref.watch(qrfApiProvider).getAssigned();
});
