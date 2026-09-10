import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/blacklist_entry.dart';
import '../data/blacklist_api.dart';

final blacklistApiProvider = Provider<BlacklistApi>((ref) => BlacklistApi());

final blacklistListProvider = FutureProvider.autoDispose<List<BlacklistEntry>>((ref) {
  return ref.watch(blacklistApiProvider).getAll();
});
