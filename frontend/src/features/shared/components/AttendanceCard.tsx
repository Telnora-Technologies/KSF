import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useSelector } from 'react-redux';
import { TourTarget } from '../../tutor/TourTarget';
import { useAppTheme } from '../../../theme/useAppTheme';
import {
  useGetMyAttendanceQuery,
  useCheckInMutation,
  useCheckOutMutation,
  useGetRoutineCheckRequestsQuery,
  useGetRoutineCheckAskOptionsQuery,
  useGetGuideMeQuery,
} from '../../../state/features/apiSlice';
import { RootState } from '../../../state/store';
import { roleDetails } from '../../auth/roleDetails';
import type { AttendanceCheckPayload, AttendanceRecord } from '../../../types';
import { venueDistanceText } from '../../../utils/distance';
import { splitMyRequests, waitingDetail, waitingTitle } from '../../../utils/routineRequests';
import { getDeviceId } from '../../../utils/secureCheckIn';
import { refusalMessage, tooFarFromVenue, tooFarMessage, withTimeout } from '../../../utils/venueCheck';
import { PendingEquipmentCard } from './PendingEquipmentCard'
import { RequestEquipmentCard } from './RequestEquipmentCard';
import { SecretariatForYouCard } from './SecretariatForYouCard';
import { askForBackgroundLocation, startBackgroundLocation, stopBackgroundLocation } from '../../../utils/backgroundLocation';

// The morning Check In / evening Check Out card, shown on every working role's
// dashboard. Tapping either button reads the phone's GPS, and the server records
// the time AND where the person was (address + map position). One check-in per
// person per operation per day (the server enforces it).

// Just the time when it was today, the date and time otherwise: the one check-in for an operation may have
// been made on an earlier day of it.
const timeOf = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString()
    ? time
    : `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`;
};

// The cards below have a margin of their own; the tutor's highlight leaves it out.
const CARD_INSET = { left: 20, right: 20, bottom: 24 };

// An Error whose words are already plain enough to show to the person as they are.
const plainError = (message: string): Error => Object.assign(new Error(message), { plain: true });
const CANNOT_FIND_POSITION = 'Could not find your position. Move outside, check that location is on, and try again.';

// Reads where the phone is right now. Throws a plain-language Error when it can't.
async function readPosition(): Promise<Omit<AttendanceCheckPayload, 'operation_id'>> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') {
    throw plainError('Location permission is needed so your check-in can show where you are. Allow it in Settings and try again.');
  }
  let servicesOn = true;
  try { servicesOn = await Location.hasServicesEnabledAsync(); } catch { /* ask for the position anyway */ }
  if (!servicesOn) {
    throw plainError('Location is switched off on this phone. Turn it on in the phone settings and try again.');
  }
  let position: Location.LocationObject;
  try {
    // Without a time limit a phone that cannot get a GPS fix would keep the button spinning for ever.
    position = await withTimeout(
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      20000,
      () => plainError(CANNOT_FIND_POSITION),
    );
  } catch (e: any) {
    throw e?.plain ? e : plainError(CANNOT_FIND_POSITION);
  }
  const { latitude, longitude } = position.coords;
  let address = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
  try {
    const [geo] = await Location.reverseGeocodeAsync({ latitude, longitude });
    if (geo) {
      const line = [geo.name, geo.street, geo.city || geo.subregion].filter(Boolean).join(', ');
      if (line) address = line;
    }
  } catch {
    // The map position is still saved even when the street name can't be looked up.
  }
  const accuracy_m = typeof position.coords.accuracy === 'number' && position.coords.accuracy > 0 ? position.coords.accuracy : undefined;
  return { latitude, longitude, address, mock_location: Boolean((position as any).mocked), accuracy_m };
}

