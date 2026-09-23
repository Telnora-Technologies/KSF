import React, { useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../state/store';
import { useRegisterPushTokenMutation } from '../state/features/apiSlice';
import { requestPushToken } from '../utils/pushNotifications';

// Once signed in, asks for a push token and tells the server which phone the
// account is on. Silently does nothing if requestPushToken can't get one yet
// (see its own comment) — this is the groundwork half of B8; it doesn't
// actually deliver anything until the app also has a Firebase project and a
// new build. Tries once per sign-in, not on every render.
export function PushNotificationsProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated } = useSelector((state: RootState) => state.auth);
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

  return <>{children}</>;
}
