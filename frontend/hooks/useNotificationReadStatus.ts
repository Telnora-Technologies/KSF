import { useNotification } from '../src/contexts/NotificationContext';

export function useNotificationReadStatus() {
  return useNotification();
}
