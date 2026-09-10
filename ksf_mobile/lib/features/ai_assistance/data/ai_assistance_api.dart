import '../../../core/api/api_client.dart';
import '../../../core/api/endpoints.dart';
import '../../../core/models/envelope.dart';

class AiQueryResult {
  final String question;
  final String answer;
  final String processingTime;

  AiQueryResult({required this.question, required this.answer, this.processingTime = ''});

  factory AiQueryResult.fromJson(Map<String, dynamic> json) {
    return AiQueryResult(
      question: json['question'] as String? ?? '',
      answer: json['answer'] as String? ?? '',
      processingTime: json['processing_time'] as String? ?? '',
    );
  }
}

class AiAssistanceApi {
  final _dio = ApiClient.instance.dio;

  Future<AiQueryResult> query(String question) async {
    final response = await _dio.post(Endpoints.aiQuery, data: {'query': question});
    final envelope = Envelope<Map<String, dynamic>>.fromJson(
      response.data as Map<String, dynamic>,
      (json) => json as Map<String, dynamic>,
    );
    if (!envelope.success || envelope.data == null) throw Exception(envelope.errorMessage);
    return AiQueryResult.fromJson(envelope.data!);
  }
}
