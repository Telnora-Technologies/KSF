import React, { useState, useEffect, useMemo } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  ActivityIndicator, Alert, TextInput, Platform, KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useGetOperationsQuery , useAddEventSummaryMutation } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import { operationDurationHours } from '../../../utils/eventDate';

// ─── Summary field definitions ────────────────────────────────────────────────
const SUMMARY_FIELDS = [
  { key: 'total_attendees', label: 'Total Attendees', placeholder: 'e.g. 3500', keyboardType: 'numeric' as const, icon: 'people-outline' as const },
  // C2b: these 3 now start pre-filled with a real, calculated number
  // (distinct personnel with a shift on this operation; real incidents
  // filed against it; real duration from the operation's own start/end
  // time) whenever nothing has been manually saved yet - still editable.
  { key: 'personnel_deployed', label: 'Personnel Deployed', placeholder: 'e.g. 48', keyboardType: 'numeric' as const, icon: 'shield-outline' as const, hint: 'Auto-filled from real shift data - edit if needed' },
  { key: 'incidents_reported', label: 'Incidents Reported', placeholder: 'e.g. 3', keyboardType: 'numeric' as const, icon: 'alert-circle-outline' as const, hint: 'Auto-filled from real incident data - edit if needed' },
  { key: 'arrests_made', label: 'Arrests Made', placeholder: 'e.g. 0', keyboardType: 'numeric' as const, icon: 'hand-left-outline' as const },
  { key: 'medical_cases', label: 'Medical Cases', placeholder: 'e.g. 2', keyboardType: 'numeric' as const, icon: 'medkit-outline' as const },
  { key: 'vehicles_on_ground', label: 'Vehicles on Ground', placeholder: 'e.g. 8', keyboardType: 'numeric' as const, icon: 'car-outline' as const },
  { key: 'duration_hours', label: 'Duration (hours)', placeholder: 'e.g. 6', keyboardType: 'numeric' as const, icon: 'timer-outline' as const, hint: 'Auto-filled from the operation\'s real start/end time, when recorded' },
  { key: 'overall_rating', label: 'Overall Rating (1-5)', placeholder: 'e.g. 4', keyboardType: 'numeric' as const, icon: 'star-outline' as const },
  { key: 'notable_incidents', label: 'Notable Incidents', placeholder: 'Describe any significant events…', keyboardType: 'default' as const, icon: 'document-text-outline' as const, multiline: true },
  { key: 'recommendations', label: 'Recommendations', placeholder: 'Lessons learned & improvements…', keyboardType: 'default' as const, icon: 'bulb-outline' as const, multiline: true },
  { key: 'conclusion', label: 'Overall Conclusion', placeholder: 'Final assessment of the operation…', keyboardType: 'default' as const, icon: 'checkmark-done-outline' as const, multiline: true },
];