const AttendanceMain: React.FC = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { data: status, isLoading, isError, refetch } = useGetMyAttendanceQuery();
  const [checkIn] = useCheckInMutation();
  const [checkOut] = useCheckOutMutation();
  const { selectedRole } = useSelector((state: RootState) => state.auth);
  const [busy, setBusy] = useState(false);
  const [chosenOp, setChosenOp] = useState<number | null>(null);

  const operations = status?.operations ?? [];
  const needsChoice = operations.length > 1;
  const opId = needsChoice ? chosenOp ?? undefined : operations[0]?.id;
  // Today's record for the operation being acted on (or the only one there is).
  const record: AttendanceRecord | undefined = (status?.records ?? []).find((r) =>
    opId === undefined ? true : r.operation_id === opId,
  );

  const act = async (kind: 'in' | 'out') => {
    if (needsChoice && opId === undefined) {
      Alert.alert('Choose an operation', 'You are on more than one running operation. Tap the one you are checking in for.');
      return;
    }
    setBusy(true);
    let tooFarSentence = '';
    try {
      // Admin and M&E are exempt on the server, so they are not checked against the venue.
      const exempt = selectedRole === 'admin' || selectedRole === 'monitoring_evaluation';
      // The only rule is the venue. The attempt always goes to the server (it decides, and records a refused
      // attempt for the Admin). If it refuses, the server's own words are shown; the app's too-far sentence
      // is only used when the server's reply carries no message.
      const where = await readPosition();
      if (!exempt) {
        const far = tooFarFromVenue(operations.find((o) => o.id === opId), where);
        if (far) tooFarSentence = tooFarMessage(far.meters, far.radius, kind);
      }
      // One-device rule: everyone but Admin and M&E sends this phone's id. The server registers it on the first accepted
      // check-in and refuses any other phone until the Admin resets it. No fingerprint or PIN is asked.
      const device_id = exempt ? undefined : await getDeviceId();
      const payload: AttendanceCheckPayload = { ...where, operation_id: opId, device_id };
      if (kind === 'in') {
        const done = await checkIn(payload).unwrap();
        const dist = venueDistanceText(done.in_distance_m, done.in_outside_venue);
        Alert.alert('Checked in ✓', `Recorded at ${timeOf(done.checked_in_at)} · ${where.address}${dist ? `\n${dist}` : ''}`, [
          {
            text: 'OK',
            // Then offer to keep sharing the position with the app closed, while on duty.
            onPress: () => { askForBackgroundLocation().then((ok) => (ok ? startBackgroundLocation() : undefined)); },
          },
        ]);
      } else {
        const done = await checkOut(payload).unwrap();
        stopBackgroundLocation(); // off duty: stop sharing in the background
        const dist = venueDistanceText(done.out_distance_m, done.out_outside_venue);
        Alert.alert('Checked out ✓', `Recorded at ${timeOf(done.checked_out_at)} · ${where.address}${dist ? `\n${dist}` : ''}\nHours worked: ${done.hours_worked}`);
      }
    } catch (e: any) {
      const own = tooFarSentence || (e?.plain ? e.message : 'Please try again.');
      Alert.alert('Could not ' + (kind === 'in' ? 'check in' : 'check out'), refusalMessage(e?.data?.message, own));
    } finally {
      setBusy(false);
    }
  };

  if (isLoading) {
    return (
      <View style={[styles.card, styles.center]}>
        <ActivityIndicator color={theme.colors.primary} />
      </View>
    );
  }
  if (isError || !status) {
    return (
      <View style={[styles.card, styles.center]}>
        <Text style={styles.muted}>Could not load your check-in status.</Text>
        <TouchableOpacity onPress={() => refetch()} accessibilityRole="button" accessibilityLabel="Retry loading check-in status">
          <Text style={[styles.muted, { color: theme.colors.primary, fontWeight: '700' }]}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const checkedIn = Boolean(record);
  const checkedOut = Boolean(record?.checked_out_at);

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.title}>Attendance</Text>
        <View style={[styles.badge, { backgroundColor: checkedOut ? '#F3F4F6' : checkedIn ? '#DCFCE7' : '#FEF3C7' }]}>
          <Text style={[styles.badgeText, { color: checkedOut ? theme.colors.textSecondary : checkedIn ? theme.colors.success : theme.colors.warning }]}>
            {checkedOut ? 'Checked out' : checkedIn ? 'On duty' : 'Not checked in'}
          </Text>
        </View>
      </View>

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
      {!needsChoice && operations[0] && <Text style={styles.muted}>{operations[0].name}</Text>}

      {record && (
        <View style={styles.details}>
          <View style={styles.row}>
            <Ionicons name="log-in-outline" size={18} color={theme.colors.success} />
            <Text style={styles.detailText}>In {timeOf(record.checked_in_at)} · {record.in_address || 'location saved'}</Text>
          </View>
          {record.in_distance_m !== undefined && record.in_distance_m !== null && (
            <View style={styles.row}>
              <Ionicons
                name={record.in_outside_venue ? 'warning-outline' : 'checkmark-circle-outline'}
                size={18}
                color={record.in_outside_venue ? theme.colors.warning : theme.colors.success}
              />
              <Text style={[styles.detailText, record.in_outside_venue && { color: theme.colors.warning }]}>
                {venueDistanceText(record.in_distance_m, record.in_outside_venue)}
              </Text>
            </View>
          )}
          {record.checked_out_at && (
            <View style={styles.row}>
              <Ionicons name="log-out-outline" size={18} color={theme.colors.error} />
              <Text style={styles.detailText}>Out {timeOf(record.checked_out_at)} · {record.out_address || 'location saved'} · {record.hours_worked}h</Text>
            </View>
          )}
        </View>
      )}

      {!checkedOut && (
        <TourTarget id={checkedIn ? 'dashboard.checkout_button' : 'dashboard.checkin_button'}>
        <TouchableOpacity
          style={[styles.button, { backgroundColor: checkedIn ? theme.colors.error : theme.colors.success }, busy && { opacity: 0.6 }]}
          onPress={() => act(checkedIn ? 'out' : 'in')}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={checkedIn ? 'Check out' : 'Check in'}
        >
          {busy ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.buttonText}>{checkedIn ? 'Check Out' : 'Check In'}</Text>}
        </TouchableOpacity>
        </TourTarget>
      )}

      {status?.can_see_list && (
        <TourTarget id="attendance.see_who_button">
        <TouchableOpacity
          onPress={() => router.push('/(app)/attendance' as any)}
          accessibilityRole="button"
          accessibilityLabel="See who has checked in"
          style={styles.link}
        >
          <Text style={styles.linkText}>See who has checked in</Text>
        </TouchableOpacity>
        </TourTarget>
      )}
    </View>
  );
};

