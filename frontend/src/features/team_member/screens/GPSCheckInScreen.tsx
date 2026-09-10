import React, { useState, useEffect, useCallback , useMemo} from 'react'
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  Image,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { User } from '../../../types'
import { router } from 'expo-router'
import MapView, { Marker, PROVIDER_GOOGLE } from 'react-native-maps'
import * as Location from 'expo-location'
import {
  useGetBroadcastsQuery,
  useUpdateUserLocationMutation,
  useGetUserInfoQuery,
  useGetShiftsByUserQuery,
} from '../../../state/features/apiSlice'
import { useAppTheme, AppTheme } from '../../../theme/useAppTheme';


// --- Reusable Components ---

const Header = ({
  user,
  broadcasts,
}: {
  user: User | null
  broadcasts: any
}) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.header}>
    <TouchableOpacity
      style={styles.backButton}
      onPress={() => router.back()}
    >
      <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
    </TouchableOpacity>
    <View style={{ flex: 1 }}>
      <Text style={styles.headerTitle}>GPS Check-In</Text>
      <Text style={styles.headerSubtitle}>Patrol & Location Tracking</Text>
    </View>
    <View style={styles.headerRight}>
      <TouchableOpacity
        onPress={() => router.push('/(app)/notifications')}
      >
        <Ionicons name="notifications-outline" size={24} color="#FFFFFF" />
        {broadcasts?.data?.length > 0 && (
          <View style={styles.notificationBadge}>
            <Text style={styles.notificationText}>
              {broadcasts.data.length}
            </Text>
          </View>
        )}
      </TouchableOpacity>
      <Image
        source={{ uri: user?.avatar }}
        style={styles.headerAvatar}
      />
    </View>
  </View>
  );
}

const Section = ({
  title,
  children,
  actionText,
  onAction,
}: {
  title: string
  children: React.ReactNode
  actionText?: string
  onAction?: () => void
}) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.section}>
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {actionText && (
        <TouchableOpacity onPress={onAction}>
          <Text style={styles.actionText}>{actionText}</Text>
        </TouchableOpacity>
      )}
    </View>
    {children}
  </View>
  );
}

const CurrentStatusCard = ({
  location,
  isTracking,
  onToggleTracking,
}: {
  location: {
    latitude: number
    longitude: number
    address: string
  } | null
  isTracking: boolean
  onToggleTracking: () => void
}) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.currentStatusCard}>
    <View style={styles.statusRow}>
      <Text style={styles.statusLabel}>Current Status</Text>
      <View
        style={[
          styles.gpsActiveBadge,
          { backgroundColor: isTracking ? '#D1FAE5' : '#FEE2E2' },
        ]}
      >
        <View
          style={[
            styles.gpsDot,
            { backgroundColor: isTracking ? '#10B981' : '#EF4444' },
          ]}
        />
        <Text
          style={[
            styles.gpsActiveText,
            { color: isTracking ? '#065F46' : '#991B1B' },
          ]}
        >
          {isTracking ? 'GPS Active' : 'GPS Inactive'}
        </Text>
      </View>
    </View>
    <View style={styles.locationRow}>
      <Ionicons name="location-outline" size={20} color={theme.colors.card} />
      <View style={{ flex: 1 }}>
        <Text style={styles.locationMain}>Current Position</Text>
        <Text style={styles.locationSub}>
          {location?.address || 'Location unavailable'}
        </Text>
        {location && (
          <Text style={styles.coordinates}>
            {location.latitude.toFixed(4)}° N,{' '}
            {location.longitude.toFixed(4)}° W
          </Text>
        )}
      </View>
    </View>
    <TouchableOpacity
      style={[
        styles.trackingButton,
        { backgroundColor: isTracking ? '#EF4444' : '#10B981' },
      ]}
      onPress={onToggleTracking}
    >
      <Ionicons
        name={isTracking ? 'pause-outline' : 'play-outline'}
        size={20}
        color="#FFFFFF"
      />
      <Text style={styles.trackingButtonText}>
        {isTracking ? 'Stop Tracking' : 'Start Tracking'}
      </Text>
    </TouchableOpacity>
  </View>
  );
}

