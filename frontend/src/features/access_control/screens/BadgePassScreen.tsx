import React, { useState , useMemo} from 'react'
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
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { User } from '../../../types'
import { router } from 'expo-router'
import * as ImagePicker from 'expo-image-picker'
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker'
import {
  useCreateVipPassMutation,
  useGetVipPassesQuery,
  useGetLostPassRequestsQuery,
  useApproveLostPassRequestMutation,
  useRejectLostPassRequestMutation,
} from '../../../state/features/apiSlice'
import { useTheme } from '../../../theme/ThemeContext';
import type { AppTheme } from '../../../theme/theme';


// --- Constants ---
const AVAILABLE_ZONES = [
  'Zone A',
  'Zone B', 
  'Zone C',
  'Zone D',
  'VIP Area',
  'Main Entrance',
  'Parking',
  'Command Center',
]

const ACCESS_LEVELS = [
  { value: 'VIP', label: 'VIP', color: '#F59E0B' },
  { value: 'SPECIAL', label: 'Special Access', color: '#8B5CF6' },
  { value: 'ALL_ACCESS', label: 'All Access', color: '#10B981' },
]

const BadgePassScreen = () => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  // --- Sub-components moved inside for styles/theme access ---
  const Header = ({ user }: { user: User | null }) => (
    <View style={styles.header}>
      <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
        <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>VIP Management</Text>
      <View style={styles.headerRight}>
        <Image source={{ uri: user?.avatar }} style={styles.headerAvatar} />
      </View>
    </View>
  )

  const Section = ({
    title,
    icon,
    children,
  }: {
    title: string
    icon: keyof typeof Ionicons.glyphMap
    children: React.ReactNode
  }) => (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Ionicons name={icon} size={22} color={theme.colors.textSecondary} />
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      <View style={styles.card}>{children}</View>
    </View>
  )

  const PhotoCapture = ({
    photo,
    onCapture,
    label,
  }: {
    photo: string | null
    onCapture: (base64: string) => void
    label: string
  }) => {
    const [loading, setLoading] = useState(false)

    const takePhoto = async () => {
      setLoading(true)
      try {
        const { status } = await ImagePicker.requestCameraPermissionsAsync()
        if (status !== 'granted') {
          Alert.alert('Permission Required', 'Camera permission is needed to capture photos.')
          return
        }

        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: ImagePicker.MediaTypeOptions.Images,
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.5,
          base64: true,
        })

        if (!result.canceled && result.assets[0].base64) {
          onCapture(`data:image/jpeg;base64,${result.assets[0].base64}`)
        }
      } catch (error) {
        Alert.alert('Error', 'Failed to capture photo.')
      } finally {
        setLoading(false)
      }
    }

    return (
      <View style={styles.photoSection}>
        <Text style={styles.label}>{label}</Text>
        {photo ? (
          <View style={styles.photoPreviewContainer}>
            <Image source={{ uri: photo }} style={styles.photoPreview} />
            <TouchableOpacity
              style={styles.removePhotoButton}
              onPress={() => onCapture('')}
            >
              <Ionicons name="close-circle" size={24} color="#EF4444" />
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity
            style={[styles.photoButton, loading && styles.photoButtonDisabled]}
            onPress={takePhoto}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator size="small" color="#3B82F6" />
            ) : (
              <>
                <Ionicons name="camera-outline" size={20} color="#3B82F6" />
                <Text style={styles.photoButtonText}>Capture Photo</Text>
              </>
            )}
          </TouchableOpacity>
        )}
      </View>
    )
  }

  const DateTimePickerField = ({
    value,
    onChange,
    label,
  }: {
    value: Date
    onChange: (date: Date) => void
    label: string
  }) => {
    const [show, setShow] = useState(false)

    const onDateChange = (event: DateTimePickerEvent, selectedDate?: Date) => {
      setShow(false)
      if (selectedDate) {
        onChange(selectedDate)
      }
    }

    return (
      <View style={styles.dateTimeContainer}>
        <Text style={styles.label}>{label}</Text>
        <TouchableOpacity style={styles.dateTimeButton} onPress={() => setShow(true)}>
          <Ionicons name="calendar-outline" size={20} color="#F59E0B" />
          <Text style={styles.dateTimeText}>{value.toLocaleString()}</Text>
        </TouchableOpacity>
        {show && (
          <DateTimePicker
            value={value}
            mode="datetime"
            onChange={onDateChange}
          />
        )}
      </View>
    )
  }

  const { user } = useSelector((state: RootState) => state.auth)

  // VIP Pass form state
  const [vipFirstName, setVipFirstName] = useState('')
  const [vipLastName, setVipLastName] = useState('')
  const [vipContact, setVipContact] = useState('')
  const [vipAccessLevel, setVipAccessLevel] = useState<'VIP' | 'SPECIAL' | 'ALL_ACCESS'>('VIP')
  const [vipPhoto, setVipPhoto] = useState<string | null>(null)
  const [vipStartTime, setVipStartTime] = useState(new Date())
  const [vipEndTime, setVipEndTime] = useState(() => {
    const date = new Date()
    date.setDate(date.getDate() + 1)
    return date
  })

  // API hooks
  const [createVipPass, { isLoading: isCreatingVip }] = useCreateVipPassMutation()
  const { data: vipPasses } = useGetVipPassesQuery()
  const { data: lostPassRequests = [] } = useGetLostPassRequestsQuery({})
  const [approveLostPassRequest] = useApproveLostPassRequestMutation()
  const [rejectLostPassRequest] = useRejectLostPassRequestMutation()

  const handleGenerateVIPPass = async () => {
    if (!vipFirstName.trim() || !vipLastName.trim() || !vipContact.trim()) {
      Alert.alert('Error', 'Please fill in required fields.')
      return
    }

    try {
      const payload = {
        first_name: vipFirstName.trim(),
        last_name: vipLastName.trim(),
        contact: vipContact.trim(),
        photo: vipPhoto || undefined,
        access_level: vipAccessLevel,
        area_access: ['VIP Area'], // Default for VIP management
        start_time: vipStartTime.toISOString(),
        end_time: vipEndTime.toISOString(),
      }

      const result = await createVipPass(payload).unwrap()

      Alert.alert(
        'Success',
        `VIP pass generated successfully.\nPass Number: ${result.pass_number}`,
        [{ text: 'OK', onPress: () => router.back() }]
      )
    } catch (error: any) {
      Alert.alert('Error', error.data?.message || 'Failed to generate pass.')
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <Header user={user} />
      <ScrollView contentContainerStyle={styles.container}>
        <Section title="New VIP Registration" icon="star-outline">
          <Text style={styles.label}>First Name</Text>
          <TextInput
            style={styles.input}
            placeholder="First name"
            value={vipFirstName}
            onChangeText={setVipFirstName}
          />
          
          <Text style={styles.label}>Last Name</Text>
          <TextInput
            style={styles.input}
            placeholder="Last name"
            value={vipLastName}
            onChangeText={setVipLastName}
          />
          
          <Text style={styles.label}>Contact Information</Text>
          <TextInput
            style={styles.input}
            placeholder="Phone or email"
            value={vipContact}
            onChangeText={setVipContact}
          />
          
          <Text style={styles.label}>Access Level</Text>
          <View style={styles.accessLevelGrid}>
            {ACCESS_LEVELS.map((level) => (
              <TouchableOpacity
                key={level.value}
                style={[
                  styles.accessLevelButton,
                  vipAccessLevel === level.value && {
                    backgroundColor: level.color + '20',
                    borderColor: level.color,
                  },
                ]}
                onPress={() => setVipAccessLevel(level.value as any)}
              >
                <Text
                  style={[
                    styles.accessLevelText,
                    vipAccessLevel === level.value && { color: level.color, fontWeight: '600' },
                  ]}
                >
                  {level.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          
          <DateTimePickerField
            label="Valid From"
            value={vipStartTime}
            onChange={setVipStartTime}
          />
          <DateTimePickerField
            label="Valid Until"
            value={vipEndTime}
            onChange={setVipEndTime}
          />
          
          <PhotoCapture
            label="VIP Photo"
            photo={vipPhoto}
            onCapture={setVipPhoto}
          />
          
          <TouchableOpacity
            style={[styles.generateButton, isCreatingVip && styles.generateButtonDisabled]}
            onPress={handleGenerateVIPPass}
            disabled={isCreatingVip}
          >
            {isCreatingVip ? (
              <ActivityIndicator color="#78350F" />
            ) : (
              <>
                <Ionicons name="sparkles-outline" size={20} color="#78350F" />
                <Text style={styles.generateButtonText}>Generate VIP Pass</Text>
              </>
            )}
          </TouchableOpacity>
        </Section>

        {lostPassRequests.length > 0 && (
          <Section title="Lost Pass Requests" icon="search-outline">
            {lostPassRequests.map((item: any) => (
              <View key={item.id} style={styles.lostPassItem}>
                <View style={styles.lostPassInfo}>
                  <Text style={styles.lostPassName}>{item.pass_number}</Text>
                  <Text style={styles.lostPassDetails}>{item.contact_info}</Text>
                </View>
                <View style={styles.lostPassActions}>
                  <TouchableOpacity onPress={() => approveLostPassRequest({ id: item.id, payload: { notes: 'Approved' } })}>
                    <Ionicons name="checkmark-circle" size={32} color="#10B981" />
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </Section>
        )}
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
  headerTitle: { flex: 1, fontSize: 20, fontWeight: 'bold', color: '#FFFFFF' },
  headerRight: { flexDirection: 'row', alignItems: 'center' },
  headerAvatar: { width: 40, height: 40, borderRadius: 20 },
  section: { marginBottom: 16 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: '#1F2937' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 16, borderWidth: 1, borderColor: '#E5E7EB' },
  label: { fontSize: 14, fontWeight: '600', color: '#374151', marginBottom: 8, marginTop: 12 },
  input: { backgroundColor: '#F9FAFB', borderRadius: 8, padding: 12, fontSize: 16, marginBottom: 8, borderWidth: 1, borderColor: '#E5E7EB' },
  photoSection: { marginTop: 8, marginBottom: 16 },
  photoButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, borderRadius: 8, borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#F9FAFB' },
  photoButtonDisabled: { opacity: 0.6 },
  photoButtonText: { fontWeight: '600', color: '#3B82F6' },
  photoPreviewContainer: { alignItems: 'center' },
  photoPreview: { width: 120, height: 120, borderRadius: 60, borderWidth: 3, borderColor: '#3B82F6' },
  removePhotoButton: { position: 'absolute', top: 0, right: '35%', backgroundColor: '#FFFFFF', borderRadius: 12 },
  dateTimeContainer: { marginBottom: 16 },
  dateTimeButton: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#F9FAFB', padding: 12, borderRadius: 8, borderWidth: 1, borderColor: '#E5E7EB' },
  dateTimeText: { fontSize: 14, color: '#111827' },
  accessLevelGrid: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginBottom: 16 },
  accessLevelButton: { flex: 1, paddingVertical: 12, borderRadius: 8, borderWidth: 1, borderColor: '#E5E7EB', alignItems: 'center', backgroundColor: '#F9FAFB' },
  accessLevelText: { fontSize: 12, color: '#4B5563' },
  generateButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FBBF24', paddingVertical: 14, borderRadius: 8, gap: 8, marginTop: 16 },
  generateButtonDisabled: { backgroundColor: '#FDE68A' },
  generateButtonText: { color: '#78350F', fontWeight: 'bold', fontSize: 16 },
  lostPassItem: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F3F4F6', alignItems: 'center' },
  lostPassInfo: {},
  lostPassName: { fontSize: 16, fontWeight: 'bold' },
  lostPassDetails: { color: '#6B7280', marginTop: 2 },
  lostPassActions: { flexDirection: 'row' },
})


export default BadgePassScreen
