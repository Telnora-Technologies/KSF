import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/envelope.dart';
import '../../../core/models/training.dart';

class TrainingApi {
  final _dio = ApiClient.instance.dio;

  Future<List<TrainingRecord>> getMyTraining() => _getList(Endpoints.training);
  Future<List<TrainingRecord>> getAllTraining() => _getList(Endpoints.adminTraining);

  /// Only 'text' content is supported in this build — audio/video/document
  /// need a media picker + async S3 upload flow not yet built.
  Future<void> createTextTraining({required String title, required String message}) async {
    final response = await _dio.post(Endpoints.adminTraining, data: {
      'title': title,
      'type': 'text',
      'message': message,
    });
    final envelope = Envelope<dynamic>.fromJson(response.data as Map<String, dynamic>, null);
    if (!envelope.success) throw Exception(envelope.errorMessage);
  }

  Future<List<TrainingRecord>> _getList(String path) async {
    final response = await _dio.get(path);
    final envelope = Envelope<List<dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as List<dynamic>,
    );
    if (!envelope.success) throw Exception(envelope.errorMessage);
    return (envelope.data ?? []).map((t) => TrainingRecord.fromJson(t as Map<String, dynamic>)).toList();
  }
}
