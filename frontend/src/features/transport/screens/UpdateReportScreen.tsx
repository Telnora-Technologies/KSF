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
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { User } from '../../../types'
import { router, useLocalSearchParams } from 'expo-router'

import {
  useSubmitCoordinatorDataMutation,
  useGetTransportRouteByIdQuery,
} from '../../../state/features/apiSlice'
import { useTheme } from '../../../theme/ThemeContext';
import type { AppTheme } from '../../../theme/theme';


// --- Types ---
type TagType = 'info' | 'urgent'

// --- Reusable Components ---

const Header = ({ routeCode, routeName }: { routeCode: string; routeName: string }) => {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.header}>
    <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
      <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
    </TouchableOpacity>
    <View style={styles.headerContent}>
      <Text style={styles.headerTitle}>Update / Report</Text>
      <Text style={styles.headerSubtitle}>
        {routeCode} {routeName}
      </Text>
    </View>
  </View>
  );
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
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
  <View style={styles.toggleRow}>
    <View style={styles.toggleRowLeft}>
      <Ionicons name={icon} size={20} color={value ? '#10B981' : theme.colors.textSecondary} />
      <Text style={styles.toggleLabel}>{label}</Text>
    </View>
    <Switch
      value={value}
      onValueChange={onValueChange}
      trackColor={{ false: '#E5E7EB', true: '#A7F3D0' }}
      thumbColor={value ? '#10B981' : '#9CA3AF'}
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
  const activeStyles = {
    info: { bg: '#3B82F6', text: '#FFFFFF' },
    urgent: { bg: '#EF4444', text: '#FFFFFF' },
  }

  const inactiveStyles = {
    info: { bg: '#DBEAFE', text: '#3B82F6' },
    urgent: { bg: '#FEE2E2', text: '#EF4444' },
  }

  const styles = isActive ? activeStyles[type] : inactiveStyles[type]

  return (
    <TouchableOpacity
      style={[tagStyles.button, { backgroundColor: styles.bg }]}
      onPress={onPress}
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
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useSelector((state: RootState) => state.auth)
  const { routeId } = useLocalSearchParams<{ routeId: string }>()
  const parsedRouteId = routeId ? parseInt(routeId, 10) : 0

  const { data: routeData } = useGetTransportRouteByIdQuery(parsedRouteId, {
    skip: !parsedRouteId,
  })

  const [submitCoordinatorData, { isLoading: isSubmitting }] = useSubmitCoordinatorDataMutation()

  const route = routeData?.route
  const routeCode = route ? `KSF-${String(route.id).padStart(4, '0')}` : ''
  const routeName = route?.name || 'Unknown Route'

  // Form state
  const [updateDetails, setUpdateDetails] = useState('')
  const [confirmedCount, setConfirmedCount] = useState('')
  const [sendToDispatcher, setSendToDispatcher] = useState(true)
  const [includeLocation, setIncludeLocation] = useState(false)
  const [attachPhoto, setAttachPhoto] = useState(false)
  const [selectedTag, setSelectedTag] = useState<TagType>('info')

  const handleAttachFile = () => {
    Alert.alert('Attach File', 'File picker would open here')
  }

  const handleCancel = () => {
    router.back()
  }

  const handleSendReport = async () => {
    if (!updateDetails.trim() && !confirmedCount.trim()) {
      Alert.alert('Error', 'Please enter update details or confirmed count')
      return
    }

    const confirmedLiveCount = parseInt(confirmedCount, 10) || 0
    const issueFlags = selectedTag === 'urgent' ? 'Urgent issue reported' : 'None'

    try {
      await submitCoordinatorData({
        routeId: parsedRouteId,
        payload: {
          confirmed_live_count: confirmedLiveCount,
          route_status: route?.status || 'active',
          issue_flags: issueFlags,
          notes: updateDetails.trim() || undefined,
        },
      }).unwrap()

      Alert.alert('Success', 'Report sent successfully', [
        { text: 'OK', onPress: () => router.back() },
      ])
    } catch (error) {
      Alert.alert('Error', 'Failed to send report. Please try again.')
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <Header routeCode={routeCode} routeName={routeName} />
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <Section title="Confirmed Count">
          <View style={styles.countInputContainer}>
            <TextInput
              style={styles.countInput}
              placeholder="Enter confirmed passenger count..."
              placeholderTextColor="#9CA3AF"
              keyboardType="number-pad"
              value={confirmedCount}
              onChangeText={setConfirmedCount}
            />
            <Text style={styles.countLabel}>passengers</Text>
          </View>
        </Section>

        <Section title="Update Details">
          <View style={styles.inputContainer}>
            <TextInput
              style={styles.textInput}
              placeholder="E.g. Extra riders, delay, issue at pickup point..."
              placeholderTextColor="#9CA3AF"
              multiline
              numberOfLines={6}
              value={updateDetails}
              onChangeText={setUpdateDetails}
              textAlignVertical="top"
            />
            <TouchableOpacity
              style={styles.attachButton}
              onPress={handleAttachFile}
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

        <View style={styles.actionButtons}>
          <TouchableOpacity
            style={styles.cancelButton}
            onPress={handleCancel}
            disabled={isSubmitting}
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
          >
            {isSubmitting ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <>
                <Ionicons name="send" size={18} color="#FFFFFF" />
                <Text style={styles.sendButtonText}>Send Report</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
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
  header: {
    backgroundColor: theme.colors.background,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backButton: {
    padding: 4,
    marginRight: 12,
  },
  headerContent: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  headerSubtitle: {
    fontSize: 13,
    color: theme.colors.textSecondary,
    marginTop: 2,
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
    backgroundColor: '#E5E7EB',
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
    backgroundColor: '#10B981',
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
    color: '#FFFFFF',
  },
})

export default UpdateReportScreen
