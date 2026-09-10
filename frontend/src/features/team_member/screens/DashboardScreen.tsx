import React, { useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { useAppTheme } from '../../../theme/useAppTheme'
import { Shift } from '../../../types'
import { router } from 'expo-router'
import * as Location from 'expo-location'
import {
  useGetBroadcastsQuery,
  useGetUserInfoQuery,
  useGetShiftsByUserQuery,
  useUpdateUserLocationMutation,
  useStartShiftMutation,
  useEndShiftMutation,
} from '../../../state/features/apiSlice'

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { ActionRow } from '../../shared/components/ActionRow';

const TeamMemberDashboardScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth)
  const [isCheckingIn, setIsCheckingIn] = useState(false)

  const { data: broadcasts, isLoading: isLoadingBroadcasts } = useGetBroadcastsQuery()
  const { data: userInfo, isLoading: isLoadingUserInfo } = useGetUserInfoQuery()
  const { data: userShifts, isLoading: isLoadingShifts } = useGetShiftsByUserQuery(parseInt(user?.id || '0'))
  const [updateUserLocation] = useUpdateUserLocationMutation()
  const [startShift, { isLoading: isStartingShift }] = useStartShiftMutation()
  const [endShift, { isLoading: isEndingShift }] = useEndShiftMutation()

  const broadcastCount = broadcasts?.length || 0;

  // A shift the guard has already checked into takes priority; otherwise fall
  // back to whichever shift's scheduled window we're currently in (not yet started).
  const activeShift = userShifts?.find((shift: Shift) => shift.status === 'Active')
  const scheduledNowShift = userShifts?.find((shift: Shift) => {
    if (shift.status === 'Completed' || shift.status === 'Cancelled') return false
    const now = new Date()
    const startTime = new Date(shift.start_time)
    const endTime = new Date(shift.end_time)
    return startTime <= now && endTime >= now
  })
  const currentShift = activeShift || scheduledNowShift

  // Get next upcoming shift
  const nextShift = userShifts?.filter((shift: Shift) => {
    const now = new Date()
    const startTime = new Date(shift.start_time)
    return startTime > now
  }).sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime())[0]

  const handleCheckIn = async () => {
    setIsCheckingIn(true)
    try {
      const { status } = await Location.requestForegroundPermissionsAsync()
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Location permission is required.')
        setIsCheckingIn(false)
        return
      }

      const currentLocation = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
      const [geocodeResult] = await Location.reverseGeocodeAsync({
        latitude: currentLocation.coords.latitude,
        longitude: currentLocation.coords.longitude,
      })

      const address = geocodeResult ? `${geocodeResult.street || ''}, ${geocodeResult.city || ''}` : 'Unknown Location'
      await updateUserLocation({
        latitude: currentLocation.coords.latitude,
        longitude: currentLocation.coords.longitude,
        address,
      }).unwrap()

      Alert.alert('Success', 'Check-in recorded successfully!')
    } catch (error) {
      Alert.alert('Error', 'Failed to record check-in.')
    } finally {
      setIsCheckingIn(false)
    }
  }

  const handleStartShift = async () => {
    if (!currentShift) return
    try {
      await startShift(currentShift.id).unwrap()
      Alert.alert('Shift Started', "You're now marked On Duty.")
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Failed to start shift.')
    }
  }

  const handleEndShift = async () => {
    if (!currentShift) return
    Alert.alert('End Shift', 'Are you sure you want to end your shift?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'End Shift',
        style: 'destructive',
        onPress: async () => {
          try {
            await endShift(currentShift.id).unwrap()
            Alert.alert('Shift Ended', 'You are now marked Off Duty.')
          } catch (error: any) {
            Alert.alert('Error', error?.data?.message || 'Failed to end shift.')
          }
        },
      },
    ])
  }

  // Performance metrics
  const completedTasks = userShifts?.filter((shift: Shift) => new Date(shift.end_time) < new Date()).length || 0
  const totalShifts = userShifts?.length || 0

  return (
    <ScreenContainer edges={['top']}>
      <AppHeader 
        title="Team Member" 
        subtitle={user?.unit?.name || 'Operational Interface'} 
        icon="shield"
        notificationCount={broadcastCount}
        userAvatar={user?.avatar}
      />

      <View style={styles.statsContainer}>
        <StatCard count={`${completedTasks}/${totalShifts}`} label="Shifts Done" color="#3B82F6" />
        <StatCard count="100%" label="Uptime" color="#10B981" />
        <StatCard count="A" label="Rating" color="#F59E0B" />
      </View>

      <View style={styles.assignmentCard}>
        <View style={styles.assignmentHeader}>
          <Text style={styles.assignmentTitle}>{currentShift ? "Current Deployment" : 'Off Duty'}</Text>
          <View style={[styles.activeBadge, { backgroundColor: currentShift?.status === 'Active' ? '#DCFCE7' : '#F3F4F6' }]}>
            <Text style={[styles.activeBadgeText, { color: currentShift?.status === 'Active' ? '#166534' : '#6B7280' }]}>
              {currentShift?.status === 'Active' ? 'On Duty' : currentShift ? 'Awaiting Check-In' : 'Standby'}
            </Text>
          </View>
        </View>

        {currentShift && (
          <View style={styles.detailsBox}>
            <View style={styles.detailRow}>
              <Ionicons name="location-outline" size={18} color={theme.colors.textSecondary} />
              <Text style={styles.detailText}>{currentShift.duty_location || currentShift.special_duty_tag || 'Patrol Zone'}</Text>
            </View>
            <View style={styles.detailRow}>
              <Ionicons name="time-outline" size={18} color={theme.colors.textSecondary} />
              <Text style={styles.detailText}>
                {new Date(currentShift.start_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} -
                {new Date(currentShift.end_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </Text>
            </View>
            {currentShift.is_late_check_in && (
              <View style={styles.detailRow}>
                <Ionicons name="alert-circle-outline" size={18} color="#D97706" />
                <Text style={[styles.detailText, { color: '#D97706' }]}>Checked in late</Text>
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

        {currentShift?.status === 'Active' ? (
          <TouchableOpacity
            style={[styles.confirmButton, { backgroundColor: '#DC2626' }, isEndingShift && { opacity: 0.6 }]}
            onPress={handleEndShift}
            disabled={isEndingShift}
          >
            {isEndingShift ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.confirmButtonText}>End Shift</Text>}
          </TouchableOpacity>
        ) : currentShift ? (
          <TouchableOpacity
            style={[styles.confirmButton, { backgroundColor: '#16A34A' }, isStartingShift && { opacity: 0.6 }]}
            onPress={handleStartShift}
            disabled={isStartingShift}
          >
            {isStartingShift ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.confirmButtonText}>Start Shift</Text>}
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.confirmButton, isCheckingIn && { opacity: 0.6 }]}
            onPress={handleCheckIn}
            disabled={isCheckingIn}
          >
            {isCheckingIn ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.confirmButtonText}>Confirm Attendance</Text>}
          </TouchableOpacity>
        )}
      </View>

      <DashboardSection title="Quick Actions">
        <ActionGrid items={[
          { icon: "calendar", iconColor: "#10B981", title: "Schedule", subtitle: "My Shifts", href: "/(app)/schedule" },
          { icon: "location", iconColor: "#3B82F6", title: "Check-In", subtitle: "GPS Sync", href: "/(app)/gps_checkin" },
          { icon: "document-text", iconColor: "#F97316", title: "Report", subtitle: "Incident", href: "/(app)/reports" },
          { icon: "map", iconColor: "#8B5CF6", title: "Live Map", subtitle: "Unit Area", href: "/(app)/map" },
        ]} />
      </DashboardSection>

      <DashboardSection title="Recent Broadcasts">
        {broadcasts?.slice(0, 3).map((b: any, i: number) => (
          <ActionRow 
            key={i}
            icon="notifications" 
            iconColor={i === 0 ? "#3B82F6" : "#F59E0B"} 
            title={b.title || "Unit Update"} 
            subtitle={new Date(b.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            href="/(app)/notifications"
          />
        ))}
      </DashboardSection>

      <View style={{ padding: 20 }}>
        <TouchableOpacity style={styles.sosButton} onPress={() => router.push('/(app)/emergencyPush')}>
          <Ionicons name="alert-circle" size={24} color="#FFFFFF" />
          <Text style={styles.sosText}>EMERGENCY SOS</Text>
        </TouchableOpacity>
      </View>

    </ScreenContainer>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  statsContainer: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginTop: -24, marginBottom: 16 },
  assignmentCard: { backgroundColor: theme.colors.card, borderRadius: 16, padding: 20, marginHorizontal: 20, marginBottom: 24, borderWidth: 1, borderColor: theme.colors.border },
  assignmentHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  assignmentTitle: { fontSize: 18, fontWeight: '800', color: theme.colors.text },
  activeBadge: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 20 },
  activeBadgeText: { fontWeight: 'bold', fontSize: 10, textTransform: 'uppercase' },
  detailsBox: { gap: 12, marginBottom: 20 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  detailText: { fontSize: 14, color: theme.colors.text, fontWeight: '600' },
  upcomingBox: { backgroundColor: theme.colors.background, padding: 12, borderRadius: 10, marginBottom: 20, borderLeftWidth: 4, borderLeftColor: theme.colors.primary },
  upcomingTitle: { fontSize: 10, fontWeight: '900', color: theme.colors.textSecondary, marginBottom: 4 },
  upcomingContent: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  upcomingText: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  confirmButton: { backgroundColor: theme.colors.primary, height: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  confirmButtonText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 16 },
  sosButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.error, padding: 18, borderRadius: 16, gap: 12 },
  sosText: { color: '#FFFFFF', fontWeight: '900', fontSize: 16, letterSpacing: 1 },
});

export default TeamMemberDashboardScreen;
