import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, Modal } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSelector, useDispatch } from 'react-redux';
import { useAppTheme } from '../../../theme/useAppTheme';
import { useNotificationReadStatus } from '../../../../hooks/useNotificationReadStatus';
import { useGetBroadcastsQuery, useGetAppNotificationsQuery } from '../../../../src/state/features/apiSlice';
import { RootState } from '../../../state/store';
import { setActiveUnit, setSelectedRole } from '../../../state/features/authSlice';
import { roleDetails } from '../../auth/screens/RoleSelectorScreen';

interface AppHeaderProps {
  title: string;
  subtitle?: string;
  showBackButton?: boolean;
  onBackPress?: () => void;
  rightElement?: React.ReactNode;
  notificationCount?: number;
  userAvatar?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Hides notifications, unit picker, and role switcher — for screens shown before a role is selected. */
  minimal?: boolean;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  title,
  subtitle,
  showBackButton = false,
  onBackPress,
  rightElement,
  notificationCount = 0,
  userAvatar,
  icon,
  minimal = false,
}) => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { getUnreadCount, isLoading: isLoadingReadStatus } = useNotificationReadStatus();
  const { data: broadcastsData } = useGetBroadcastsQuery();
  const { data: appNotifications } = useGetAppNotificationsQuery({ unread: true });
  const { user, selectedRole } = useSelector((state: RootState) => state.auth);
  const dispatch = useDispatch();
  const [isUnitPickerVisible, setUnitPickerVisible] = useState(false);
  const [isRolePickerVisible, setRolePickerVisible] = useState(false);

  const allNotificationIds = broadcastsData?.map(b => b.id.toString()) || [];
  const broadcastUnreadCount = isLoadingReadStatus ? 0 : getUnreadCount(allNotificationIds);
  const unreadCount = broadcastUnreadCount + (appNotifications?.length || 0);

  const units = user?.units || [];
  const activeUnit = units.find(u => u.id === user?.activeUnitId) || units[0];

  return (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        {showBackButton ? (
          <TouchableOpacity 
            style={styles.iconButton} 
            onPress={onBackPress || (() => router.back())}
          >
            <Ionicons name="arrow-back" size={24} color={theme.colors.white} />
          </TouchableOpacity>
        ) : icon ? (
          <View style={styles.logoContainer}>
            <Ionicons name={icon} size={24} color="#FFFFFF" />
          </View>
        ) : null}
        
        <View style={styles.titleContainer}>
          <Text style={styles.headerTitle} numberOfLines={1}>{title}</Text>
          {subtitle && <Text style={styles.headerSubtitle}>{subtitle}</Text>}
        </View>
      </View>

      <View style={styles.headerRight}>
        {rightElement}
        {!minimal && units.length > 1 && (
          <TouchableOpacity style={styles.unitPill} onPress={() => setUnitPickerVisible(true)}>
            <Ionicons name="layers-outline" size={14} color="#FFFFFF" />
            <Text style={styles.unitPillText} numberOfLines={1}>{activeUnit?.name || 'Unit'}</Text>
            <Ionicons name="chevron-down" size={12} color="#FFFFFF" />
          </TouchableOpacity>
        )}
        {!minimal && user?.roles && user.roles.length > 1 && (
          <TouchableOpacity
            style={styles.notificationButton}
            onPress={() => setRolePickerVisible(true)}
            accessibilityLabel="Switch role"
          >
            <Ionicons name="swap-horizontal-outline" size={24} color={theme.colors.white} />
          </TouchableOpacity>
        )}
        {!minimal && (
          <TouchableOpacity
            style={styles.notificationButton}
            onPress={() => router.push('/(app)/notifications')}
          >
            <Ionicons name="notifications-outline" size={26} color={theme.colors.white} />
            {unreadCount > 0 && (
              <View style={styles.notificationBadge}>
                <Text style={styles.notificationText}>
                  {unreadCount > 99 ? '99+' : unreadCount}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        )}

        {userAvatar && (
          <TouchableOpacity onPress={() => router.push('/(app)/settings')}>
            <Image source={{ uri: userAvatar }} style={styles.headerAvatar} />
          </TouchableOpacity>
        )}
      </View>

      <Modal
        visible={isUnitPickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setUnitPickerVisible(false)}
      >
        <TouchableOpacity style={styles.unitModalOverlay} activeOpacity={1} onPress={() => setUnitPickerVisible(false)}>
          <View style={styles.unitModalContent}>
            <Text style={styles.unitModalTitle}>My Units</Text>
            {units.map((unit) => (
              <TouchableOpacity
                key={unit.id}
                style={styles.unitModalItem}
                onPress={() => {
                  dispatch(setActiveUnit(unit.id));
                  setUnitPickerVisible(false);
                }}
              >
                <Text style={styles.unitModalItemText}>{unit.name}</Text>
                {unit.id === activeUnit?.id && <Ionicons name="checkmark" size={18} color={theme.colors.primary} />}
              </TouchableOpacity>
            ))}
          </View>
        </TouchableOpacity>
      </Modal>

      <Modal
        visible={isRolePickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setRolePickerVisible(false)}
      >
        <TouchableOpacity style={styles.unitModalOverlay} activeOpacity={1} onPress={() => setRolePickerVisible(false)}>
          <View style={styles.unitModalContent}>
            <Text style={styles.unitModalTitle}>Switch Role</Text>
            {user?.roles?.map((role) => {
              const details = roleDetails[role];
              if (!details) return null;
              return (
                <TouchableOpacity
                  key={role}
                  style={styles.unitModalItem}
                  onPress={() => {
                    dispatch(setSelectedRole(role));
                    setRolePickerVisible(false);
                    if (role !== selectedRole) {
                      router.replace('/(app)/dashboard');
                    }
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Ionicons name={details.icon} size={16} color={theme.colors.textSecondary} />
                    <Text style={styles.unitModalItemText}>{details.title}</Text>
                  </View>
                  {role === selectedRole && <Ionicons name="checkmark" size={18} color={theme.colors.primary} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  header: {
    backgroundColor: theme.colors.primaryDark,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 36,
    borderBottomLeftRadius: theme.borderRadius.xl,
    borderBottomRightRadius: theme.borderRadius.xl,
    minHeight: 100,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  titleContainer: {
    marginLeft: 12,
    flex: 1,
  },
  logoContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconButton: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: theme.colors.white,
  },
  headerSubtitle: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.7)',
    marginTop: 2,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  notificationButton: {
    position: 'relative',
    padding: 4,
  },
  notificationBadge: {
    position: 'absolute',
    right: -2,
    top: -2,
    backgroundColor: theme.colors.error,
    borderRadius: 10,
    minWidth: 18,
    height: 18,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: theme.colors.primaryDark,
    paddingHorizontal: 2,
  },
  notificationText: {
    color: theme.colors.white,
    fontSize: 10,
    fontWeight: 'bold',
  },
  headerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  unitPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    maxWidth: 110,
  },
  unitPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    maxWidth: 60,
  },
  unitModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-start',
    alignItems: 'flex-end',
    paddingTop: 100,
    paddingRight: 20,
  },
  unitModalContent: {
    backgroundColor: theme.colors.card,
    borderRadius: 16,
    padding: 12,
    minWidth: 200,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  unitModalTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: theme.colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
    paddingHorizontal: 8,
  },
  unitModalItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  unitModalItemText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
  },
});
