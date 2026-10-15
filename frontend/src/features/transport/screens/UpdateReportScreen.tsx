import React, { useState , useMemo} from 'react'
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Switch,
  Alert,
  ActivityIndicator,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import * as ImagePicker from 'expo-image-picker'
import * as FileSystem from 'expo-file-system'
import * as Location from 'expo-location'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { router, useLocalSearchParams } from 'expo-router'

import {
  useSubmitCoordinatorDataMutation,
  useGetTransportRouteByIdQuery,
  useSubmitTransportMessageMutation,
  useGetMyAssignedRouteQuery,
} from '../../../state/features/apiSlice'
import { TourTarget } from '../../tutor/TourTarget';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import { canPerformTransportAction, canCoordinatorAccessRoute } from '../utils/transportPermissions'


// --- Types ---
type TagType = 'info' | 'urgent'

// --- Reusable Components ---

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

const ToggleRow = ({
  label,
  value,
  onValueChange,
  icon,
}: {
  label: string
  value: boolean
  onValueChange: (value: boolean) => void
  icon: keyof typeof Ionicons.glyphMap
}) => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.toggleRow}>
    <View style={styles.toggleRowLeft}>
      <Ionicons name={icon} size={20} color={value ? theme.colors.success : theme.colors.textSecondary} />
      <Text style={styles.toggleLabel}>{label}</Text>
    </View>
    <Switch
      value={value}
      onValueChange={onValueChange}
      // '#A7F3D0' is a light mint tint with no matching theme token — deliberately left as a literal
      trackColor={{ false: theme.colors.border, true: '#A7F3D0' }}
      thumbColor={value ? theme.colors.success : theme.colors.inactive}
    />
  </View>
  );
}

const TagButton = ({
  label,
  isActive,
  onPress,
  type,
}: {
  label: string
  isActive: boolean
  onPress: () => void
  type: TagType
}) => {
  const theme = useAppTheme();
  const activeStyles = {
    info: { bg: theme.colors.info, text: theme.colors.white },
    urgent: { bg: theme.colors.error, text: theme.colors.white },
  }

  // '#DBEAFE' and '#FEE2E2' are light tint backgrounds with no matching theme
  // token (the theme has no "light info" / "light error" tint) — deliberately left as literals
  const inactiveStyles = {
    info: { bg: '#DBEAFE', text: theme.colors.info },
    urgent: { bg: '#FEE2E2', text: theme.colors.error },
  }

  const styles = isActive ? activeStyles[type] : inactiveStyles[type]

  return (
    <TouchableOpacity
      style={[tagStyles.button, { backgroundColor: styles.bg }]}
      onPress={onPress}
      accessibilityLabel={label}
      accessibilityRole="button"
    >
      <Text style={[tagStyles.text, { color: styles.text }]}>{label}</Text>
    </TouchableOpacity>
  )
}

const tagStyles = StyleSheet.create({
  button: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    marginRight: 12,
  },
  text: {
    fontSize: 14,
    fontWeight: '600',
  },
})

