import React, { useState, useEffect , useMemo} from 'react'
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ScrollView,
  Switch,
  Linking,
  Platform,
  Image,
  ActivityIndicator,
  Modal,
  TextInput,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import * as ImagePicker from 'expo-image-picker'

import { useSelector, useDispatch } from 'react-redux'
import { RootState } from '../../../state/store'
import { logout } from '../../../state/features/authSlice'
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import { useUpdateUserPhotoMutation, useChangePasswordMutation } from '../../../state/features/apiSlice';
import { isPinEnabled as getIsPinEnabled, deleteUserPin, deletePinEnabled } from '../../../utils/pinStorage';
import { clearAuthToken } from '../../../api';

export default function SettingsScreen() {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useSelector((state: RootState) => state.auth)
  const dispatch = useDispatch()
  const [pinEnabled, setPinEnabled] = useState(false)
  const [loading, setLoading] = useState(true)
  const [updateUserPhoto, { isLoading: isUploadingPhoto }] = useUpdateUserPhotoMutation()
  const [changePassword, { isLoading: isChangingPassword }] = useChangePasswordMutation()
  const [isPasswordModalVisible, setPasswordModalVisible] = useState(false)
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  useEffect(() => {
    // Re-runs if user.id becomes available after mount (e.g. auth state
    // still rehydrating when this screen first mounts) — otherwise the
    // empty-deps version below never re-checked once user did load, leaving
    // pinEnabled stuck at its default false.
    loadPinStatus()
  }, [user?.id])

  const loadPinStatus = async () => {
    try {
      if (!user?.id) return
      const enabled = await getIsPinEnabled(user.id)
      setPinEnabled(enabled === 'true')
    } catch (error) {
      console.error('Failed to load PIN status:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleTogglePin = async (value: boolean) => {
    if (value) {
      // Enable PIN - navigate to PIN setup
      router.push('/(auth)/pin-setup')
    } else {
      // Disable PIN - show confirmation
      Alert.alert(
        'Disable PIN Lock',
        'Are you sure you want to disable PIN protection? This will reduce the security of your account.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Disable',
            style: 'destructive',
            onPress: async () => {
              try {
                if (user?.id) {
                  await deleteUserPin(user.id)
                  await deletePinEnabled(user.id)
                }
                setPinEnabled(false)
                Alert.alert('Success', 'PIN lock has been disabled.')
              } catch (error) {
                Alert.alert('Error', 'Failed to disable PIN lock.')
              }
            },
          },
        ]
      )
    }
  }

  const handleSubmitPasswordChange = async () => {
    if (!oldPassword || !newPassword) {
      Alert.alert('Error', 'Please fill in both password fields.')
      return
    }
    if (newPassword.length < 6) {
      Alert.alert('Error', 'New password must be at least 6 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      Alert.alert('Error', 'New password and confirmation do not match.')
      return
    }
    try {
      await changePassword({ old_password: oldPassword, new_password: newPassword }).unwrap()
      Alert.alert('Success', 'Password changed successfully.')
      setOldPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPasswordModalVisible(false)
    } catch (error: any) {
      Alert.alert('Error', error?.data?.message || 'Failed to change password.')
    }
  }

  const handleChangePin = () => {
    Alert.alert(
      'Change PIN',
      'You will be redirected to set a new PIN.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          onPress: () => {
            router.push('/(auth)/pin-setup')
          },
        },
      ]
    )
  }

  const handleLocationSettings = () => {
    if (Platform.OS === 'ios') {
      Linking.openURL('app-settings:')
    } else {
      Linking.openSettings()
    }
  }

  const handleNotifications = () => {
    router.push('/(app)/notifications')
  }

  const handlePhotoUpload = async () => {
    try {
      let result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
        base64: true,
      });

      if (!result.canceled && result.assets?.[0]?.base64) {
        const base64Photo = `data:image/jpeg;base64,${result.assets[0].base64}`;
        
        try {
          await updateUserPhoto(base64Photo).unwrap();
          Alert.alert('Success', 'Profile photo updated successfully.');
        } catch (error) {
          Alert.alert('Error', (error as any)?.data?.message || (error as Error).message || 'Failed to update photo.');
        }
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to pick image.');
    }
  }

  const handleLogout = () => {
    Alert.alert(
      'Logout',
      'Are you sure you want to logout?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Logout',
          style: 'destructive',
          onPress: () => {
            dispatch(logout())
            clearAuthToken()
            router.replace('/(auth)/login')
          },
        },
      ]
    )
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Settings</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {/* User Info Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Account</Text>
          <View style={styles.card}>
            <View style={styles.userInfo}>
              {user?.avatar ? (
                <TouchableOpacity 
                  style={[styles.avatarContainer, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]} 
                  onPress={handlePhotoUpload}
                  disabled={isUploadingPhoto}
                >
                  <Image source={{ uri: user.avatar }} style={styles.userAvatar} />
                  {isUploadingPhoto && <ActivityIndicator style={styles.uploadingOverlay} color={theme.colors.primary} />}
                  <View style={[styles.photoEditBadge, { backgroundColor: theme.colors.primary }]}>
                    <Ionicons name="camera" size={14} color="#FFFFFF" />
                  </View>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity 
                  style={[styles.avatarContainer, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]} 
                  onPress={handlePhotoUpload}
                  disabled={isUploadingPhoto}
                >
                  <Ionicons name="person-circle-outline" size={60} color={theme.colors.primary} />
                  {isUploadingPhoto && <ActivityIndicator style={styles.uploadingOverlay} color={theme.colors.primary} />}
                  <View style={[styles.photoEditBadge, { backgroundColor: theme.colors.primary }]}>
                    <Ionicons name="camera" size={14} color="#FFFFFF" />
                  </View>
                </TouchableOpacity>
              )}
              <View style={styles.userDetails}>
                <Text style={styles.userName}>{user?.name || 'User'}</Text>
                <Text style={styles.userRole}>{user?.role || 'No role'}</Text>
                <Text style={[styles.uploadHint, { color: theme.colors.textSecondary }]}>Tap to update photo</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Security Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Security</Text>
          <View style={styles.card}>
            {/* PIN Lock Toggle */}
            <View style={styles.settingItem}>
              <View style={styles.settingLeft}>
                <Ionicons name="lock-closed-outline" size={24} color={theme.colors.primary} />
                <View style={styles.settingText}>
                  <Text style={styles.settingTitle}>PIN Lock</Text>
                  <Text style={styles.settingDescription}>
                    Require PIN when app returns from background
                  </Text>
                </View>
              </View>
              <Switch
                value={pinEnabled}
                onValueChange={handleTogglePin}
                trackColor={{ false: '#767577', true: theme.colors.primary }}
                thumbColor={pinEnabled ? '#fff' : '#f4f3f4'}
              />
            </View>

            {/* Change PIN Button */}
            {pinEnabled && (
              <>
                <View style={styles.separator} />
                <TouchableOpacity style={styles.settingItem} onPress={handleChangePin}>
                  <View style={styles.settingLeft}>
                    <Ionicons name="keypad-outline" size={24} color={theme.colors.primary} />
                    <View style={styles.settingText}>
                      <Text style={styles.settingTitle}>Change PIN</Text>
                      <Text style={styles.settingDescription}>
                        Update your security PIN
                      </Text>
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color="#888" />
                </TouchableOpacity>
              </>
            )}

            <View style={styles.separator} />
            <TouchableOpacity style={styles.settingItem} onPress={() => setPasswordModalVisible(true)}>
              <View style={styles.settingLeft}>
                <Ionicons name="lock-closed-outline" size={24} color={theme.colors.primary} />
                <View style={styles.settingText}>
                  <Text style={styles.settingTitle}>Change Account Password</Text>
                  <Text style={styles.settingDescription}>
                    Update your login password
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#888" />
            </TouchableOpacity>

            {user?.roles && user.roles.length > 1 && (
              <>
                <View style={styles.separator} />
                <TouchableOpacity style={styles.settingItem} onPress={() => router.push('/(auth)/roleSelector')}>
                  <View style={styles.settingLeft}>
                    <Ionicons name="swap-horizontal-outline" size={24} color={theme.colors.primary} />
                    <View style={styles.settingText}>
                      <Text style={styles.settingTitle}>Switch Role</Text>
                      <Text style={styles.settingDescription}>
                        View this app as one of your other roles
                      </Text>
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color="#888" />
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>

        {/* App Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Application</Text>
          <View style={styles.card}>
            <TouchableOpacity style={styles.settingItem} onPress={handleNotifications}>
              <View style={styles.settingLeft}>
                <Ionicons name="notifications-outline" size={24} color={theme.colors.primary} />
                <View style={styles.settingText}>
                  <Text style={styles.settingTitle}>Notifications</Text>
                  <Text style={styles.settingDescription}>
                    Manage notification preferences
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#888" />
            </TouchableOpacity>

            <View style={styles.separator} />

            <TouchableOpacity style={styles.settingItem} onPress={handleLocationSettings}>
              <View style={styles.settingLeft}>
                <Ionicons name="location-outline" size={24} color={theme.colors.primary} />
                <View style={styles.settingText}>
                  <Text style={styles.settingTitle}>Location Services</Text>
                  <Text style={styles.settingDescription}>
                    Manage location tracking
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#888" />
            </TouchableOpacity>
          </View>
        </View>

        {/* About Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>About</Text>
          <View style={styles.card}>
            <TouchableOpacity style={styles.settingItem}>
              <View style={styles.settingLeft}>
                <Ionicons name="information-circle-outline" size={24} color={theme.colors.primary} />
                <View style={styles.settingText}>
                  <Text style={styles.settingTitle}>App Version</Text>
                  <Text style={styles.settingDescription}>1.0.0</Text>
                </View>
              </View>
            </TouchableOpacity>

            <View style={styles.separator} />

            <TouchableOpacity style={styles.settingItem}>
              <View style={styles.settingLeft}>
                <Ionicons name="document-text-outline" size={24} color={theme.colors.primary} />
                <View style={styles.settingText}>
                  <Text style={styles.settingTitle}>Terms & Privacy</Text>
                  <Text style={styles.settingDescription}>
                    View our policies
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#888" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Logout Button */}
        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={24} color="#FF3B30" />
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>

        <View style={{ height: 40 }} />
      </ScrollView>

      <Modal
        animationType="slide"
        transparent
        visible={isPasswordModalVisible}
        onRequestClose={() => setPasswordModalVisible(false)}
      >
        <View style={pwStyles.overlay}>
          <View style={[pwStyles.content, { backgroundColor: theme.colors.card }]}>
            <Text style={[pwStyles.title, { color: theme.colors.text }]}>Change Password</Text>

            <Text style={[pwStyles.label, { color: theme.colors.textSecondary }]}>Current Password</Text>
            <TextInput
              style={[pwStyles.input, { color: theme.colors.text, borderColor: theme.colors.border }]}
              secureTextEntry
              value={oldPassword}
              onChangeText={setOldPassword}
              placeholder="Current password"
              placeholderTextColor={theme.colors.textSecondary}
            />

            <Text style={[pwStyles.label, { color: theme.colors.textSecondary }]}>New Password</Text>
            <TextInput
              style={[pwStyles.input, { color: theme.colors.text, borderColor: theme.colors.border }]}
              secureTextEntry
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="New password"
              placeholderTextColor={theme.colors.textSecondary}
            />

            <Text style={[pwStyles.label, { color: theme.colors.textSecondary }]}>Confirm New Password</Text>
            <TextInput
              style={[pwStyles.input, { color: theme.colors.text, borderColor: theme.colors.border }]}
              secureTextEntry
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Confirm new password"
              placeholderTextColor={theme.colors.textSecondary}
            />

            <View style={pwStyles.buttonRow}>
              <TouchableOpacity
                style={[pwStyles.cancelBtn, { backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : '#F3F4F6' }]}
                onPress={() => setPasswordModalVisible(false)}
              >
                <Text style={{ color: theme.colors.textSecondary, fontWeight: '700' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[pwStyles.saveBtn, { backgroundColor: theme.colors.primary }, isChangingPassword && { opacity: 0.6 }]}
                onPress={handleSubmitPasswordChange}
                disabled={isChangingPassword}
              >
                {isChangingPassword ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Save</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  )
}

const pwStyles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 24 },
  content: { borderRadius: 20, padding: 24 },
  title: { fontSize: 18, fontWeight: '800', marginBottom: 16, textAlign: 'center' },
  label: { fontSize: 12, fontWeight: '700', marginBottom: 6, marginTop: 12, textTransform: 'uppercase' },
  input: { borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 15 },
  buttonRow: { flexDirection: 'row', gap: 12, marginTop: 24 },
  cancelBtn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
  saveBtn: { flex: 1, padding: 14, borderRadius: 12, alignItems: 'center' },
});

