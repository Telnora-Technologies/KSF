import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/transport.dart';
import '../../../core/models/transport_extras.dart';
import '../data/transport_api.dart';

final transportApiProvider = Provider<TransportApi>((ref) => TransportApi());

final programsListProvider = FutureProvider.autoDispose<List<TransportProgram>>((ref) {
  return ref.watch(transportApiProvider).getPrograms();
});

final routesListProvider = FutureProvider.autoDispose<List<TransportRoute>>((ref) {
  return ref.watch(transportApiProvider).getRoutes();
});

final vehiclesListProvider = FutureProvider.autoDispose<List<TransportVehicle>>((ref) {
  return ref.watch(transportApiProvider).getVehicles();
});

/// The program currently selected in the Dashboard/Alerts tabs — shared so
/// switching it in one place updates the other.
final selectedProgramIdProvider = StateProvider<int?>((ref) => null);

final dashboardOverviewProvider = FutureProvider.autoDispose<DashboardOverview?>((ref) async {
  final programId = ref.watch(selectedProgramIdProvider);
  if (programId == null) return null;
  return ref.watch(transportApiProvider).getDashboard(programId);
});

final alertsForSelectedProgramProvider = FutureProvider.autoDispose<List<TransportAlert>>((ref) async {
  final programId = ref.watch(selectedProgramIdProvider);
  if (programId == null) return [];
  return ref.watch(transportApiProvider).getAlertsByProgram(programId);
});

final myRouteProvider = FutureProvider.autoDispose<CoordinatorRouteView>((ref) {
  return ref.watch(transportApiProvider).getMyRoute();
});

final operationsLogProvider = FutureProvider.autoDispose<List<TransportOperationsLogEntry>>((ref) {
  return ref.watch(transportApiProvider).getOperationsLog();
});

final myTransportShiftsProvider = FutureProvider.autoDispose<List<TransportShift>>((ref) {
  return ref.watch(transportApiProvider).getMyTransportShifts();
});

final transportShiftsForSelectedProgramProvider = FutureProvider.autoDispose<List<TransportShift>>((ref) async {
  final programId = ref.watch(selectedProgramIdProvider);
  if (programId == null) return [];
  return ref.watch(transportApiProvider).getShiftsByProgram(programId);
});
