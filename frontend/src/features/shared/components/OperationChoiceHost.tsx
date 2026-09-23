import React, { useEffect, useState } from 'react';
import { Modal, View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import {
  registerOperationChoiceHost,
  type OperationChoice,
  type OperationOption,
} from '../../../utils/operationChoice';

interface ChoiceRequest {
  options: OperationOption[];
  resolve: (choice: OperationChoice) => void;
}

// Popup asking "Which operation is this report for?" — shown only when the
// reporter is rostered on more than one active operation.
export default function OperationChoiceHost() {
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
              <TouchableOpacity key={op.id} style={styles.option} onPress={() => finish(op.id)}>
                <Text style={styles.optionName}>{op.name}</Text>
                {!!op.venue && <Text style={styles.optionMeta}>{op.venue}</Text>}
              </TouchableOpacity>
            ))}
          </ScrollView>
          <TouchableOpacity style={styles.secondary} onPress={() => finish(null)}>
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 24 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20, maxHeight: '80%' },
  title: { fontSize: 18, fontWeight: '800', color: '#111111' },
  subtitle: { fontSize: 13, color: '#666666', marginTop: 4, marginBottom: 12 },
  list: { flexGrow: 0 },
  option: {
    borderWidth: 1,
    borderColor: '#E2E2E2',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    backgroundColor: '#F7F8FF',
  },
  optionName: { fontSize: 16, fontWeight: '700', color: '#111111' },
  optionMeta: { fontSize: 13, color: '#666666', marginTop: 2 },
  secondary: { paddingVertical: 12, alignItems: 'center' },
  cancelText: { fontSize: 14, fontWeight: '600', color: '#B00020' },
});
