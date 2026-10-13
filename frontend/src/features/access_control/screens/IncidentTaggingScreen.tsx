import React, { useState, useRef, useMemo, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Image,
  ActivityIndicator,
  Alert,
  Platform,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { User } from '../../../types'
import { router } from 'expo-router'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Location from 'expo-location'
import * as FileSystem from 'expo-file-system'
import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  useGetBroadcastsQuery,
  useReportIncidentMutation,
  useCreateBroadcastMutation,
  useUploadIncidentMediaMutation,
} from '../../../state/features/apiSlice'
import { reportAlreadyExplained } from '../../../utils/operationChoice'
import { alertFailureText, createReportFlow, REPORT_SAVED_ALERT_UNKNOWN_TEXT, REPORT_SAVED_TITLE, reportSuccessText, saveFailureText, type FlowOutcome, type PendingAlert } from '../../../utils/reportFlow'
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import { TourTarget } from '../../tutor/TourTarget';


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
  const broadcastCount = Array.isArray(broadcasts)
    ? broadcasts.length
    : broadcasts?.data?.length || 0

  return (
    <View style={styles.header}>
      <TouchableOpacity
        style={styles.backButton}
        onPress={() => router.back()}
        accessibilityLabel="Go back"
        accessibilityRole="button"
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
      >
        <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>Incident Tagging</Text>
      <View style={styles.headerRight}>
        <TouchableOpacity
          onPress={() => router.push('/(app)/notifications')}
          accessibilityLabel={broadcastCount > 0 ? `Notifications, ${broadcastCount} unread` : 'Notifications'}
          accessibilityRole="button"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Ionicons name="notifications-outline" size={24} color={theme.colors.text} />
          {broadcastCount > 0 && (
            <View style={styles.notificationBadge}>
              <Text style={styles.notificationText}>{broadcastCount}</Text>
            </View>
          )}
        </TouchableOpacity>
        <Image
          source={{ uri: user?.avatar }}
          style={styles.headerAvatar}
        />
      </View>
    </View>
  )
}

const Section = ({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.section}>
    <Text style={styles.sectionTitle}>{title}</Text>
    {children}
  </View>
  );
}

const IncidentTypeButton = ({
  item,
  isSelected,
  onPress,
}: {
  item: any
  isSelected: boolean
  onPress: () => void
}) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <TouchableOpacity
    style={[
      styles.typeButton,
      isSelected && styles.typeButtonSelected,
    ]}
    onPress={onPress}
    accessibilityLabel={item.title}
    accessibilityRole="button"
  >
    <Ionicons
      name={item.icon}
      size={24}
      color={isSelected ? theme.colors.primary : theme.colors.textSecondary}
    />
    <Text
      style={[
        styles.typeButtonText,
        isSelected && styles.typeButtonTextSelected,
      ]}
    >
      {item.title}
    </Text>
  </TouchableOpacity>
  );
}

const PriorityLevelRow = ({
  level,
  isSelected,
  onPress,
}: {
  level: any
  isSelected: boolean
  onPress: () => void
}) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <TouchableOpacity
    style={[
      styles.priorityRow,
      isSelected && styles.priorityRowSelected,
    ]}
    onPress={onPress}
    accessibilityLabel={`${level.title}, ${level.subtitle}`}
    accessibilityRole="button"
  >
    <View
      style={[
        styles.radioButton,
        isSelected && styles.radioButtonActive,
      ]}
    >
      {isSelected && <View style={styles.radioButtonInner} />}
    </View>
    <View style={styles.priorityInfo}>
      <View style={styles.priorityTitleContainer}>
        <View
          style={[
            styles.levelBadge,
            { backgroundColor: level.badgeColor },
          ]}
        >
          <Text style={styles.levelBadgeText}>{level.level}</Text>
        </View>
        <Text style={styles.priorityTitle}>{level.title}</Text>
      </View>
      <Text style={styles.prioritySubtitle}>{level.subtitle}</Text>
    </View>
  </TouchableOpacity>
  );
}

