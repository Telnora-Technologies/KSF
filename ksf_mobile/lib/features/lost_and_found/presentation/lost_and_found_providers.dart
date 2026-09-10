import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/lost_found_item.dart';
import '../data/lost_and_found_api.dart';

final lostAndFoundApiProvider = Provider<LostAndFoundApi>((ref) => LostAndFoundApi());

final lostAndFoundListProvider = FutureProvider.autoDispose<List<LostFoundItem>>((ref) {
  return ref.watch(lostAndFoundApiProvider).getAll();
});
