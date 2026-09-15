import React, { useState, useMemo, useEffect } from 'react'
import * as Location from 'expo-location'
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Switch,
  Platform,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import MapView, { Circle, Polygon, Marker } from 'react-native-maps'

import {
  useGetGeofenceZonesQuery,
  useCreateGeofenceZoneMutation,
  useUpdateGeofenceZoneMutation,
  useDeleteGeofenceZoneMutation,
} from '../../../state/features/apiSlice'
import type { GeofenceZone, CreateGeofencePayload, UpdateGeofencePayload, GeoPoint, GeofenceType } from '../../../types'
import { useAppTheme } from '../../../theme/useAppTheme'

type AppTheme = ReturnType<typeof useAppTheme>


// ─── Palette extras ────────────────────────────────────────────────────────────
const ZONE_COLORS = [
  { hex: '#4A5CFF', label: 'Blue' },
  { hex: '#22C55E', label: 'Green' },
  { hex: '#F59E0B', label: 'Amber' },
  { hex: '#EF4444', label: 'Red' },
  { hex: '#A855F7', label: 'Purple' },
  { hex: '#06B6D4', label: 'Cyan' },
]

// ─── Stat Card Component ────────────────────────────────────────────────────────
const StatCard = ({
  icon,
  label,
  value,
  color,
  theme,
}: {
  icon: keyof typeof Ionicons.glyphMap
  label: string
  value: string | number
  color: string
  theme: AppTheme
}) => (
  <View style={[{ flex: 1, backgroundColor: theme.colors.card, borderRadius: 12, padding: 14, borderLeftWidth: 3, marginHorizontal: 4, alignItems: 'flex-start', borderLeftColor: color }]}>
    <View style={{ width: 34, height: 34, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginBottom: 8, backgroundColor: `${color}20` }}>
      <Ionicons name={icon} size={18} color={color} />
    </View>
    <Text style={{ fontSize: 22, fontWeight: '700', color: theme.colors.text, letterSpacing: -0.5 }}>{value}</Text>
    <Text style={{ fontSize: 11, color: theme.colors.textSecondary, marginTop: 2, fontWeight: '500', textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</Text>
  </View>
)

// ─── Badge Component ────────────────────────────────────────────────────────────
const Badge = ({
  label,
  color,
  bg,
}: {
  label: string
  color: string
  bg: string
}) => (
  <View style={{ backgroundColor: bg, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 }}>
    <Text style={{ fontSize: 11, fontWeight: '700', color, letterSpacing: 0.4 }}>{label}</Text>
  </View>
)

// ─── Section Header ─────────────────────────────────────────────────────────────
const SectionHeader = ({ title, icon, theme }: { title: string; icon: keyof typeof Ionicons.glyphMap; theme: AppTheme }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 16, marginTop: 4 }}>
    <View style={{ width: 28, height: 28, borderRadius: 7, backgroundColor: `${theme.colors.primary}15`, alignItems: 'center', justifyContent: 'center', marginRight: 8 }}>
      <Ionicons name={icon} size={15} color={theme.colors.primary} />
    </View>
    <Text style={{ fontSize: 13, fontWeight: '700', color: theme.colors.text, textTransform: 'uppercase', letterSpacing: 0.8 }}>{title}</Text>
  </View>
)

// ─── Toggle Setting Row ─────────────────────────────────────────────────────────
const SettingRow = ({
  icon,
  label,
  description,
  value,
  onValueChange,
  theme,
}: {
  icon: keyof typeof Ionicons.glyphMap
  label: string
  description: string
  value: boolean
  onValueChange: (v: boolean) => void
  theme: AppTheme
}) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: theme.colors.border }}>
    <View style={{ width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: value ? `${theme.colors.primary}20` : `${theme.colors.textSecondary}15` }}>
      <Ionicons name={icon} size={16} color={value ? theme.colors.primary : theme.colors.textSecondary} />
    </View>
    <View style={{ flex: 1, marginLeft: 12 }}>
      <Text style={{ fontSize: 14, fontWeight: '600', color: theme.colors.text }}>{label}</Text>
      <Text style={{ fontSize: 12, color: theme.colors.textSecondary, marginTop: 1 }}>{description}</Text>
    </View>
    <Switch
      value={value}
      onValueChange={onValueChange}
      trackColor={{ false: theme.colors.border, true: `${theme.colors.primary}60` }}
      thumbColor={value ? theme.colors.primary : theme.colors.textSecondary}
    />
  </View>
)

// ─── Main Screen ────────────────────────────────────────────────────────────────


