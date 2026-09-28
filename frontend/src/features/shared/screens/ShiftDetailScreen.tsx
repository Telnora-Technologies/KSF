import React, { useMemo } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { Shift } from '../../../types';
import {
  useGetShiftsByUserQuery,
  useStartShiftMutation,
  useEndShiftMutation,
} from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';

// Shared Components
import { ScreenContainer } from '../components/ScreenContainer';
import { AppHeader } from '../components/AppHeader';
import { StatusBadge } from '../components/StatusBadge';

// B13b: the shift-notification deep-link ("you've been assigned a shift",
// "your shift was moved", etc.). Every such notification's recipient is
// always the shift's own assigned person, so this only ever needs their own
// shift list (useGetShiftsByUserQuery, already scoped self-only on the
// backend - see AuthorizeViewShifts) rather than a new, wider endpoint.
// Reachable by any role - see rolePermissions.ts's canAccessScreen bypass,
// same as 'chat' - since it never shows anything but the caller's own data.
const statusType = (status: string | undefined): 'success' | 'warning' | 'error' | 'info' | 'neutral' => {
  if (status === 'Active') return 'success';
  if (status === 'Upcoming') return 'neutral';
  if (status === 'Completed') return 'info';
  if (status === 'Cancelled' || status === 'MissedCheckIn') return 'error';
  return 'neutral';
};

const statusLabel = (status: string | undefined): string => {
  if (status === 'Active') return 'On Duty';
  if (status === 'MissedCheckIn') return 'Missed Check-In';
  return status || 'Unknown';
};

const ShiftDetailScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { id } = useLocalSearchParams<{ id: string }>();
  const shiftId = Number(id || 0);
  const { user } = useSelector((state: RootState) => state.auth);
  const userId = parseInt(user?.id || '0');

  const { data: userShifts, isLoading, isError, refetch } = useGetShiftsByUserQuery(userId, { skip: !user?.id });
  const [startShift, { isLoading: isStarting }] = useStartShiftMutation();
  const [endShift, { isLoading: isEnding }] = useEndShiftMutation();

  const shift = useMemo(
    () => userShifts?.find((s: Shift) => s.id === shiftId),
    [userShifts, shiftId]
  );

  const now = new Date();
  const canStart = shift?.status === 'Upcoming' && new Date(shift.start_time) <= now && new Date(shift.end_time) >= now;
  const canEnd = shift?.status === 'Active';

  const handleStart = async () => {
    if (!shift) return;
    try {
      await startShift(shift.id).unwrap();
      Alert.alert('Shift Started', "You're now marked On Duty.");
    } catch (e: any) {
      Alert.alert('Error', e?.data?.message || 'Failed to start shift.');
    }
  };

  const handleEnd = async () => {
    if (!shift) return;
    Alert.alert('End Shift', 'Are you sure you want to end your shift?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'End Shift',
        style: 'destructive',
        onPress: async () => {
          try {
            await endShift(shift.id).unwrap();
            Alert.alert('Shift Ended', 'You are now marked Off Duty.');
          } catch (e: any) {
            Alert.alert('Error', e?.data?.message || 'Failed to end shift.');
          }
        },
      },
    ]);
  };

  const formatDateTime = (iso: string) =>
    new Date(iso).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader title="Shift Detail" subtitle="Your assigned deployment" icon="calendar" showBackButton />

      {isLoading ? (
        <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 40 }} />
      ) : isError ? (
        <View style={styles.emptyState}>
          <Ionicons name="alert-circle-outline" size={32} color={theme.colors.textSecondary} />
          <Text style={styles.emptyText}>Could not load your shifts.</Text>
          <TouchableOpacity onPress={() => refetch()} accessibilityLabel="Retry" accessibilityRole="button">
            <Text style={[styles.emptyText, { color: theme.colors.primary, fontWeight: '700' }]}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : !shift ? (
        <View style={styles.emptyState}>
          <Ionicons name="calendar-outline" size={32} color={theme.colors.textSecondary} />
          <Text style={styles.emptyText}>
            This shift could not be found. It may have been removed from the schedule.
          </Text>
        </View>
      ) : (
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <Text style={styles.location}>{shift.duty_location || shift.special_duty_tag || 'Duty Post'}</Text>
            <StatusBadge label={statusLabel(shift.status)} type={statusType(shift.status)} />
          </View>

          <View style={styles.detailRow}>
            <Ionicons name="time-outline" size={18} color={theme.colors.textSecondary} />
            <Text style={styles.detailText}>{formatDateTime(shift.start_time)} - {formatDateTime(shift.end_time)}</Text>
          </View>

          {shift.check_in_time && (
            <View style={styles.detailRow}>
              <Ionicons name="log-in-outline" size={18} color={theme.colors.textSecondary} />
              <Text style={styles.detailText}>Checked in {formatDateTime(shift.check_in_time)}</Text>
            </View>
          )}

          {shift.check_out_time && (
            <View style={styles.detailRow}>
              <Ionicons name="log-out-outline" size={18} color={theme.colors.textSecondary} />
              <Text style={styles.detailText}>Checked out {formatDateTime(shift.check_out_time)}</Text>
            </View>
          )}

          {shift.is_late_check_in && (
            <View style={styles.detailRow}>
              <Ionicons name="alert-circle-outline" size={18} color={theme.colors.warning} />
              <Text style={[styles.detailText, { color: theme.colors.warning }]}>Checked in late</Text>
            </View>
          )}

          {canEnd ? (
            <TouchableOpacity
              style={[styles.confirmButton, { backgroundColor: theme.colors.error }, isEnding && { opacity: 0.6 }]}
              onPress={handleEnd}
              disabled={isEnding}
              accessibilityLabel={isEnding ? 'Ending shift' : 'End shift'}
              accessibilityRole="button"
            >
              {isEnding ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.confirmButtonText}>End Shift</Text>}
            </TouchableOpacity>
          ) : canStart ? (
            <TouchableOpacity
              style={[styles.confirmButton, { backgroundColor: theme.colors.success }, isStarting && { opacity: 0.6 }]}
              onPress={handleStart}
              disabled={isStarting}
              accessibilityLabel={isStarting ? 'Starting shift' : 'Start shift'}
              accessibilityRole="button"
            >
              {isStarting ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.confirmButtonText}>Start Shift</Text>}
            </TouchableOpacity>
          ) : null}
        </View>
      )}
    </ScreenContainer>
  );
};

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    emptyState: { alignItems: 'center', marginTop: 60, paddingHorizontal: 32, gap: 8 },
    emptyText: { fontSize: 13, textAlign: 'center', color: theme.colors.textSecondary },
    card: {
      backgroundColor: theme.colors.card, borderRadius: 16, padding: 20, marginHorizontal: 20,
      borderWidth: 1, borderColor: theme.colors.border,
    },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
    location: { fontSize: 18, fontWeight: '800', color: theme.colors.text, flex: 1, marginRight: 12 },
    detailRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
    detailText: { fontSize: 14, color: theme.colors.text, fontWeight: '600' },
    confirmButton: { height: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
    confirmButtonText: { color: theme.colors.white, fontWeight: 'bold', fontSize: 16 },
  });

export default ShiftDetailScreen;
