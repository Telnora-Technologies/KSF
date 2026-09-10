import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/envelope.dart';
import '../../../core/models/parking_zone.dart';
import '../../../core/models/vehicle.dart';

class TrafficControlApi {
  final _dio = ApiClient.instance.dio;

  Future<Map<String, dynamic>?> checkPlate(String number) async {
    final response = await _dio.get(Endpoints.plateCheck(number));
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success) return null;
    return envelope.data;
  }

  Future<List<Vehicle>> getVehicles() async {
    final response = await _dio.get(Endpoints.vehicles);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((v) => Vehicle.fromJson(v as Map<String, dynamic>)).toList();
  }

  Future<void> createVehicle({
    required String plateNumber,
    String make = '',
    String model = '',
    String color = '',
  }) async {
    final response = await _dio.post(Endpoints.vehicles, data: {
      'plate_number': plateNumber,
      'make': make,
      'model': model,
      'color': color,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<List<ParkingZone>> getParkingZones() async {
    final response = await _dio.get(Endpoints.parkingZones);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((z) => ParkingZone.fromJson(z as Map<String, dynamic>)).toList();
  }

  Future<void> setZoneOpen({required int zoneId, required bool open}) async {
    final response = await _dio.patch(Endpoints.parkingZoneOpen(zoneId), data: {'open': open});
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }
}
