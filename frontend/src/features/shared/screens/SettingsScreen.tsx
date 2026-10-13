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
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import * as ImagePicker from 'expo-image-picker'
import Constants from 'expo-constants'

import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';
import { useUpdateUserPhotoMutation } from '../../../state/features/apiSlice';
import { TourTarget } from '../../tutor/TourTarget'
import ChangePasswordModal from '../components/ChangePasswordModal';
import { isPinEnabled as getIsPinEnabled, deleteUserPin, deletePinEnabled } from '../../../utils/pinStorage';
import { signOut } from '../../../utils/signOut';
import PinVerifyModal from '../../auth/components/PinVerifyModal';

export default function SettingsScreen() {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useSelector((state: RootState) => state.auth)
  const [pinEnabled, setPinEnabled] = useState(false)
  const [, setLoading] = useState(true)
  const [updateUserPhoto, { isLoading: isUploadingPhoto }] = useUpdateUserPhotoMutation()
  const [isPasswordModalVisible, setPasswordModalVisible] = useState(false)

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

  // Switching the PIN off first asks for the CURRENT PIN (the pad below), then confirms.
  const [verifyingPin, setVerifyingPin] = useState(false)

  const handleTogglePin = async (value: boolean) => {
    if (value) {
      // Enable PIN - navigate to PIN setup
      router.push('/(auth)/pin-setup')
    } else {
      setVerifyingPin(true)
    }
  }

  // Runs only after the CURRENT PIN was entered correctly.
  const confirmDisablePin = () => {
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
            } catch {
              Alert.alert('Error', 'Failed to disable PIN lock.')
            }
          },
        },
      ]
    )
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
    } catch {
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
          onPress: async () => {
            // Tells the server to cancel the sign-in pass too (waiting at most 3 seconds).
            await signOut()
            router.replace('/(auth)/login')
          },
        },
      ]
    )
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          accessibilityLabel="Go back"
          accessibilityRole="button"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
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
                  accessibilityLabel="Update profile photo"
                  accessibilityRole="button"
                >
                  <Image source={{ uri: user.avatar }} style={styles.userAvatar} />
                  {isUploadingPhoto && <ActivityIndicator style={styles.uploadingOverlay} color={theme.colors.primary} />}
                  <View style={[styles.photoEditBadge, { backgroundColor: theme.colors.primary }]}>
                    <Ionicons name="camera" size={14} color={theme.colors.white} />
                  </View>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={[styles.avatarContainer, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}
                  onPress={handlePhotoUpload}
                  disabled={isUploadingPhoto}
                  accessibilityLabel="Update profile photo"
                  accessibilityRole="button"
                >
                  <Ionicons name="person-circle-outline" size={60} color={theme.colors.primary} />
                  {isUploadingPhoto && <ActivityIndicator style={styles.uploadingOverlay} color={theme.colors.primary} />}
                  <View style={[styles.photoEditBadge, { backgroundColor: theme.colors.primary }]}>
                    <Ionicons name="camera" size={14} color={theme.colors.white} />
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
            <TourTarget id="settings.pin">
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
                // '#767577' / '#f4f3f4' are the platform's own default Switch
                // track/thumb chrome (not app content), kept as literals to
                // match the native OS look rather than the app theme.
                trackColor={{ false: '#767577', true: theme.colors.primary }}
                thumbColor={pinEnabled ? theme.colors.white : '#f4f3f4'}
              />
            </View>
            </TourTarget>

            {/* Change PIN Button */}
            {pinEnabled && (
              <>
                <View style={styles.separator} />
                <TouchableOpacity
                  style={styles.settingItem}
                  onPress={handleChangePin}
                  accessibilityLabel="Change PIN"
                  accessibilityRole="button"
                >
                  <View style={styles.settingLeft}>
                    <Ionicons name="keypad-outline" size={24} color={theme.colors.primary} />
                    <View style={styles.settingText}>
                      <Text style={styles.settingTitle}>Change PIN</Text>
                      <Text style={styles.settingDescription}>
                        Update your security PIN
                      </Text>
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={theme.colors.textSecondary} />
                </TouchableOpacity>
              </>
            )}

            <View style={styles.separator} />
            <TourTarget id="settings.change_password">
            <TouchableOpacity
              style={styles.settingItem}
              onPress={() => setPasswordModalVisible(true)}
              accessibilityLabel="Change Account Password"
              accessibilityRole="button"
            >
              <View style={styles.settingLeft}>
                <Ionicons name="lock-closed-outline" size={24} color={theme.colors.primary} />
                <View style={styles.settingText}>
                  <Text style={styles.settingTitle}>Change Account Password</Text>
                  <Text style={styles.settingDescription}>
                    Update your login password
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color={theme.colors.textSecondary} />
            </TouchableOpacity>
            </TourTarget>

            {user?.roles && user.roles.length > 1 && (
              <>
                <View style={styles.separator} />
                <TourTarget id="settings.switch_role">
                <TouchableOpacity
                  style={styles.settingItem}
                  onPress={() => router.push('/(auth)/roleSelector')}
                  accessibilityLabel="Switch Role"
                  accessibilityRole="button"
                >
                  <View style={styles.settingLeft}>
                    <Ionicons name="swap-horizontal-outline" size={24} color={theme.colors.primary} />
                    <View style={styles.settingText}>
                      <Text style={styles.settingTitle}>Switch Role</Text>
                      <Text style={styles.settingDescription}>
                        View this app as one of your other roles
                      </Text>
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={theme.colors.textSecondary} />
                </TouchableOpacity>
                </TourTarget>
              </>
            )}
          </View>
        </View>

        {/* App Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Application</Text>
          <View style={styles.card}>
            <TouchableOpacity
              style={styles.settingItem}
              onPress={handleNotifications}
              accessibilityLabel="Notifications"
              accessibilityRole="button"
            >
              <View style={styles.settingLeft}>
                <Ionicons name="notifications-outline" size={24} color={theme.colors.primary} />
                <View style={styles.settingText}>
                  <Text style={styles.settingTitle}>Notifications</Text>
                  <Text style={styles.settingDescription}>
                    {/* H4: this row opens the notification inbox - there is no
                        real "preferences" screen anywhere in the app (checked
                        both frontend and backend), so the old caption promised
                        something that doesn't exist. */}
                    View your notifications
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color={theme.colors.textSecondary} />
            </TouchableOpacity>

            <View style={styles.separator} />

            <TouchableOpacity
              style={styles.settingItem}
              onPress={handleLocationSettings}
              accessibilityLabel="Location Services"
              accessibilityRole="button"
            >
              <View style={styles.settingLeft}>
                <Ionicons name="location-outline" size={24} color={theme.colors.primary} />
                <View style={styles.settingText}>
                  <Text style={styles.settingTitle}>Location Services</Text>
                  <Text style={styles.settingDescription}>
                    Manage location tracking
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={20} color={theme.colors.textSecondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* About Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>About</Text>
          <View style={styles.card}>
            {/* G10b: was a hardcoded "1.0.0" inside a tappable row that did
                nothing when tapped - now shows the app's real version and no
                longer looks pressable. */}
            <View style={styles.settingItem}>
              <View style={styles.settingLeft}>
                <Ionicons name="information-circle-outline" size={24} color={theme.colors.primary} />
                <View style={styles.settingText}>
                  <Text style={styles.settingTitle}>App Version</Text>
                  <Text style={styles.settingDescription}>{Constants.expoConfig?.version ?? '1.0.0'}</Text>
                </View>
              </View>
            </View>
          </View>
        </View>

        {/* Logout Button */}
        <TouchableOpacity
          style={styles.logoutButton}
          onPress={handleLogout}
          accessibilityLabel="Logout"
          accessibilityRole="button"
        >
          <Ionicons name="log-out-outline" size={24} color={theme.colors.error} />
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>

        <View style={{ height: 40 }} />
      </ScrollView>

      <ChangePasswordModal
        visible={isPasswordModalVisible}
        onClose={() => setPasswordModalVisible(false)}
      />

      {/* Switching the PIN off must first prove the current PIN. */}
      <PinVerifyModal
        visible={verifyingPin}
        onVerified={() => {
          setVerifyingPin(false)
          confirmDisablePin()
        }}
        onCancel={() => setVerifyingPin(false)}
      />
    </SafeAreaView>
  )
}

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
    color: theme.colors.textSecondary,
    marginBottom: 8,
    marginLeft: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  card: {
    backgroundColor: theme.colors.card,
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
    color: theme.colors.textSecondary,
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
    color: theme.colors.textSecondary,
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
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    padding: 16,
    marginTop: 24,
  },
  logoutText: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.error,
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
    borderColor: theme.colors.white,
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
