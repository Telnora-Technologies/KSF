import React, { useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';
import { useNotificationReadStatus } from '../../../../hooks/useNotificationReadStatus';
import { useGetBroadcastsQuery } from '../../../../src/state/features/apiSlice';

interface AppHeaderProps {
  title: string;
  subtitle?: string;
  showBackButton?: boolean;
  onBackPress?: () => void;
  rightElement?: React.ReactNode;
  notificationCount?: number;
  userAvatar?: string;
  icon?: keyof typeof Ionicons.glyphMap;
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
}) => {
  const theme = useAppTheme();
  const styles = createStyles(theme);
  const { getUnreadCount, isLoading: isLoadingReadStatus } = useNotificationReadStatus();
  const { data: broadcastsData } = useGetBroadcastsQuery();

  const allNotificationIds = broadcastsData?.map(b => b.id.toString()) || [];
  const unreadCount = isLoadingReadStatus ? 0 : getUnreadCount(allNotificationIds);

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
        
        {userAvatar && (
          <TouchableOpacity onPress={() => router.push('/(app)/settings')}>
            <Image source={{ uri: userAvatar }} style={styles.headerAvatar} />
          </TouchableOpacity>
        )}
      </View>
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
});
