import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';
import {
  useGetMyAttendanceQuery,
  useCheckInMutation,
  useCheckOutMutation,
} from '../../../state/features/apiSlice';
import type { AttendanceCheckPayload, AttendanceRecord } from '../../../types';
import { venueDistanceText } from '../../../utils/distance';

// The morning Check In / evening Check Out card, shown on every working role's
// dashboard. Tapping either button reads the phone's GPS, and the server records
// the time AND where the person was (address + map position). One check-in per
// person per operation per day (the server enforces it).

const timeOf = (iso?: string) =>
  iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';

// Reads where the phone is right now. Throws a plain-language Error when it can't.
async function readPosition(): Promise<Omit<AttendanceCheckPayload, 'operation_id'>> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') {
    throw new Error('Location permission is needed so your check-in can show where you are. Allow it in Settings and try again.');
  }
  const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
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
  return { latitude, longitude, address, mock_location: Boolean((position as any).mocked) };
}

export const AttendanceCard: React.FC = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { data: status, isLoading, isError, refetch } = useGetMyAttendanceQuery();
  const [checkIn] = useCheckInMutation();
  const [checkOut] = useCheckOutMutation();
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
    try {
      const where = await readPosition();
      const payload: AttendanceCheckPayload = { ...where, operation_id: opId };
      if (kind === 'in') {
        const done = await checkIn(payload).unwrap();
        const dist = venueDistanceText(done.in_distance_m, done.in_outside_venue);
        Alert.alert('Checked in ✓', `Recorded at ${timeOf(done.checked_in_at)} · ${where.address}${dist ? `\n${dist}` : ''}`);
      } else {
        const done = await checkOut(payload).unwrap();
        const dist = venueDistanceText(done.out_distance_m, done.out_outside_venue);
        Alert.alert('Checked out ✓', `Recorded at ${timeOf(done.checked_out_at)} · ${where.address}${dist ? `\n${dist}` : ''}\nHours worked: ${done.hours_worked}`);
      }
    } catch (e: any) {
      Alert.alert('Could not ' + (kind === 'in' ? 'check in' : 'check out'), e?.data?.message || e?.message || 'Please try again.');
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
        <TouchableOpacity
          style={[styles.button, { backgroundColor: checkedIn ? theme.colors.error : theme.colors.success }, busy && { opacity: 0.6 }]}
          onPress={() => act(checkedIn ? 'out' : 'in')}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={checkedIn ? 'Check out' : 'Check in'}
        >
          {busy ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.buttonText}>{checkedIn ? 'Check Out' : 'Check In'}</Text>}
        </TouchableOpacity>
      )}

      {status?.can_see_list && (
        <TouchableOpacity
          onPress={() => router.push('/(app)/attendance' as any)}
          accessibilityRole="button"
          accessibilityLabel="See who has checked in"
          style={styles.link}
        >
          <Text style={styles.linkText}>See who has checked in</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity
        onPress={() => router.push('/(app)/operationMap' as any)}
        accessibilityRole="button"
        accessibilityLabel="See the team on the map"
        style={styles.link}
      >
        <Text style={styles.linkText}>See the team on the map</Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => router.push('/(app)/routineCheck' as any)}
        accessibilityRole="button"
        accessibilityLabel="Send a routine check"
        style={styles.link}
      >
        <Text style={styles.linkText}>Send a routine check</Text>
      </TouchableOpacity>
    </View>
  );
};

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
});