// Routine Check: its own big card (it used to be a tiny link under Attendance).
// Shows a bright badge while someone has asked this person for a routine check and
// they have not answered yet; team leads, Gideon and Admin also get an Ask button.
const RoutineCheckCard: React.FC = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { selectedRole } = useSelector((state: RootState) => state.auth);
  const { data: requests = [] } = useGetRoutineCheckRequestsQuery(undefined, { pollingInterval: 30000, skipPollingIfUnfocused: true});
  const { data: askOptions = [] } = useGetRoutineCheckAskOptionsQuery();
  const waitingList = splitMyRequests(requests).waiting;
  const waiting = waitingList.length;
  const canAsk = askOptions.length > 0;
  const goes = selectedRole === 'gideon' ? 'Your report goes to Admin and M&E.' : 'Tell your team lead, Gideon and Admin what is going on.';

  return (
    <View style={styles.card}>
      <View style={styles.bigHeader}>
        <View style={[styles.iconBox, { backgroundColor: '#F59E0B' }]}>
          <Ionicons name="clipboard" size={26} color="#FFFFFF" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.bigTitle}>Routine Check</Text>
          <Text style={styles.bigSub}>{goes}</Text>
        </View>
      </View>

      {waiting > 0 && (
        <View style={styles.waiting}>
          <Ionicons name="notifications" size={18} color="#FFFFFF" />
          <Text style={styles.waitingText}>{waiting === 1 ? '1 request is waiting for you' : `${waiting} requests are waiting for you`}</Text>
        </View>
      )}
      {waitingList.map((r) => (
        <TouchableOpacity
          key={`waiting-${r.id}`}
          style={[styles.requestRow, { borderColor: theme.colors.border }]}
          onPress={() => router.push(`/(app)/routineCheck?requestId=${r.id}` as any)}
          accessibilityRole="button"
          accessibilityLabel={`${waitingTitle(r)}. Tap to answer.`}
        >
          <View style={{ flex: 1 }}>
            <Text style={[styles.requestTitle, { color: theme.colors.text }]}>{waitingTitle(r)}</Text>
            <Text style={[styles.requestDetail, { color: theme.colors.textSecondary }]}>{waitingDetail(r)}</Text>
            <Text style={[styles.requestAnswer, { color: theme.colors.primary }]}>Tap to answer</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={theme.colors.textSecondary} />
        </TouchableOpacity>
      ))}

      <TouchableOpacity
        style={[styles.bigButton, { backgroundColor: waiting > 0 ? '#DC2626' : theme.colors.primary }]}
        onPress={() => router.push('/(app)/routineCheck' as any)}
        accessibilityRole="button"
        accessibilityLabel="Send a routine check"
      >
        <Ionicons name="send" size={20} color="#FFFFFF" />
        <Text style={styles.bigButtonText}>Send Routine Check</Text>
      </TouchableOpacity>

      {canAsk && (
        <TouchableOpacity
          style={[styles.bigButton, styles.bigButtonOutline, { borderColor: theme.colors.primary }]}
          onPress={() => router.push('/(app)/routineCheck' as any)}
          accessibilityRole="button"
          accessibilityLabel="Ask for a routine check"
        >
          <Ionicons name="megaphone-outline" size={20} color={theme.colors.primary} />
          <Text style={[styles.bigButtonText, { color: theme.colors.primary }]}>Ask for a Routine Check</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

// Operation Map: its own big card too.
const OperationMapCard: React.FC = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { data: status } = useGetMyAttendanceQuery();
  const sub = status?.can_see_list ? 'See where your team is, on the map.' : 'See the venue and how far you are from it.';
  return (
    <View style={styles.card}>
      <View style={styles.bigHeader}>
        <View style={[styles.iconBox, { backgroundColor: '#2563EB' }]}>
          <Ionicons name="map" size={26} color="#FFFFFF" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.bigTitle}>Operation Map</Text>
          <Text style={styles.bigSub}>{sub}</Text>
        </View>
      </View>
      <TouchableOpacity
        style={[styles.bigButton, { backgroundColor: '#2563EB' }]}
        onPress={() => router.push('/(app)/operationMap' as any)}
        accessibilityRole="button"
        accessibilityLabel="Open the operation map"
      >
        <Ionicons name="location" size={20} color="#FFFFFF" />
        <Text style={styles.bigButtonText}>Open the Operation Map</Text>
      </TouchableOpacity>
    </View>
  );
};

