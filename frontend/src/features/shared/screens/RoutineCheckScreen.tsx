import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity, TextInput, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useGetRoutineChecksQuery, useCreateRoutineCheckMutation, useGetMyAttendanceQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import { ScreenContainer } from '../components/ScreenContainer';
import { AppHeader } from '../components/AppHeader';

// Routine check: any person on an operation can send a short "here is what is
// going on" report at any time - a status (all OK, or an issue) and a note. The
// time is added automatically. An issue alerts the operation's Gideon. Below the
// form: today's checks the person is allowed to see (their own and their team's;
// Gideon sees their operations, Admin and M&E see everyone).

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

const RoutineCheckScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { data: checks = [], isLoading, isError, refetch } = useGetRoutineChecksQuery();
  const { data: attendance } = useGetMyAttendanceQuery();
  const [createCheck, { isLoading: sending }] = useCreateRoutineCheckMutation();

  const [status, setStatus] = useState<'ok' | 'issue'>('ok');
  const [notes, setNotes] = useState('');
  const [chosenOp, setChosenOp] = useState<number | null>(null);

  const operations = attendance?.operations ?? [];
  const needsChoice = operations.length > 1;
  const opId = needsChoice ? chosenOp ?? undefined : operations[0]?.id;

  const send = async () => {
    if (!notes.trim()) {
      Alert.alert('Add a note', 'Write a short note about what is going on.');
      return;
    }
    if (needsChoice && opId === undefined) {
      Alert.alert('Choose an operation', 'You are on more than one running operation. Tap the one this check is for.');
      return;
    }
    try {
      const sent = await createCheck({ operation_id: opId, status, notes: notes.trim() }).unwrap();
      setNotes('');
      setStatus('ok');
      Alert.alert(
        'Routine check sent ✓',
        status === 'issue'
          ? sent.alerted
            ? 'Your report is saved and the Gideon on your operation has been alerted.'
            : 'Your report is saved. No Gideon could be alerted for this operation, so tell your team lead directly.'
          : 'Your report is saved.',
      );
    } catch (e: any) {
      Alert.alert('Could not send', e?.data?.message || 'Please try again.');
    }
  };

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Routine Check" subtitle="What is going on" icon="clipboard" showBackButton />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <Text style={styles.label}>Status</Text>
            <View style={styles.statusRow}>
              <TouchableOpacity
                onPress={() => setStatus('ok')}
                style={[styles.statusBtn, status === 'ok' && { backgroundColor: theme.colors.success, borderColor: theme.colors.success }]}
                accessibilityRole="button"
                accessibilityLabel="All OK"
              >
                <Ionicons name="checkmark-circle" size={18} color={status === 'ok' ? theme.colors.white : theme.colors.success} />
                <Text style={[styles.statusText, status === 'ok' && { color: theme.colors.white }]}>All OK</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setStatus('issue')}
                style={[styles.statusBtn, status === 'issue' && { backgroundColor: theme.colors.error, borderColor: theme.colors.error }]}
                accessibilityRole="button"
                accessibilityLabel="Issue"
              >
                <Ionicons name="alert-circle" size={18} color={status === 'issue' ? theme.colors.white : theme.colors.error} />
                <Text style={[styles.statusText, status === 'issue' && { color: theme.colors.white }]}>Issue</Text>
              </TouchableOpacity>
            </View>
            {status === 'issue' && <Text style={styles.hint}>An issue alerts the Gideon on your operation.</Text>}

            {needsChoice && (
              <View style={styles.chips}>
                {operations.map((o) => (
                  <TouchableOpacity
                    key={o.id}
                    onPress={() => setChosenOp(o.id)}
                    style={[styles.chip, opId === o.id && { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Use operation ${o.name}`}
                  >
                    <Text style={[styles.chipText, opId === o.id && { color: theme.colors.white }]}>{o.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            {!needsChoice && operations[0] && <Text style={styles.hint}>{operations[0].name}</Text>}

            <Text style={[styles.label, { marginTop: 14 }]}>Notes</Text>
            <TextInput
              style={styles.input}
              value={notes}
              onChangeText={setNotes}
              placeholder="What is going on?"
              placeholderTextColor={theme.colors.textSecondary}
              multiline
              maxLength={2000}
              accessibilityLabel="Notes"
            />

            <TouchableOpacity
              style={[styles.sendBtn, sending && { opacity: 0.6 }]}
              onPress={send}
              disabled={sending}
              accessibilityRole="button"
              accessibilityLabel="Send routine check"
            >
              {sending ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.sendText}>Send Routine Check</Text>}
            </TouchableOpacity>
          </View>

          <Text style={styles.sectionTitle}>Today</Text>
          {isLoading ? (
            <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 20 }} />
          ) : isError ? (
            <TouchableOpacity onPress={() => refetch()} accessibilityRole="button" accessibilityLabel="Retry">
              <Text style={styles.empty}>Could not load routine checks. Tap to retry.</Text>
            </TouchableOpacity>
          ) : checks.length === 0 ? (
            <Text style={styles.empty}>No routine checks yet today.</Text>
          ) : (
            checks.map((c) => (
              <View key={c.id} style={styles.checkCard}>
                <View style={styles.checkTop}>
                  <Ionicons
                    name={c.status === 'issue' ? 'alert-circle' : 'checkmark-circle'}
                    size={18}
                    color={c.status === 'issue' ? theme.colors.error : theme.colors.success}
                  />
                  <Text style={styles.name}>{`${c.firstname} ${c.lastname}`.trim() || `User #${c.user_id}`}</Text>
                  <Text style={styles.time}>{timeOf(c.created_at)}</Text>
                </View>
                {!!c.operation_name && <Text style={styles.op}>{c.operation_name}</Text>}
                <Text style={styles.notes}>{c.notes}</Text>
              </View>
            ))
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
};

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    content: { paddingHorizontal: 20, paddingBottom: 40 },
    card: { backgroundColor: theme.colors.card, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, padding: 16, marginTop: 12 },
    label: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, color: theme.colors.textSecondary, marginBottom: 8 },
    statusRow: { flexDirection: 'row', gap: 10 },
    statusBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 12, paddingVertical: 12 },
    statusText: { fontSize: 15, fontWeight: '800', color: theme.colors.text },
    hint: { fontSize: 12, color: theme.colors.textSecondary, marginTop: 8 },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
    chip: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
    chipText: { fontSize: 12, fontWeight: '700', color: theme.colors.text },
    input: { minHeight: 90, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 12, padding: 12, fontSize: 15, color: theme.colors.text, textAlignVertical: 'top' },
    sendBtn: { height: 50, borderRadius: 12, backgroundColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 14 },
    sendText: { color: theme.colors.white, fontWeight: 'bold', fontSize: 16 },
    sectionTitle: { fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, color: theme.colors.textSecondary, marginTop: 24, marginBottom: 8 },
    empty: { fontSize: 13, color: theme.colors.textSecondary, textAlign: 'center', marginTop: 16 },
    checkCard: { backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, padding: 14, marginBottom: 10, gap: 6 },
    checkTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    name: { flex: 1, fontSize: 15, fontWeight: '800', color: theme.colors.text },
    time: { fontSize: 12, color: theme.colors.textSecondary },
    op: { fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary },
    notes: { fontSize: 14, color: theme.colors.text },
  });

export default RoutineCheckScreen;
