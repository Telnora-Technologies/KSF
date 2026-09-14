import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSelector } from 'react-redux';
import { RootState } from '../state/store';

// Keyed by user ID for the same reason pinStorage.ts is: AsyncStorage
// persists per-device, not per-account, so a shared/handoff device would
// otherwise carry one user's read/unread notification state into the next
// user's session.
const readNotificationsKey = (userId: string | number) => `@ksf_read_notifications_${userId}`;

interface NotificationContextType {
  readNotificationIds: Set<string>;
  isLoading: boolean;
  markAsRead: (notificationId: string) => void;
  markAllAsRead: (notificationIds: string[]) => void;
  isRead: (notificationId: string) => boolean;
  getUnreadCount: (allNotificationIds: string[]) => number;
  getUnreadNotificationIds: (allNotificationIds: string[]) => string[];
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useSelector((state: RootState) => state.auth);
  const [readNotificationIds, setReadNotificationIds] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!user?.id) {
      setReadNotificationIds(new Set());
      setIsLoading(false);
      return;
    }
    loadReadNotifications(user.id);
  }, [user?.id]);

  const loadReadNotifications = async (userId: string | number) => {
    try {
      const stored = await AsyncStorage.getItem(readNotificationsKey(userId));
      setReadNotificationIds(stored ? new Set(JSON.parse(stored)) : new Set());
    } catch (error) {
      console.error('Error loading read notifications:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const saveReadNotifications = async (ids: Set<string>) => {
    if (!user?.id) return;
    try {
      await AsyncStorage.setItem(readNotificationsKey(user.id), JSON.stringify([...ids]));
    } catch (error) {
      console.error('Error saving read notifications:', error);
    }
  };

  const markAsRead = useCallback((notificationId: string) => {
    setReadNotificationIds((prev) => {
      const newSet = new Set(prev);
      newSet.add(notificationId);
      saveReadNotifications(newSet);
      return newSet;
    });
  }, []);

  const markAllAsRead = useCallback((notificationIds: string[]) => {
    setReadNotificationIds((prev) => {
      const newSet = new Set(prev);
      notificationIds.forEach((id) => newSet.add(id));
      saveReadNotifications(newSet);
      return newSet;
    });
  }, []);

  const isRead = useCallback((notificationId: string) => {
    return readNotificationIds.has(notificationId);
  }, [readNotificationIds]);

  const getUnreadCount = useCallback((allNotificationIds: string[]) => {
    return allNotificationIds.filter((id) => !readNotificationIds.has(id)).length;
  }, [readNotificationIds]);

  const getUnreadNotificationIds = useCallback((allNotificationIds: string[]) => {
    return allNotificationIds.filter((id) => !readNotificationIds.has(id));
  }, [readNotificationIds]);

  return (
    <NotificationContext.Provider
      value={{
        readNotificationIds,
        isLoading,
        markAsRead,
        markAllAsRead,
        isRead,
        getUnreadCount,
        getUnreadNotificationIds,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotification = () => {
  const context = useContext(NotificationContext);
  if (context === undefined) {
    throw new Error('useNotification must be used within a NotificationProvider');
  }
  return context;
};
