import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/incident.dart';
import '../data/incidents_api.dart';

final incidentsApiProvider = Provider<IncidentsApi>((ref) => IncidentsApi());

final myIncidentsProvider = FutureProvider.autoDispose<List<Incident>>((ref) {
  return ref.watch(incidentsApiProvider).getMyIncidents();
});
