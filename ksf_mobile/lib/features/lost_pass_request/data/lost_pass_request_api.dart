import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/envelope.dart';
import '../../../core/models/lost_pass_request.dart';

class LostPassRequestApi {
  final _dio = ApiClient.instance.dio;

  Future<List<LostPassRequest>> getAll() => _getList(Endpoints.lostPassRequest);
  Future<List<LostPassRequest>> getMine() => _getList(Endpoints.lostPassRequestMine);

  Future<void> create({
    required String passNumber,
    required String passType,
    required String description,
  }) async {
    final response = await _dio.post(Endpoints.lostPassRequest, data: {
      'pass_number': passNumber,
      'pass_type': passType,
      'description': description,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<void> approve(int id, {String approvalNotes = ''}) async {
    await _postAction(Endpoints.lostPassRequestApprove(id), {'approval_notes': approvalNotes});
  }

  Future<void> reject(int id, {String rejectionReason = ''}) async {
    await _postAction(Endpoints.lostPassRequestReject(id), {'rejection_reason': rejectionReason});
  }

  Future<void> resolve(int id, {bool replacementIssued = true}) async {
    await _postAction(Endpoints.lostPassRequestResolve(id), {'replacement_issued': replacementIssued});
  }

  Future<void> _postAction(String path, Map<String, dynamic> data) async {
    final response = await _dio.post(path, data: data);
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<List<LostPassRequest>> _getList(String path) async {
    final response = await _dio.get(path);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((r) => LostPassRequest.fromJson(r as Map<String, dynamic>)).toList();
  }
}
