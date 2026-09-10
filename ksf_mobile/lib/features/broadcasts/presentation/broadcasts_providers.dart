import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/broadcast.dart';
import '../data/broadcasts_api.dart';

final broadcastsApiProvider = Provider<BroadcastsApi>((ref) => BroadcastsApi());

final broadcastsListProvider = FutureProvider.autoDispose<List<Broadcast>>((ref) {
  return ref.watch(broadcastsApiProvider).getBroadcasts();
});
