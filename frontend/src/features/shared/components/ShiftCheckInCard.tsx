import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';
import { Shift } from '../../../types';
import {
  useGetShiftsByUserQuery,
  useStartShiftMutation,
  useEndShiftMutation,
} from '../../../state/features/apiSlice';

// Every role that gets shifts assigned by a Unit Head shares this same
// check-in mechanism (see TeamMemberDashboardScreen, the original
// implementation this was extracted from): a Shift row always has a single
// assigned_personnel_id, so multiple people holding the same specialized
// role never share or contend over one shift — each gets their own row and
// checks into it independently. This component just needs the logged-in
// user's own ID to find their own current/next shift.
interface ShiftCheckInCardProps {
  // Rendered instead of the default "No shift assigned right now" text when
  // the user has neither a current nor an upcoming shift — lets a screen
  // that also offers a general GPS-based attendance check-in unrelated to
  // any specific shift plug in its own fallback without this component
  // needing to know about that unrelated feature.
  noShiftFallback?: React.ReactNode;
}

export const ShiftCheckInCard: React.FC<ShiftCheckInCardProps> = ({ noShiftFallback }) => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth);

  const userId = parseInt(user?.id || '0');
  const { data: userShifts, isLoading, isError, refetch } = useGetShiftsByUserQuery(userId, { skip: !user?.id });
  const [startShift, { isLoading: isStartingShift }] = useStartShiftMutation();
  const [endShift, { isLoading: isEndingShift }] = useEndShiftMutation();

  const activeShift = userShifts?.find((shift: Shift) => shift.status === 'Active');
  // Only 'Upcoming' shifts are startable (see pkg/shifts/usecase/shifts_usecase.go's
  // StartShift, which rejects anything else) — a shift the Rule Engine already
  // flipped to MissedCheckIn while still in its time window must NOT be picked up
  // here, since tapping Start Shift on it would just get rejected by the backend.
  const scheduledNowShift = userShifts?.find((shift: Shift) => {
    if (shift.status !== 'Upcoming') return false;
    const now = new Date();
    return new Date(shift.start_time) <= now && new Date(shift.end_time) >= now;
  });
  const currentShift = activeShift || scheduledNowShift;

  const nextShift = userShifts?.filter((shift: Shift) => shift.status === 'Upcoming' && new Date(shift.start_time) > new Date())
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())[0];

  const handleStartShift = async () => {
    if (!currentShift) return;
    try {
      await startShift(currentShift.id).unwrap();
      Alert.alert('Shift Started', "You're now marked On Duty.");
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Failed to start shift.');
    }
  };

  const handleEndShift = async () => {
    if (!currentShift) return;
    Alert.alert('End Shift', 'Are you sure you want to end your shift?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'End Shift',
        style: 'destructive',
        onPress: async () => {
          try {
            await endShift(currentShift.id).unwrap();
            Alert.alert('Shift Ended', 'You are now marked Off Duty.');
          } catch (error: any) {
            Alert.alert('Error', error?.data?.message || 'Failed to end shift.');
          }
        },
      },
    ]);
  };

  if (isLoading) {
    return (
      <View style={[styles.card, styles.loadingCard]}>
        <ActivityIndicator color={theme.colors.primary} />
      </View>
    );
  }

  if (isError) {
    return (
      <View style={[styles.card, styles.loadingCard]}>
        <Ionicons name="alert-circle-outline" size={24} color={theme.colors.textSecondary} />
        <Text style={styles.noShiftText}>Could not load your shift status.</Text>
        <TouchableOpacity
          onPress={() => refetch()}
          accessibilityLabel="Retry loading shift status"
          accessibilityRole="button"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Text style={[styles.noShiftText, { color: theme.colors.primary, fontWeight: '700' }]}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        {/* "Off Duty" used to show here for anyone with no shift row - i.e. for
            everyone on an operation that works without shifts. Whether someone
            is actually at work is the Attendance (check-in) card; this card is
            only about scheduled shifts. */}
        <Text style={styles.title}>{currentShift ? 'Current Deployment' : 'My Shifts'}</Text>
        {/* The pale bg tints (green for Active, gray for Standby) are fixed light-tint chips with
            no matching theme token - background-only accents, left as deliberate literals. The text
            colors do map to real tokens: dark green is a darker shade of the same family as
            theme.colors.success, and the gray text is exactly theme.colors.textSecondary. */}
        <View style={[styles.badge, { backgroundColor: currentShift?.status === 'Active' ? '#DCFCE7' : '#F3F4F6' }]}>
          <Text style={[styles.badgeText, { color: currentShift?.status === 'Active' ? theme.colors.success : theme.colors.textSecondary }]}>
            {currentShift?.status === 'Active' ? 'On Duty' : currentShift ? 'Awaiting Check-In' : 'No shift'}
          </Text>
        </View>
      </View>

      {currentShift && (
        <View style={styles.detailsBox}>
          <View style={styles.detailRow}>
            <Ionicons name="location-outline" size={18} color={theme.colors.textSecondary} />
            <Text style={styles.detailText}>{currentShift.duty_location || currentShift.special_duty_tag || 'Duty Post'}</Text>
          </View>
          <View style={styles.detailRow}>
            <Ionicons name="time-outline" size={18} color={theme.colors.textSecondary} />
            <Text style={styles.detailText}>
              {new Date(currentShift.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              {' - '}
              {new Date(currentShift.end_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </Text>
          </View>
          {currentShift.is_late_check_in && (
            <View style={styles.detailRow}>
              <Ionicons name="alert-circle-outline" size={18} color={theme.colors.warning} />
              <Text style={[styles.detailText, { color: theme.colors.warning }]}>Checked in late</Text>
            </View>
          )}
        </View>
      )}

      {!currentShift && nextShift && (
        <View style={styles.upcomingBox}>
          <Text style={styles.upcomingTitle}>UPCOMING NEXT</Text>
          <View style={styles.upcomingContent}>
            <Ionicons name="calendar-outline" size={16} color={theme.colors.primary} />
            <Text style={styles.upcomingText}>
              {new Date(nextShift.start_time).toLocaleDateString()} @ {new Date(nextShift.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </Text>
          </View>
        </View>
      )}

      {!currentShift && !nextShift && (
        noShiftFallback || <Text style={styles.noShiftText}>No shift scheduled right now. Use Check In above to record your arrival.</Text>
      )}

      {currentShift?.status === 'Active' ? (
        <TouchableOpacity
          style={[styles.confirmButton, { backgroundColor: theme.colors.error }, isEndingShift && { opacity: 0.6 }]}
          onPress={handleEndShift}
          disabled={isEndingShift}
          accessibilityLabel={isEndingShift ? 'Ending shift' : 'End shift'}
          accessibilityRole="button"
        >
          {isEndingShift ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.confirmButtonText}>End Shift</Text>}
        </TouchableOpacity>
      ) : currentShift ? (
        <TouchableOpacity
          style={[styles.confirmButton, { backgroundColor: theme.colors.success }, isStartingShift && { opacity: 0.6 }]}
          onPress={handleStartShift}
          disabled={isStartingShift}
          accessibilityLabel={isStartingShift ? 'Starting shift' : 'Start shift'}
          accessibilityRole="button"
        >
          {isStartingShift ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.confirmButtonText}>Start Shift</Text>}
        </TouchableOpacity>
      ) : null}
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  card: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 20, marginHorizontal: 20, marginBottom: 24, borderWidth: 1, borderColor: theme.colors.border },
  loadingCard: { alignItems: 'center', justifyContent: 'center', minHeight: 80, gap: 8 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  title: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
  badge: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 20 },
  badgeText: { fontWeight: 'bold', fontSize: 10, textTransform: 'uppercase' },
  detailsBox: { gap: 12, marginBottom: 20 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  detailText: { fontSize: 14, color: theme.colors.text, fontWeight: '600' },
  upcomingBox: { backgroundColor: theme.colors.background, padding: 12, borderRadius: 10, marginBottom: 20, borderLeftWidth: 4, borderLeftColor: theme.colors.primary },
  upcomingTitle: { fontSize: 10, fontWeight: '900', color: theme.colors.textSecondary, marginBottom: 4 },
  upcomingContent: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  upcomingText: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  noShiftText: { fontSize: 13, color: theme.colors.textSecondary, marginBottom: 4 },
  confirmButton: { backgroundColor: theme.colors.primary, height: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  confirmButtonText: { color: theme.colors.white, fontWeight: 'bold', fontSize: 16 },
});