// KSF Guide: a welcome by name (from real facts about the person's day) and the way in to the
// rule-based how-to helper. It is not AI: the server writes the greeting and holds the guides.
// The Admin has its own bigger Assistant card, so it asks for the Guide card without the Assistant button.
export const GuideCard: React.FC<{ withAssistant?: boolean }> = ({ withAssistant = true }) => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { data: me } = useGetGuideMeQuery();
  const { selectedRole: actingRole, user: signedInUser } = useSelector((state: RootState) => state.auth);
  // Only people with several roles need to be told which hat they are wearing.
  const actingAs = actingRole && (signedInUser?.roles?.length ?? 0) > 1 ? roleDetails[actingRole]?.title : undefined;
  const hello = me ? [me.greeting, me.lines[0]].filter(Boolean).join(' ') : 'Ask me how to do things.';

  return (
    <View style={styles.card}>
      <View style={styles.bigHeader}>
        <View style={[styles.iconBox, { backgroundColor: theme.colors.primary }]}>
          <Ionicons name="help-circle" size={26} color="#FFFFFF" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.bigTitle}>KSF Guide</Text>
          <Text style={styles.bigSub} numberOfLines={3}>{hello}</Text>
          {actingAs ? <Text style={[styles.bigSub, { fontWeight: '700', color: theme.colors.primary }]}>You are acting as {actingAs}.</Text> : null}
        </View>
      </View>
      <TourTarget id="nav.guide" inset={{ top: 4 }}>
      <TouchableOpacity
        style={[styles.bigButton, { backgroundColor: theme.colors.primary }]}
        onPress={() => router.push('/(app)/guide' as any)}
        accessibilityRole="button"
        accessibilityLabel="Ask KSF Guide"
      >
        <Ionicons name="chatbubble-ellipses-outline" size={20} color="#FFFFFF" />
        <Text style={styles.bigButtonText}>Ask KSF Guide</Text>
      </TouchableOpacity>
      </TourTarget>
      {withAssistant && (
        <TourTarget id="nav.assistant" inset={{ top: 10 }}>
        <TouchableOpacity
          style={[styles.bigButton, styles.bigButtonOutline, { borderColor: theme.colors.primary }]}
          onPress={() => router.push('/(app)/assistant' as any)}
          accessibilityRole="button"
          accessibilityLabel="Open the Assistant"
        >
          <Ionicons name="construct-outline" size={20} color={theme.colors.primary} />
          <Text style={[styles.bigButtonText, { color: theme.colors.primary }]}>Open the Assistant</Text>
        </TouchableOpacity>
        </TourTarget>
      )}
    </View>
  );
};

