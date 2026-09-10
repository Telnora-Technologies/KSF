import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const READ_NOTIFICATIONS_KEY = '@ksf_read_notifications';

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
  const [readNotificationIds, setReadNotificationIds] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadReadNotifications();
  }, []);

  const loadReadNotifications = async () => {
    try {
      const stored = await AsyncStorage.getItem(READ_NOTIFICATIONS_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        setReadNotificationIds(new Set(parsed));
      }
    } catch (error) {
      console.error('Error loading read notifications:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const saveReadNotifications = async (ids: Set<string>) => {
    try {
      await AsyncStorage.setItem(READ_NOTIFICATIONS_KEY, JSON.stringify([...ids]));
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
