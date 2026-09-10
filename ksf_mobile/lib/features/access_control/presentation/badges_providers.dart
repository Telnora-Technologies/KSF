import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/badge.dart';
import '../data/badges_api.dart';

final badgesApiProvider = Provider<BadgesApi>((ref) => BadgesApi());

final badgesListProvider = FutureProvider.autoDispose<List<EntryBadge>>((ref) {
  return ref.watch(badgesApiProvider).getAll();
});
