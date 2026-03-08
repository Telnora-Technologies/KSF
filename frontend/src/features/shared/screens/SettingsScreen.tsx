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
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import * as SecureStore from 'expo-secure-store'

import { useSelector, useDispatch } from 'react-redux'
import { RootState } from '../../../state/store'
import { logout } from '../../../state/features/authSlice'
import { useTheme } from '../../../theme/ThemeContext';
import type { AppTheme } from '../../../theme/theme';

export default function SettingsScreen() {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useSelector((state: RootState) => state.auth)
  const dispatch = useDispatch()
  const [pinEnabled, setPinEnabled] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadPinStatus()
  }, [])

  const loadPinStatus = async () => {
    try {
      const enabled = await SecureStore.getItemAsync('pin_enabled')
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
                await SecureStore.deleteItemAsync('user_pin')
                await SecureStore.deleteItemAsync('pin_enabled')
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
              <Ionicons name="person-circle-outline" size={60} color={theme.colors.primary} />
              <View style={styles.userDetails}>
                <Text style={styles.userName}>{user?.name || 'User'}</Text>
                <Text style={styles.userRole}>{user?.role || 'No role'}</Text>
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
          </View>
        </View>

        {/* App Section */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Application</Text>
          <View style={styles.card}>
            <TouchableOpacity style={styles.settingItem}>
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
})