const CheckInItem = ({ item }: { item: any }) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const statusStyles: Record<string, { text: string; bg: string }> = {
    completed: { text: '#16A34A', bg: '#D1FAE5' },
    upcoming: { text: '#D97706', bg: '#FEF3C7' },
    pending: { text: theme.colors.textSecondary, bg: '#F3F4F6' },
  }
  const currentStatus = statusStyles[item.status] || statusStyles.pending

  return (
    <View style={styles.checkInItem}>
      <Ionicons name={item.icon} size={24} color={item.iconColor} />
      <View style={styles.checkInInfo}>
        <Text style={styles.checkInTitle}>{item.title}</Text>
        <Text style={styles.checkInSubtitle}>{item.subtitle}</Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={styles.checkInTime}>{item.time}</Text>
        <View
          style={[
            styles.statusBadge,
            { backgroundColor: currentStatus.bg },
          ]}
        >
          <Text
            style={[
              styles.statusBadgeText,
              { color: currentStatus.text },
            ]}
          >
            {item.status}
          </Text>
        </View>
      </View>
    </View>
  )
}

const ActionCard = ({
  title,
  subtitle,
  icon,
  onPress,
}: {
  title: string
  subtitle: string
  icon: keyof typeof Ionicons.glyphMap
  onPress?: () => void
}) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <TouchableOpacity style={styles.actionCard} onPress={onPress}>
    <Ionicons name={icon} size={28} color="#3B82F6" />
    <View style={{ marginLeft: 12 }}>
      <Text style={styles.actionTitle}>{title}</Text>
      <Text style={styles.actionSubtitle}>{subtitle}</Text>
    </View>
  </TouchableOpacity>
  );
}