const CheckboxRow = ({
  item,
  isSelected,
  onToggle,
}: {
  item: any
  isSelected: boolean
  onToggle: () => void
}) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <TouchableOpacity
    style={styles.checkboxContainer}
    onPress={onToggle}
    accessibilityLabel={`${item.label}, ${item.subtitle}`}
    accessibilityRole="button"
  >
    <View style={[styles.checkbox, isSelected && styles.checkboxActive]}>
      {isSelected && (
        <Ionicons name="checkmark" size={14} color={theme.colors.white} />
      )}
    </View>
    <Ionicons name={item.icon} size={22} color={item.iconColor} />
    <View style={styles.checkboxInfo}>
      <Text style={styles.checkboxLabel}>{item.label}</Text>
      <Text style={styles.checkboxSubtitle}>{item.subtitle}</Text>
    </View>
  </TouchableOpacity>
  );
}

const DRAFT_STORAGE_KEY = 'incident_tagging_draft'

const IncidentTaggingScreen = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useSelector((state: RootState) => state.auth)
  const [selectedType, setSelectedType] = useState('Suspicious Behavior')
  const [selectedPriority, setSelectedPriority] = useState('L2')
  const [notes, setNotes] = useState('')
  const [capturedImage, setCapturedImage] = useState<string | null>(null)
  const [isCameraVisible, setIsCameraVisible] = useState(false)
  const [targets, setTargets] = useState({
    qrf: true,
    admin: false,
    me: true,
    gideon: false,
  })

  // Location state
  const [currentLocation, setCurrentLocation] = useState<{
    latitude: number;
    longitude: number;
    address: string;
    region: string;
  } | null>(null)
  const [isLoadingLocation, setIsLoadingLocation] = useState(true)

  const cameraRef = useRef<CameraView>(null)
  const [permission, requestPermission] = useCameraPermissions()

  const { data: broadcasts } = useGetBroadcastsQuery()
  const [reportIncident, { isLoading: isSubmitting }] =
    useReportIncidentMutation()
  const [createBroadcast, { isLoading: isSendingAlert }] =
    useCreateBroadcastMutation()
  const [uploadIncidentMedia] = useUploadIncidentMediaMutation()

  const isLoading = isSubmitting || isSendingAlert

  // Check for a saved draft on mount and offer to restore it
  useEffect(() => {
    const checkDraft = async () => {
      try {
        const raw = await AsyncStorage.getItem(DRAFT_STORAGE_KEY)
        if (!raw) return
        const draft = JSON.parse(raw)
        Alert.alert(
          'Draft Found',
          'You have an unsaved incident draft. Restore it?',
          [
            { text: 'Discard', style: 'destructive', onPress: async () => { await AsyncStorage.removeItem(DRAFT_STORAGE_KEY) } },
            { text: 'Restore', onPress: () => {
              if (draft.selectedType) setSelectedType(draft.selectedType)
              if (draft.selectedPriority) setSelectedPriority(draft.selectedPriority)
              if (draft.notes) setNotes(draft.notes)
              if (draft.targets) setTargets(draft.targets)
            } },
          ]
        )
      } catch {
        // ignore corrupt draft
      }
    }
    checkDraft()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleSaveDraft = async () => {
    try {
      await AsyncStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({
        selectedType,
        selectedPriority,
        notes,
        targets,
        savedAt: new Date().toISOString(),
      }))
      Alert.alert('Draft Saved', 'Your incident report has been saved on this device. It will be offered back to you next time you open this screen.')
    } catch {
      Alert.alert('Error', 'Could not save the draft. Please try again.')
    }
  }

  // Fetch user location on mount
  useEffect(() => {
    const fetchLocation = async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync()
        if (status !== 'granted') {
          Alert.alert('Permission Denied', 'Location permission is required for accurate incident reporting.')
          setCurrentLocation({
            latitude: 0,
            longitude: 0,
            address: 'Location unavailable',
            region: 'Unknown Zone',
          })
          setIsLoadingLocation(false)
          return
        }

        const location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        })

        // Reverse geocode to get address
        const [geocode] = await Location.reverseGeocodeAsync({
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
        })

        const address = geocode
          ? `${geocode.street || ''} ${geocode.name || ''}, ${geocode.city || geocode.subregion || ''}`.trim()
          : `${location.coords.latitude.toFixed(6)}, ${location.coords.longitude.toFixed(6)}`

        const region = geocode?.district || geocode?.subregion || geocode?.city || 'Access Control Zone'

        setCurrentLocation({
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          address: address || 'Current Position',
          region: region,
        })
      } catch (error) {
        console.error('Location error:', error)
        setCurrentLocation({
          latitude: 0,
          longitude: 0,
          address: 'Location unavailable',
          region: 'Unknown Zone',
        })
      } finally {
        setIsLoadingLocation(false)
      }
    }

    fetchLocation()
  }, [])

  const incidentTypes = [
    { title: 'Suspicious Behavior', icon: 'eye-outline' as const },
    { title: 'Unattended Object', icon: 'briefcase-outline' as const },
    { title: 'Disturbance', icon: 'body-outline' as const },
    { title: 'Unauthorized Entry', icon: 'lock-closed-outline' as const },
    { title: 'Crowd Issue', icon: 'people-outline' as const },
    { title: 'Medical', icon: 'medkit-outline' as const },
  ]

  // Badge backgrounds are pastel tints of each level's semantic family
  // (info/warning/error) - no dedicated pastel-tint token exists, so this
  // follows the app's existing token+alpha convention (e.g. typeButtonSelected below).
  const priorityLevels = [
    {
      level: 'L1',
      title: 'Info Only',
      subtitle: 'Log for review',
      badgeColor: theme.colors.info + '20',
    },
    {
      level: 'L2',
      title: 'Alert M&E',
      subtitle: 'Monitor & Evaluate',
      badgeColor: theme.colors.warning + '20',
    },
    {
      level: 'L3',
      title: 'Alert QRF & Admin',
      subtitle: 'Immediate response',
      badgeColor: theme.colors.error + '20',
    },
  ]

  const escalationTargets = [
    {
      key: 'qrf',
      label: 'QRF Unit',
      subtitle: 'Quick Response',
      icon: 'people-outline',
      iconColor: theme.colors.info,
    },
    {
      key: 'admin',
      label: 'Admin Control',
      subtitle: 'Command Center',
      icon: 'shield-checkmark-outline',
      iconColor: theme.colors.success,
    },
    {
      key: 'me',
      label: 'M&E Team',
      subtitle: 'Monitor & Evaluate',
      icon: 'analytics-outline',
      iconColor: theme.colors.warning,
    },
    {
      key: 'gideon',
      label: 'Gideon',
      subtitle: 'Direct supervisor',
      icon: 'star-outline',
      // Genuine one-off: Gideon's supervisor icon uses purple to stay visually
      // distinct from the info/success/warning colors already used above -
      // there is no purple entry in the app's theme token set.
      iconColor: '#7C3AED',
    },
  ]

  const toggleTarget = (key: 'qrf' | 'admin' | 'me' | 'gideon') => {
    setTargets((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  const handleCapturePhoto = async () => {
    if (!permission?.granted) {
      const { granted } = await requestPermission()
      if (!granted) {
        Alert.alert(
          'Permission Required',
          'Camera permission is needed to capture photos.'
        )
        return
      }
    }
    setIsCameraVisible(true)
  }

  const takePicture = async () => {
    if (cameraRef.current) {
      try {
        const photo = await cameraRef.current.takePictureAsync()
        setCapturedImage(photo.uri)
        setIsCameraVisible(false)
      } catch {
        Alert.alert('Error', 'Failed to capture photo.')
      }
    }
  }

  const flow = useRef(createReportFlow()).current
  const showAlertFailure = (o: FlowOutcome) => {
    const { title, message } = alertFailureText(o)
    Alert.alert(title, message, [
      {
        text: 'Try again',
        onPress: async () => {
          const again = await flow.retryAlerts()
          if (again.failed.length > 0) {
            showAlertFailure(again)
          } else {
            Alert.alert('Alerts sent', `The alert reached: ${again.sent.join(', ')}.`, [{ text: 'OK', onPress: () => router.back() }])
          }
        },
      },
      { text: 'Close', style: 'cancel', onPress: () => router.back() },
    ])
  }

    // A second tap while the photos/videos are still uploading used to file the report twice.
  const submitGuard = useRef(false)
  const handleSubmit = async () => {
    if (submitGuard.current) return
    submitGuard.current = true
    try {
      await handleSubmitInner()
    } finally {
      submitGuard.current = false
    }
  }
  const handleSubmitInner = async () => {
    if (!notes.trim()) {
      Alert.alert('Error', 'Please provide incident details.')
      return
    }

    if (!currentLocation || (currentLocation.latitude === 0 && currentLocation.longitude === 0)) {
      const proceed = await new Promise<boolean>((resolve) => {
        Alert.alert(
          'Location Unavailable',
          'Location is not available. Submit without location?',
          [
            { text: 'Cancel', onPress: () => resolve(false), style: 'cancel' },
            { text: 'Submit Anyway', onPress: () => resolve(true) },
          ]
        )
      })
      if (!proceed) return
    }

    try {
      // Map priority levels to severity
      const severityMap: Record<string, 'minor' | 'moderate' | 'critical'> = {
        L1: 'minor',
        L2: 'moderate',
        L3: 'critical',
      }

      // Use default location if not available
      const locationAddress = currentLocation?.address || 'Location unavailable'
      const locationRegion = currentLocation?.region || 'Unknown Zone'

      // The report is filed once; each alert is sent on its own, so one that
      // fails does not hide the ones that went out, and trying again after a
      // failure sends only what is missing (see utils/reportFlow.ts).
      // G3: capturedImage used to be sent straight through as media_urls -
      // that's the phone's own local, temporary file path, which looked
      // fine here but worked nowhere outside this one device. Upload it to
      // real storage first and submit the real URL instead.
      let uploadedImageUrl = ''
      if (capturedImage) {
        const base64 = await FileSystem.readAsStringAsync(capturedImage, { encoding: FileSystem.EncodingType.Base64 })
        const result = await uploadIncidentMedia({ media: `data:image/jpeg;base64,${base64}` }).unwrap()
        uploadedImageUrl = result.url
      }

      const locationInfo = `Location: ${locationAddress} (${locationRegion})`
      const outcome = await flow.submit(async () => {
        // Submit incident report with dynamic location
        await reportIncident({
          payload: {
            title: selectedType,
            report_type: 'access_control',
            type: selectedType.toLowerCase().replace(/\s+/g, '_'),
            description: notes.trim(),
            incident_location: {
              address: locationAddress,
              region: locationRegion,
              // The map position, when the phone gave one (0,0 means it could not).
              ...(currentLocation && (currentLocation.latitude !== 0 || currentLocation.longitude !== 0)
                ? { latitude: currentLocation.latitude, longitude: currentLocation.longitude }
                : {}),
            },
            severity: severityMap[selectedPriority],
            media_urls: uploadedImageUrl,
          },
        }).unwrap()

        // Alerts to the selected targets — each scoped via a role_name Target so
        // only that role receives it, never an everyone-broadcast.
        const alerts: PendingAlert[] = []
        if (targets.qrf) {
          alerts.push({
            label: 'QRF',
            send: () => createBroadcast({
              title: `${selectedPriority} Alert: ${selectedType}`,
              type: 'text',
              message: `PRIORITY ${selectedPriority}: ${selectedType} incident reported. ${locationInfo}. ${notes.trim()}`,
              targets: [{ role_name: 'quick_response' }],
            }).unwrap(),
          })
        }
        if (targets.admin) {
          alerts.push({
            label: 'Admin',
            send: () => createBroadcast({
              title: `Admin Alert: ${selectedType}`,
              type: 'text',
              message: `Admin notification - ${selectedType} at ${locationRegion}: ${notes.trim()}`,
              targets: [{ role_name: 'admin' }],
            }).unwrap(),
          })
        }
        if (targets.me) {
          alerts.push({
            label: 'M&E',
            send: () => createBroadcast({
              title: `M&E Alert: ${selectedType}`,
              type: 'text',
              message: `M&E Team - Monitor: ${selectedType} at ${locationRegion}: ${notes.trim()}`,
              targets: [{ role_name: 'monitoring_evaluation' }],
            }).unwrap(),
          })
        }
        if (targets.gideon) {
          alerts.push({
            label: 'Gideon',
            send: () => createBroadcast({
              title: `Gideon Alert: ${selectedType}`,
              type: 'text',
              message: `Supervisor notification - ${selectedType} at ${locationRegion}: ${notes.trim()}`,
              targets: [{ role_name: 'gideon' }],
            }).unwrap(),
          })
        }
        return alerts
      })

      // The report is saved, so the draft is finished either way. A storage
      // hiccup clearing it is never the report's problem - do not let it
      // throw into the catch below and get reported as a failed submission.
      try {
        await AsyncStorage.removeItem(DRAFT_STORAGE_KEY)
      } catch {
        // ignore - the draft is stale either way once the report is saved
      }

      if (outcome.failed.length > 0) {
        showAlertFailure(outcome)
        return
      }
      Alert.alert(REPORT_SAVED_TITLE, reportSuccessText(outcome.sent), [{
        text: 'OK',
        onPress: () => {
          // Going back can throw when there is no screen to return to.
          try {
            if (router.canGoBack()) router.back()
            else router.replace('/(app)/dashboard')
          } catch (e) {
            console.warn('Incident tagging: could not leave the screen after submitting:', e)
          }
        },
      }])
    } catch (error: any) {
      if (reportAlreadyExplained(error)) return
      if (flow.isSaved()) {
        // Log the real cause - the dialog below cannot say what threw.
        console.warn('Access control report was saved but a later step failed:', error)
        // The report itself was already saved; whatever threw happened
        // sending the alerts, past what runPending's own Promise.allSettled
        // could catch. Never call a saved report "failed".
        Alert.alert(REPORT_SAVED_TITLE, REPORT_SAVED_ALERT_UNKNOWN_TEXT)
        return
      }
      const { title, message } = saveFailureText(error)
      Alert.alert(title, error.data?.message || message)
    }
  }


  if (isCameraVisible) {
    return (
      <SafeAreaView style={styles.cameraContainer}>
        <CameraView style={styles.camera} ref={cameraRef}>
          <View style={styles.cameraControls}>
            <TouchableOpacity
              style={styles.closeButton}
              onPress={() => setIsCameraVisible(false)}
              accessibilityLabel="Close camera"
              accessibilityRole="button"
            >
              <Ionicons name="close" size={28} color={theme.colors.white} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.captureButton}
              onPress={takePicture}
              accessibilityLabel="Take photo"
              accessibilityRole="button"
            >
              <View style={styles.captureButtonInner} />
            </TouchableOpacity>
          </View>
        </CameraView>
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <Header user={user} broadcasts={broadcasts} />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {/* Location Card */}
        <View style={styles.locationCard}>
          <View style={styles.locationHeader}>
            <Ionicons name="location" size={20} color={theme.colors.primary} />
            <Text style={styles.locationLabel}>Incident Location</Text>
            {isLoadingLocation && (
              <ActivityIndicator size="small" color={theme.colors.primary} style={{ marginLeft: 8 }} />
            )}
          </View>
          {currentLocation ? (
            <View style={styles.locationDetails}>
              <Text style={styles.locationAddress} numberOfLines={2}>
                {currentLocation.address}
              </Text>
              <Text style={styles.locationRegion}>{currentLocation.region}</Text>
              {currentLocation.latitude !== 0 && (
                <Text style={styles.locationCoords}>
                  {currentLocation.latitude.toFixed(6)}, {currentLocation.longitude.toFixed(6)}
                </Text>
              )}
            </View>
          ) : (
            <Text style={styles.locationLoading}>Fetching location...</Text>
          )}
        </View>

        <View style={styles.cameraFeedCard}>
          <Image
            source={{
              uri:
                capturedImage ||
                '',
            }}
            style={styles.cameraImage}
          />
          <View style={styles.cameraInfoOverlay}>
            <Text style={styles.cameraInfoText}>
              {currentLocation?.region || 'Loading location...'}
            </Text>
            <Text style={styles.cameraInfoText}>
              {capturedImage ? 'Snapshot Captured' : 'Tap camera to capture'}
            </Text>
          </View>
        </View>

        <Section title="Incident Type">
          <View style={styles.typeGrid}>
            {incidentTypes.map((item) => (
              <IncidentTypeButton
                key={item.title}
                item={item}
                isSelected={selectedType === item.title}
                onPress={() => setSelectedType(item.title)}
              />
            ))}
          </View>
        </Section>

        <Section title="Attach Media">
          <View style={styles.mediaCard}>
            <TouchableOpacity
              style={styles.mediaButtonPrimary}
              onPress={handleCapturePhoto}
              accessibilityLabel={capturedImage ? 'Retake Photo' : 'Capture Snapshot'}
              accessibilityRole="button"
            >
              <Ionicons name="camera-outline" size={20} color={theme.colors.white} />
              <Text style={styles.mediaButtonTextPrimary}>
                {capturedImage ? 'Retake Photo' : 'Capture Snapshot'}
              </Text>
            </TouchableOpacity>
            {capturedImage && (
              <View style={styles.attachmentRow}>
                <Ionicons name="attach" size={22} color={theme.colors.primary} />
                <Text style={styles.attachmentText}>snapshot_captured.jpg</Text>
                <TouchableOpacity
                  onPress={() => setCapturedImage(null)}
                  accessibilityLabel="Remove photo"
                  accessibilityRole="button"
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Ionicons name="trash-outline" size={22} color={theme.colors.error} />
                </TouchableOpacity>
              </View>
            )}
          </View>
        </Section>

        <Section title="Custom Notes">
          <View style={styles.notesCard}>
            <TextInput
              style={styles.notesInput}
              placeholder="Describe the incident details, location specifics, people involved, etc."
              placeholderTextColor={theme.colors.textSecondary}
              multiline
              value={notes}
              onChangeText={setNotes}
              maxLength={500}
            />
            <Text style={styles.charCount}>{notes.length}/500</Text>
          </View>
        </Section>

        <Section title="Priority Level">
          <View style={styles.priorityCard}>
            {priorityLevels.map((level) => (
              <PriorityLevelRow
                key={level.level}
                level={level}
                isSelected={selectedPriority === level.level}
                onPress={() => setSelectedPriority(level.level)}
              />
            ))}
          </View>
        </Section>

        <Section title="Escalation Targets">
          <View style={styles.escalationCard}>
            {escalationTargets.map((item) => (
              <CheckboxRow
                key={item.key}
                item={item}
                isSelected={targets[item.key as keyof typeof targets]}
                onToggle={() =>
                  toggleTarget(item.key as keyof typeof targets)
                }
              />
            ))}
          </View>
        </Section>

        <View style={styles.bottomActions}>
          <TourTarget id="incident.report_button">
          <TouchableOpacity
            style={[
              styles.submitButton,
              isLoading && styles.submitButtonDisabled,
            ]}
            onPress={handleSubmit}
            disabled={isLoading}
            accessibilityLabel="Submit Incident Report"
            accessibilityRole="button"
          >
            {isLoading ? (
              <ActivityIndicator color={theme.colors.white} />
            ) : (
              <>
                <Ionicons name="send" size={20} color={theme.colors.white} />
                <Text style={styles.submitButtonText}>
                  Submit Incident Report
                </Text>
              </>
            )}
          </TouchableOpacity>
          </TourTarget>
          <TouchableOpacity
            style={styles.draftButton}
            onPress={handleSaveDraft}
            disabled={isLoading}
            accessibilityLabel="Save as Draft"
            accessibilityRole="button"
          >
            <Ionicons name="save-outline" size={20} color={theme.colors.textSecondary} />
            <Text style={styles.draftButtonText}>Save as Draft</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.background },
  container: { backgroundColor: theme.colors.background, padding: 16 },
  header: {
    backgroundColor: theme.colors.background,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  backButton: { marginRight: 12, padding: 4 },
  headerTitle: {
    flex: 1,
    fontSize: 20,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  notificationBadge: {
    position: 'absolute',
    right: -5,
    top: -5,
    backgroundColor: theme.colors.error,
    borderRadius: 10,
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: theme.colors.background,
  },
  notificationText: {
    color: theme.colors.white,
    fontSize: 10,
    fontWeight: 'bold',
  },
  headerAvatar: { width: 40, height: 40, borderRadius: 20 },
  // Location card styles
  locationCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  locationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  locationLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
    marginLeft: 8,
  },
  locationDetails: {
    marginTop: 4,
  },
  locationAddress: {
    fontSize: 15,
    fontWeight: '500',
    color: theme.colors.text,
    marginBottom: 4,
  },
  locationRegion: {
    fontSize: 13,
    color: theme.colors.primary,
    fontWeight: '600',
    marginBottom: 2,
  },
  locationCoords: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  locationLoading: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    fontStyle: 'italic',
  },
  cameraFeedCard: {
    height: 200,
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cameraImage: { width: '100%', height: '100%' },
  liveBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: theme.colors.error,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  liveText: { color: theme.colors.white, fontWeight: 'bold', fontSize: 11 },
  recordingBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: theme.colors.error,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  recordingText: { color: theme.colors.white, fontWeight: 'bold', fontSize: 11 },
  // Dark scrim overlaid on the captured photo/preview thumbnail - needs to
  // read against arbitrary photo content regardless of app theme.
  cameraInfoOverlay: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    backgroundColor: 'rgba(0,0,0,0.6)',
    padding: 10,
    borderRadius: 8,
  },
  cameraInfoText: { color: theme.colors.white, fontSize: 13 },
  section: { marginBottom: 20 },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: 12,
  },
  typeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  typeButton: {
    width: '48%',
    alignItems: 'center',
    backgroundColor: theme.colors.foreground,
    paddingVertical: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 8,
  },
  typeButtonSelected: { backgroundColor: theme.colors.primary + '20', borderColor: theme.colors.primary },
  typeButtonText: { fontWeight: '600', color: theme.colors.textSecondary, fontSize: 13 },
  typeButtonTextSelected: { color: theme.colors.primary },
  // Media card styles
  mediaCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  mediaButtonsRow: { flexDirection: 'row', gap: 12 },
  mediaButtonPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.primary,
    paddingVertical: 14,
    borderRadius: 8,
  },
  mediaButtonSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.success,
    paddingVertical: 14,
    borderRadius: 8,
  },
  mediaButtonTextPrimary: { color: theme.colors.white, fontWeight: 'bold' },
  attachmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.foreground,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginTop: 12,
  },
  attachmentText: { flex: 1, fontWeight: '500', color: theme.colors.text },
  // Notes card styles
  notesCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  notesInput: {
    backgroundColor: theme.colors.foreground,
    minHeight: 100,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 12,
    textAlignVertical: 'top',
    fontSize: 15,
    color: theme.colors.text,
  },
  charCount: {
    alignSelf: 'flex-end',
    color: theme.colors.textSecondary,
    marginTop: 8,
    fontSize: 12,
  },
  // Priority card styles
  priorityCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  priorityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    backgroundColor: theme.colors.foreground,
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  priorityRowSelected: { borderWidth: 2, borderColor: theme.colors.primary },
  radioButton: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: theme.colors.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  radioButtonActive: { borderColor: theme.colors.primary },
  radioButtonInner: { width: 12, height: 12, borderRadius: 6, backgroundColor: theme.colors.primary },
  priorityInfo: { flex: 1 },
  priorityTitleContainer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  levelBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  levelBadgeText: { fontWeight: 'bold', fontSize: 11, color: theme.colors.text },
  priorityTitle: { fontSize: 15, fontWeight: 'bold', color: theme.colors.text },
  prioritySubtitle: { color: theme.colors.textSecondary, marginTop: 2 },
  // Escalation card styles
  escalationCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  checkboxContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    backgroundColor: theme.colors.foreground,
    paddingHorizontal: 14,
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: theme.colors.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  checkboxActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  checkboxInfo: { flex: 1, marginLeft: 8 },
  checkboxLabel: { fontSize: 15, fontWeight: '600', color: theme.colors.text },
  checkboxSubtitle: { color: theme.colors.textSecondary, fontSize: 13, marginTop: 2 },
  bottomActions: { marginTop: 8, marginBottom: 20 },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.primary,
    paddingVertical: 16,
    borderRadius: 12,
  },
  submitButtonDisabled: { opacity: 0.6 },
  submitButtonText: { color: theme.colors.white, fontSize: 16, fontWeight: 'bold' },
  draftButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.card,
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  draftButtonText: { color: theme.colors.textSecondary, fontSize: 16, fontWeight: 'bold' },
  // Camera styles
  // Full-screen camera backdrop needs true black behind the live viewfinder in
  // both app themes - theme.colors.black is not usable here since it resolves
  // to white in light mode (see theme.ts), which would break the camera view.
  cameraContainer: { flex: 1, backgroundColor: '#000' },
  camera: { flex: 1 },
  cameraControls: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'flex-end',
    padding: 20,
  },
  // Dark scrim button overlaid on the live camera viewfinder - needs fixed
  // contrast against arbitrary camera feed content, not app theme.
  closeButton: {
    position: 'absolute',
    top: 40,
    right: 20,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  captureButton: {
    alignSelf: 'center',
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: theme.colors.white,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 40,
  },
  captureButtonInner: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: theme.colors.white,
    borderWidth: 3,
    borderColor: theme.colors.primary,
  },
})


export default IncidentTaggingScreen
