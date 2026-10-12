import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TouchableOpacity, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useGetAttendanceQuery, useGetOperationsQuery } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import type { AttendanceRecord } from '../../../types';
import { ScreenContainer } from '../components/ScreenContainer';
import { AppHeader } from '../components/AppHeader';
import { OnlineDot } from '../components/OnlineDot';
import { venueDistanceText } from '../../../utils/distance';

// Who has checked in, BY OPERATION (one check-in and one check-out per person per operation, made on
// whichever day of it; a second view lists one chosen date): the date, time and place each person checked in and
// out. What a person sees is decided by the server: Admin and M&E see everyone,
// Gideon sees the operations they command, everyone else sees their own team.

const dayKey = (d: Date) => {
  // Nigerian calendar day (UTC+1), the same clock the server uses.
  const wat = new Date(d.getTime() + 60 * 60 * 1000);
  return wat.toISOString().slice(0, 10);
};
const shiftDay = (day: string, by: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
};
// Just the time when it was today, the date and time otherwise (a check-in on day 2 of an operation says so).
const timeOf = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString()
    ? time
    : `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`;
};

const openOnMap = (lat?: number, lng?: number) => {
  if (lat === undefined || lng === undefined) return;
  Linking.openURL(`https://www.google.com/maps?q=${lat},${lng}`).catch(() => undefined);
};

const AttendanceScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const today = dayKey(new Date());
  // null = by operation (the running operations, whichever day each check-in was made); a date = that day.
  const [day, setDay] = useState<string | null>(null);
  // 0 = every operation the person may see; otherwise one operation, running or finished, with all its check-ins.
  const [operationId, setOperationId] = useState(0);
  const { selectedRole } = useSelector((state: RootState) => state.auth);
  const { data: records = [], isLoading, isError, refetch } = useGetAttendanceQuery(
    day || operationId ? { ...(day ? { day } : {}), ...(operationId ? { operationId } : {}) } : undefined,
  );
  // Admin and M&E can pick any operation; for the others the choices are the operations in what they can see.
  const { data: allOperations = [] } = useGetOperationsQuery(undefined, { skip: selectedRole !== 'admin' && selectedRole !== 'monitoring_evaluation' });
  const operationChoices: { id: number; name: string }[] = allOperations.length > 0
    ? [...allOperations].map((o: any) => ({ id: Number(o.id), name: o.title || o.name })).sort((a, b) => b.id - a.id)
    : Array.from(new Map(records.filter((r) => r.operation_id).map((r) => [r.operation_id, { id: r.operation_id, name: r.operation_name || `Operation #${r.operation_id}` }])).values());

  const groups = new Map<string, AttendanceRecord[]>();
  records.forEach((r) => {
    const key = r.operation_name || 'No operation';
    groups.set(key, [...(groups.get(key) ?? []), r]);
  });

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Attendance" subtitle="Who has checked in" icon="people" showBackButton />

      <View style={styles.dayRow}>
        <TouchableOpacity onPress={() => setDay(null)} accessibilityRole="button" accessibilityLabel="Show by operation" style={[styles.modeChip, day === null && styles.modeChipOn]}>
          <Text style={[styles.modeChipText, day === null && styles.modeChipTextOn]}>By operation</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setDay(today)} accessibilityRole="button" accessibilityLabel="Show by date" style={[styles.modeChip, day !== null && styles.modeChipOn]}>
          <Text style={[styles.modeChipText, day !== null && styles.modeChipTextOn]}>By date</Text>
        </TouchableOpacity>
      </View>

      {operationChoices.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.opChips} style={{ flexGrow: 0 }}>
          <TouchableOpacity onPress={() => setOperationId(0)} accessibilityRole="button" accessibilityLabel="All operations" style={[styles.modeChip, operationId === 0 && styles.modeChipOn]}>
            <Text style={[styles.modeChipText, operationId === 0 && styles.modeChipTextOn]}>{day === null ? 'All running' : 'All operations'}</Text>
          </TouchableOpacity>
          {operationChoices.map((o) => (
            <TouchableOpacity key={o.id} onPress={() => setOperationId(o.id)} accessibilityRole="button" accessibilityLabel={`Show ${o.name}`} style={[styles.modeChip, operationId === o.id && styles.modeChipOn]}>
              <Text style={[styles.modeChipText, operationId === o.id && styles.modeChipTextOn]}>{o.name}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}

      {day !== null && (
      <View style={styles.dayRow}>
        <TouchableOpacity onPress={() => setDay(shiftDay(day, -1))} accessibilityRole="button" accessibilityLabel="Previous day" hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <Ionicons name="chevron-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.dayText}>{day === today ? `Today · ${day}` : day}</Text>
        <TouchableOpacity
          onPress={() => day < today && setDay(shiftDay(day, 1))}
          accessibilityRole="button"
          accessibilityLabel="Next day"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          style={day >= today && { opacity: 0.3 }}
        >
          <Ionicons name="chevron-forward" size={22} color={theme.colors.text} />
        </TouchableOpacity>
      </View>
      )}

      {isLoading ? (
        <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 40 }} />
      ) : isError ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Could not load attendance.</Text>
          <TouchableOpacity onPress={() => refetch()} accessibilityRole="button" accessibilityLabel="Retry">
            <Text style={[styles.emptyText, { color: theme.colors.primary, fontWeight: '700' }]}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : records.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="time-outline" size={32} color={theme.colors.textSecondary} />
          <Text style={styles.emptyText}>{day === null ? 'No one has checked in on a running operation yet.' : 'No one checked in on this day.'}</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {Array.from(groups.entries()).map(([operation, rows]) => (
            <View key={operation}>
              <Text style={styles.groupTitle}>{operation} · {rows.length} checked in</Text>
              {rows.map((r) => (
                <View key={r.id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <OnlineDot online={Boolean(r.online)} userId={r.user_id} />
                    <Text style={styles.name}>{`${r.firstname} ${r.lastname}`.trim() || `User #${r.user_id}`}</Text>
                    <Text style={[styles.status, { color: r.checked_out_at ? theme.colors.textSecondary : theme.colors.success }]}>
                      {r.checked_out_at ? 'Checked out' : 'On site'}
                    </Text>
                  </View>
                  <TouchableOpacity style={styles.line} onPress={() => openOnMap(r.in_latitude, r.in_longitude)} accessibilityRole="button" accessibilityLabel={`Show where ${r.firstname} checked in on the map`}>
                    <Ionicons name="log-in-outline" size={16} color={theme.colors.success} />
                    <Text style={styles.lineText}>In {timeOf(r.checked_in_at)} · {r.in_address || 'location saved'}</Text>
                    <Ionicons name="map-outline" size={16} color={theme.colors.primary} />
                  </TouchableOpacity>
                  {r.in_distance_m !== undefined && r.in_distance_m !== null && (
                    <View style={styles.line}>
                      <Ionicons name={r.in_outside_venue ? 'warning-outline' : 'checkmark-circle-outline'} size={16} color={r.in_outside_venue ? theme.colors.warning : theme.colors.success} />
                      <Text style={[styles.lineText, r.in_outside_venue && { color: theme.colors.warning, fontWeight: '700' }]}>
                        {venueDistanceText(r.in_distance_m, r.in_outside_venue)}
                      </Text>
                    </View>
                  )}
                  {r.checked_out_at && (
                    <TouchableOpacity style={styles.line} onPress={() => openOnMap(r.out_latitude, r.out_longitude)} accessibilityRole="button" accessibilityLabel={`Show where ${r.firstname} checked out on the map`}>
                      <Ionicons name="log-out-outline" size={16} color={theme.colors.error} />
                      <Text style={styles.lineText}>Out {timeOf(r.checked_out_at)} · {r.out_address || 'location saved'} · {r.hours_worked}h</Text>
                      <Ionicons name="map-outline" size={16} color={theme.colors.primary} />
                    </TouchableOpacity>
                  )}
                  {r.checked_out_at && r.out_distance_m !== undefined && r.out_distance_m !== null && (
                    <View style={styles.line}>
                      <Ionicons name={r.out_outside_venue ? 'warning-outline' : 'checkmark-circle-outline'} size={16} color={r.out_outside_venue ? theme.colors.warning : theme.colors.success} />
                      <Text style={[styles.lineText, r.out_outside_venue && { color: theme.colors.warning, fontWeight: '700' }]}>
                        {venueDistanceText(r.out_distance_m, r.out_outside_venue)}
                      </Text>
                    </View>
                  )}
                  {r.mock_location && <Text style={[styles.lineText, { color: theme.colors.warning }]}>Phone reported a mock location</Text>}
                </View>
              ))}
            </View>
          ))}
        </ScrollView>
      )}
    </ScreenContainer>
  );
};

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    dayRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 20, paddingVertical: 12 },
    dayText: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
    opChips: { gap: 8, paddingHorizontal: 20, paddingBottom: 8 },
    modeChip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.card },
    modeChipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
    modeChipText: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
    modeChipTextOn: { color: theme.colors.white },
    content: { paddingHorizontal: 20, paddingBottom: 40 },
    groupTitle: { fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, color: theme.colors.textSecondary, marginTop: 16, marginBottom: 8 },
    card: { backgroundColor: theme.colors.card, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.border, padding: 14, marginBottom: 10, gap: 8 },
    cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    name: { fontSize: 15, fontWeight: '800', color: theme.colors.text, flex: 1 },
    status: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase' },
    line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    lineText: { flex: 1, fontSize: 13, color: theme.colors.text },
    empty: { alignItems: 'center', marginTop: 60, gap: 8, paddingHorizontal: 32 },
    emptyText: { fontSize: 13, color: theme.colors.textSecondary, textAlign: 'center' },
  });

export default AttendanceScreen;
