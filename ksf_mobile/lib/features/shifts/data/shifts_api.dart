import 'package:intl/intl.dart';

import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/envelope.dart';
import '../../../core/models/shift.dart';

class ShiftsApi {
  final _dio = ApiClient.instance.dio;
  static final _fmt = DateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'");

  Future<List<Shift>> getAllShifts() async {
    final response = await _dio.get(Endpoints.shifts);
    return _parseList(response.data);
  }

  Future<List<Shift>> getMyShifts(int userId) async {
    final response = await _dio.get(Endpoints.shiftsByUser(userId));
    return _parseList(response.data);
  }

  Future<List<Shift>> getOnDutyPersonnel({String? unit}) async {
    final response = await _dio.get(
      Endpoints.shiftsOnDuty,
      queryParameters: unit != null && unit.isNotEmpty ? {'unit': unit} : null,
    );
    return _parseList(response.data);
  }

  Future<Shift> createShift({
    String? name,
    String? unit,
    String? dutyLocation,
    required DateTime startTime,
    required DateTime endTime,
    int? assignedPersonnelId,
    String specialDutyTag = '',
  }) async {
    final response = await _dio.post(Endpoints.shifts, data: {
      if (name != null) 'name': name,
      if (unit != null) 'unit': unit,
      if (dutyLocation != null) 'duty_location': dutyLocation,
      'start_time': _fmt.format(startTime.toUtc()),
      'end_time': _fmt.format(endTime.toUtc()),
      if (assignedPersonnelId != null) 'assigned_personnel_id': assignedPersonnelId,
      'special_duty_tag': specialDutyTag,
    });
    return _parseOne(response.data);
  }

  Future<Shift> assignShift({required int shiftId, required int userId}) async {
    final response = await _dio.patch(Endpoints.shiftAssign(shiftId), data: {'user_id': userId});
    return _parseOne(response.data);
  }

  Future<Shift> startShift(int shiftId) async {
    final response = await _dio.patch(Endpoints.shiftStart(shiftId));
    return _parseOne(response.data);
  }

  Future<Shift> endShift(int shiftId) async {
    final response = await _dio.patch(Endpoints.shiftEnd(shiftId));
    return _parseOne(response.data);
  }

  Future<Shift> completeShift(int shiftId) async {
    final response = await _dio.patch(Endpoints.shiftComplete(shiftId));
    return _parseOne(response.data);
  }

  List<Shift> _parseList(dynamic raw) {
    final envelope = Envelope<List<dynamic>>.fromJson(
      raw as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((s) => Shift.fromJson(s as Map<String, dynamic>)).toList();
  }

  Shift _parseOne(dynamic raw) {
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      raw as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success || envelope.data == null) throw Exception(envelope.errorMessage);
    return Shift.fromJson(envelope.data!);
  }
}