export default function GeofencingScreen() {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { data: geofences, isLoading, error, refetch } = useGetGeofenceZonesQuery()
  const [createGeofence, { isLoading: isCreating }] = useCreateGeofenceZoneMutation()
  const [updateGeofence, { isLoading: isUpdating }] = useUpdateGeofenceZoneMutation()
  const [deleteGeofence] = useDeleteGeofenceZoneMutation()

  const [modalVisible, setModalVisible] = useState(false)
  const [editMode, setEditMode] = useState(false)
  const [selectedGeofence, setSelectedGeofence] = useState<GeofenceZone | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [polygonPoints, setPolygonPoints] = useState<GeoPoint[]>([])
  const [circleCenter, setCircleCenter] = useState<GeoPoint | null>(null)

  // Form state
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [type, setType] = useState<GeofenceType>('circle')
  const [radius, setRadius] = useState('100')
  const [color, setColor] = useState('#FF5733')
  const [alertOnEntry, setAlertOnEntry] = useState(true)
  const [alertOnExit, setAlertOnExit] = useState(false)
  const [isRestricted, setIsRestricted] = useState(false)
  const [notificationMsg, setNotificationMsg] = useState('')
  const [activeNameInput, setActiveNameInput] = useState(false)
  const [activeDescInput, setActiveDescInput] = useState(false)
  const [activeRadiusInput, setActiveRadiusInput] = useState(false)
  const [activeMsgInput, setActiveMsgInput] = useState(false)

  // Manual coordinate input state
  const [manualLat, setManualLat] = useState('')
  const [manualLng, setManualLng] = useState('')
  const [pointLat, setPointLat] = useState('')
  const [pointLng, setPointLng] = useState('')
  const [isCapturingLocation, setIsCapturingLocation] = useState(false)

  // Keep manual lat/lng inputs in sync when circle center is set via map tap
  useEffect(() => {
    if (circleCenter) {
      setManualLat(circleCenter.latitude.toFixed(6))
      setManualLng(circleCenter.longitude.toFixed(6))
    }
  }, [circleCenter])

  const [mapRegion] = useState({
    latitude: 5.6037,
    longitude: -0.1870,
    latitudeDelta: 0.01,
    longitudeDelta: 0.01,
  })

  // Derived stats
  const stats = useMemo(() => {
    const all = geofences || []
    return {
      total: all.length,
      active: all.filter((z) => z.status === 'active').length,
      restricted: all.filter((z) => z.is_restricted).length,
      circles: all.filter((z) => z.type === 'circle').length,
    }
  }, [geofences])

  // Filtered list
  const filteredGeofences = useMemo(() => {
    if (!searchQuery.trim()) return geofences || []
    const q = searchQuery.toLowerCase()
    return (geofences || []).filter(
      (z) => z.name.toLowerCase().includes(q) || z.description.toLowerCase().includes(q)
    )
  }, [geofences, searchQuery])

  const resetForm = () => {
    setName('')
    setDescription('')
    setType('circle')
    setRadius('100')
    setColor('#FF5733')
    setAlertOnEntry(true)
    setAlertOnExit(false)
    setIsRestricted(false)
    setNotificationMsg('')
    setPolygonPoints([])
    setCircleCenter(null)
    setManualLat('')
    setManualLng('')
    setPointLat('')
    setPointLng('')
    setEditMode(false)
    setSelectedGeofence(null)
  }

  const captureCurrentLocation = async () => {
    setIsCapturingLocation(true)
    try {
      const { status } = await Location.requestForegroundPermissionsAsync()
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Location permission is required to use this feature.')
        return
      }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
      const { latitude, longitude } = loc.coords
      if (type === 'circle') {
        setCircleCenter({ latitude, longitude })
        // useEffect will sync manualLat/Lng
      } else {
        setPolygonPoints(prev => [...prev, { latitude, longitude }])
      }
    } catch (err) {
      Alert.alert('Error', 'Could not get device location. Make sure GPS is enabled.')
    } finally {
      setIsCapturingLocation(false)
    }
  }

  const handleApplyManualCenter = () => {
    const lat = parseFloat(manualLat)
    const lng = parseFloat(manualLng)
    if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      Alert.alert('Invalid Coordinates', 'Enter a valid latitude (-90 to 90) and longitude (-180 to 180).')
      return
    }
    setCircleCenter({ latitude: lat, longitude: lng })
  }

  const handleAddManualPoint = () => {
    const lat = parseFloat(pointLat)
    const lng = parseFloat(pointLng)
    if (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      Alert.alert('Invalid Coordinates', 'Enter a valid latitude (-90 to 90) and longitude (-180 to 180).')
      return
    }
    setPolygonPoints(prev => [...prev, { latitude: lat, longitude: lng }])
    setPointLat('')
    setPointLng('')
  }

  const handleMapPress = (event: any) => {
    if (!modalVisible) return
    const { latitude, longitude } = event.nativeEvent.coordinate
    if (type === 'circle') {
      setCircleCenter({ latitude, longitude })
    } else if (type === 'polygon') {
      setPolygonPoints([...polygonPoints, { latitude, longitude }])
    }
  }

  const handleCreateOrUpdate = async () => {
    if (!name.trim() || !description.trim()) {
      Alert.alert('Missing Fields', 'Please fill in the zone name and description.')
      return
    }
    if (type === 'circle' && !circleCenter) {
      Alert.alert('Location Required', 'Tap the map to set the center of the circle zone.')
      return
    }
    if (type === 'polygon' && polygonPoints.length < 3) {
      Alert.alert('More Points Needed', 'Add at least 3 points on the map to define the polygon.')
      return
    }

    try {
      if (editMode && selectedGeofence) {
        const payload: UpdateGeofencePayload = {
          name: name.trim(),
          description: description.trim(),
          type,
          color,
          alert_on_entry: alertOnEntry,
          alert_on_exit: alertOnExit,
          is_restricted: isRestricted,
          notification_msg: notificationMsg.trim(),
        }
        if (type === 'circle' && circleCenter) {
          payload.center_latitude = circleCenter.latitude
          payload.center_longitude = circleCenter.longitude
          payload.radius = parseFloat(radius)
        } else if (type === 'polygon') {
          payload.polygon = polygonPoints
        }
        await updateGeofence({ id: selectedGeofence.id, payload }).unwrap()
        Alert.alert('Updated', `"${name}" zone has been updated.`)
      } else {
        const payload: CreateGeofencePayload = {
          name: name.trim(),
          description: description.trim(),
          type,
          color,
          alert_on_entry: alertOnEntry,
          alert_on_exit: alertOnExit,
          is_restricted: isRestricted,
          notification_msg: notificationMsg.trim(),
        }
        if (type === 'circle' && circleCenter) {
          payload.center_latitude = circleCenter.latitude
          payload.center_longitude = circleCenter.longitude
          payload.radius = parseFloat(radius)
        } else if (type === 'polygon') {
          payload.polygon = polygonPoints
        }
        await createGeofence(payload).unwrap()
        Alert.alert('Zone Created', `"${name}" has been added to your geofence zones.`)
      }
      setModalVisible(false)
      resetForm()
      refetch()
    } catch (err: any) {
      Alert.alert('Error', err?.data?.message || 'Failed to save geofence zone.')
    }
  }

  const handleEdit = (geofence: GeofenceZone) => {
    setSelectedGeofence(geofence)
    setEditMode(true)
    setName(geofence.name)
    setDescription(geofence.description)
    setType(geofence.type)
    setColor(geofence.color)
    setAlertOnEntry(geofence.alert_on_entry)
    setAlertOnExit(geofence.alert_on_exit)
    setIsRestricted(geofence.is_restricted)
    setNotificationMsg(geofence.notification_msg || '')
    if (geofence.type === 'circle' && geofence.center_latitude && geofence.center_longitude) {
      setCircleCenter({ latitude: geofence.center_latitude, longitude: geofence.center_longitude })
      setRadius(geofence.radius?.toString() || '100')
    } else if (geofence.type === 'polygon' && geofence.polygon) {
      setPolygonPoints(geofence.polygon)
    }
    setModalVisible(true)
  }

  const handleDelete = (geofence: GeofenceZone) => {
    Alert.alert(
      'Delete Zone',
      `Remove "${geofence.name}" permanently? This action cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteGeofence(geofence.id).unwrap()
              refetch()
            } catch (err: any) {
              Alert.alert('Error', err?.data?.message || 'Failed to delete zone.')
            }
          },
        },
      ]
    )
  }

  const renderGeofenceCard = (geofence: GeofenceZone) => {
    const isActive = geofence.status === 'active'
    return (
      <View key={geofence.id} style={styles.card}>
        {/* Color accent bar */}
        <View style={[styles.cardAccent, { backgroundColor: geofence.color }]} />

        <View style={styles.cardInner}>
          {/* Card Header */}
          <View style={styles.cardHeader}>
            <View style={[styles.cardIconWrap, { backgroundColor: `${geofence.color}20` }]}>
              <Ionicons
                name={geofence.type === 'circle' ? 'radio-button-on' : 'shapes'}
                size={18}
                color={geofence.color}
              />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.cardTitle} numberOfLines={1}>{geofence.name}</Text>
              <Text style={styles.cardDescription} numberOfLines={2}>{geofence.description}</Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 6 }}>
              <Badge
                label={isActive ? 'ACTIVE' : 'INACTIVE'}
                color={isActive ? theme.colors.success : theme.colors.textSecondary}
                bg={isActive ? `${theme.colors.success}20` : `${theme.colors.textSecondary}15`}
              />
              {geofence.is_restricted && (
                <Badge label="RESTRICTED" color={theme.colors.error} bg={`${theme.colors.error}20`} />
              )}
            </View>
          </View>

        {geofence.type === 'circle' && geofence.radius && (
          <View style={styles.metaRow}>
            <Ionicons name="resize" size={16} color={theme.colors.textSecondary} />
            <Text style={styles.metaText}>Radius: {geofence.radius}m</Text>
          </View>
        )}

        <View style={styles.metaRow}>
          <Ionicons
            name={geofence.status === 'active' ? 'checkmark-circle' : 'close-circle'}
            size={16}
            color={geofence.status === 'active' ? theme.colors.success : theme.colors.textSecondary}
          />
          <Text style={styles.metaText}>Status: {geofence.status}</Text>
        </View>

          {/* Actions */}
          <View style={styles.cardActions}>
            <TouchableOpacity style={styles.actionBtnEdit} onPress={() => handleEdit(geofence)}>
              <Ionicons name="create-outline" size={15} color={theme.colors.primary} />
              <Text style={styles.actionBtnEditText}>Edit Zone</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.actionBtnDelete} onPress={() => handleDelete(geofence)}>
              <Ionicons name="trash-outline" size={15} color={theme.colors.error} />
              <Text style={styles.actionBtnDeleteText}>Delete</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    )
  }

  // ── Loading ──
  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centeredContainer}>
          <View style={styles.loadingSpinner}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
          </View>
          <Text style={styles.loadingTitle}>Loading Zones</Text>
          <Text style={styles.loadingSubtitle}>Fetching geofence configuration…</Text>
        </View>
      </SafeAreaView>
    )
  }

  // ── Error ──
  if (error) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centeredContainer}>
          <View style={[styles.loadingSpinner, { backgroundColor: `${theme.colors.error}15` }]}>
            <Ionicons name="cloud-offline-outline" size={32} color={theme.colors.error} />
          </View>
          <Text style={styles.loadingTitle}>Connection Error</Text>
          <Text style={styles.loadingSubtitle}>Could not load geofence zones.</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => refetch()}>
            <Ionicons name="refresh" size={16} color={theme.colors.text} />
            <Text style={styles.retryButtonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    )
  }

  // ── Main View ──
  return (
    <SafeAreaView style={styles.container}>
      {/* ── Page Header ── */}
      <View style={styles.pageHeader}>
        <View style={styles.pageHeaderLeft}>
          <Text style={styles.pageTitle}>Geofence Zones</Text>
          <Text style={styles.pageSubtitle}>Define and manage geographic boundaries</Text>
        </View>
        <TouchableOpacity
          style={styles.createButton}
          onPress={() => { resetForm(); setModalVisible(true) }}
          activeOpacity={0.85}
        >
          <Ionicons name="add" size={20} color="#fff" />
          <Text style={styles.createButtonText}>New Zone</Text>
        </TouchableOpacity>
      </View>

      {/* ── Stats Row ── */}
      <View style={styles.statsRow}>
        <StatCard icon="layers-outline" label="Total" value={stats.total} color={theme.colors.primary} theme={theme} />
        <StatCard icon="checkmark-circle-outline" label="Active" value={stats.active} color={theme.colors.success} theme={theme} />
        <StatCard icon="warning-outline" label="Restricted" value={stats.restricted} color={theme.colors.error} theme={theme} />
        <StatCard icon="radio-button-on-outline" label="Circles" value={stats.circles} color={theme.colors.warning} theme={theme} />
      </View>

      {/* ── Search Bar ── */}
      <View style={styles.searchBar}>
        <Ionicons name="search" size={16} color={theme.colors.textSecondary} style={{ marginRight: 8 }} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search zones…"
          placeholderTextColor={theme.colors.textSecondary}
          value={searchQuery}
          onChangeText={setSearchQuery}
          returnKeyType="search"
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery('')}>
            <Ionicons name="close-circle" size={16} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        )}
      </View>

      {/* ── Zone List ── */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {filteredGeofences.length > 0 ? (
          filteredGeofences.map(renderGeofenceCard)
        ) : (
          <View style={styles.emptyState}>
            <View style={styles.emptyIconWrap}>
              <Ionicons name="map-outline" size={36} color={theme.colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>
              {searchQuery ? 'No matching zones' : 'No zones defined'}
            </Text>
            <Text style={styles.emptySubtitle}>
              {searchQuery
                ? `No zones match "${searchQuery}"`
                : 'Tap "New Zone" to create your first geofence boundary.'}
            </Text>
            {!searchQuery && (
              <TouchableOpacity
                style={styles.emptyAction}
                onPress={() => { resetForm(); setModalVisible(true) }}
              >
                <Ionicons name="add-circle" size={16} color={theme.colors.primary} />
                <Text style={styles.emptyActionText}>Create First Zone</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </ScrollView>

      {/* ══ Create / Edit Modal ══════════════════════════════════════════════════ */}
      <Modal visible={modalVisible} animationType="slide" onRequestClose={() => setModalVisible(false)}>
        <SafeAreaView style={styles.modalContainer}>

          {/* Modal Header */}
          <View style={styles.modalHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.modalTitle}>{editMode ? 'Edit Zone' : 'New Geofence Zone'}</Text>
              <Text style={styles.modalSubtitle}>
                {editMode ? 'Modify zone boundaries and settings' : 'Configure boundaries and alert rules'}
              </Text>
            </View>
            <TouchableOpacity style={styles.modalCloseBtn} onPress={() => setModalVisible(false)}>
              <Ionicons name="close" size={20} color={theme.colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.modalScroll}
            contentContainerStyle={styles.modalScrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {/* ── Basic Information ── */}
            <View style={styles.formSection}>
              <SectionHeader title="Basic Information" icon="information-circle-outline" theme={theme} />

              <Text style={styles.inputLabel}>Zone Name <Text style={styles.required}>*</Text></Text>
              <TextInput
                style={[styles.inputField, activeNameInput && styles.inputFieldFocused]}
                value={name}
                onChangeText={setName}
                placeholder="e.g. North Perimeter"
                placeholderTextColor={theme.colors.textSecondary}
                onFocus={() => setActiveNameInput(true)}
                onBlur={() => setActiveNameInput(false)}
              />

              <Text style={styles.inputLabel}>Description <Text style={styles.required}>*</Text></Text>
              <TextInput
                style={[styles.inputField, styles.textArea, activeDescInput && styles.inputFieldFocused]}
                value={description}
                onChangeText={setDescription}
                placeholder="Describe the purpose or location of this zone"
                placeholderTextColor={theme.colors.textSecondary}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
                onFocus={() => setActiveDescInput(true)}
                onBlur={() => setActiveDescInput(false)}
              />

              <Text style={styles.inputLabel}>Zone Color</Text>
              <View style={styles.colorGrid}>
                {ZONE_COLORS.map((clr) => (
                  <TouchableOpacity
                    key={clr.hex}
                    style={[styles.colorSwatch, { backgroundColor: clr.hex }, color === clr.hex && styles.colorSwatchSelected]}
                    onPress={() => setColor(clr.hex)}
                    activeOpacity={0.8}
                  >
                    {color === clr.hex && <Ionicons name="checkmark" size={16} color="#fff" />}
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* ── Boundary Type ── */}
            <View style={styles.formSection}>
              <SectionHeader title="Boundary Type" icon="map-outline" theme={theme} />
              <View style={styles.typeRow}>
                <TouchableOpacity
                  style={[styles.typeCard, type === 'circle' && styles.typeCardActive]}
                  onPress={() => setType('circle')}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name="radio-button-on"
                    size={26}
                    color={type === 'circle' ? theme.colors.primary : theme.colors.textSecondary}
                  />
                  <Text style={[styles.typeCardText, type === 'circle' && styles.typeCardTextActive]}>Circle</Text>
                  <Text style={styles.typeCardDesc}>Radius-based area</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.typeCard, type === 'polygon' && styles.typeCardActive]}
                  onPress={() => setType('polygon')}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name="shapes"
                    size={26}
                    color={type === 'polygon' ? theme.colors.primary : theme.colors.textSecondary}
                  />
                  <Text style={[styles.typeCardText, type === 'polygon' && styles.typeCardTextActive]}>Polygon</Text>
                  <Text style={styles.typeCardDesc}>Custom shape</Text>
                </TouchableOpacity>
              </View>

              {type === 'circle' && (
                <>
                  <Text style={styles.inputLabel}>Radius (meters)</Text>
                  <TextInput
                    style={[styles.inputField, activeRadiusInput && styles.inputFieldFocused]}
                    value={radius}
                    onChangeText={setRadius}
                    placeholder="100"
                    placeholderTextColor={theme.colors.textSecondary}
                    keyboardType="numeric"
                    onFocus={() => setActiveRadiusInput(true)}
                    onBlur={() => setActiveRadiusInput(false)}
                  />
                </>
              )}

              {type === 'polygon' && (
                <View style={styles.infoBox}>
                  <Ionicons name="information-circle-outline" size={16} color={theme.colors.primary} style={{ marginRight: 8 }} />
                  <Text style={styles.infoBoxText}>
                    Tap on the map to place vertices. A minimum of 3 points is required to form a polygon.
                  </Text>
                </View>
              )}
            </View>

            {/* ── Map & Location ── */}
            <View style={styles.formSection}>
              <SectionHeader title="Location" icon="location-outline" theme={theme} />

              {/* Use Current Device Location */}
              <TouchableOpacity
                style={styles.captureLocationBtn}
                onPress={captureCurrentLocation}
                disabled={isCapturingLocation}
                activeOpacity={0.85}
              >
                {isCapturingLocation ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Ionicons name="locate" size={16} color="#fff" />
                )}
                <Text style={styles.captureLocationBtnText}>
                  {isCapturingLocation
                    ? 'Capturing…'
                    : type === 'circle'
                    ? 'Use Device Location as Center'
                    : 'Add Device Location as Point'}
                </Text>
              </TouchableOpacity>

              {/* Circle: manual lat/lng inputs */}
              {type === 'circle' && (
                <>
                  <Text style={[styles.inputLabel, { marginTop: 12 }]}>Or enter coordinates manually</Text>
                  <View style={styles.coordRow}>
                    <View style={{ flex: 1, marginRight: 6 }}>
                      <Text style={styles.coordLabel}>Latitude</Text>
                      <TextInput
                        style={styles.inputField}
                        value={manualLat}
                        onChangeText={setManualLat}
                        placeholder="e.g. 9.0300"
                        placeholderTextColor={theme.colors.textSecondary}
                        keyboardType="numeric"
                      />
                    </View>
                    <View style={{ flex: 1, marginLeft: 6 }}>
                      <Text style={styles.coordLabel}>Longitude</Text>
                      <TextInput
                        style={styles.inputField}
                        value={manualLng}
                        onChangeText={setManualLng}
                        placeholder="e.g. 38.7500"
                        placeholderTextColor={theme.colors.textSecondary}
                        keyboardType="numeric"
                      />
                    </View>
                  </View>
                  <TouchableOpacity style={styles.applyCoordBtn} onPress={handleApplyManualCenter} activeOpacity={0.85}>
                    <Ionicons name="checkmark-circle-outline" size={15} color="#fff" />
                    <Text style={styles.applyCoordBtnText}>Set as Center</Text>
                  </TouchableOpacity>
                </>
              )}

              {/* Polygon: manual point input + points list */}
              {type === 'polygon' && (
                <>
                  <Text style={[styles.inputLabel, { marginTop: 12 }]}>Or add points manually</Text>
                  <View style={styles.addPointRow}>
                    <View style={{ flex: 1, marginRight: 4 }}>
                      <Text style={styles.coordLabel}>Latitude</Text>
                      <TextInput
                        style={styles.inputField}
                        value={pointLat}
                        onChangeText={setPointLat}
                        placeholder="e.g. 9.0300"
                        placeholderTextColor={theme.colors.textSecondary}
                        keyboardType="numeric"
                      />
                    </View>
                    <View style={{ flex: 1, marginHorizontal: 4 }}>
                      <Text style={styles.coordLabel}>Longitude</Text>
                      <TextInput
                        style={styles.inputField}
                        value={pointLng}
                        onChangeText={setPointLng}
                        placeholder="e.g. 38.7500"
                        placeholderTextColor={theme.colors.textSecondary}
                        keyboardType="numeric"
                      />
                    </View>
                    <View style={{ justifyContent: 'flex-end', marginLeft: 4, marginBottom: 2 }}>
                      <TouchableOpacity style={styles.addPointBtn} onPress={handleAddManualPoint} activeOpacity={0.85}>
                        <Ionicons name="add" size={20} color="#fff" />
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Points list */}
                  {polygonPoints.length > 0 && (
                    <View style={styles.pointsList}>
                      <View style={styles.pointsListHeader}>
                        <Text style={styles.pointsListTitle}>{polygonPoints.length} point{polygonPoints.length !== 1 ? 's' : ''} added</Text>
                        <TouchableOpacity onPress={() => setPolygonPoints([])}>
                          <Text style={styles.clearAllText}>Clear all</Text>
                        </TouchableOpacity>
                      </View>
                      {polygonPoints.map((pt, i) => (
                        <View key={i} style={styles.pointRow}>
                          <View style={styles.pointIndexBadge}>
                            <Text style={styles.pointIndexText}>P{i + 1}</Text>
                          </View>
                          <Text style={styles.pointCoord} numberOfLines={1}>
                            {pt.latitude.toFixed(6)}, {pt.longitude.toFixed(6)}
                          </Text>
                          <TouchableOpacity
                            onPress={() => setPolygonPoints(polygonPoints.filter((_, j) => j !== i))}
                            style={{ padding: 4 }}
                          >
                            <Ionicons name="close-circle" size={18} color={theme.colors.error} />
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  )}
                </>
              )}

              {/* Map preview */}
              <View style={[styles.mapWrapper, { marginTop: 14 }]}>
                <MapView style={styles.map} region={mapRegion} onPress={handleMapPress}>
                  {type === 'circle' && circleCenter && (
                    <>
                      <Marker coordinate={circleCenter} />
                      <Circle
                        center={circleCenter}
                        radius={parseFloat(radius) || 100}
                        fillColor={`${color}33`}
                        strokeColor={color}
                        strokeWidth={2}
                      />
                    </>
                  )}
                  {type === 'polygon' && polygonPoints.length > 0 && (
                    <>
                      {polygonPoints.map((point, index) => (
                        <Marker key={index} coordinate={point} title={`P${index + 1}`} />
                      ))}
                      {polygonPoints.length >= 3 && (
                        <Polygon
                          coordinates={polygonPoints}
                          fillColor={`${color}33`}
                          strokeColor={color}
                          strokeWidth={2}
                        />
                      )}
                    </>
                  )}
                </MapView>

                {type === 'polygon' && polygonPoints.length > 0 && (
                  <TouchableOpacity
                    style={styles.clearPtsBtn}
                    onPress={() => setPolygonPoints([])}
                  >
                    <Ionicons name="refresh" size={20} color={theme.colors.background} />
                    <Text style={styles.clearPtsBtnText}>Clear Points</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* Settings */}
            <View style={styles.formSection}>
              <Text style={{ fontSize: 16, fontWeight: '700', color: theme.colors.text, marginBottom: 12 }}>Notification Settings</Text>

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <Text style={{ fontSize: 14, color: theme.colors.text }}>Alert on Entry</Text>
                <Switch value={alertOnEntry} onValueChange={setAlertOnEntry} />
              </View>
            </View>

            {/* ── Alert Settings ── */}
            <View style={styles.formSection}>
              <SectionHeader title="Alert & Access Settings" icon="notifications-outline" theme={theme} />
              <SettingRow
                icon="lock-closed-outline"
                label="Restricted Area"
                description="Only authorized personnel may enter"
                value={isRestricted}
                onValueChange={setIsRestricted}
                theme={theme}
              />
              <SettingRow
                icon="log-in-outline"
                label="Entry Alert"
                description="Notify when someone enters the zone"
                value={alertOnEntry}
                onValueChange={setAlertOnEntry}
                theme={theme}
              />
              <SettingRow
                icon="log-out-outline"
                label="Exit Alert"
                description="Notify when someone leaves the zone"
                value={alertOnExit}
                onValueChange={setAlertOnExit}
                theme={theme}
              />

              <Text style={[styles.inputLabel, { marginTop: 4 }]}>Custom Notification Message</Text>
              <TextInput
                style={[styles.inputField, styles.textArea, activeMsgInput && styles.inputFieldFocused]}
                value={notificationMsg}
                onChangeText={setNotificationMsg}
                placeholder="Optional — leave blank for default alert messages"
                placeholderTextColor={theme.colors.textSecondary}
                multiline
                numberOfLines={2}
                textAlignVertical="top"
                onFocus={() => setActiveMsgInput(true)}
                onBlur={() => setActiveMsgInput(false)}
              />
            </View>
          </ScrollView>

          {/* Modal Footer */}
          <View style={styles.modalFooter}>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setModalVisible(false)} activeOpacity={0.8}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.saveBtn, (isCreating || isUpdating) && { opacity: 0.7 }]}
              onPress={handleCreateOrUpdate}
              disabled={isCreating || isUpdating}
              activeOpacity={0.85}
            >
              {isCreating || isUpdating ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <>
                  <Ionicons name={editMode ? 'checkmark-circle-outline' : 'add-circle-outline'} size={18} color="#fff" />
                  <Text style={styles.saveBtnText}>{editMode ? 'Save Changes' : 'Create Zone'}</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  )
}

// ─── Stylesheet ─────────────────────────────────────────────────────────────────
const createStyles = (theme: AppTheme) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },

  // ── Loading / Error ──
  centeredContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  loadingSpinner: {
    width: 72,
    height: 72,
    borderRadius: 20,
    backgroundColor: `${theme.colors.primary}15`,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  loadingTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.text,
    marginBottom: 6,
  },
  loadingSubtitle: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 20,
    backgroundColor: theme.colors.card,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 6,
  },
  retryButtonText: {
    fontSize: 14,
    color: theme.colors.text,
    fontWeight: '600',
  },

  // ── Coordinate input helpers ──
  captureLocationBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.primary,
    borderRadius: 10,
    paddingVertical: 11,
    paddingHorizontal: 16,
  },
  captureLocationBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
  },
  coordRow: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  coordLabel: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    fontWeight: '600',
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  applyCoordBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: theme.colors.success,
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 16,
    marginBottom: 4,
  },
  applyCoordBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#fff',
  },
  addPointRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginBottom: 10,
  },
  addPointBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointsList: {
    backgroundColor: theme.colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
    marginBottom: 8,
  },
  pointsListHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: `${theme.colors.primary}10`,
  },
  pointsListTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.primary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  clearAllText: {
    fontSize: 12,
    color: theme.colors.error,
    fontWeight: '600',
  },
  pointRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    gap: 10,
  },
  pointIndexBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: `${theme.colors.primary}20`,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointIndexText: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  pointCoord: {
    flex: 1,
    fontSize: 13,
    color: theme.colors.text,
    fontVariant: ['tabular-nums'],
  },
  mapPtsBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },

  // ── Page Header ──
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  pageHeaderLeft: {
    flex: 1,
    marginRight: 12,
  },
  pageTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: theme.colors.text,
    letterSpacing: -0.5,
  },
  pageSubtitle: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: 3,
  },
  createButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.primary,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    gap: 6,
    ...Platform.select({
      ios: { shadowColor: theme.colors.primary, shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 6 },
    }),
  },
  createButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#fff',
  },

  // ── Stats ──
  statsRow: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    marginBottom: 12,
  },

  // ── Search ──
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    marginHorizontal: 16,
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 12 : 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: theme.colors.text,
  },

  // ── Scroll ──
  scrollView: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 32 },

  // ── Zone Card ──
  card: {
    flexDirection: 'row',
    backgroundColor: theme.colors.card,
    borderRadius: 14,
    marginBottom: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cardAccent: {
    width: 4,
    borderTopLeftRadius: 14,
    borderBottomLeftRadius: 14,
  },
  cardInner: {
    flex: 1,
    padding: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  cardIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.colors.text,
    marginBottom: 3,
  },
  cardDescription: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    lineHeight: 17,
  },
  cardDivider: {
    height: 1,
    backgroundColor: theme.colors.border,
    marginVertical: 12,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: `${theme.colors.textSecondary}12`,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 4,
  },
  metaText: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    fontWeight: '500',
  },
  cardActions: {
    flexDirection: 'row',
    gap: 8,
  },
  actionBtnEdit: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 9,
    backgroundColor: `${theme.colors.primary}15`,
    borderWidth: 1,
    borderColor: `${theme.colors.primary}40`,
  },
  actionBtnEditText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.primary,
  },
  actionBtnDelete: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 9,
    backgroundColor: `${theme.colors.error}12`,
    borderWidth: 1,
    borderColor: `${theme.colors.error}30`,
  },
  actionBtnDeleteText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.error,
  },

  // ── Empty State ──
  emptyState: {
    alignItems: 'center',
    paddingVertical: 60,
    paddingHorizontal: 32,
  },
  emptyIconWrap: {
    width: 80,
    height: 80,
    borderRadius: 22,
    backgroundColor: `${theme.colors.primary}15`,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.text,
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 21,
  },
  emptyAction: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 20,
    gap: 6,
    backgroundColor: `${theme.colors.primary}15`,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderWidth: 1,
    borderColor: `${theme.colors.primary}30`,
  },
  emptyActionText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.primary,
  },

  // ── Modal ──
  modalContainer: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.card,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.colors.text,
    letterSpacing: -0.3,
  },
  modalSubtitle: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: `${theme.colors.textSecondary}15`,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalScroll: { flex: 1 },
  modalScrollContent: { padding: 20, paddingBottom: 32 },

  // ── Form sections ──
  formSection: {
    marginBottom: 28,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.textSecondary,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  required: {
    color: theme.colors.error,
  },
  inputField: {
    backgroundColor: theme.colors.card,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: theme.colors.text,
    marginBottom: 14,
  },
  inputFieldFocused: {
    borderColor: theme.colors.primary,
    backgroundColor: `${theme.colors.primary}08`,
  },
  textArea: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  colorGrid: {
    flexDirection: 'row',
    gap: 10,
    flexWrap: 'wrap',
  },
  colorSwatch: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colorSwatchSelected: {
    borderColor: '#fff',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
      android: { elevation: 4 },
    }),
  },

  // ── Type cards ──
  typeRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  typeCard: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 16,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.card,
    gap: 4,
  },
  typeCardActive: {
    borderColor: theme.colors.primary,
    backgroundColor: `${theme.colors.primary}10`,
  },
  typeCardText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
  typeCardTextActive: {
    color: theme.colors.primary,
  },
  typeCardDesc: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginTop: 1,
  },

  // ── Info Box ──
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: `${theme.colors.primary}10`,
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: `${theme.colors.primary}25`,
  },
  infoBoxText: {
    flex: 1,
    fontSize: 13,
    color: theme.colors.textSecondary,
    lineHeight: 19,
  },

  // ── Map ──
  mapWrapper: {
    height: 280,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  map: { flex: 1 },
  mapHint: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  mapHintText: {
    fontSize: 12,
    color: '#fff',
    fontWeight: '600',
  },
  clearPtsBtn: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(0,0,0,0.7)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  clearPtsBtnText: {
    fontSize: 12,
    color: '#fff',
    fontWeight: '600',
  },

  // ── Modal Footer ──
  modalFooter: {
    flexDirection: 'row',
    gap: 12,
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.card,
  },
  cancelBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cancelBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  saveBtn: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: theme.colors.primary,
    ...Platform.select({
      ios: { shadowColor: theme.colors.primary, shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 6 },
    }),
  },
  saveBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#fff',
  },
})
