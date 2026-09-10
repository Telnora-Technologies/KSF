import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/models/rule_engine.dart';
import '../data/rule_engine_api.dart';

final ruleEngineApiProvider = Provider<RuleEngineApi>((ref) => RuleEngineApi());

final triggersListProvider = FutureProvider.autoDispose<List<RuleTrigger>>((ref) {
  return ref.watch(ruleEngineApiProvider).getTriggers();
});

final triggerLogsProvider = FutureProvider.autoDispose<List<TriggerLogEntry>>((ref) {
  return ref.watch(ruleEngineApiProvider).getLogs();
});
