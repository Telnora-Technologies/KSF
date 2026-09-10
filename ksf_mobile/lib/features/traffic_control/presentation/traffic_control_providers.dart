import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/parking_zone.dart';
import '../../../core/models/vehicle.dart';
import '../data/traffic_control_api.dart';

final trafficControlApiProvider = Provider<TrafficControlApi>((ref) => TrafficControlApi());

final vehiclesListProvider = FutureProvider.autoDispose<List<Vehicle>>((ref) {
  return ref.watch(trafficControlApiProvider).getVehicles();
});

final parkingZonesListProvider = FutureProvider.autoDispose<List<ParkingZone>>((ref) {
  return ref.watch(trafficControlApiProvider).getParkingZones();
});