// KSF Assistant (Admin's home screen only): does things with the Admin step by step.
export const AssistantCard: React.FC = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  return (
    <TourTarget id="dashboard.assistant_card" inset={CARD_INSET}>
    <View style={styles.card}>
      <View style={styles.bigHeader}>
        <View style={[styles.iconBox, { backgroundColor: theme.colors.success }]}>
          <Ionicons name="construct" size={26} color="#FFFFFF" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.bigTitle}>KSF Assistant</Text>
          <Text style={styles.bigSub} numberOfLines={3}>Tell me what to do and I will do it with you, step by step.</Text>
        </View>
      </View>
      <TouchableOpacity
        style={[styles.bigButton, { backgroundColor: theme.colors.success }]}
        onPress={() => router.push('/(app)/assistant' as any)}
        accessibilityRole="button"
        accessibilityLabel="Open the Assistant"
      >
        <Ionicons name="construct-outline" size={20} color="#FFFFFF" />
        <Text style={styles.bigButtonText}>Open the Assistant</Text>
      </TouchableOpacity>
    </View>
    </TourTarget>
  );
};

// Shown on every working role's dashboard: the KSF Guide, then Attendance, then the Routine
// Check and Operation Map cards (each card brings its own spacing).
export const AttendanceCard: React.FC = () => (
  <>
    <GuideCard />
    <PendingEquipmentCard />
    <RequestEquipmentCard />
    <SecretariatForYouCard />
    <TourTarget id="dashboard.attendance_card" inset={CARD_INSET}>
      <AttendanceMain />
    </TourTarget>
    <RoutineCheckCard />
    <OperationMapCard />
  </>
);

const createStyles = (theme: any) => StyleSheet.create({
  card: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 20, marginHorizontal: 20, marginBottom: 24, borderWidth: 1, borderColor: theme.colors.border },
  center: { alignItems: 'center', justifyContent: 'center', minHeight: 80, gap: 8 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  title: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
  badge: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 20 },
  badgeText: { fontWeight: 'bold', fontSize: 10, textTransform: 'uppercase' },
  muted: { fontSize: 13, color: theme.colors.textSecondary, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  chip: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  chipText: { fontSize: 12, fontWeight: '700', color: theme.colors.text },
  details: { gap: 8, marginBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  detailText: { flex: 1, fontSize: 13, color: theme.colors.text, fontWeight: '600' },
  button: { height: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: theme.colors.white, fontWeight: 'bold', fontSize: 16 },
  link: { alignItems: 'center', paddingTop: 14 },
  linkText: { color: theme.colors.primary, fontWeight: '700', fontSize: 13 },
  bigHeader: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 16 },
  iconBox: { width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  bigTitle: { fontSize: 22, fontWeight: '900', color: theme.colors.text },
  bigSub: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },
  bigButton: { height: 56, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 4 },
  bigButtonOutline: { backgroundColor: 'transparent', borderWidth: 2, marginTop: 10 },
  bigButtonText: { color: '#FFFFFF', fontWeight: '800', fontSize: 17 },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#DC2626', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 12 },
  waitingText: { flex: 1, color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  requestRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 10 },
  requestTitle: { fontSize: 14, fontWeight: '800' },
  requestDetail: { fontSize: 12, marginTop: 2 },
  requestAnswer: { fontSize: 13, fontWeight: '800', marginTop: 4 },
});