// --- Main Screen Component ---
const UpdateReportScreen = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { selectedRole } = useSelector((state: RootState) => state.auth)
  const { routeId } = useLocalSearchParams<{ routeId: string }>()
  const parsedRouteId = routeId ? parseInt(routeId, 10) : 0

  const { data: routeData } = useGetTransportRouteByIdQuery(parsedRouteId, {
    skip: !parsedRouteId,
  })

  // Coordinators only ever have one active assignment — this is the
  // authoritative source of "my actual assigned route" (not just whatever
  // routeId happens to be in the URL).
  const { data: assignedRoute } = useGetMyAssignedRouteQuery(undefined, {
    skip: selectedRole !== 'transport_coordinator',
  })

  const [submitCoordinatorData, { isLoading: isSubmitting }] = useSubmitCoordinatorDataMutation()
  const [submitMessage] = useSubmitTransportMessageMutation()

  // Check permissions
  // C18b: was user?.role everywhere here, not selectedRole - same mistake as
  // C18 (checking the frozen, first-listed role instead of the one actually
  // picked right now).
  const canSubmitData = canPerformTransportAction(selectedRole || null, 'canSubmitFieldData')
  const canAccessRoute = canCoordinatorAccessRoute(selectedRole || null, parsedRouteId, assignedRoute?.route_id)

  // Redirect if user doesn't have permission
  React.useEffect(() => {
    if (!canSubmitData || (selectedRole === 'transport_coordinator' && !canAccessRoute)) {
      Alert.alert('Access Denied', 'You do not have permission to update this route.', [
        { text: 'OK', onPress: () => router.back() }
      ])
    }
  }, [canSubmitData, canAccessRoute, selectedRole])

  const route = routeData?.route
  const routeCode = route ? `KSF-${String(route.id).padStart(4, '0')}` : ''
  const routeName = route?.name || 'Unknown Route'

  // Mission Status State
  const [missionStatus, setMissionStatus] = useState<"active" | "planned" | "loading" | "pickup_done" | "return" | "completed">(
    route?.status && route.status !== 'paused' ? route.status : 'active'
  )

  const statusOptions: { label: string, value: "active" | "planned" | "loading" | "pickup_done" | "return" | "completed", icon: keyof typeof Ionicons.glyphMap }[] = [
    { label: 'Standby', value: 'planned', icon: 'pause-circle' },
    { label: 'Loading', value: 'loading', icon: 'bus' },
    { label: 'In Transit', value: 'active', icon: 'navigate' },
    { label: 'At Venue', value: 'pickup_done', icon: 'checkmark-done-circle' },
    { label: 'Return Trip', value: 'return', icon: 'repeat' },
    { label: 'Completed', value: 'completed', icon: 'flag' },
  ]

  // Form state
  const [updateDetails, setUpdateDetails] = useState('')
  const [confirmedCount, setConfirmedCount] = useState('')
  const [sendToDispatcher, setSendToDispatcher] = useState(true)
  const [includeLocation, setIncludeLocation] = useState(false)
  const [attachPhoto, setAttachPhoto] = useState(false)
  const [selectedTag, setSelectedTag] = useState<TagType>('info')
  const [attachedFile, setAttachedFile] = useState<{
    uri: string
    type: string
    mimeType: string
    fileName: string
    size: number
  } | null>(null)

  const handleAttachFile = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 0.7,
        allowsEditing: false,
      })

      if (!result.canceled) {
        const file = result.assets[0]
        const fileSizeInMB = (file.fileSize || 0) / (1024 * 1024)

        // Check 1MB file size limit
        if (fileSizeInMB > 1) {
          Alert.alert('File Too Large', 'Please select an image smaller than 1MB')
          return
        }

        setAttachedFile({
          uri: file.uri,
          // file.type is expo-image-picker's asset category
          // ('image'|'video'|...), not a MIME type — keep it separate from
          // the real MIME type used for upload.
          type: file.type || 'image',
          mimeType: file.mimeType || 'image/jpeg',
          fileName: file.fileName || `photo-${Date.now()}.jpg`,
          size: file.fileSize || 0,
        })
      }
    } catch {
      Alert.alert('Error', 'Failed to pick image')
    }
  }

  const handleCancel = () => {
    router.back()
  }

  const handleSendReport = async () => {
    if (!canSubmitData) {
      Alert.alert('Error', 'You do not have permission to submit reports')
      return
    }

    if (!updateDetails.trim() && !confirmedCount.trim()) {
      Alert.alert('Error', 'Please enter update details or confirmed count')
      return
    }

    const confirmedLiveCount = parseInt(confirmedCount, 10) || 0
    const issueFlags = selectedTag === 'urgent' ? 'Urgent issue reported' : 'None'

    try {
      if (confirmedCount.trim() || missionStatus !== route?.status) {
        let photoBase64: string | undefined
        if (attachPhoto && attachedFile) {
          const base64 = await FileSystem.readAsStringAsync(attachedFile.uri, { encoding: FileSystem.EncodingType.Base64 })
          photoBase64 = `data:${attachedFile.mimeType};base64,${base64}`
        }

        let latitude: number | undefined
        let longitude: number | undefined
        if (includeLocation) {
          const { status } = await Location.requestForegroundPermissionsAsync()
          if (status === 'granted') {
            const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
            latitude = position.coords.latitude
            longitude = position.coords.longitude
          } else {
            Alert.alert('Location Unavailable', 'Location permission was denied — sending the report without it.')
          }
        }

        await submitCoordinatorData({
          routeId: parsedRouteId,
          payload: {
            confirmed_live_count: confirmedLiveCount,
            route_status: missionStatus,
            issue_flags: issueFlags,
            notes: updateDetails.trim() || undefined,
            photo_base64: photoBase64,
            latitude,
            longitude,
          },
        }).unwrap()
      }

      if (sendToDispatcher && updateDetails.trim()) {
        await submitMessage({
          route_id: parsedRouteId,
          type: selectedTag,
          content: updateDetails.trim(),
        }).unwrap()
      }

      Alert.alert('Success', 'Report sent successfully', [
        { text: 'OK', onPress: () => router.back() },
      ])
    } catch {
      Alert.alert('Error', 'Failed to send report. Please try again.')
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.routeHeaderCard}>
          <Text style={styles.routeHeaderCode}>{routeCode}</Text>
          <Text style={styles.routeHeaderName}>{routeName}</Text>
        </View>

        <Section title="Current Mission Stage">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.statusScroll} keyboardShouldPersistTaps="handled">
            {statusOptions.map((opt) => (
              <TouchableOpacity
                key={opt.value}
                style={[
                  styles.statusOption,
                  missionStatus === opt.value && { borderColor: theme.colors.primary, backgroundColor: theme.colors.primary + '10' }
                ]}
                onPress={() => setMissionStatus(opt.value)}
                accessibilityLabel={`Set mission stage to ${opt.label}`}
                accessibilityRole="button"
              >
                <Ionicons 
                  name={opt.icon as any} 
                  size={20} 
                  color={missionStatus === opt.value ? theme.colors.primary : theme.colors.textSecondary} 
                />
                <Text style={[
                  styles.statusOptionLabel,
                  missionStatus === opt.value && { color: theme.colors.primary, fontWeight: '700' }
                ]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </Section>

        <Section title="Confirmed Count">
          <TourTarget id="trn.confirmed_count"><View style={styles.countInputContainer}>
            <TextInput
              style={styles.countInput}
              placeholder="Enter confirmed passenger count..."
              placeholderTextColor={theme.colors.textSecondary}
              keyboardType="number-pad"
              value={confirmedCount}
              onChangeText={setConfirmedCount}
            />
            <Text style={styles.countLabel}>passengers</Text>
          </View></TourTarget>
        </Section>

        <Section title="Update Details">
          <View style={styles.inputContainer}>
            <TextInput
              style={styles.textInput}
              placeholder="E.g. Extra riders, delay, issue at pickup point..."
              placeholderTextColor={theme.colors.textSecondary}
              multiline
              numberOfLines={6}
              value={updateDetails}
              onChangeText={setUpdateDetails}
              textAlignVertical="top"
            />
            <TouchableOpacity
              style={styles.attachButton}
              onPress={handleAttachFile}
              accessibilityLabel="Attach photo"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="attach" size={24} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>
        </Section>

        <View style={styles.optionsCard}>
          <ToggleRow
            label="Send to Dispatcher"
            value={sendToDispatcher}
            onValueChange={setSendToDispatcher}
            icon="checkmark-circle"
          />
          <View style={styles.divider} />
          <ToggleRow
            label="Include Location"
            value={includeLocation}
            onValueChange={setIncludeLocation}
            icon="checkmark-circle"
          />
          <View style={styles.divider} />
          <ToggleRow
            label="Attach Photo"
            value={attachPhoto}
            onValueChange={setAttachPhoto}
            icon="checkmark-circle"
          />
        </View>

        <View style={styles.tagSection}>
          <Text style={styles.tagLabel}>Tag as:</Text>
          <View style={styles.tagButtons}>
            <TagButton
              label="INFO"
              isActive={selectedTag === 'info'}
              onPress={() => setSelectedTag('info')}
              type="info"
            />
            <View style={styles.tagDot} />
            <TagButton
              label="URGENT"
              isActive={selectedTag === 'urgent'}
              onPress={() => setSelectedTag('urgent')}
              type="urgent"
            />
          </View>
        </View>

        {attachedFile && (
          <View style={styles.attachedFilePreview}>
            <View style={styles.attachedFileInfo}>
              <Ionicons name="image" size={20} color={theme.colors.success} />
              <View style={styles.attachedFileDetails}>
                <Text style={styles.attachedFileName}>{attachedFile.fileName}</Text>
                <Text style={styles.attachedFileSize}>{(attachedFile.size / 1024).toFixed(0)} KB</Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={() => setAttachedFile(null)}
              style={styles.attachedFileRemove}
              accessibilityLabel={`Remove attached file ${attachedFile.fileName}`}
              accessibilityRole="button"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close-circle" size={24} color={theme.colors.error} />
            </TouchableOpacity>
          </View>
        )}

        <TourTarget id="trn.send_report"><View style={styles.actionButtons}>
          <TouchableOpacity
            style={styles.cancelButton}
            onPress={handleCancel}
            disabled={isSubmitting}
            accessibilityLabel="Cancel"
            accessibilityRole="button"
          >
            <Text style={styles.cancelButtonText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.sendButton,
              isSubmitting && styles.sendButtonDisabled,
            ]}
            onPress={handleSendReport}
            disabled={isSubmitting}
            accessibilityLabel="Send Report"
            accessibilityRole="button"
          >
            {isSubmitting ? (
              <ActivityIndicator color={theme.colors.white} size="small" />
            ) : (
              <>
                <Ionicons name="send" size={18} color={theme.colors.white} />
                <Text style={styles.sendButtonText}>Send Report</Text>
              </>
            )}
          </TouchableOpacity>
        </View></TourTarget>
      </ScrollView>
    </SafeAreaView>
  )
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    backgroundColor: theme.colors.background,
    paddingBottom: 40,
    flexGrow: 1,
  },
  section: {
    marginHorizontal: 16,
    marginTop: 20,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 12,
  },
  countInputContainer: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  countInput: {
    flex: 1,
    fontSize: 16,
    color: theme.colors.text,
  },
  countLabel: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginLeft: 8,
  },
  inputContainer: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    position: 'relative',
  },
  textInput: {
    padding: 16,
    paddingRight: 48,
    fontSize: 15,
    color: theme.colors.text,
    minHeight: 140,
    lineHeight: 22,
  },
  attachButton: {
    position: 'absolute',
    top: 12,
    right: 12,
    padding: 4,
  },
  optionsCard: {
    backgroundColor: theme.colors.card,
    marginHorizontal: 16,
    marginTop: 20,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingVertical: 4,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  toggleRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  toggleLabel: {
    fontSize: 15,
    fontWeight: '500',
    color: theme.colors.text,
  },
  divider: {
    height: 1,
    backgroundColor: theme.colors.border,
    marginHorizontal: 16,
  },
  tagSection: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 24,
    backgroundColor: theme.colors.card,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  tagLabel: {
    fontSize: 15,
    fontWeight: '500',
    color: theme.colors.text,
    marginRight: 16,
  },
  tagButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  tagDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.colors.success,
    marginRight: 12,
  },
  actionButtons: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 32,
    gap: 12,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: theme.colors.card,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cancelButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.text,
  },
  sendButton: {
    flex: 2,
    // '#8B5CF6' is a deliberate violet accent distinct from theme.colors.primary,
    // with no matching semantic token — left as a literal intentionally
    backgroundColor: '#8B5CF6',
    paddingVertical: 16,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  sendButtonDisabled: {
    opacity: 0.7,
  },
  sendButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.white,
  },
  routeHeaderCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 16,
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 20,
  },
  routeHeaderCode: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.textSecondary,
    marginBottom: 4,
  },
    routeHeaderName: {
      fontSize: 18,
      fontWeight: '700',
      color: theme.colors.text,
    },
    statusScroll: {
      paddingRight: 16,
      gap: 10,
    },
    statusOption: {
      backgroundColor: theme.colors.card,
      borderWidth: 1,
      borderColor: theme.colors.border,
      borderRadius: 12,
      paddingHorizontal: 16,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minWidth: 120,
    },
    statusOptionLabel: {
      fontSize: 13,
      color: theme.colors.textSecondary,
    },
    attachedFilePreview: {
    backgroundColor: theme.colors.card,
    marginHorizontal: 16,
    marginTop: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  attachedFileInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 12,
  },
  attachedFileDetails: {
    flex: 1,
  },
  attachedFileName: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
  },
  attachedFileSize: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  attachedFileRemove: {
    padding: 8,
  },
})

export default UpdateReportScreen
