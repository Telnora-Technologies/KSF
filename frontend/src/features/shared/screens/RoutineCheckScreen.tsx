import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity, TextInput, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { useLocalSearchParams } from 'expo-router';
import {
  useGetRoutineChecksQuery,
  useLazyGetRoutineChecksQuery,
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
import { TourTarget } from '../../tutor/TourTarget';
import { askerLine, askerName, sameOperationCount, splitMyRequests, waitingDetail, waitingTitle, agoText } from '../../../utils/routineRequests';

// Marks only the first item of a list for the tutor (the others are left alone).
const FirstTour: React.FC<{ on: boolean; id: string; children: React.ReactNode }> = ({ on, id, children }) =>
  on ? <TourTarget id={id}>{children}</TourTarget> : <>{children}</>;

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
  // Looking back: which day (0 = today, -1 = yesterday ...), which kind, and which
  // operation (0 = all operations, -1 = checks from people on no operation).
  const [dayOffset, setDayOffset] = useState(0);
  const [kind, setKind] = useState<'' | 'issue' | 'ok'>('');
  const [opFilter, setOpFilter] = useState(0);
  const dayString = (offset: number) => {
    // The organisation's day is Nigerian time (UTC+1), same as the server's.
    const d = new Date(Date.now() + 3600 * 1000 + offset * 86400 * 1000);
    return d.toISOString().slice(0, 10);
  };
  const dayLabel = dayOffset === 0 ? 'Today' : dayOffset === -1 ? 'Yesterday' : new Date(`${dayString(dayOffset)}T12:00:00Z`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const { data: dayChecks = [], isLoading, isError, refetch } = useGetRoutineChecksQuery({
    day: dayOffset === 0 ? undefined : dayString(dayOffset),
    status: kind || undefined,
  });
  // The operation buttons come from what was found that day, so they always match.
  const operationChoices = Array.from(new Map(dayChecks.filter((c) => c.operation_id).map((c) => [c.operation_id, c.operation_name])).entries());
  const hasNoOperation = dayChecks.some((c) => !c.operation_id);
  const checks = dayChecks.filter((c) => (opFilter === 0 ? true : opFilter === -1 ? !c.operation_id : c.operation_id === opFilter));
  const { data: attendance } = useGetMyAttendanceQuery();
  const [createCheck, { isLoading: sending }] = useCreateRoutineCheckMutation();
  const { selectedRole } = useSelector((state: RootState) => state.auth);
  const { data: askOptions = [] } = useGetRoutineCheckAskOptionsQuery();
  const { data: requests = [], isLoading: isLoadingRequests } = useGetRoutineCheckRequestsQuery(undefined, { pollingInterval: 30000, skipPollingIfUnfocused: true});
  const [createRequest, { isLoading: asking }] = useCreateRoutineCheckRequestMutation();

  // Asking for routine checks (only offered to team leads, Gideon and Admin).
  const [askOpId, setAskOpId] = useState<number | null>(null);
  const [askScope, setAskScope] = useState<'person' | 'team' | 'everyone'>('person');
  const [askPerson, setAskPerson] = useState<number | null>(null);
  const [askMessage, setAskMessage] = useState('');
  const [openRequest, setOpenRequest] = useState<number | null>(null);
  const askOption = askOptions.find((o) => o.operation_id === (askOpId ?? askOptions[0]?.operation_id));
  const wholeScope = askOption?.scopes.find((s) => s !== 'person');
  // Requests that asked this person: still waiting, and the older ones (answered or expired).
  const { waiting, recent } = splitMyRequests(requests);
  // The request being answered right now (tapped in the list, or opened from a notification).
  const { requestId, checkId } = useLocalSearchParams<{ requestId?: string; checkId?: string }>();
  const [answeringId, setAnsweringId] = useState<number | null>(null);
  const [sentNote, setSentNote] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const openedFromLink = useRef<string | null>(null);
  const answering = waiting.find((r) => r.id === answeringId) ?? null;
  useEffect(() => {
    const wanted = Number(requestId) || 0;
    if (!wanted || openedFromLink.current === requestId || isLoadingRequests) return;
    openedFromLink.current = requestId ?? null;
    if (waiting.some((r) => r.id === wanted)) {
      setAnsweringId(wanted);
      setGone(false);
    } else {
      setGone(true);
    }
  }, [requestId, waiting, isLoadingRequests]);

  // A notification about one check ("answered", "issue reported") opens the day that check was made on and
  // highlights it. The server has no "find this check" call, so the last two weeks are searched, newest first (always
  // asked fresh: a stored list would miss a check that was only just made).
  const [findChecks] = useLazyGetRoutineChecksQuery();
  const scrollRef = useRef<ScrollView>(null);
  const [highlightId, setHighlightId] = useState<number | null>(null);
  const cardTops = useRef<Record<number, number>>({});
  const openedCheck = useRef<string | null>(null);
  useEffect(() => {
    const wanted = Number(checkId) || 0;
    if (!wanted || openedCheck.current === checkId) return;
    openedCheck.current = checkId ?? null;
    (async () => {
      for (let back = 0; back <= 14; back += 1) {
        try {
          const list = await findChecks({ day: back === 0 ? undefined : dayString(-back) }, false).unwrap();
          if (list.some((c) => c.id === wanted)) {
            setKind('');
            setOpFilter(0);
            setDayOffset(-back);
            setHighlightId(wanted);
            return;
          }
        } catch {
          return;
        }
      }
    })();
  }, [checkId, findChecks]);
  const scrollToCheck = (id: number) => {
    const y = cardTops.current[id];
    if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
  };
  useEffect(() => {
    if (highlightId !== null) scrollToCheck(highlightId);
  }, [highlightId, checks.length]);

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
  // Answering a request locks the check to that request's operation.
  const opId = answering ? answering.operation_id : needsChoice ? chosenOp ?? undefined : operations[0]?.id;

  const send = async () => {
    if (!notes.trim()) {
      Alert.alert('Add a note', 'Write a short note about what is going on.');
      return;
    }
    if (!answering && needsChoice && opId === undefined) {
      Alert.alert('Choose an operation', 'You are on more than one running operation. Tap the one this check is for.');
      return;
    }
    try {
      const sent = await createCheck({ operation_id: opId, status, notes: notes.trim() }).unwrap();
      const wasAnswering = answering;
      setNotes('');
      setStatus('ok');
      setAnsweringId(null);
      setGone(false);
      setSentNote(wasAnswering ? `Sent. ${askerName(wasAnswering)} has been told.` : null);
      Alert.alert(
        wasAnswering ? 'Sent ✓' : 'Routine check sent ✓',
        status === 'issue'
          ? sent.alerted
            ? 'Your report is saved and the people responsible have been alerted.'
            : 'Your report is saved. Nobody could be alerted for this operation, so tell your team lead directly.'
          : wasAnswering
            ? `Your answer is saved. ${askerName(wasAnswering)} can see it.`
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
        <ScrollView ref={scrollRef} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {sentNote && (
            <View style={[styles.banner, { borderColor: theme.colors.success }]}>
              <Ionicons name="checkmark-circle" size={18} color={theme.colors.success} />
              <Text style={styles.bannerText}>{sentNote}</Text>
            </View>
          )}
          {gone && !answering && (
            <View style={styles.banner}>
              <Ionicons name="information-circle" size={18} color={theme.colors.warning} />
              <Text style={styles.bannerText}>That request has already been answered or has expired. You can still send a routine check below.</Text>
            </View>
          )}

          {!answering && waiting.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>Requests waiting for you</Text>
              {waiting.map((r, bi) => {
                const same = sameOperationCount(waiting, r.operation_id);
                return (
                  <FirstTour key={`ask-${r.id}`} on={bi === 0} id="routine.request_banner">
                    <TouchableOpacity
                      style={[styles.banner, { marginTop: 0, marginBottom: 10 }]}
                      onPress={() => { setAnsweringId(r.id); setSentNote(null); setGone(false); }}
                      accessibilityRole="button"
                      accessibilityLabel={`${waitingTitle(r)}. Tap to answer.`}
                    >
                      <Ionicons name="notifications" size={18} color={theme.colors.warning} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.bannerTitle}>{waitingTitle(r)}</Text>
                        <Text style={styles.time}>{waitingDetail(r)}</Text>
                        {!!r.message && <Text style={styles.bannerText}>"{r.message}"</Text>}
                        {same > 1 && <Text style={styles.time}>One check answers all {same} requests on {r.operation_name}.</Text>}
                        <Text style={styles.answerLink}>Tap to answer</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
                    </TouchableOpacity>
                  </FirstTour>
                );
              })}
            </>
          )}

          {answering && (
            <View style={styles.banner}>
              <Ionicons name="notifications" size={18} color={theme.colors.warning} />
              <View style={{ flex: 1 }}>
                <Text style={styles.bannerTitle}>You are answering {askerName(answering)}'s request</Text>
                <Text style={styles.time}>{askerLine(answering)} asked {agoText(answering.created_at)} - {answering.operation_name}</Text>
                {!!answering.message && <Text style={styles.bannerText}>"{answering.message}"</Text>}
                {sameOperationCount(waiting, answering.operation_id) > 1 && (
                  <Text style={styles.time}>One check answers all {sameOperationCount(waiting, answering.operation_id)} requests on {answering.operation_name}.</Text>
                )}
                <TouchableOpacity onPress={() => setAnsweringId(null)} accessibilityRole="button" accessibilityLabel="Go back to the list of requests">
                  <Text style={styles.answerLink}>Back to the list</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          <View style={styles.card}>
            <Text style={styles.label}>Status</Text>
            <View style={styles.statusRow}>
              <TouchableOpacity
                onPress={() => setStatus('ok')}
                style={[styles.statusBtn, status === 'ok' && { backgroundColor: theme.colors.success, borderColor: theme.colors.success }]}
                accessibilityRole="button"
                accessibilityLabel={answering ? 'OK' : 'All OK'}
              >
                <Ionicons name="checkmark-circle" size={18} color={status === 'ok' ? theme.colors.white : theme.colors.success} />
                <Text style={[styles.statusText, status === 'ok' && { color: theme.colors.white }]}>{answering ? 'OK' : 'All OK'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setStatus('issue')}
                style={[styles.statusBtn, status === 'issue' && { backgroundColor: theme.colors.error, borderColor: theme.colors.error }]}
                accessibilityRole="button"
                accessibilityLabel={answering ? 'I have an issue' : 'Issue'}
              >
                <Ionicons name="alert-circle" size={18} color={status === 'issue' ? theme.colors.white : theme.colors.error} />
                <Text style={[styles.statusText, status === 'issue' && { color: theme.colors.white }]}>{answering ? 'I have an issue' : 'Issue'}</Text>
              </TouchableOpacity>
            </View>
            {status === 'issue' && <Text style={styles.hint}>{selectedRole === 'gideon' ? 'An issue alerts Admin and M&E.' : 'An issue alerts your Gideon, your team lead and Admin.'}</Text>}
            {status === 'ok' && selectedRole === 'gideon' && <Text style={styles.hint}>Your routine check goes to Admin and M&E.</Text>}

            {answering ? (
              <Text style={styles.hint}>{answering.operation_name} (set by the request)</Text>
            ) : needsChoice && (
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
            {!answering && !needsChoice && operations[0] && <Text style={styles.hint}>{operations[0].name}</Text>}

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

            <TourTarget id="routine.send_button" inset={{ top: 14 }}>
            <TouchableOpacity
              style={[styles.sendBtn, sending && { opacity: 0.6 }]}
              onPress={send}
              disabled={sending}
              accessibilityRole="button"
              accessibilityLabel="Send routine check"
            >
              {sending ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.sendText}>{answering ? 'Send my answer' : 'Send Routine Check'}</Text>}
            </TouchableOpacity>
            </TourTarget>
          </View>

          {askOptions.length > 0 && askOption && (
            <View style={[styles.card, { marginTop: 18 }]}>
              <Text style={styles.label}>Ask for a routine check</Text>
              {askOptions.length > 1 && (
                <View style={styles.chips}>
                  {askOptions.map((o) => (
                    <TouchableOpacity key={o.operation_id} onPress={() => { setAskOpId(o.operation_id); setAskPerson(null); setAskScope('person'); }}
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
              <TourTarget id="routine.ask_button" inset={{ top: 14 }}>
              <TouchableOpacity style={[styles.sendBtn, asking && { opacity: 0.6 }]} onPress={sendRequest} disabled={asking}
                accessibilityRole="button" accessibilityLabel="Send the request">
                {asking ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.sendText}>Send Request</Text>}
              </TouchableOpacity>
              </TourTarget>
            </View>
          )}

          {recent.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>Recent requests asked of you</Text>
              {recent.map((r) => (
                <View key={`recent-${r.id}`} style={[styles.checkCard, { opacity: 0.55 }]}>
                  <Text style={styles.name}>{askerLine(r)} asked for a routine check</Text>
                  <Text style={styles.time}>{r.operation_name} - {agoText(r.created_at)}</Text>
                  <Text style={styles.time}>{r.my_answered_at ? `Answered ${timeOf(r.my_answered_at)}` : 'Expired'}</Text>
                </View>
              ))}
            </>
          )}

          {requests.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>Requests</Text>
              {requests.map((r: RoutineCheckRequest, ri: number) => {
                const open = openRequest === r.id;
                return (
                  <FirstTour key={`req-${r.id}`} on={ri === 0} id="routine.requests_list">
                  <View style={styles.checkCard}>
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
                  </FirstTour>
                );
              })}
            </>
          )}

          <Text style={styles.sectionTitle}>Routine checks · {dayLabel}</Text>

          <TourTarget id="me.routine_filters"><View style={styles.dayRow}>
            <TouchableOpacity onPress={() => { setDayOffset((d) => d - 1); setOpFilter(0); }} style={styles.dayBtn} accessibilityRole="button" accessibilityLabel="Previous day">
              <Ionicons name="chevron-back" size={20} color={theme.colors.primary} />
            </TouchableOpacity>
            <Text style={styles.dayText}>{dayLabel}</Text>
            <TouchableOpacity onPress={() => { setDayOffset((d) => Math.min(0, d + 1)); setOpFilter(0); }} disabled={dayOffset === 0} style={[styles.dayBtn, dayOffset === 0 && { opacity: 0.3 }]} accessibilityRole="button" accessibilityLabel="Next day">
              <Ionicons name="chevron-forward" size={20} color={theme.colors.primary} />
            </TouchableOpacity>
          </View>

          <View style={styles.chips}>
            {([['', 'All'], ['issue', 'Issues only'], ['ok', 'All OK only']] as const).map(([k, label]) => (
              <TouchableOpacity key={k || 'all'} onPress={() => { setKind(k); setOpFilter(0); }}
                style={[styles.chip, kind === k && { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }]}
                accessibilityRole="button" accessibilityState={{ selected: kind === k }}>
                <Text style={[styles.chipText, kind === k && { color: theme.colors.white }]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View></TourTarget>

          {(operationChoices.length > 1 || (operationChoices.length > 0 && hasNoOperation)) && (
            <View style={[styles.chips, { marginTop: 8 }]}>
              {([[0, 'All operations'], ...operationChoices.map(([id, name]) => [id, name || `Operation ${id}`]), ...(hasNoOperation ? [[-1, 'No operation']] : [])] as [number, string][]).map(([id, label]) => (
                <TouchableOpacity key={id} onPress={() => setOpFilter(id)}
                  style={[styles.chip, opFilter === id && { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary }]}
                  accessibilityRole="button" accessibilityState={{ selected: opFilter === id }}>
                  <Text style={[styles.chipText, opFilter === id && { color: theme.colors.white }]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
          {isLoading ? (
            <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 20 }} />
          ) : isError ? (
            <TouchableOpacity onPress={() => refetch()} accessibilityRole="button" accessibilityLabel="Retry">
              <Text style={styles.empty}>Could not load routine checks. Tap to retry.</Text>
            </TouchableOpacity>
          ) : checks.length === 0 ? (
            <Text style={styles.empty}>{dayOffset === 0 ? 'No routine checks yet today.' : 'No routine checks on this day.'}</Text>
          ) : (
            checks.map((c) => (
              <View
                key={c.id}
                style={[styles.checkCard, c.id === highlightId && { borderColor: theme.colors.primary, borderWidth: 2 }]}
                onLayout={(e) => { cardTops.current[c.id] = e.nativeEvent.layout.y; if (c.id === highlightId) scrollToCheck(c.id); }}
              >
                <View style={styles.checkTop}>
                  <Ionicons
                    name={c.status === 'issue' ? 'alert-circle' : 'checkmark-circle'}
                    size={18}
                    color={c.status === 'issue' ? theme.colors.error : theme.colors.success}
                  />
                  <Text style={styles.name}>{`${c.firstname} ${c.lastname}`.trim() || `User #${c.user_id}`}</Text>
                  <Text style={styles.time}>{timeOf(c.created_at)}</Text>
                </View>
                <Text style={styles.op}>{c.operation_name || 'No operation'}</Text>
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
    dayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, paddingHorizontal: 6, marginBottom: 10 },
    dayBtn: { padding: 10 },
    dayText: { fontSize: 15, fontWeight: '800', color: theme.colors.text },
    banner: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.colors.card, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.warning, padding: 12, marginTop: 12 },
    bannerText: { flex: 1, fontSize: 13, color: theme.colors.text },
    bannerTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
    answerLink: { fontSize: 13, fontWeight: '800', color: theme.colors.primary, marginTop: 4 },
    personRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
    personName: { flex: 1, fontSize: 14, fontWeight: '700', color: theme.colors.text },
    targetRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.colors.border },
  });

export default RoutineCheckScreen;
