import React from 'react';
import { View, Text, FlatList, StyleSheet, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useGetTriggerLogsQuery } from '../../../src/state/features/apiSlice';
import { ScreenContainer } from '../../../src/features/shared/components/ScreenContainer';
import { AppHeader } from '../../../src/features/shared/components/AppHeader';
import { useAppTheme } from '../../../src/theme/useAppTheme';

const RuleEngineLogsScreen = () => {
  const theme = useAppTheme();
  const { data: logs = [], isLoading } = useGetTriggerLogsQuery();

  const getSeverityColor = (severity: string) => {
    switch (severity?.toLowerCase()) {
      case 'critical': return theme.colors.error;
      case 'high': return '#F97316';
      case 'medium': return theme.colors.warning;
      default: return theme.colors.info;
    }
  };

  const renderLog = ({ item }: { item: any }) => (
    <View style={[styles.card, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
      <View style={styles.cardHeader}>
        <View style={[styles.severityDot, { backgroundColor: getSeverityColor(item.severity) }]} />
        <Text style={[styles.cardTitle, { color: theme.colors.text }]}>{item.trigger?.name || 'System Trigger'}</Text>
        <Text style={[styles.cardTime, { color: theme.colors.textSecondary }]}>
          {item.created_at ? new Date(item.created_at).toLocaleString() : 'Recently'}
        </Text>
      </View>
      <Text style={[styles.cardDetails, { color: theme.colors.textSecondary }]}>{item.details || 'No details available'}</Text>
      {item.escalation_target && (
        <View style={[styles.escalationBadge, { backgroundColor: theme.colors.warning + '20' }]}>
          <Ionicons name="arrow-up-circle" size={14} color={theme.colors.warning} />
          <Text style={[styles.escalationText, { color: theme.colors.warning }]}>Escalated to {item.escalation_target}</Text>
        </View>
      )}
    </View>
  );

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader title="Trigger Logs" subtitle="Fired Rules History" icon="list" showBackButton />
      {isLoading ? (
        <ActivityIndicator size="large" color={theme.colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={logs}
          renderItem={renderLog}
          keyExtractor={(item) => item.id.toString()}
          contentContainerStyle={styles.list}
          style={{ flex: 1 }}
          ListEmptyComponent={
            <Text style={[styles.empty, { color: theme.colors.textSecondary }]}>
              No trigger logs yet. Triggers will fire when conditions are met.
            </Text>
          }
        />
      )}
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  list: { padding: 16 },
  card: { borderRadius: 12, padding: 16, marginBottom: 12, borderWidth: 1 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  severityDot: { width: 8, height: 8, borderRadius: 4 },
  cardTitle: { flex: 1, fontSize: 14, fontWeight: '600' },
  cardTime: { fontSize: 11 },
  cardDetails: { fontSize: 13, lineHeight: 18 },
  escalationBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, alignSelf: 'flex-start' },
  escalationText: { fontSize: 12, fontWeight: '600' },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 14 },
});

export default RuleEngineLogsScreen;