const GPSCheckInScreen = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useSelector((state: RootState) => state.auth)
  const [location, setLocation] = useState<{
    latitude: number
    longitude: number
    address: string
  } | null>(null)
  const [isTracking, setIsTracking] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [lastCheckIn, setLastCheckIn] = useState<Date | null>(null)
  const [checkIns, setCheckIns] = useState<any[]>([])

  const { data: broadcasts } = useGetBroadcastsQuery()
  const { data: userInfo, refetch: refetchUserInfo } = useGetUserInfoQuery()
  const { data: userShifts } = useGetShiftsByUserQuery(
    parseInt(user?.id || '0')
  )
  const [updateUserLocation] = useUpdateUserLocationMutation()

  const broadcastCount = Array.isArray(broadcasts)
    ? broadcasts.length
    : (broadcasts as any)?.data?.length || 0

  // Initialize location from userInfo
  useEffect(() => {
    if (userInfo?.current_location) {
      setLocation({
        latitude: userInfo.current_location.latitude,
        longitude: userInfo.current_location.longitude,
        address:
          userInfo.current_location.address || 'Unknown Location',
      })
    }
  }, [userInfo])

  // Generate check-ins based on user's shifts
  useEffect(() => {
    if (userShifts && userShifts.length > 0) {
      const generatedCheckIns = userShifts.slice(0, 3).map((shift, index) => {
        const startTime = new Date(shift.start_time)
        const endTime = new Date(shift.end_time)
        const now = new Date()

        let status = 'pending'
        if (endTime < now) {
          status = 'completed'
        } else if (startTime <= now && endTime >= now) {
          status = 'upcoming'
        }

        return {
          title: shift.special_duty || `Checkpoint ${index + 1}`,
          subtitle: shift.location || 'Patrol Zone',
          time: startTime.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
          status,
          icon:
            status === 'completed'
              ? 'checkmark-circle'
              : status === 'upcoming'
                ? 'time-outline'
                : 'ellipse-outline',
          iconColor:
            status === 'completed'
              ? '#10B981'
              : status === 'upcoming'
                ? '#F59E0B'
                : theme.colors.textSecondary,
        }
      })
      setCheckIns(generatedCheckIns)
    } else {
      // Default check-ins if no shifts
      setCheckIns([
        {
          title: 'Start of Shift',
          subtitle: 'Check-in required',
          time: '08:00 AM',
          status: 'upcoming',
          icon: 'time-outline' as const,
          iconColor: '#F59E0B',
        },
        {
          title: 'Mid-shift Check',
          subtitle: 'Location verification',
          time: '12:00 PM',
          status: 'pending',
          icon: 'ellipse-outline' as const,
          iconColor: theme.colors.textSecondary,
        },
        {
          title: 'End of Shift',
          subtitle: 'Check-out required',
          time: '04:00 PM',
          status: 'pending',
          icon: 'ellipse-outline' as const,
          iconColor: theme.colors.textSecondary,
        },
      ])
    }
  }, [userShifts])

  const getCurrentLocation = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync()
      if (status !== 'granted') {
        Alert.alert(
          'Permission Denied',
          'Location permission is required for GPS check-in.'
        )
        return null
      }

      const currentLocation = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      })

      const [geocodeResult] = await Location.reverseGeocodeAsync({
        latitude: currentLocation.coords.latitude,
        longitude: currentLocation.coords.longitude,
      })

      const address = geocodeResult
        ? `${geocodeResult.street || ''}, ${geocodeResult.city || ''}`
        : 'Unknown Location'

      return {
        latitude: currentLocation.coords.latitude,
        longitude: currentLocation.coords.longitude,
        address,
      }
    } catch (error) {
      console.error('Error getting location:', error)
      Alert.alert('Error', 'Unable to get current location.')
      return null
    }
  }

  const handleCheckInNow = async () => {
    const currentLocation = await getCurrentLocation()
    if (!currentLocation) return

    try {
      await updateUserLocation({
        latitude: currentLocation.latitude,
        longitude: currentLocation.longitude,
        address: currentLocation.address,
      }).unwrap()

      setLocation(currentLocation)
      setLastCheckIn(new Date())
      Alert.alert('Success', 'Check-in recorded successfully!')
    } catch (error) {
      Alert.alert('Error', 'Failed to record check-in. Please try again.')
    }
  }

  const handleToggleTracking = async () => {
    if (!isTracking) {
      // Start tracking
      const currentLocation = await getCurrentLocation()
      if (currentLocation) {
        setLocation(currentLocation)
        setIsTracking(true)
        Alert.alert(
          'Tracking Started',
          'Your location will be updated periodically.',
          [{ text: 'OK' }]
        )
      }
    } else {
      // Stop tracking
      setIsTracking(false)
      Alert.alert('Tracking Stopped', 'GPS tracking has been disabled.')
    }
  }

  const onRefresh = useCallback(async () => {
    setIsRefreshing(true)
    await refetchUserInfo()
    const currentLocation = await getCurrentLocation()
    if (currentLocation) {
      setLocation(currentLocation)
    }
    setIsRefreshing(false)
  }, [refetchUserInfo])

  const initialRegion = location
    ? {
        latitude: location.latitude,
        longitude: location.longitude,
        latitudeDelta: 0.005,
        longitudeDelta: 0.005,
      }
    : {
        latitude: 9.0596301,
        longitude: 7.4855197,
        latitudeDelta: 0.005,
        longitudeDelta: 0.005,
      }

  return (
    <SafeAreaView style={styles.safeArea}>
      <Header user={user} broadcasts={broadcasts} />
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
          />
        }
      >
        <CurrentStatusCard
          location={location}
          isTracking={isTracking}
          onToggleTracking={handleToggleTracking}
        />

        <TouchableOpacity
          style={styles.checkInNowButton}
          onPress={handleCheckInNow}
        >
          <Ionicons name="navigate-outline" size={24} color="#FFFFFF" />
          <Text style={styles.checkInNowText}>Check-In Now</Text>
        </TouchableOpacity>
        <Text style={styles.checkInSubtext}>
          Tap to confirm your presence at this location
        </Text>

        {lastCheckIn && (
          <View style={styles.lastCheckInCard}>
            <Ionicons name="checkmark-circle" size={20} color="#10B981" />
            <Text style={styles.lastCheckInText}>
              Last check-in: {lastCheckIn.toLocaleTimeString()}
            </Text>
          </View>
        )}

        <Section title="Current Location Map">
          <View style={styles.mapContainer}>
            <MapView
              provider={PROVIDER_GOOGLE}
              style={styles.map}
              initialRegion={initialRegion}
              mapType="hybrid"
            >
              {location && (
                <Marker
                  coordinate={{
                    latitude: location.latitude,
                    longitude: location.longitude,
                  }}
                  title="Your Location"
                  description={location.address}
                >
                  <View style={styles.userMarker}>
                    <Ionicons name="person" size={16} color="#FFFFFF" />
                  </View>
                </Marker>
              )}
            </MapView>
          </View>
        </Section>

        <Section title="Today's Check-Ins">
          <View style={styles.card}>
            {checkIns.map((item, index) => (
              <CheckInItem key={index} item={item} />
            ))}
          </View>
        </Section>

        {userShifts && userShifts.length > 0 && (
          <Section title="Current Shift">
            <View style={styles.shiftCard}>
              <View style={styles.shiftHeader}>
                <Text style={styles.shiftTitle}>Active Assignment</Text>
                <View style={styles.activeBadge}>
                  <Text style={styles.activeBadgeText}>Active</Text>
                </View>
              </View>
              <Text style={styles.shiftDetails}>
                {userShifts[0].special_duty || 'Standard Patrol'}
              </Text>
              <Text style={styles.shiftTime}>
                {new Date(userShifts[0].start_time).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}{' '}
                -{' '}
                {new Date(userShifts[0].end_time).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Text>
              {userShifts[0].location && (
                <View style={styles.shiftLocation}>
                  <Ionicons name="location" size={16} color={theme.colors.textSecondary} />
                  <Text style={styles.shiftLocationText}>
                    {userShifts[0].location}
                  </Text>
                </View>
              )}
            </View>
          </Section>
        )}

        <View style={styles.actionsGrid}>
          <ActionCard
            title="View History"
            subtitle="Past check-ins"
            icon="time-outline"
          />
          <ActionCard
            title="Report Issue"
            subtitle="Location problems"
            icon="warning-outline"
            onPress={() => router.push('/(app)/reports')}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.background },
  container: { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F9FAFB', paddingBottom: 16 },
  header: {
    backgroundColor: theme.colors.background,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  backButton: { marginRight: 12, padding: 4 },
  headerTitle: { flex: 1, fontSize: 20, fontWeight: 'bold', color: '#FFFFFF' },
  headerSubtitle: { fontSize: 13, color: theme.colors.textSecondary },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  notificationBadge: {
    position: 'absolute',
    right: -5,
    top: -5,
    backgroundColor: '#EF4444',
    borderRadius: 10,
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: theme.colors.background,
  },
  notificationText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: 'bold',
  },
  headerAvatar: { width: 40, height: 40, borderRadius: 20 },
  currentStatusCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 16,
    margin: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  statusLabel: { fontSize: 16, fontWeight: '600', color: theme.colors.textSecondary },
  gpsActiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  gpsDot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  gpsActiveText: { fontWeight: '600', fontSize: 12 },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 12,
  },
  locationMain: { fontSize: 16, fontWeight: 'bold', color: theme.colors.text },
  locationSub: { color: theme.colors.textSecondary },
  coordinates: { color: theme.colors.textSecondary, fontSize: 12, marginTop: 2 },
  trackingButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 8,
    gap: 8,
    marginTop: 8,
  },
  trackingButtonText: { color: '#FFFFFF', fontWeight: 'bold' },
  checkInNowButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#3B82F6',
    marginHorizontal: 16,
    paddingVertical: 16,
    borderRadius: 12,
    gap: 8,
  },
  checkInNowText: { color: '#FFFFFF', fontSize: 18, fontWeight: 'bold' },
  checkInSubtext: {
    textAlign: 'center',
    color: theme.colors.textSecondary,
    marginTop: 8,
  },
  lastCheckInCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#D1FAE5',
    marginHorizontal: 16,
    marginTop: 12,
    padding: 12,
    borderRadius: 8,
    gap: 8,
  },
  lastCheckInText: { color: '#065F46', fontWeight: '600' },
  section: { marginHorizontal: 16, marginTop: 24 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: theme.colors.text },
  actionText: { color: '#3B82F6', fontWeight: '600' },
  mapContainer: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
    height: 200,
  },
  map: { ...StyleSheet.absoluteFillObject },
  userMarker: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#3B82F6',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  card: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  checkInItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  checkInInfo: { flex: 1, marginLeft: 12 },
  checkInTitle: { fontSize: 16, fontWeight: 'bold' },
  checkInSubtitle: { color: theme.colors.textSecondary },
  checkInTime: { fontWeight: 'bold', marginBottom: 4 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  statusBadgeText: { fontSize: 12, fontWeight: 'bold' },
  shiftCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  shiftHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  shiftTitle: { fontSize: 16, fontWeight: 'bold', color: theme.colors.text },
  activeBadge: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  activeBadgeText: { color: '#065F46', fontWeight: '600', fontSize: 12 },
  shiftDetails: { fontSize: 15, color: theme.colors.text, marginBottom: 4 },
  shiftTime: { color: theme.colors.textSecondary, marginBottom: 8 },
  shiftLocation: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  shiftLocationText: { color: theme.colors.textSecondary },
  actionsGrid: {
    flexDirection: 'row',
    gap: 16,
    marginHorizontal: 16,
    marginTop: 16,
  },
  actionCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  actionTitle: { fontSize: 16, fontWeight: 'bold' },
  actionSubtitle: { color: theme.colors.textSecondary },
})

export default GPSCheckInScreen
