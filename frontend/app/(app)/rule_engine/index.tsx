import React from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, Switch, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useGetTriggersQuery, useUpdateTriggerMutation } from '../../../src/state/features/apiSlice';
import { ScreenContainer } from '../../../src/features/shared/components/ScreenContainer';
import { AppHeader } from '../../../src/features/shared/components/AppHeader';
import { useAppTheme } from '../../../src/theme/useAppTheme';

const RuleEngineIndexScreen = () => {
  const theme = useAppTheme();
  const router = useRouter();
  const { data: triggers = [], isLoading, refetch } = useGetTriggersQuery();
  const [updateTrigger] = useUpdateTriggerMutation();

  const handleToggleTrigger = async (trigger: any) => {
    try {
      await updateTrigger({ id: trigger.id, body: { is_active: !trigger.is_active } }).unwrap();
      refetch();
    } catch (err) {
      Alert.alert('Error', 'Failed to update trigger status');
    }
  };

  const renderTrigger = ({ item }: { item: any }) => (
    <TouchableOpacity 
      style={[styles.card, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
      onPress={() => router.push(`/(app)/rule_engine/logs` as any)}
    >
      <View style={styles.cardContent}>
        <Ionicons name="flash" size={24} color={item.is_active ? theme.colors.primary : theme.colors.inactive} />
        <View style={styles.cardInfo}>
          <Text style={[styles.cardTitle, { color: theme.colors.text }]}>{item.name}</Text>
          <Text style={[styles.cardSubtitle, { color: theme.colors.textSecondary }]}>{item.description || 'No description'}</Text>
          {item.threshold_value != null && (
            <Text style={[styles.cardMeta, { color: theme.colors.textSecondary }]}>
              Threshold: {item.threshold_value} • Escalates to: {item.escalation_target || 'None'}
            </Text>
          )}
        </View>
        <Switch
          value={item.is_active}
          onValueChange={() => handleToggleTrigger(item)}
          trackColor={{ false: theme.colors.border, true: theme.colors.primary + '80' }}
          thumbColor={item.is_active ? theme.colors.primary : theme.colors.textSecondary}
        />
      </View>
    </TouchableOpacity>
  );

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Rule Engine" subtitle="Automated Triggers" icon="flash" showBackButton />
      {isLoading ? (
        <ActivityIndicator size="large" color={theme.colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={triggers}
          renderItem={renderTrigger}
          keyExtractor={(item) => item.id.toString()}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <Text style={[styles.empty, { color: theme.colors.textSecondary }]}>
              No triggers configured. Add triggers to automate actions.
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
  cardContent: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardInfo: { flex: 1 },
  cardTitle: { fontSize: 16, fontWeight: '600' },
  cardSubtitle: { fontSize: 12, marginTop: 2 },
  cardMeta: { fontSize: 11, marginTop: 4, fontStyle: 'italic' },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 14 },
});

export default RuleEngineIndexScreen;
