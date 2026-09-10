import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/geofence.dart';
import '../data/geofencing_api.dart';

final geofencingApiProvider = Provider<GeofencingApi>((ref) => GeofencingApi());

final geofenceZonesProvider = FutureProvider.autoDispose<List<GeofenceZone>>((ref) {
  return ref.watch(geofencingApiProvider).getZones();
});

final unacknowledgedAlertsProvider = FutureProvider.autoDispose<List<GeofenceAlert>>((ref) {
  return ref.watch(geofencingApiProvider).getUnacknowledgedAlerts();
});
