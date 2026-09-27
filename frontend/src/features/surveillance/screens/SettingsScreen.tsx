import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';

type Styles = ReturnType<typeof createStyles>;

const SettingItem = ({
  icon,
  title,
  subtitle,
  hasToggle = false,
  isEnabled = false,
  styles,
  theme,
  onPress
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  hasToggle?: boolean;
  isEnabled?: boolean;
  styles: Styles;
  theme: AppTheme;
  onPress?: () => void;
}) => (
  <TouchableOpacity
    style={styles.settingItem}
    onPress={onPress}
    accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
    accessibilityRole={hasToggle ? 'switch' : 'button'}
    accessibilityState={hasToggle ? { checked: isEnabled } : undefined}
  >
    <View style={styles.settingLeft}>
      <View style={styles.settingIconContainer}>
        <Ionicons name={icon} size={20} color={theme.colors.info} />
      </View>
      <View style={styles.settingInfo}>
        <Text style={styles.settingTitle}>{title}</Text>
        {subtitle && <Text style={styles.settingSubtitle}>{subtitle}</Text>}
      </View>
    </View>
    {hasToggle ? (
      <View style={[styles.toggle, isEnabled && styles.toggleActive]}>
        <View style={[styles.toggleThumb, isEnabled && styles.toggleThumbActive]} />
      </View>
    ) : (
      <Ionicons name="chevron-forward" size={20} color={theme.colors.textSecondary} />
    )}
  </TouchableOpacity>
);

const SurveillanceSettingsScreen = () => {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [motionDetection, setMotionDetection] = useState(true);
  const [pushNotifications, setPushNotifications] = useState(true);
  const [soundAlerts, setSoundAlerts] = useState(false);

  const handleSave = () => {
    Alert.alert('Saved', 'Your preferences are saved for this session.');
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => router.back()}
              accessibilityLabel="Go back"
              accessibilityRole="button"
            >
              <Ionicons name="chevron-back" size={24} color={theme.colors.white} />
            </TouchableOpacity>
            <View>
              <Text style={styles.headerTitle}>Settings</Text>
              <Text style={styles.headerSubtitle}>Surveillance configuration</Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.headerIconButton}
            onPress={handleSave}
            accessibilityLabel="Save settings"
            accessibilityRole="button"
          >
            <Ionicons name="save" size={20} color={theme.colors.white} />
          </TouchableOpacity>
        </View>

        {/* Settings Sections */}
        <View style={styles.settingsSection}>
          {/* Camera Settings */}
          <View style={styles.settingGroup}>
            <Text style={styles.groupTitle}>Camera Settings</Text>
            <SettingItem
              icon="videocam"
              title="Camera Quality"
              subtitle="High Definition (1080p)"
              styles={styles}
              theme={theme}
            />
            <SettingItem
              icon="time"
              title="Recording Duration"
              subtitle="Continuous recording"
              styles={styles}
              theme={theme}
            />
            <SettingItem
              icon="eye"
              title="Motion Detection"
              subtitle="Enabled for all cameras"
              hasToggle
              isEnabled={motionDetection}
              onPress={() => setMotionDetection(v => !v)}
              styles={styles}
              theme={theme}
            />
          </View>

          {/* Alert Settings */}
          <View style={styles.settingGroup}>
            <Text style={styles.groupTitle}>Alert Settings</Text>
            <SettingItem
              icon="notifications"
              title="Push Notifications"
              subtitle="Receive alerts instantly"
              hasToggle
              isEnabled={pushNotifications}
              onPress={() => setPushNotifications(v => !v)}
              styles={styles}
              theme={theme}
            />
            <SettingItem
              icon="warning"
              title="Alert Sensitivity"
              subtitle="Medium sensitivity"
              styles={styles}
              theme={theme}
            />
            <SettingItem
              icon="volume-high"
              title="Sound Alerts"
              subtitle="Play sound for critical alerts"
              hasToggle
              isEnabled={soundAlerts}
              onPress={() => setSoundAlerts(v => !v)}
              styles={styles}
              theme={theme}
            />
          </View>

          {/* System Settings */}
          <View style={styles.settingGroup}>
            <Text style={styles.groupTitle}>System</Text>
            <SettingItem
              icon="cloud"
              title="Cloud Storage"
              subtitle="Auto-backup enabled"
              styles={styles}
              theme={theme}
            />
            <SettingItem
              icon="shield-checkmark"
              title="Security"
              subtitle="Two-factor authentication"
              styles={styles}
              theme={theme}
            />
            <SettingItem
              icon="information-circle"
              title="About"
              subtitle="Version 2.1.0"
              styles={styles}
              theme={theme}
            />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    flexGrow: 1,
  },
  header: {
    backgroundColor: theme.colors.background,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.card,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: theme.colors.white,
  },
  headerSubtitle: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  headerIconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.card,
    justifyContent: 'center',
    alignItems: 'center',
  },
  settingsSection: {
    backgroundColor: theme.colors.background,
    paddingHorizontal: 20,
    paddingVertical: 24,
    flex: 1,
  },
  settingGroup: {
    marginBottom: 32,
  },
  groupTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 16,
  },
  settingItem: {
    backgroundColor: theme.colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  settingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  // no theme token for this pale-blue icon tint - intentional fixed accent, left literal
  settingIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#E3F2FD',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  settingInfo: {
    flex: 1,
  },
  settingTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 2,
  },
  settingSubtitle: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
  toggle: {
    width: 44,
    height: 24,
    borderRadius: 12,
    backgroundColor: theme.colors.border,
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  toggleActive: {
    backgroundColor: theme.colors.info,
  },
  toggleThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: theme.colors.card,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  toggleThumbActive: {
    alignSelf: 'flex-end',
  },
});

export default SurveillanceSettingsScreen;