export default function EventSummaryScreen() {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { opId, opTitle } = useLocalSearchParams<{ opId: string; opTitle: string }>();

  const { data: operations = [], isLoading: loading } = useGetOperationsQuery();
  const operation = useMemo(() => operations.find(o => o.id === opId) || null, [operations, opId]);
  const [form, setForm] = useState<Record<string, string>>({});
  const [addEventSummary, { isLoading: isSaving }] = useAddEventSummaryMutation();

  useEffect(() => {
    if (!operation) return;
    // The screen stays mounted in the background when you navigate away
    // (shared tab navigator), so reopening it for a DIFFERENT operation would
    // otherwise still show whatever was typed for the last one. Always reset
    // the form when the operation changes - including to blank when the new
    // operation has no summary yet - instead of only resetting when one exists.
    //
    // Stats data lives under event_summary.stats (namespaced alongside
    // Gideon's event_summary.gideon_report so the two features no longer
    // overwrite each other in the same JSONB column). An operation saved
    // before this change has the old flat shape instead — no "stats"
    // wrapper, fields directly on event_summary — so fall back to reading
    // those top-level keys directly for it.
    const source = operation.event_summary
      ? ((operation.event_summary as any).stats || operation.event_summary)
      : {};
    const prefilled: Record<string, string> = {};
    SUMMARY_FIELDS.forEach(f => {
      if (source[f.key] !== undefined) {
        prefilled[f.key] = String(source[f.key]);
      }
    });
    // C2b: Personnel Deployed and Incidents Reported are real, calculated
    // numbers on the operation itself (distinct people with a shift on this
    // operation; real incidents filed against it) - use them as a real
    // starting point whenever nothing has been manually saved for that field
    // yet, rather than leaving Admin to type a guess. Still fully editable.
    // Duration only fills in when the operation actually has real start/end
    // times recorded (C14a) - left blank for older operations that don't.
    if (prefilled.personnel_deployed === undefined) {
      prefilled.personnel_deployed = String(operation.personnel || 0);
    }
    if (prefilled.incidents_reported === undefined) {
      prefilled.incidents_reported = String(operation.incidentCount || 0);
    }
    if (prefilled.duration_hours === undefined) {
      const duration = operationDurationHours(
        operation.event_date_raw || '',
        operation.start_time,
        operation.end_time,
        operation.end_date
      );
      if (duration !== null) {
        prefilled.duration_hours = String(duration);
      }
    }
    setForm(prefilled);
    // Keyed on the operation's id (not the object): a background refresh gives a new
    // object every time, which used to overwrite whatever Admin had typed so far.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [operation?.id]);

  const doSave = async (summary: Record<string, any>) => {
    try {
      await addEventSummary({ operationId: parseInt(opId as string, 10), summary }).unwrap();
      Alert.alert('Summary Saved', 'The event summary has been recorded successfully.', [
        { text: 'OK', onPress: () => router.back() },
      ]);
    } catch (err: any) {
      Alert.alert('Save Failed', err?.data?.message || 'Failed to save event summary.');
    }
  };

  const handleSave = () => {
    if (!opId) return;
    // G10: the numeric keyboard is only a hint - a pasted or hardware-typed
    // value could still be non-numeric, and `Number(val) || val` used to
    // silently fall back to saving the raw text into a number field instead
    // of catching it. Refuse to save with a clear message instead.
    for (const f of SUMMARY_FIELDS) {
      if (f.keyboardType !== 'numeric') continue;
      const val = form[f.key]?.trim();
      if (val && Number.isNaN(Number(val))) {
        Alert.alert('Invalid Number', `"${f.label}" must be a number (you entered "${val}").`);
        return;
      }
    }
    const summary: Record<string, any> = {};
    SUMMARY_FIELDS.forEach(f => {
      const val = form[f.key]?.trim();
      if (val) {
        summary[f.key] = f.keyboardType === 'numeric' ? Number(val) : val;
      }
    });
    if (Object.keys(summary).length === 0) {
      Alert.alert('Empty Summary', 'Please fill in at least one field.');
      return;
    }
    summary.submitted_at = new Date().toISOString();

    // Saving over an EXISTING summary replaces the old numbers with no way
    // to get them back - confirm specifically in that case. A first-time
    // save has nothing to lose, so it doesn't need the extra step.
    const existingSource = operation?.event_summary
      ? ((operation.event_summary as any).stats || operation.event_summary)
      : {};
    const hasExistingStats = SUMMARY_FIELDS.some(f => existingSource[f.key] !== undefined);
    if (hasExistingStats) {
      Alert.alert(
        'Update summary?',
        `This replaces the previously saved statistics for ${operation?.title || 'this operation'} - the old numbers cannot be recovered.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Update', onPress: () => doSave(summary) },
        ]
      );
      return;
    }
    doSave(summary);
  };

  const completedFields = SUMMARY_FIELDS.filter(f => form[f.key]?.trim()).length;
  const progress = completedFields / SUMMARY_FIELDS.length;

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.loadingText}>Loading operation…</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Header */}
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
            <Text style={styles.title}>Event Summary</Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              OP-{opId} · {opTitle || operation?.title}
            </Text>
          </View>
        </View>

        {/* Progress banner */}
        <View style={styles.progressBanner}>
          <View style={styles.progressTop}>
            <Text style={styles.progressLabel}>Form Completion</Text>
            <Text style={[styles.progressPct, { color: theme.colors.primary }]}>
              {Math.round(progress * 100)}%
            </Text>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progress * 100}%` as any }]} />
          </View>
          <Text style={styles.progressSub}>{completedFields} of {SUMMARY_FIELDS.length} fields completed</Text>
        </View>

        {/* Operation info card */}
        {operation && (
          <View style={styles.opInfoCard}>
            <View style={styles.opInfoRow}>
              <View style={styles.opInfoIcon}>
                <Ionicons name="layers" size={16} color={theme.colors.primary} />
              </View>
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={styles.opInfoTitle}>{operation.title}</Text>
                <Text style={styles.opInfoMeta}>{operation.date}  ·  {operation.location}</Text>
              </View>
              <View style={[styles.opStatusDot, { backgroundColor: operation.status === 'Active' ? `${theme.colors.success}20` : `${theme.colors.warning}20` }]}>
                <Text style={[styles.opStatusText, { color: operation.status === 'Active' ? theme.colors.success : theme.colors.warning }]}>
                  {operation.status}
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* Form */}
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {SUMMARY_FIELDS.map((field, idx) => (
            <View key={field.key} style={styles.fieldGroup}>
              <View style={styles.fieldLabel}>
                <View style={[styles.fieldIcon, { backgroundColor: form[field.key]?.trim() ? `${theme.colors.primary}15` : `${theme.colors.textSecondary}10` }]}>
                  <Ionicons name={field.icon} size={13} color={form[field.key]?.trim() ? theme.colors.primary : theme.colors.textSecondary} />
                </View>
                <Text style={styles.fieldLabelText}>{field.label}</Text>
                {form[field.key]?.trim() && (
                  <View style={styles.fieldCheckBadge}>
                    <Ionicons name="checkmark" size={10} color={theme.colors.white} />
                  </View>
                )}
              </View>
              <TextInput
                style={[
                  styles.fieldInput,
                  field.multiline && styles.fieldInputMulti,
                  form[field.key]?.trim() ? styles.fieldInputFilled : undefined,
                ]}
                value={form[field.key] || ''}
                onChangeText={val => setForm(prev => ({ ...prev, [field.key]: val }))}
                placeholder={field.placeholder}
                placeholderTextColor={theme.colors.textSecondary}
                keyboardType={field.keyboardType}
                multiline={field.multiline}
                numberOfLines={field.multiline ? 3 : 1}
                textAlignVertical={field.multiline ? 'top' : 'center'}
              />
              {field.hint && <Text style={styles.fieldHint}>{field.hint}</Text>}
            </View>
          ))}
        </ScrollView>

        {/* Footer */}
        <View style={styles.footer}>
          <TouchableOpacity
            style={styles.cancelBtn}
            onPress={() => router.back()}
            activeOpacity={0.8}
            accessibilityLabel="Cancel"
            accessibilityRole="button"
          >
            <Text style={styles.cancelBtnText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.saveBtn, isSaving && { opacity: 0.7 }]}
            onPress={handleSave}
            disabled={isSaving}
            activeOpacity={0.85}
            accessibilityLabel={operation?.event_summary ? 'Update Summary' : 'Save Summary'}
            accessibilityRole="button"
          >
            {isSaving ? (
              <ActivityIndicator size="small" color={theme.colors.white} />
            ) : (
              <>
                <Ionicons name="checkmark-circle" size={18} color={theme.colors.white} />
                <Text style={styles.saveBtnText}>
                  {operation?.event_summary ? 'Update Summary' : 'Save Summary'}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingText: { marginTop: 12, fontSize: 14, color: theme.colors.textSecondary },

  header: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16, paddingVertical: 14,
  },
  backBtn: { padding: 6 },
  title: { fontSize: 22, fontWeight: '800', color: theme.colors.text, letterSpacing: -0.4 },
  subtitle: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },

  progressBanner: {
    marginHorizontal: 16, marginBottom: 12,
    backgroundColor: theme.colors.card, borderRadius: 12, padding: 14,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  progressTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  progressLabel: { fontSize: 13, fontWeight: '600', color: theme.colors.text },
  progressPct: { fontSize: 14, fontWeight: '800' },
  progressTrack: {
    height: 6, backgroundColor: `${theme.colors.textSecondary}20`,
    borderRadius: 3, overflow: 'hidden', marginBottom: 6,
  },
  progressFill: { height: '100%', backgroundColor: theme.colors.primary, borderRadius: 3 },
  progressSub: { fontSize: 12, color: theme.colors.textSecondary },

  opInfoCard: {
    marginHorizontal: 16, marginBottom: 12,
    backgroundColor: `${theme.colors.primary}08`, borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: `${theme.colors.primary}20`,
  },
  opInfoRow: { flexDirection: 'row', alignItems: 'center' },
  opInfoIcon: {
    width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center',
    backgroundColor: `${theme.colors.primary}15`,
  },
  opInfoTitle: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  opInfoMeta: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 2 },
  opStatusDot: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  opStatusText: { fontSize: 11, fontWeight: '700' },

  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 32 },

  fieldGroup: { marginBottom: 16 },
  fieldLabel: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  fieldIcon: {
    width: 24, height: 24, borderRadius: 6,
    alignItems: 'center', justifyContent: 'center',
  },
  fieldLabelText: { fontSize: 13, fontWeight: '600', color: theme.colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.4, flex: 1 },
  fieldCheckBadge: {
    width: 16, height: 16, borderRadius: 8, backgroundColor: theme.colors.success,
    alignItems: 'center', justifyContent: 'center',
  },
  fieldInput: {
    backgroundColor: theme.colors.card, borderWidth: 1.5, borderColor: theme.colors.border,
    borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12,
    fontSize: 15, color: theme.colors.text,
  },
  fieldInputMulti: { minHeight: 80, textAlignVertical: 'top' },
  fieldInputFilled: { borderColor: theme.colors.primary, backgroundColor: `${theme.colors.primary}06` },
  fieldHint: { fontSize: 11, color: theme.colors.textSecondary, marginTop: 6 },

  footer: {
    flexDirection: 'row', gap: 12, padding: 16,
    borderTopWidth: 1, borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.card,
  },
  cancelBtn: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    paddingVertical: 14, borderRadius: 12,
    backgroundColor: theme.colors.background,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  cancelBtnText: { fontSize: 15, fontWeight: '600', color: theme.colors.textSecondary },
  saveBtn: {
    flex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 14, borderRadius: 12, backgroundColor: theme.colors.primary,
    ...Platform.select({
      ios: { shadowColor: theme.colors.primary, shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 6 },
    }),
  },
  saveBtnText: { fontSize: 15, fontWeight: '700', color: theme.colors.white },
});
