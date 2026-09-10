import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/envelope.dart';
import '../../../core/models/transport.dart';
import '../../../core/models/transport_extras.dart';

class TransportApi {
  final _dio = ApiClient.instance.dio;

  Future<DashboardOverview> getDashboard(int programId) async {
    final response = await _dio.get(Endpoints.transportDashboard, queryParameters: {'program_id': programId});
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success || envelope.data == null) throw Exception(envelope.errorMessage);
    return DashboardOverview.fromJson(envelope.data!);
  }

  Future<List<TransportProgram>> getPrograms() async {
    final response = await _dio.get(Endpoints.transportPrograms);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((p) => TransportProgram.fromJson(p as Map<String, dynamic>)).toList();
  }

  Future<void> createProgram({
    required String name,
    required String venueName,
    required String venueAddress,
    required String pickupWindow,
    required String returnWindow,
    required String programDate,
  }) async {
    final response = await _dio.post(Endpoints.transportPrograms, data: {
      'name': name,
      'venue_name': venueName,
      'venue_address': venueAddress,
      'pickup_window': pickupWindow,
      'return_window': returnWindow,
      'program_date': programDate,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<void> updateProgramStatus({required int id, required String status}) async {
    final response = await _dio.put(Endpoints.transportProgramStatus(id), data: {'status': status});
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<List<TransportRoute>> getRoutes() async {
    final response = await _dio.get(Endpoints.transportRoutes);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((r) => TransportRoute.fromJson(r as Map<String, dynamic>)).toList();
  }

  Future<RouteDetail> getRouteDetail(int id) async {
    final response = await _dio.get(Endpoints.transportRoute(id));
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success || envelope.data == null) throw Exception(envelope.errorMessage);
    return RouteDetail.fromJson(envelope.data!);
  }

  Future<void> createRoute({
    required String name,
    required int programId,
    required String meetingPointAddress,
    required String pickupTimeWindow,
    required int expectedAttendance,
  }) async {
    final response = await _dio.post(Endpoints.transportRoutes, data: {
      'name': name,
      'program_id': programId,
      'meeting_point_address': meetingPointAddress,
      'meeting_point_lat': 0,
      'meeting_point_lng': 0,
      'pickup_time_window': pickupTimeWindow,
      'expected_attendance': expectedAttendance,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<void> updateRouteStatus({required int id, required String status}) async {
    final response = await _dio.put(Endpoints.transportRouteStatus(id), data: {'status': status});
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<void> assignCoordinator({required int routeId, required int coordinatorId}) async {
    final response =
        await _dio.post(Endpoints.transportRouteCoordinators(routeId), data: {'coordinator_id': coordinatorId});
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<void> assignVehicleToRoute({required int routeId, required int vehicleId, bool isReturnTrip = false}) async {
    final response = await _dio.post(Endpoints.transportVehicleAssignments, data: {
      'route_id': routeId,
      'vehicle_id': vehicleId,
      'is_return_trip': isReturnTrip,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<CoordinatorRouteView> getMyRoute() async {
    final response = await _dio.get(Endpoints.transportCoordinatorMyRoute);
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success || envelope.data == null) throw Exception(envelope.errorMessage);
    return CoordinatorRouteView.fromJson(envelope.data!);
  }

  Future<void> submitCoordinatorData({
    required int routeId,
    required int confirmedLiveCount,
    required String routeStatus,
    String issueFlags = '',
    String notes = '',
  }) async {
    final response = await _dio.post(Endpoints.transportCoordinatorSubmitData(routeId), data: {
      'confirmed_live_count': confirmedLiveCount,
      'route_status': routeStatus,
      'issue_flags': issueFlags,
      'notes': notes,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<List<TransportVehicle>> getVehicles() async {
    final response = await _dio.get(Endpoints.transportFleetVehicles);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((v) => TransportVehicle.fromJson(v as Map<String, dynamic>)).toList();
  }

  Future<void> createVehicle({
    required String plateNumber,
    required String vehicleType,
    String make = '',
    String model = '',
    required int capacity,
  }) async {
    final response = await _dio.post(Endpoints.transportFleetVehicles, data: {
      'plate_number': plateNumber,
      'vehicle_type': vehicleType,
      'make': make,
      'model': model,
      'capacity': capacity,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<void> updateVehicleAssignmentStatus({required int assignmentId, required String status}) async {
    final response =
        await _dio.put(Endpoints.transportVehicleAssignmentStatus(assignmentId), data: {'status': status});
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<List<TransportAlert>> getAlertsByProgram(int programId) async {
    final response = await _dio.get(Endpoints.transportAlertsByProgram(programId));
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((a) => TransportAlert.fromJson(a as Map<String, dynamic>)).toList();
  }

  Future<void> resolveAlert({required int id, String resolutionNotes = ''}) async {
    final response = await _dio.put(Endpoints.transportAlertResolve(id), data: {'resolution_notes': resolutionNotes});
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  // --- Operations log ---

  Future<List<TransportOperationsLogEntry>> getOperationsLog({String? entityType}) async {
    final response = await _dio.get(
      Endpoints.transportOperationsLog,
      queryParameters: entityType != null && entityType.isNotEmpty ? {'entity_type': entityType} : null,
    );
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? [])
        .map((e) => TransportOperationsLogEntry.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  // --- Shifts & roster ---

  Future<List<TransportShift>> getMyTransportShifts() async {
    final response = await _dio.get(Endpoints.transportMyShifts);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((s) => TransportShift.fromJson(s as Map<String, dynamic>)).toList();
  }

  Future<List<TransportShift>> getShiftsByProgram(int programId) async {
    final response = await _dio.get(Endpoints.transportShiftsByProgram(programId));
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((s) => TransportShift.fromJson(s as Map<String, dynamic>)).toList();
  }

  Future<void> createTransportShift({
    required int userId,
    required int programId,
    required DateTime startTime,
    required DateTime endTime,
    required String shiftType,
    String notes = '',
  }) async {
    final response = await _dio.post(Endpoints.transportShifts, data: {
      'user_id': userId,
      'program_id': programId,
      'start_time': startTime.toUtc().toIso8601String(),
      'end_time': endTime.toUtc().toIso8601String(),
      'shift_type': shiftType,
      'notes': notes,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<void> checkInOutShift({required int shiftId, required bool checkIn}) async {
    final response = await _dio.post(Endpoints.transportShiftCheckInOut(shiftId), data: {
      'action': checkIn ? 'check_in' : 'check_out',
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  // --- Return transport ---

  Future<ReturnStatus> getReturnStatus(int routeId) async {
    final response = await _dio.get(Endpoints.transportReturnStatus(routeId));
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success || envelope.data == null) throw Exception(envelope.errorMessage);
    return ReturnStatus.fromJson(envelope.data!);
  }

  Future<void> submitReturnData({
    required int routeId,
    required int returnExpectedCount,
    int extraRidersCount = 0,
    String notes = '',
  }) async {
    final response = await _dio.post(Endpoints.transportReturnSubmit(routeId), data: {
      'route_id': routeId,
      'return_expected_count': returnExpectedCount,
      'extra_riders_count': extraRidersCount,
      'notes': notes,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<void> assignReturnVehicle({required int returnTransportId, required int vehicleId}) async {
    final response = await _dio.post(Endpoints.transportReturnAssignVehicle, data: {
      'return_transport_id': returnTransportId,
      'vehicle_id': vehicleId,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<void> updateReturnVehicleStatus({required int assignmentId, required String status}) async {
    final response =
        await _dio.put(Endpoints.transportReturnVehicleStatus(assignmentId), data: {'status': status});
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }
}
