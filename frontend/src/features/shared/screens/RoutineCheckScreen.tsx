import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity, TextInput, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import {
  useGetRoutineChecksQuery,
  useCreateRoutineCheckMutation,
  useGetMyAttendanceQuery,
  useGetRoutineCheckAskOptionsQuery,
  useGetRoutineCheckRequestsQuery,
  useCreateRoutineCheckRequestMutation,
} from '../../../state/features/apiSlice';
import { RootState } from '../../../state/store';
import type { RoutineCheckRequest } from '../../../types';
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
const dayTimeOf = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? timeOf(iso) : `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${timeOf(iso)}`;
};
const ROLE_LABELS: Record<string, string> = {
  gideon: 'Gideon', surveillance: 'Surveillance', access_control: 'Access Control', traffic_unit: 'Traffic Unit',
  crowd_control: 'Crowd Control', quick_response: 'Quick Response', transport_lead: 'Transport Lead',
  transport_dispatcher: 'Transport Dispatcher', transport_coordinator: 'Transport Coordinator', transport_conductor: 'Transport Conductor',
  admin: 'Admin', team_lead: 'Team lead',
};
const roleLabel = (r: string) => ROLE_LABELS[r] || r.replace(/_/g, ' ');

const RoutineCheckScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { data: checks = [], isLoading, isError, refetch } = useGetRoutineChecksQuery();
  const { data: attendance } = useGetMyAttendanceQuery();
  const [createCheck, { isLoading: sending }] = useCreateRoutineCheckMutation();
  const { selectedRole } = useSelector((state: RootState) => state.auth);
  const { data: askOptions = [] } = useGetRoutineCheckAskOptionsQuery();
  const { data: requests = [], refetch: refetchRequests } = useGetRoutineCheckRequestsQuery(undefined, { pollingInterval: 30000 });
  const [createRequest, { isLoading: asking }] = useCreateRoutineCheckRequestMutation();

  // Asking for routine checks (only offered to team leads, Gideon and Admin).
  const [askOpId, setAskOpId] = useState<number | null>(null);
  const [askScope, setAskScope] = useState<'person' | 'team' | 'everyone'>('person');
  const [askPerson, setAskPerson] = useState<number | null>(null);
  const [askMessage, setAskMessage] = useState('');
  const [openRequest, setOpenRequest] = useState<number | null>(null);
  const askOption = askOptions.find((o) => o.operation_id === (askOpId ?? askOptions[0]?.operation_id));
  const wholeScope = askOption?.scopes.find((s) => s !== 'person');
  const openForMe = requests.filter((r) => r.for_me && !r.my_answered_at);

  const sendRequest = async () => {
    if (!askOption) return;
    if (askScope === 'person' && !askPerson) {
      Alert.alert('Choose who to ask', 'Tap the person you want a routine check from.');
      return;
    }
    try {
      const made = await createRequest({
        operation_id: askOption.operation_id,
        scope: askScope,
        user_id: askScope === 'person' ? askPerson ?? undefined : undefined,
        message: askMessage.trim() || undefined,
      }).unwrap();
      setAskMessage('');
      setAskPerson(null);
      Alert.alert('Request sent', `${made.targets.length} ${made.targets.length === 1 ? 'person has' : 'people have'} been asked for a routine check. You can see who answers below.`);
    } catch (e: any) {
      Alert.alert('Could not send the request', e?.data?.message || 'Please try again.');
    }
  };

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
            ? 'Your report is saved and the people responsible have been alerted.'
            : 'Your report is saved. Nobody could be alerted for this operation, so tell your team lead directly.'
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
          {openForMe.map((r) => (
            <View key={`ask-${r.id}`} style={styles.banner}>
              <Ionicons name="notifications" size={18} color={theme.colors.warning} />
              <Text style={styles.bannerText}>
                {r.requester_name || roleLabel(r.requester_role)} asked for a routine check at {timeOf(r.created_at)}.{r.message ? ` "${r.message}"` : ''} Send one below.
              </Text>
            </View>
          ))}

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
            {status === 'issue' && <Text style={styles.hint}>{selectedRole === 'gideon' ? 'An issue alerts Admin and M&E.' : 'An issue alerts your Gideon, your team lead and Admin.'}</Text>}
            {status === 'ok' && selectedRole === 'gideon' && <Text style={styles.hint}>Your routine check goes to Admin and M&E.</Text>}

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

          {askOptions.length > 0 && askOption && (
            <View style={[styles.card, { marginTop: 18 }]}>
              <Text style={styles.label}>Ask for a routine check</Text>
              {askOptions.length > 1 && (
                <View style={styles.chips}>
                  {askOptions.map((o) => (
                    <TouchableOpacity key={o.operation_id} onPress={() => { setAskOpId(o.operation_id); setAskPerson(null); }}
                      style={[styles.chip, askOption.operation_id === o.operation_id && { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }]}
                      accessibilityRole="button" accessibilityLabel={`Ask on ${o.operation_name}`}>
                      <Text style={[styles.chipText, askOption.operation_id === o.operation_id && { color: theme.colors.white }]}>{o.operation_name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              {askOptions.length === 1 && <Text style={styles.hint}>{askOption.operation_name}</Text>}

              <View style={[styles.statusRow, { marginTop: 12 }]}>
                <TouchableOpacity onPress={() => setAskScope('person')}
                  style={[styles.statusBtn, askScope === 'person' && { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }]}
                  accessibilityRole="button" accessibilityLabel="Ask one person">
                  <Text style={[styles.statusText, askScope === 'person' && { color: theme.colors.white }]}>One person</Text>
                </TouchableOpacity>
                {wholeScope && (
                  <TouchableOpacity onPress={() => setAskScope(wholeScope)}
                    style={[styles.statusBtn, askScope === wholeScope && { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }]}
                    accessibilityRole="button" accessibilityLabel={wholeScope === 'team' ? 'Ask my whole team' : 'Ask everybody'}>
                    <Text style={[styles.statusText, askScope === wholeScope && { color: theme.colors.white }]}>{wholeScope === 'team' ? 'Whole team' : 'Everybody'}</Text>
                  </TouchableOpacity>
                )}
              </View>

              {askScope === 'person' ? (
                <View style={{ marginTop: 10 }}>
                  {askOption.people.map((p) => (
                    <TouchableOpacity key={p.user_id} onPress={() => setAskPerson(p.user_id)} style={styles.personRow}
                      accessibilityRole="button" accessibilityState={{ selected: askPerson === p.user_id }} accessibilityLabel={`Ask ${p.name}`}>
                      <Ionicons name={askPerson === p.user_id ? 'radio-button-on' : 'radio-button-off'} size={18} color={theme.colors.primary} />
                      <Text style={styles.personName}>{p.name}</Text>
                      <Text style={styles.time}>{roleLabel(p.role)}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : (
                <Text style={styles.hint}>
                  {askScope === 'team' ? `All ${askOption.people.length} members of your team will be asked.` : `All ${askOption.people.length} people on this operation will be asked.`}
                </Text>
              )}

              <TextInput style={[styles.input, { minHeight: 56, marginTop: 12 }]} value={askMessage} onChangeText={setAskMessage}
                placeholder="Optional note, for example: please confirm the gate is clear" placeholderTextColor={theme.colors.textSecondary}
                multiline maxLength={300} accessibilityLabel="Note for the request" />
              <TouchableOpacity style={[styles.sendBtn, asking && { opacity: 0.6 }]} onPress={sendRequest} disabled={asking}
                accessibilityRole="button" accessibilityLabel="Send the request">
                {asking ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.sendText}>Send Request</Text>}
              </TouchableOpacity>
            </View>
          )}

          {requests.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>Requests</Text>
              {requests.map((r: RoutineCheckRequest) => {
                const open = openRequest === r.id;
                return (
                  <View key={`req-${r.id}`} style={styles.checkCard}>
                    <TouchableOpacity onPress={() => setOpenRequest(open ? null : r.id)} accessibilityRole="button" accessibilityLabel={`Request from ${r.requester_name}`}>
                      <View style={styles.checkTop}>
                        <Ionicons name="megaphone-outline" size={18} color={theme.colors.primary} />
                        <Text style={styles.name}>{r.requester_name || roleLabel(r.requester_role)} <Text style={styles.time}>({roleLabel(r.requester_role)})</Text></Text>
                        <Text style={styles.time}>{dayTimeOf(r.created_at)}</Text>
                      </View>
                      <Text style={styles.op}>{r.operation_name} · {r.scope === 'person' ? 'one person' : r.scope === 'team' ? 'whole team' : 'everybody'}</Text>
                      {!!r.message && <Text style={styles.notes}>{r.message}</Text>}
                      <Text style={[styles.notes, { fontWeight: '700' }]}>{r.answered} of {r.targets.length} answered {open ? '▲' : '▼'}</Text>
                    </TouchableOpacity>
                    {open && r.targets.map((t) => (
                      <View key={t.user_id} style={styles.targetRow}>
                        <Ionicons name={t.answered_at ? (t.status === 'issue' ? 'alert-circle' : 'checkmark-circle') : 'time-outline'} size={16}
                          color={t.answered_at ? (t.status === 'issue' ? theme.colors.error : theme.colors.success) : theme.colors.textSecondary} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.personName}>{t.name} <Text style={styles.time}>{roleLabel(t.role)}</Text></Text>
                          {t.answered_at ? (
                            <Text style={styles.time}>Sent at {timeOf(t.answered_at)}{t.notes ? ` · ${t.notes}` : ''}</Text>
                          ) : (
                            <Text style={styles.time}>Waiting</Text>
                          )}
                        </View>
                      </View>
                    ))}
                  </View>
                );
              })}
            </>
          )}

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
    banner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.warning, padding: 12, marginTop: 12 },
    bannerText: { flex: 1, fontSize: 13, color: theme.colors.text },
    personRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
    personName: { flex: 1, fontSize: 14, fontWeight: '700', color: theme.colors.text },
    targetRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.colors.border },
  });

export default RoutineCheckScreen;
