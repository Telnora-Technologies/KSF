import React, { useState, useRef , useMemo} from 'react'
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
import {
  useGetBroadcastsQuery,
  useReportIncidentMutation,
  useCreateBroadcastMutation,
} from '../../../state/features/apiSlice'
import { useTheme } from '../../../theme/ThemeContext';
import type { AppTheme } from '../../../theme/theme';


// --- Reusable Components ---

const Header = ({
  user,
  broadcasts,
}: {
  user: User | null
  broadcasts: any
}) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const broadcastCount = Array.isArray(broadcasts)
    ? broadcasts.length
    : broadcasts?.data?.length || 0

  return (
    <View style={styles.header}>
      <TouchableOpacity
        style={styles.backButton}
        onPress={() => router.back()}
      >
        <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>Incident Tagging</Text>
      <View style={styles.headerRight}>
        <TouchableOpacity
          onPress={() => router.push('/(app)/notifications')}
        >
          <Ionicons name="notifications-outline" size={24} color="#FFFFFF" />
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
  const { theme } = useTheme();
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
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <TouchableOpacity
    style={[
      styles.typeButton,
      isSelected && styles.typeButtonSelected,
    ]}
    onPress={onPress}
  >
    <Ionicons
      name={item.icon}
      size={24}
      color={isSelected ? '#3B82F6' : theme.colors.textSecondary}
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
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <TouchableOpacity
    style={[
      styles.priorityRow,
      isSelected && styles.priorityRowSelected,
    ]}
    onPress={onPress}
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
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <TouchableOpacity
    style={styles.checkboxContainer}
    onPress={onToggle}
  >
    <View style={[styles.checkbox, isSelected && styles.checkboxActive]}>
      {isSelected && (
        <Ionicons name="checkmark" size={14} color="#FFFFFF" />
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

const IncidentTaggingScreen = () => {
  const { theme } = useTheme();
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

  const cameraRef = useRef<CameraView>(null)
  const [permission, requestPermission] = useCameraPermissions()

  const { data: broadcasts } = useGetBroadcastsQuery()
  const [reportIncident, { isLoading: isSubmitting }] =
    useReportIncidentMutation()
  const [createBroadcast, { isLoading: isSendingAlert }] =
    useCreateBroadcastMutation()

  const isLoading = isSubmitting || isSendingAlert

  const incidentTypes = [
    { title: 'Suspicious Behavior', icon: 'eye-outline' as const },
    { title: 'Unattended Object', icon: 'briefcase-outline' as const },
    { title: 'Disturbance', icon: 'body-outline' as const },
    { title: 'Unauthorized Entry', icon: 'lock-closed-outline' as const },
    { title: 'Crowd Issue', icon: 'people-outline' as const },
    { title: 'Medical', icon: 'medkit-outline' as const },
  ]

  const priorityLevels = [
    {
      level: 'L1',
      title: 'Info Only',
      subtitle: 'Log for review',
      badgeColor: '#DBEAFE',
    },
    {
      level: 'L2',
      title: 'Alert M&E',
      subtitle: 'Monitor & Evaluate',
      badgeColor: '#FEF3C7',
    },
    {
      level: 'L3',
      title: 'Alert QRF & Admin',
      subtitle: 'Immediate response',
      badgeColor: '#FEE2E2',
    },
  ]

  const escalationTargets = [
    {
      key: 'qrf',
      label: 'QRF Unit',
      subtitle: 'Quick Response',
      icon: 'people-outline',
      iconColor: '#1D4ED8',
    },
    {
      key: 'admin',
      label: 'Admin Control',
      subtitle: 'Command Center',
      icon: 'shield-checkmark-outline',
      iconColor: '#065F46',
    },
    {
      key: 'me',
      label: 'M&E Team',
      subtitle: 'Monitor & Evaluate',
      icon: 'analytics-outline',
      iconColor: '#92400E',
    },
    {
      key: 'gideon',
      label: 'Gideon',
      subtitle: 'Direct supervisor',
      icon: 'star-outline',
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
      } catch (error) {
        Alert.alert('Error', 'Failed to capture photo.')
      }
    }
  }

  const handleSubmit = async () => {
    if (!notes.trim()) {
      Alert.alert('Error', 'Please provide incident details.')
      return
    }

    try {
      // Map priority levels to severity
      const severityMap: Record<string, 'minor' | 'moderate' | 'critical'> = {
        L1: 'minor',
        L2: 'moderate',
        L3: 'critical',
      }

      // Submit incident report
      await reportIncident({
        payload: {
          type: selectedType.toLowerCase().replace(/\s+/g, '_'),
          description: notes.trim(),
          incident_location: {
            address: 'Camera Zone - Access Control',
            region: 'Zone 3',
          },
          severity: severityMap[selectedPriority],
          media_urls: capturedImage || '',
        },
      }).unwrap()

      // Send alerts to selected targets
      const alertPromises = []
      if (targets.qrf) {
        alertPromises.push(
          createBroadcast({
            title: `L${selectedPriority} Alert: ${selectedType}`,
            type: 'text',
            message: `PRIORITY ${selectedPriority}: ${selectedType} incident reported. ${notes.trim()}`,
          }).unwrap()
        )
      }

      if (targets.admin) {
        alertPromises.push(
          createBroadcast({
            title: `Admin Alert: ${selectedType}`,
            type: 'text',
            message: `Admin notification - ${selectedType}: ${notes.trim()}`,
          }).unwrap()
        )
      }

      if (targets.me) {
        alertPromises.push(
          createBroadcast({
            title: `M&E Alert: ${selectedType}`,
            type: 'text',
            message: `M&E Team - Monitor: ${selectedType}: ${notes.trim()}`,
          }).unwrap()
        )
      }

      if (targets.gideon) {
        alertPromises.push(
          createBroadcast({
            title: `Gideon Alert: ${selectedType}`,
            type: 'text',
            message: `Supervisor notification - ${selectedType}: ${notes.trim()}`,
          }).unwrap()
        )
      }

      await Promise.all(alertPromises)

      Alert.alert(
        'Success',
        'Incident report submitted and alerts sent successfully.',
        [{ text: 'OK', onPress: () => router.back() }]
      )
    } catch (error: any) {
      Alert.alert(
        'Error',
        error.data?.message ||
          'Failed to submit incident report. Please try again.'
      )
    }
  }

  const handleSaveDraft = () => {
    Alert.alert('Draft Saved', 'Your incident report has been saved as a draft.')
  }

  if (isCameraVisible) {
    return (
      <SafeAreaView style={styles.cameraContainer}>
        <CameraView style={styles.camera} ref={cameraRef}>
          <View style={styles.cameraControls}>
            <TouchableOpacity
              style={styles.closeButton}
              onPress={() => setIsCameraVisible(false)}
            >
              <Ionicons name="close" size={28} color="#FFFFFF" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.captureButton}
              onPress={takePicture}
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
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.cameraFeedCard}>
          <Image
            source={{
              uri:
                capturedImage ||
                'https://i.imgur.com/gTf9q9r.jpeg',
            }}
            style={styles.cameraImage}
          />
          <View style={styles.liveBadge}>
            <Text style={styles.liveText}>LIVE</Text>
          </View>
          <View style={styles.recordingBadge}>
            <Text style={styles.recordingText}>RECORDING</Text>
          </View>
          <View style={styles.cameraInfoOverlay}>
            <Text style={styles.cameraInfoText}>
              Camera: Parking B - Zone 3
            </Text>
            <Text style={styles.cameraInfoText}>
              {capturedImage ? 'Snapshot Captured' : 'Duration: 00:02:15'}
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
          <View style={styles.mediaButtonsRow}>
            <TouchableOpacity
              style={styles.mediaButtonPrimary}
              onPress={handleCapturePhoto}
            >
              <Ionicons name="camera-outline" size={20} color="#FFFFFF" />
              <Text style={styles.mediaButtonTextPrimary}>
                {capturedImage ? 'Retake Photo' : 'Capture Snapshot'}
              </Text>
            </TouchableOpacity>
          </View>
          {capturedImage && (
            <View style={styles.attachmentRow}>
              <Ionicons name="attach" size={22} color="#3B82F6" />
              <Text style={styles.attachmentText}>snapshot_captured.jpg</Text>
              <TouchableOpacity onPress={() => setCapturedImage(null)}>
                <Ionicons name="trash-outline" size={22} color="#EF4444" />
              </TouchableOpacity>
            </View>
          )}
        </Section>

        <Section title="Custom Notes">
          <TextInput
            style={styles.notesInput}
            placeholder="Describe the incident details, location specifics, people involved, etc."
            multiline
            value={notes}
            onChangeText={setNotes}
            maxLength={500}
          />
          <Text style={styles.charCount}>{notes.length}/500</Text>
        </Section>

        <Section title="Priority Level">
          {priorityLevels.map((level) => (
            <PriorityLevelRow
              key={level.level}
              level={level}
              isSelected={selectedPriority === level.level}
              onPress={() => setSelectedPriority(level.level)}
            />
          ))}
        </Section>

        <Section title="Escalation Targets">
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
        </Section>

        <View style={styles.bottomActions}>
          <TouchableOpacity
            style={[
              styles.submitButton,
              isLoading && styles.submitButtonDisabled,
            ]}
            onPress={handleSubmit}
            disabled={isLoading}
          >
            {isLoading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="send" size={20} color="#FFFFFF" />
                <Text style={styles.submitButtonText}>
                  Submit Incident Report
                </Text>
              </>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.draftButton}
            onPress={handleSaveDraft}
            disabled={isLoading}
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
  container: { backgroundColor: '#F9FAFB', padding: 16 },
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
    color: '#FFFFFF',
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
  cameraFeedCard: {
    height: 200,
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cameraImage: { width: '100%', height: '100%' },
  liveBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: '#EF4444',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  liveText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 11 },
  recordingBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: '#EF4444',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  recordingText: { color: '#FFFFFF', fontWeight: 'bold', fontSize: 11 },
  cameraInfoOverlay: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    backgroundColor: 'rgba(0,0,0,0.5)',
    padding: 8,
    borderRadius: 8,
  },
  cameraInfoText: { color: '#FFFFFF', fontSize: 13 },
  section: { marginBottom: 16 },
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
    backgroundColor: theme.colors.card,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  typeButton: {
    width: '48%',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 8,
  },
  typeButtonSelected: { backgroundColor: '#DBEAFE', borderColor: '#3B82F6' },
  typeButtonText: { fontWeight: '600', color: theme.colors.textSecondary },
  typeButtonTextSelected: { color: '#3B82F6' },
  mediaButtonsRow: { flexDirection: 'row', gap: 12 },
  mediaButtonPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#3B82F6',
    paddingVertical: 12,
    borderRadius: 8,
  },
  mediaButtonSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#10B981',
    paddingVertical: 12,
    borderRadius: 8,
  },
  mediaButtonTextPrimary: { color: '#FFFFFF', fontWeight: 'bold' },
  attachmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.card,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginTop: 12,
  },
  attachmentText: { flex: 1, fontWeight: '500', color: theme.colors.text },
  notesInput: {
    backgroundColor: theme.colors.card,
    height: 120,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 16,
    textAlignVertical: 'top',
    fontSize: 16,
  },
  charCount: {
    alignSelf: 'flex-end',
    color: theme.colors.textSecondary,
    marginTop: 4,
    fontSize: 12,
  },
  priorityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  priorityRowSelected: { borderWidth: 2, borderColor: '#3B82F6' },
  radioButton: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: theme.colors.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  radioButtonActive: { borderColor: '#3B82F6' },
  radioButtonInner: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#3B82F6' },
  priorityInfo: { flex: 1 },
  priorityTitleContainer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  levelBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  levelBadgeText: { fontWeight: 'bold', fontSize: 11 },
  priorityTitle: { fontSize: 15, fontWeight: 'bold', color: theme.colors.text },
  prioritySubtitle: { color: theme.colors.textSecondary },
  checkboxContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    backgroundColor: theme.colors.card,
    paddingHorizontal: 16,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: theme.colors.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  checkboxActive: { backgroundColor: '#3B82F6', borderColor: '#3B82F6' },
  checkboxInfo: { flex: 1, marginLeft: 8 },
  checkboxLabel: { fontSize: 16, fontWeight: '600' },
  checkboxSubtitle: { color: theme.colors.textSecondary, fontSize: 13 },
  bottomActions: { marginTop: 16 },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#3B82F6',
    paddingVertical: 16,
    borderRadius: 12,
  },
  submitButtonDisabled: { backgroundColor: '#93C5FD' },
  submitButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: 'bold' },
  draftButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.card,
    paddingVertical: 14,
    borderRadius: 12,
    marginTop: 12,
  },
  draftButtonText: { color: theme.colors.textSecondary, fontSize: 16, fontWeight: 'bold' },
  // Camera styles
  cameraContainer: { flex: 1, backgroundColor: '#000' },
  camera: { flex: 1 },
  cameraControls: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'flex-end',
    padding: 20,
  },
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
    backgroundColor: theme.colors.card,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 40,
  },
  captureButtonInner: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: theme.colors.card,
    borderWidth: 3,
    borderColor: '#3B82F6',
  },
})


export default IncidentTaggingScreen
