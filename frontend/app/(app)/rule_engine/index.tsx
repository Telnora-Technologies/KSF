import React, { useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, Switch, Alert, Modal, TextInput, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useGetTriggersQuery, useUpdateTriggerMutation, useCreateTriggerMutation, useDeleteTriggerMutation } from '../../../src/state/features/apiSlice';
import { ScreenContainer } from '../../../src/features/shared/components/ScreenContainer';
import { AppHeader } from '../../../src/features/shared/components/AppHeader';
import { useAppTheme } from '../../../src/theme/useAppTheme';

const CONDITION_TYPES = [
  { value: 'blacklist_match', label: 'Blacklist Match' },
  { value: 'gps_anomaly', label: 'GPS Anomaly' },
  { value: 'incident_frequency', label: 'Incident Frequency' },
  { value: 'missed_checkin', label: 'Missed Check-in' },
];

const ESCALATION_TARGETS = ['QRF', 'Gideon', 'Admin'];

const RuleEngineIndexScreen = () => {
  const theme = useAppTheme();
  const router = useRouter();
  const { data: triggers = [], isLoading, refetch } = useGetTriggersQuery();
  const [updateTrigger] = useUpdateTriggerMutation();
  const [createTrigger, { isLoading: isCreating }] = useCreateTriggerMutation();
  const [updateTriggerFields, { isLoading: isSavingEdit }] = useUpdateTriggerMutation();
  const [deleteTrigger] = useDeleteTriggerMutation();

  const [isAddModalVisible, setIsAddModalVisible] = useState(false);
  // When set, the modal is in edit mode for this trigger's id instead of create mode.
  const [editingTriggerId, setEditingTriggerId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [conditionType, setConditionType] = useState(CONDITION_TYPES[0].value);
  const [thresholdValue, setThresholdValue] = useState('');
  const [escalationTarget, setEscalationTarget] = useState(ESCALATION_TARGETS[0]);

  const handleToggleTrigger = async (trigger: any) => {
    try {
      await updateTrigger({ id: trigger.id, body: { is_active: !trigger.is_active } }).unwrap();
      refetch();
    } catch {
      Alert.alert('Error', 'Failed to update trigger status');
    }
  };

  const resetForm = () => {
    setName('');
    setConditionType(CONDITION_TYPES[0].value);
    setThresholdValue('');
    setEscalationTarget(ESCALATION_TARGETS[0]);
    setEditingTriggerId(null);
  };

  const openCreateModal = () => {
    resetForm();
    setIsAddModalVisible(true);
  };

  const openEditModal = (trigger: any) => {
    setEditingTriggerId(trigger.id);
    setName(trigger.name || '');
    setConditionType(trigger.condition_type || CONDITION_TYPES[0].value);
    setThresholdValue(trigger.threshold_value != null ? String(trigger.threshold_value) : '');
    setEscalationTarget(trigger.escalation_target || ESCALATION_TARGETS[0]);
    setIsAddModalVisible(true);
  };

  const handleSaveTrigger = async () => {
    if (!name.trim()) {
      Alert.alert('Missing Name', 'Please give this trigger a name.');
      return;
    }
    try {
      if (editingTriggerId != null) {
        await updateTriggerFields({
          id: editingTriggerId,
          body: {
            name: name.trim(),
            condition_type: conditionType,
            threshold_value: thresholdValue.trim(),
            escalation_target: escalationTarget,
          },
        }).unwrap();
      } else {
        await createTrigger({
          name: name.trim(),
          condition_type: conditionType,
          threshold_value: thresholdValue.trim(),
          escalation_target: escalationTarget,
        }).unwrap();
      }
      setIsAddModalVisible(false);
      resetForm();
      refetch();
    } catch (e: any) {
      Alert.alert('Error', e?.data?.message || `Failed to ${editingTriggerId != null ? 'save' : 'create'} trigger.`);
    }
  };

  const handleDeleteTrigger = (trigger: any) => {
    Alert.alert(
      'Delete Trigger',
      `Delete the trigger "${trigger.name}"? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteTrigger(trigger.id).unwrap();
              refetch();
            } catch (e: any) {
              Alert.alert('Error', e?.data?.message || 'Failed to delete trigger.');
            }
          },
        },
      ]
    );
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
        <View style={styles.cardActions}>
          <Switch
            value={item.is_active}
            onValueChange={() => handleToggleTrigger(item)}
            trackColor={{ false: theme.colors.border, true: theme.colors.primary + '80' }}
            thumbColor={item.is_active ? theme.colors.primary : theme.colors.textSecondary}
          />
          <TouchableOpacity
            style={styles.iconButton}
            onPress={(e) => { e.stopPropagation(); openEditModal(item); }}
          >
            <Ionicons name="create-outline" size={20} color={theme.colors.textSecondary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconButton}
            onPress={(e) => { e.stopPropagation(); handleDeleteTrigger(item); }}
          >
            <Ionicons name="trash-outline" size={20} color="#EF4444" />
          </TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );

  return (
    <ScreenContainer edges={['top']} scrollable={false}>
      <AppHeader
        title="Rule Engine"
        subtitle="Automated Triggers"
        icon="flash"
        showBackButton
        rightElement={
          <TouchableOpacity style={[styles.addBtn, { backgroundColor: theme.colors.primary }]} onPress={openCreateModal}>
            <Ionicons name="add" size={22} color="#FFFFFF" />
          </TouchableOpacity>
        }
      />
      {isLoading ? (
        <ActivityIndicator size="large" color={theme.colors.primary} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={triggers}
          renderItem={renderTrigger}
          keyExtractor={(item) => item.id.toString()}
          contentContainerStyle={styles.list}
          style={{ flex: 1 }}
          ListEmptyComponent={
            <View>
              <Text style={[styles.empty, { color: theme.colors.textSecondary }]}>
                No triggers configured. Add triggers to automate actions.
              </Text>
              <TouchableOpacity style={[styles.emptyAddBtn, { backgroundColor: theme.colors.primary }]} onPress={openCreateModal}>
                <Ionicons name="add" size={18} color="#FFFFFF" />
                <Text style={styles.emptyAddBtnText}>Add Trigger</Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}

      <Modal visible={isAddModalVisible} transparent animationType="slide" onRequestClose={() => { setIsAddModalVisible(false); resetForm(); }}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: theme.colors.card }]}>
            <ScrollView>
              <Text style={[styles.modalTitle, { color: theme.colors.text }]}>{editingTriggerId != null ? 'Edit Trigger' : 'New Trigger'}</Text>

              <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>Name</Text>
              <TextInput
                style={[styles.input, { color: theme.colors.text, borderColor: theme.colors.border }]}
                placeholder="e.g. Repeated blacklist entry"
                placeholderTextColor={theme.colors.textSecondary}
                value={name}
                onChangeText={setName}
              />

              <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>Condition Type</Text>
              <View style={styles.optionRow}>
                {CONDITION_TYPES.map(c => (
                  <TouchableOpacity
                    key={c.value}
                    style={[styles.optionChip, { borderColor: theme.colors.border }, conditionType === c.value && { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }]}
                    onPress={() => setConditionType(c.value)}
                  >
                    <Text style={[styles.optionChipText, { color: conditionType === c.value ? '#FFFFFF' : theme.colors.text }]}>{c.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>Threshold Value</Text>
              <TextInput
                style={[styles.input, { color: theme.colors.text, borderColor: theme.colors.border }]}
                placeholder="e.g. 5 (minutes) or 3 (occurrences)"
                placeholderTextColor={theme.colors.textSecondary}
                value={thresholdValue}
                onChangeText={setThresholdValue}
                keyboardType="numeric"
              />

              <Text style={[styles.fieldLabel, { color: theme.colors.textSecondary }]}>Escalation Target</Text>
              <View style={styles.optionRow}>
                {ESCALATION_TARGETS.map(t => (
                  <TouchableOpacity
                    key={t}
                    style={[styles.optionChip, { borderColor: theme.colors.border }, escalationTarget === t && { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }]}
                    onPress={() => setEscalationTarget(t)}
                  >
                    <Text style={[styles.optionChipText, { color: escalationTarget === t ? '#FFFFFF' : theme.colors.text }]}>{t}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.modalActions}>
                <TouchableOpacity style={styles.modalCancel} onPress={() => { setIsAddModalVisible(false); resetForm(); }}>
                  <Text style={{ color: theme.colors.textSecondary, fontWeight: '600' }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modalSubmit, { backgroundColor: theme.colors.primary, opacity: (isCreating || isSavingEdit) ? 0.6 : 1 }]}
                  onPress={handleSaveTrigger}
                  disabled={isCreating || isSavingEdit}
                >
                  {(isCreating || isSavingEdit) ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>{editingTriggerId != null ? 'Save Changes' : 'Create Trigger'}</Text>}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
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
  cardActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  iconButton: { padding: 6, borderRadius: 10 },
  empty: { textAlign: 'center', marginTop: 40, fontSize: 14 },
  addBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  emptyAddBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, alignSelf: 'center', marginTop: 16, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12 },
  emptyAddBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  modalContent: { borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '85%' },
  modalTitle: { fontSize: 18, fontWeight: '800', marginBottom: 16 },
  fieldLabel: { fontSize: 12, fontWeight: '700', marginTop: 14, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 15 },
  optionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  optionChip: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8 },
  optionChipText: { fontSize: 13, fontWeight: '600' },
  modalActions: { flexDirection: 'row', gap: 12, marginTop: 24, marginBottom: 12, alignItems: 'center', justifyContent: 'flex-end' },
  modalCancel: { paddingHorizontal: 14, paddingVertical: 12 },
  modalSubmit: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10, minWidth: 130, alignItems: 'center' },
});

export default RuleEngineIndexScreen;
