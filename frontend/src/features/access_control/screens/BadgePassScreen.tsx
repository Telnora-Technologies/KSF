import React, { useState, useMemo } from 'react'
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
  RefreshControl,
  Platform,
  Modal,
  TouchableWithoutFeedback,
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
  useUpdateVipPassMutation,
  useDeleteVipPassMutation,
  useGetLostPassRequestsQuery,
  useApproveLostPassRequestMutation,
  useRejectLostPassRequestMutation,
} from '../../../state/features/apiSlice'
import { useAppTheme } from '../../../theme/useAppTheme'
import type { AppTheme } from '../../../theme/theme'
import type { VipPass } from '../../../state/features/apiSlice'

type VipPassStatus = VipPass['status']

type TabType = 'list' | 'add'

const BadgePassScreen = () => {
  const theme = useAppTheme()
  const styles = useMemo(() => createStyles(theme), [theme])
  const [activeTab, setActiveTab] = useState<TabType>('list')

  const Header = ({ user }: { user: User | null }) => (
    <View style={styles.header}>
      <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
        <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>VIP Management</Text>
      <View style={styles.headerRight}>
        <Image source={{ uri: user?.avatar }} style={styles.headerAvatar} />
      </View>
    </View>
  )

  const { user } = useSelector((state: RootState) => state.auth)

  const [vipFirstName, setVipFirstName] = useState('')
  const [vipLastName, setVipLastName] = useState('')
  const [vipContact, setVipContact] = useState('')
  const [vipPhoto, setVipPhoto] = useState<string | null>(null)
  const [badgeExpiresAt, setBadgeExpiresAt] = useState(() => {
    const date = new Date()
    date.setDate(date.getDate() + 30)
    return date
  })
  const [editingVipPass, setEditingVipPass] = useState<VipPass | null>(null)

  const [createVipPass, { isLoading: isCreatingVipPass }] = useCreateVipPassMutation()
  const [updateVipPass, { isLoading: isUpdatingVipPass }] = useUpdateVipPassMutation()
  const [deleteVipPass] = useDeleteVipPassMutation()
  const { data: vipPasses, isLoading: isLoadingVipPasses, refetch } = useGetVipPassesQuery()
  const { data: lostPassRequests = [] } = useGetLostPassRequestsQuery({ pass_type: 'vip_pass' })
  const [approveLostPassRequest] = useApproveLostPassRequestMutation()
  const [rejectLostPassRequest] = useRejectLostPassRequestMutation()

  const isEditing = !!editingVipPass

  const [badgeSearch, setBadgeSearch] = useState('')
  const [badgeStatus, setBadgeStatus] = useState<'all' | VipPassStatus>('all')

  const filteredBadges = useMemo(() => {
    const passes = ((vipPasses || []) as VipPass[])
    const query = badgeSearch.trim().toLowerCase()

    const statusFiltered =
      badgeStatus === 'all' ? passes : passes.filter((p) => p.status === badgeStatus)

    const searched = query.length === 0
      ? statusFiltered
      : statusFiltered.filter((p) => {
          const haystack = [
            p.pass_number,
            p.first_name,
            p.last_name,
            p.contact,
            (p.area_access || []).join(' '),
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
          return haystack.includes(query)
        })

    return [...searched].sort((a, b) => {
      if (a.status === b.status) {
        const aTime = new Date(a.updated_at || a.created_at).getTime()
        const bTime = new Date(b.updated_at || b.created_at).getTime()
        return bTime - aTime
      }
      if (a.status === 'active') return -1
      if (b.status === 'active') return 1
      return a.status.localeCompare(b.status)
    })
  }, [vipPasses, badgeSearch, badgeStatus])

  const formatBadgeExpiry = (vipPass: VipPass) => {
    const raw = vipPass.end_time || (vipPass as any).expires_at
    const date = raw ? new Date(raw) : null
    if (!date || Number.isNaN(date.getTime())) return 'N/A'
    return date.toLocaleDateString()
  }

  const isBadgeExpired = (vipPass: VipPass) => {
    const raw = vipPass.end_time || (vipPass as any).expires_at
    if (!raw) return false
    return new Date(raw) < new Date()
  }

  const statusPillStyle = (status: VipPassStatus) => {
    switch (status) {
      case 'active':
        return styles.status_active
      case 'revoked':
        return styles.status_revoked
      case 'expired':
        return styles.status_expired
      case 'lost':
        return styles.status_lost
      case 'suspended':
        return styles.status_suspended
      case 'inactive':
      default:
        return styles.status_inactive
    }
  }

  const handleGenerateBadge = async () => {
    if (!vipFirstName.trim() || !vipLastName.trim() || !vipContact.trim()) {
      Alert.alert('Error', 'Please fill in first name, last name, and contact.')
      return
    }
    if (!vipPhoto) {
      Alert.alert('Error', 'Photo is required for badge.')
      return
    }

    try {
      const payload = {
        first_name: vipFirstName.trim(),
        last_name: vipLastName.trim(),
        contact_number: vipContact.trim(),
        photo: vipPhoto,
        end_time: badgeExpiresAt.toISOString(),
        expires_at: badgeExpiresAt.toISOString(),
      }

      if (isEditing && editingVipPass) {
        await updateVipPass({ id: editingVipPass.id, payload }).unwrap()
        Alert.alert('Success', 'VIP pass updated successfully.', [{
          text: 'OK',
          onPress: () => {
            resetForm()
            refetch()
          }
        }])
      } else {
        const result = await createVipPass(payload).unwrap()
        const passNumber = (result as any)?.pass_number || (result as any)?.data?.pass_number
        Alert.alert(
          'Success',
          passNumber
            ? `VIP pass generated successfully.\nPass Number: ${passNumber}`
            : 'VIP pass generated successfully.\nPass Number will appear in the list.',
          [{ text: 'OK', onPress: () => {
            resetForm()
            setActiveTab('list')
            refetch()
          } }]
        )
      }
    } catch (error: any) {
      Alert.alert('Error', error.data?.message || (isEditing ? 'Failed to update VIP pass.' : 'Failed to generate VIP pass.'))
    }
  }

  const handleRevokeBadge = (vipPass: VipPass) => {
    Alert.alert(
      'Revoke VIP Pass',
      `Are you sure you want to revoke access for ${vipPass.first_name} ${vipPass.last_name}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Revoke',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteVipPass(vipPass.id).unwrap()
              Alert.alert('Success', 'VIP pass revoked successfully.')
              refetch()
            } catch (error: any) {
              Alert.alert('Error', error.data?.message || 'Failed to revoke VIP pass.')
            }
          },
        },
      ]
    )
  }

  const resetForm = () => {
    setVipFirstName('')
    setVipLastName('')
    setVipContact('')
    setVipPhoto(null)
    setEditingVipPass(null)
    setBadgeExpiresAt(() => {
      const date = new Date()
      date.setDate(date.getDate() + 30)
      return date
    })
  }

  const startEdit = (vipPass: VipPass) => {
    setEditingVipPass(vipPass)
    setVipFirstName(vipPass.first_name || '')
    setVipLastName(vipPass.last_name || '')
    setVipContact(vipPass.contact || '')
    setVipPhoto(vipPass.photo || null)
    const rawExpiry = vipPass.end_time || (vipPass as any).expires_at
    if (rawExpiry) {
      const date = new Date(rawExpiry)
      if (!Number.isNaN(date.getTime())) {
        setBadgeExpiresAt(date)
      }
    }
    setActiveTab('add')
  }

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
              <Ionicons name="close-circle" size={28} color={theme.colors.error} />
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity
            style={[styles.photoButton, loading && styles.photoButtonDisabled]}
            onPress={takePhoto}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator size="small" color={theme.colors.primary} />
            ) : (
              <>
                <Ionicons name="camera-outline" size={22} color={theme.colors.primary} />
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
      if (Platform.OS === 'android') {
        setShow(false)
      }
      if (selectedDate) {
        onChange(selectedDate)
      }
    }

    const handleDismiss = () => {
      if (Platform.OS === 'android') {
        setShow(false)
      }
    }

    return (
      <View style={styles.dateTimeContainer}>
        <Text style={styles.label}>{label}</Text>
        <TouchableOpacity style={styles.dateTimeButton} onPress={() => setShow(true)}>
          <Ionicons name="calendar-outline" size={20} color={theme.colors.warning} />
          <Text style={styles.dateTimeText}>{value.toLocaleDateString()}</Text>
        </TouchableOpacity>
        {show && Platform.OS === 'android' && (
          <DateTimePicker
            value={value}
            mode="date"
            display="default"
            onChange={onDateChange}
          />
        )}
        {show && Platform.OS === 'ios' && (
          <Modal
            transparent
            animationType="slide"
            visible={show}
            onRequestClose={handleDismiss}
          >
            <TouchableWithoutFeedback onPress={handleDismiss}>
              <View style={styles.modalOverlay}>
                <TouchableWithoutFeedback>
                  <View style={styles.modalContent}>
                    <DateTimePicker
                      value={value}
                      mode="datetime"
                      display="spinner"
                      onChange={(event, date) => {
                        if (date) onChange(date)
                        setShow(false)
                      }}
                    />
                    <TouchableOpacity style={styles.modalDoneButton} onPress={() => setShow(false)}>
                      <Text style={styles.modalDoneText}>Done</Text>
                    </TouchableOpacity>
                  </View>
                </TouchableWithoutFeedback>
              </View>
            </TouchableWithoutFeedback>
          </Modal>
        )}
      </View>
    )
  }

  const renderTabButton = (tab: TabType, label: string, icon: keyof typeof Ionicons.glyphMap) => (
    <TouchableOpacity
      style={[styles.tabButton, activeTab === tab && styles.tabButtonActive]}
      onPress={() => setActiveTab(tab)}
    >
      <Ionicons
        name={icon}
        size={20}
        color={activeTab === tab ? theme.colors.primary : theme.colors.textSecondary}
      />
      <Text style={[styles.tabButtonText, activeTab === tab && styles.tabButtonTextActive]}>
        {label}
      </Text>
    </TouchableOpacity>
  )

  const renderVIPList = () => (
    <>
      {lostPassRequests.length > 0 && (
        <View style={styles.lostPassSection}>
          <View style={styles.sectionHeader}>
            <Ionicons name="warning" size={20} color={theme.colors.warning} />
            <Text style={styles.sectionTitle}>Lost Pass Requests</Text>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{lostPassRequests.length}</Text>
            </View>
          </View>
          <View style={styles.lostPassCard}>
            {lostPassRequests.map((item: any) => (
              <View key={item.id} style={styles.lostPassItem}>
                <View style={styles.lostPassInfo}>
                  <Text style={styles.lostPassName}>{item.pass_number}</Text>
                  <Text style={styles.lostPassDetails}>{item.contact_info}</Text>
                </View>
                <View style={styles.lostPassActions}>
                  <TouchableOpacity 
                    style={styles.actionButton} 
                    onPress={() => approveLostPassRequest({ id: item.id, payload: { notes: 'Approved' } })}
                  >
                    <Ionicons name="checkmark-circle" size={28} color={theme.colors.success} />
                  </TouchableOpacity>
                  <TouchableOpacity 
                    style={styles.actionButton}
                    onPress={() => rejectLostPassRequest({ id: item.id, payload: { reason: 'Rejected' } })}
                  >
                    <Ionicons name="close-circle" size={28} color={theme.colors.error} />
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        </View>
      )}

      <View style={styles.searchSection}>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={20} color={theme.colors.textSecondary} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search name, pass number..."
            placeholderTextColor={theme.colors.textSecondary}
            value={badgeSearch}
            onChangeText={setBadgeSearch}
            autoCapitalize="none"
          />
          {badgeSearch.length > 0 && (
            <TouchableOpacity onPress={() => setBadgeSearch('')}>
              <Ionicons name="close-circle" size={20} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
          <View style={styles.filterRow}>
            {(['all', 'active', 'revoked', 'expired', 'inactive', 'lost', 'suspended'] as const).map((status) => {
              const selected = badgeStatus === status
              return (
                <TouchableOpacity
                  key={status}
                  style={[styles.filterChip, selected && styles.filterChipSelected]}
                  onPress={() => setBadgeStatus(status)}
                >
                  <Text style={[styles.filterChipText, selected && styles.filterChipTextSelected]}>
                    {status === 'all' ? 'All' : status}
                  </Text>
                </TouchableOpacity>
              )
            })}
          </View>
        </ScrollView>

        <Text style={styles.registryMeta}>
          {filteredBadges.length} VIP{(filteredBadges.length !== 1 ? 's' : '')} found
        </Text>
      </View>

      {isLoadingVipPasses ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      ) : filteredBadges.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Ionicons name="people-outline" size={64} color={theme.colors.textSecondary} />
          <Text style={styles.emptyText}>No VIPs found</Text>
          <Text style={styles.emptySubtext}>Tap the + button to add a new VIP</Text>
        </View>
      ) : (
        <ScrollView
          style={styles.vipList}
          contentContainerStyle={styles.vipListContent}
          refreshControl={<RefreshControl refreshing={isLoadingVipPasses} onRefresh={refetch} />}
        >
          {filteredBadges.map((vip) => (
            <View key={vip.id} style={styles.vipCard}>
              <View style={styles.vipCardHeader}>
                <View style={styles.vipAvatar}>
                  {vip.photo ? (
                    <Image source={{ uri: vip.photo }} style={styles.vipAvatarImg} />
                  ) : (
                    <Ionicons name="person" size={24} color={theme.colors.textSecondary} />
                  )}
                </View>
                <View style={styles.vipInfo}>
                  <View style={styles.vipTopLine}>
                    <Text style={styles.vipName}>{vip.first_name} {vip.last_name}</Text>
                    <View style={[styles.statusPill, statusPillStyle(isBadgeExpired(vip) ? 'expired' : vip.status)]}>
                      <Text style={styles.statusText}>{isBadgeExpired(vip) ? 'expired' : vip.status}</Text>
                    </View>
                  </View>
                  <Text style={styles.vipPassNumber}>{vip.pass_number}</Text>
                </View>
              </View>
              <View style={styles.vipCardFooter}>
                <View style={styles.vipDetail}>
                  <Ionicons name="call-outline" size={14} color={theme.colors.textSecondary} />
                  <Text style={styles.vipDetailText}>{vip.contact}</Text>
                </View>
                <View style={styles.vipDetail}>
                  <Ionicons name="time-outline" size={14} color={theme.colors.textSecondary} />
                  <Text style={styles.vipDetailText}>Expires: {formatBadgeExpiry(vip)}</Text>
                </View>
              </View>
              <View style={styles.vipCardActions}>
                <TouchableOpacity style={styles.actionBtn} onPress={() => startEdit(vip)}>
                  <Ionicons name="create-outline" size={20} color={theme.colors.primary} />
                </TouchableOpacity>
                <TouchableOpacity style={styles.actionBtn} onPress={() => handleRevokeBadge(vip)}>
                  <Ionicons name="trash-outline" size={20} color={theme.colors.error} />
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </>
  )

  const renderAddVIP = () => (
    <ScrollView 
      style={styles.formContainer}
      contentContainerStyle={styles.formContent}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.formCard}>
        <View style={styles.formHeader}>
          <Ionicons 
            name={isEditing ? 'create-outline' : 'person-add-outline'} 
            size={24} 
            color={theme.colors.primary} 
          />
          <Text style={styles.formTitle}>
            {isEditing ? 'Edit VIP Pass' : 'Register New VIP'}
          </Text>
          {isEditing && (
            <TouchableOpacity onPress={() => { resetForm() }}>
              <Text style={styles.cancelEdit}>Cancel</Text>
            </TouchableOpacity>
          )}
        </View>

        <Text style={styles.label}>First Name</Text>
        <TextInput
          style={styles.input}
          placeholder="First name"
          placeholderTextColor={theme.colors.textSecondary}
          value={vipFirstName}
          onChangeText={setVipFirstName}
          autoCapitalize="words"
        />
        
        <Text style={styles.label}>Last Name</Text>
        <TextInput
          style={styles.input}
          placeholder="Last name"
          placeholderTextColor={theme.colors.textSecondary}
          value={vipLastName}
          onChangeText={setVipLastName}
          autoCapitalize="words"
        />
        
        <Text style={styles.label}>Contact Number</Text>
        <TextInput
          style={styles.input}
          placeholder="Phone number"
          placeholderTextColor={theme.colors.textSecondary}
          value={vipContact}
          onChangeText={setVipContact}
          keyboardType="phone-pad"
        />
        
        <DateTimePickerField
          label="Pass Expires On"
          value={badgeExpiresAt}
          onChange={setBadgeExpiresAt}
        />
        
        <PhotoCapture
          label="VIP Photo *"
          photo={vipPhoto}
          onCapture={setVipPhoto}
        />
        
        <TouchableOpacity
          style={[
            styles.generateButton,
            (isCreatingVipPass || isUpdatingVipPass) && styles.generateButtonDisabled
          ]}
          onPress={handleGenerateBadge}
          disabled={isCreatingVipPass || isUpdatingVipPass}
        >
          {(isCreatingVipPass || isUpdatingVipPass) ? (
            <ActivityIndicator color={theme.colors.text} />
          ) : (
            <>
              <Ionicons name={isEditing ? 'checkmark-outline' : 'sparkles-outline'} size={20} color={theme.colors.text} />
              <Text style={styles.generateButtonText}>
                {isEditing ? 'Update VIP Pass' : 'Generate VIP Pass'}
              </Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </ScrollView>
  )

  return (
    <SafeAreaView style={styles.safeArea}>
      <Header user={user} />
      
      <View style={styles.tabContainer}>
        {renderTabButton('list', 'VIP List', 'people-outline')}
        {renderTabButton('add', 'Add New VIP', 'person-add-outline')}
      </View>

      {activeTab === 'list' ? renderVIPList() : renderAddVIP()}

      <TouchableOpacity
        style={styles.fab}
        onPress={() => setActiveTab('add')}
      >
        <Ionicons name="add" size={28} color={theme.colors.white} />
      </TouchableOpacity>
    </SafeAreaView>
  )
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.background },
  header: {
    backgroundColor: theme.colors.background,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  backButton: { marginRight: 12, padding: 4 },
  headerTitle: { flex: 1, fontSize: 20, fontWeight: 'bold', color: theme.colors.text },
  headerRight: { flexDirection: 'row', alignItems: 'center' },
  headerAvatar: { width: 40, height: 40, borderRadius: 20 },
  tabContainer: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  tabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  tabButtonActive: {
    backgroundColor: theme.colors.primary + '15',
    borderColor: theme.colors.primary,
  },
  tabButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: theme.colors.textSecondary,
  },
  tabButtonTextActive: {
    color: theme.colors.primary,
  },
  searchSection: { paddingHorizontal: 16 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 8,
    fontSize: 16,
    color: theme.colors.text,
  },
  filterScroll: { marginBottom: 8 },
  filterRow: { flexDirection: 'row', gap: 8, paddingVertical: 4 },
  filterChip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: theme.colors.card,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  filterChipSelected: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  filterChipText: {
    color: theme.colors.textSecondary,
    fontWeight: '700',
    fontSize: 12,
    textTransform: 'capitalize',
  },
  filterChipTextSelected: { color: theme.colors.white },
  registryMeta: {
    color: theme.colors.textSecondary,
    fontSize: 12,
    marginBottom: 12,
    fontWeight: '600',
  },
  lostPassSection: { paddingHorizontal: 16, marginBottom: 8 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  sectionTitle: { fontSize: 16, fontWeight: 'bold', color: theme.colors.text, flex: 1 },
  badge: {
    backgroundColor: theme.colors.warning,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  badgeText: {
    color: theme.colors.text,
    fontSize: 12,
    fontWeight: 'bold',
  },
  lostPassCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  lostPassItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    alignItems: 'center',
  },
  lostPassInfo: { flex: 1 },
  lostPassName: { fontSize: 15, fontWeight: 'bold', color: theme.colors.text },
  lostPassDetails: { color: theme.colors.textSecondary, fontSize: 13, marginTop: 2 },
  lostPassActions: { flexDirection: 'row', gap: 4 },
  actionButton: { padding: 4 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', marginTop: 40 },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingBottom: 100,
  },
  emptyText: { fontSize: 18, fontWeight: 'bold', color: theme.colors.text, marginTop: 16 },
  emptySubtext: { fontSize: 14, color: theme.colors.textSecondary, marginTop: 4 },
  vipList: { flex: 1, paddingHorizontal: 16 },
  vipListContent: { paddingBottom: 100, gap: 12 },
  vipCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  vipCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  vipAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: theme.colors.foreground,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: theme.colors.primary,
    overflow: 'hidden',
  },
  vipAvatarImg: { width: 50, height: 50 },
  vipInfo: { flex: 1 },
  vipTopLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  vipName: { flex: 1, fontSize: 16, fontWeight: 'bold', color: theme.colors.text },
  vipPassNumber: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2, fontFamily: 'monospace' },
  statusPill: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8 },
  statusText: { fontSize: 11, fontWeight: '900', color: '#FFFFFF', textTransform: 'capitalize' },
  status_active: { backgroundColor: theme.colors.success },
  status_suspended: { backgroundColor: theme.colors.warning },
  status_revoked: { backgroundColor: theme.colors.error },
  status_expired: { backgroundColor: '#6B7280' },
  status_inactive: { backgroundColor: '#6B7280' },
  status_lost: { backgroundColor: '#6B7280' },
  vipCardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  vipDetail: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  vipDetailText: { fontSize: 13, color: theme.colors.textSecondary },
  vipCardActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  actionBtn: { padding: 8, borderRadius: 8, backgroundColor: theme.colors.foreground },
  cancelEdit: { fontSize: 14, color: theme.colors.error, fontWeight: '600', marginLeft: 'auto' },
  modalOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  modalContent: { backgroundColor: theme.colors.card, padding: 20, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  modalDoneButton: { alignItems: 'center', padding: 12, marginTop: 10 },
  modalDoneText: { color: theme.colors.primary, fontSize: 16, fontWeight: 'bold' },
  formContainer: { flex: 1 },
  formContent: { padding: 16, paddingBottom: 100 },
  formCard: {
    backgroundColor: theme.colors.card,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  formHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  formTitle: { fontSize: 18, fontWeight: 'bold', color: theme.colors.text },
  label: { fontSize: 14, fontWeight: '600', color: theme.colors.text, marginBottom: 8, marginTop: 12 },
  input: {
    backgroundColor: theme.colors.foreground,
    borderRadius: 10,
    padding: 14,
    fontSize: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
    color: theme.colors.text,
  },
  photoSection: { marginTop: 8, marginBottom: 16 },
  photoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: theme.colors.border,
    borderStyle: 'dashed',
    backgroundColor: theme.colors.foreground,
  },
  photoButtonDisabled: { opacity: 0.6 },
  photoButtonText: { fontWeight: '600', color: theme.colors.primary, fontSize: 15 },
  photoPreviewContainer: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  photoPreview: {
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 4,
    borderColor: theme.colors.primary,
  },
  removePhotoButton: {
    position: 'absolute',
    top: 8,
    backgroundColor: theme.colors.background,
    borderRadius: 14,
  },
  dateTimeContainer: { marginBottom: 16 },
  dateTimeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: theme.colors.foreground,
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  dateTimeText: { fontSize: 15, color: theme.colors.text },
  generateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.warning,
    paddingVertical: 16,
    borderRadius: 12,
    gap: 10,
    marginTop: 20,
  },
  generateButtonDisabled: { opacity: 0.6 },
  generateButtonText: { color: theme.colors.text, fontWeight: 'bold', fontSize: 17 },
  fab: {
    position: 'absolute',
    bottom: 24,
    right: 24,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
  },
})

export default BadgePassScreen