const createStyles = (theme: AppTheme) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: theme.colors.text,
  },
  content: {
    flex: 1,
    paddingHorizontal: 16,
  },
  section: {
    marginTop: 24,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#888',
    marginBottom: 8,
    marginLeft: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  card: {
    backgroundColor: '#2A2D35',
    borderRadius: 12,
    overflow: 'hidden',
  },
  userInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
  },
  userDetails: {
    marginLeft: 16,
    flex: 1,
  },
  userName: {
    fontSize: 20,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 4,
  },
  userEmail: {
    fontSize: 14,
    color: '#888',
    marginBottom: 2,
  },
  userRole: {
    fontSize: 12,
    color: theme.colors.primary,
    fontWeight: '500',
    textTransform: 'capitalize',
  },
  settingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
  },
  settingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  settingText: {
    marginLeft: 12,
    flex: 1,
  },
  settingTitle: {
    fontSize: 16,
    fontWeight: '500',
    color: theme.colors.text,
    marginBottom: 2,
  },
  settingDescription: {
    fontSize: 13,
    color: '#888',
  },
  separator: {
    height: 1,
    backgroundColor: theme.colors.border,
    marginLeft: 52,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2A2D35',
    borderRadius: 12,
    padding: 16,
    marginTop: 24,
  },
  logoutText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FF3B30',
    marginLeft: 8,
  },
  avatarContainer: {
    width: 70,
    height: 70,
    borderRadius: 35,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    position: 'relative',
  },
  userAvatar: {
    width: 70,
    height: 70,
    borderRadius: 35,
  },
  photoEditBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  uploadingOverlay: {
    position: 'absolute',
  },
  uploadHint: {
    fontSize: 11,
    marginTop: 4,
    fontWeight: '500',
  },
})
