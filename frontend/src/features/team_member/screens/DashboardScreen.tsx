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
import { router } from 'expo-router'
import * as Location from 'expo-location'
import {
  useGetBroadcastsQuery,
  useGetUserInfoQuery,
  useGetShiftsByUserQuery,
  useUpdateUserLocationMutation,
} from '../../../state/features/apiSlice'

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import { DashboardSection } from '../../shared/components/DashboardSection';
import { StatCard } from '../../shared/components/StatCard';
import { ActionGrid } from '../../shared/components/ActionGrid';
import { ActionRow } from '../../shared/components/ActionRow';
import { ShiftCheckInCard } from '../../shared/components/ShiftCheckInCard';

const TeamMemberDashboardScreen = () => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { user } = useSelector((state: RootState) => state.auth)
  const [isCheckingIn, setIsCheckingIn] = useState(false)

  const { data: broadcasts, isLoading: isLoadingBroadcasts } = useGetBroadcastsQuery()
  const { data: userInfo, isLoading: isLoadingUserInfo } = useGetUserInfoQuery()
  // Shares ShiftCheckInCard's cached query (RTK Query dedupes identical
  // endpoint+args calls) — only used here for the "Shifts Done" stat, not
  // duplicated current/next-shift derivation logic.
  const { data: userShifts } = useGetShiftsByUserQuery(parseInt(user?.id || '0'))
  const [updateUserLocation] = useUpdateUserLocationMutation()

  const broadcastCount = broadcasts?.length || 0;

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

  // Performance metrics
  const completedTasks = userShifts?.filter((shift) => new Date(shift.end_time) < new Date()).length || 0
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

      <ShiftCheckInCard
        noShiftFallback={
          <TouchableOpacity
            style={[styles.confirmButton, isCheckingIn && { opacity: 0.6 }]}
            onPress={handleCheckIn}
            disabled={isCheckingIn}
          >
            {isCheckingIn ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.confirmButtonText}>Confirm Attendance</Text>}
          </TouchableOpacity>
        }
      />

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
  confirmButton: { backgroundColor: theme.colors.primary, height: 50, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  confirmButtonText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 16 },
  sosButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.error, padding: 18, borderRadius: 16, gap: 12 },
  sosText: { color: '#FFFFFF', fontWeight: '900', fontSize: 16, letterSpacing: 1 },
});

export default TeamMemberDashboardScreen;
