import React, { useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { router } from 'expo-router';
import type { RootState } from '../state/store';
import { useRegisterPushTokenMutation } from '../state/features/apiSlice';
import { requestPushToken } from '../utils/pushNotifications';
import { getNotificationRoute } from '../utils/notificationNavigation';

// Once signed in, asks for a push token and tells the server which phone the
// account is on. Silently does nothing if requestPushToken can't get one yet
// (see its own comment) — this is the groundwork half of B8; it doesn't
// actually deliver anything until the app also has a Firebase project and a
// new build. Tries once per sign-in, not on every render.
export function PushNotificationsProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, selectedRole } = useSelector((state: RootState) => state.auth);
  const handledColdStartTap = useRef(false);
  const [registerPushToken] = useRegisterPushTokenMutation();
  const triedForThisSignIn = useRef(false);

  useEffect(() => {
    if (!isAuthenticated) {
      triedForThisSignIn.current = false;
      return;
    }
    if (triedForThisSignIn.current) return;
    triedForThisSignIn.current = true;
    (async () => {
      const result = await requestPushToken();
      if (result.ok) {
        try {
          await registerPushToken({ token: result.token, platform: result.platform }).unwrap();
        } catch {
          // Not signed in yet at the moment this resolved, or a passing
          // network problem — the next sign-in retries.
        }
      }
    })();
  }, [isAuthenticated, registerPushToken]);

  // Tapping a phone notification (from the lock screen or the status bar) opens the
  // screen it is about, the same place tapping it inside the app goes. Before, the app
  // just opened on whatever screen it was last on. Needs a signed-in person with a role
  // chosen; expo-notifications is loaded defensively so a build without it is unharmed.
  useEffect(() => {
    if (!isAuthenticated || !selectedRole) return;
    let subscription: { remove: () => void } | undefined;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Notifications = require('expo-notifications');
      const openFrom = (response: any) => {
        const data = response?.notification?.request?.content?.data;
        if (!data?.type) return;
        const id = data.reference_id ? Number(data.reference_id) : undefined;
        try {
          router.push(getNotificationRoute(String(data.type), selectedRole, id) as any);
        } catch {
          // never let a bad link crash the app
        }
      };
      subscription = Notifications.addNotificationResponseReceivedListener(openFrom);
      // The tap that launched the app from closed.
      Notifications.getLastNotificationResponseAsync?.()
        .then((response: any) => {
          if (response && !handledColdStartTap.current) {
            handledColdStartTap.current = true;
            openFrom(response);
          }
        })
        .catch(() => undefined);
    } catch {
      // no notifications module in this build: nothing to listen to
    }
    return () => subscription?.remove();
  }, [isAuthenticated, selectedRole]);

  return <>{children}</>;
}
