import React, { useEffect, useState } from 'react';
import { Modal, View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import {
  registerOperationChoiceHost,
  type OperationChoice,
  type OperationOption,
} from '../../../utils/operationChoice';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/useAppTheme';

interface ChoiceRequest {
  options: OperationOption[];
  resolve: (choice: OperationChoice) => void;
}

// Popup asking "Which operation is this report for?" — shown only when the
// reporter is rostered on more than one active operation.
export default function OperationChoiceHost() {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const [request, setRequest] = useState<ChoiceRequest | null>(null);

  useEffect(() => registerOperationChoiceHost(setRequest), []);

  if (!request) return null;

  const finish = (choice: OperationChoice) => {
    const current = request;
    setRequest(null);
    current.resolve(choice);
  };

  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => finish(null)}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.title}>Which operation is this report for?</Text>
          <Text style={styles.subtitle}>
            You are on more than one active operation. Pick one to send the report, or cancel.
          </Text>
          <ScrollView style={styles.list}>
            {request.options.map((op) => (
              <TouchableOpacity
                key={op.id}
                style={styles.option}
                onPress={() => finish(op.id)}
                accessibilityLabel={`Select operation ${op.name}`}
                accessibilityRole="button"
              >
                <Text style={styles.optionName}>{op.name}</Text>
                {!!op.venue && <Text style={styles.optionMeta}>{op.venue}</Text>}
              </TouchableOpacity>
            ))}
          </ScrollView>
          <TouchableOpacity
            style={styles.secondary}
            onPress={() => finish(null)}
            accessibilityLabel="Cancel"
            accessibilityRole="button"
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  // Fixed dark scrim regardless of theme - a modal backdrop, not page content.
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 20, maxHeight: '80%' },
  title: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
  subtitle: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 4, marginBottom: 12 },
  list: { flexGrow: 0 },
  option: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    backgroundColor: `${theme.colors.primary}10`,
  },
  optionName: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  optionMeta: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  secondary: { paddingVertical: 12, alignItems: 'center' },
  cancelText: { fontSize: 14, fontWeight: '600', color: theme.colors.error },
});
