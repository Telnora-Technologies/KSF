import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/lost_pass_request.dart';
import '../data/lost_pass_request_api.dart';

final lostPassRequestApiProvider = Provider<LostPassRequestApi>((ref) => LostPassRequestApi());

final myLostPassRequestsProvider = FutureProvider.autoDispose<List<LostPassRequest>>((ref) {
  return ref.watch(lostPassRequestApiProvider).getMine();
});

final allLostPassRequestsProvider = FutureProvider.autoDispose<List<LostPassRequest>>((ref) {
  return ref.watch(lostPassRequestApiProvider).getAll();
});
