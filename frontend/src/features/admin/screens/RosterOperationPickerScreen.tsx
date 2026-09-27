import React, { useMemo } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, FlatList, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useGetOperationsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';

// This is the new short path to a roster: Dashboard/Operations → Roster →
// pick an operation here → straight into OperationRosterScreen, which
// already renders a roster from just an opId route param (see the existing
// "Roster" button on each Operation History card). This step only adds the
// operation-picker in front of it, mirroring the same operation-picker step
// SpecialRolesScreen already uses (step 3 of its Assign flow).
//
// An operation that has already ended (completed/archived/cancelled) is left
// out of the list entirely — matching SpecialRolesScreen's own picker — so
// this shortcut can't be used to reintroduce roster changes on an ended
// operation. A still-active operation with a future event date is shown
// normally; pre-assigning personnel to it is intentional, not a bug.
const ENDED_STATUSES = ['Completed', 'Archived', 'Cancelled'];

export default function RosterOperationPickerScreen() {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { data: operations = [], isLoading } = useGetOperationsQuery();

  const availableOperations = useMemo(
    () => operations.filter((op) => !ENDED_STATUSES.includes(op.status)),
    [operations]
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backBtn}
          accessibilityLabel="Go back"
          accessibilityRole="button"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.title}>Roster</Text>
          <Text style={styles.subtitle}>Choose an operation to view or manage its roster</Text>
        </View>
      </View>

      {isLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      ) : (
        <FlatList
          data={availableOperations}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.opRow}
              activeOpacity={0.8}
              onPress={() => router.push({ pathname: '/(app)/operationRoster' as any, params: { opId: item.id, opTitle: item.title } })}
              accessibilityLabel={`View roster for ${item.title}, OP-${item.id}, ${item.status}`}
              accessibilityRole="button"
            >
              <View style={styles.opIcon}>
                <Ionicons name="layers" size={18} color={theme.colors.success} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.opTitle}>{item.title}</Text>
                <Text style={styles.opMeta}>OP-{item.id} · {item.status}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          )}
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <Ionicons name="layers-outline" size={28} color={theme.colors.textSecondary} />
              <Text style={styles.emptyText}>No active or upcoming operations to show a roster for.</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 },
  backBtn: { padding: 6 },
  title: { fontSize: 20, fontWeight: '800', color: theme.colors.text },
  subtitle: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  opRow: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card,
    borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border,
  },
  opIcon: { width: 38, height: 38, borderRadius: 10, backgroundColor: `${theme.colors.success}15`, alignItems: 'center', justifyContent: 'center' },
  opTitle: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  opMeta: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },

  emptyCard: {
    alignItems: 'center', paddingVertical: 48, paddingHorizontal: 32, marginTop: 20,
    backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, gap: 10,
  },
  emptyText: { fontSize: 13, color: theme.colors.textSecondary, textAlign: 'center' },
});
