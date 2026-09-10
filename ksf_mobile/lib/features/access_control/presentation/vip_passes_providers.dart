import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/vip_pass.dart';
import '../data/vip_passes_api.dart';

final vipPassesApiProvider = Provider<VipPassesApi>((ref) => VipPassesApi());

final vipPassesListProvider = FutureProvider.autoDispose<List<VipPass>>((ref) {
  return ref.watch(vipPassesApiProvider).getAll();
});
