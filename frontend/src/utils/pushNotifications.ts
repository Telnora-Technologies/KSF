// Groundwork for real phone push notifications (tracker B8). This half can be
// built and tested now; it does nothing live until two things the owner must
// provide exist: a Firebase project (Android's delivery service) registered
// with the app's Expo/EAS project, and a new app build that includes this
// native module (Metro cannot hot-update a new native module in — confirmed
// live: the CURRENT installed build has no 'ExpoPushTokenManager' native
// module at all, so every call here must fail safely, not crash the app,
// until that new build exists). Nothing in this file may run at import time —
// only inside requestPushToken's own try/catch — because a native call that
// throws outside a try/catch crashes the whole app on import, not just this
// feature.
import Constants from 'expo-constants';
import { Platform } from 'react-native';

export type PushTokenResult =
  | { ok: true; token: string; platform: 'android' }
  | { ok: false; reason: string };

let handlerInstalled = false;

// The token this phone last got, so signing out can tell the server to stop sending to it.
let lastPushToken: string | null = null;
export const getLastPushToken = () => lastPushToken;

// Foreground behaviour: a push that arrives while the app is already open
// still shows a banner and plays a sound, the same as one that arrives while
// the app is closed. Only called from inside requestPushToken's try/catch,
// once, and only after Platform/Device checks pass — never at module import.
function installNotificationHandlerOnce() {
  if (handlerInstalled) return;
  handlerInstalled = true;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Notifications = require('expo-notifications');
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

// Asks for notification permission and returns this device's Expo push
// token, or explains why there isn't one. Never throws — a phone that can't
// get a token (the current build with no native module yet, an emulator,
// permission refused, no EAS project configured) must not break anything
// else the app does.
export async function requestPushToken(): Promise<PushTokenResult> {
  try {
    if (Platform.OS !== 'android') {
      return { ok: false, reason: 'iOS is not part of this build (Android only, by design)' };
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Device = require('expo-device');
    if (!Device.isDevice) {
      return { ok: false, reason: 'push tokens are not available on an emulator' };
    }
    installNotificationHandlerOnce();
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Notifications = require('expo-notifications');
    const existing = await Notifications.getPermissionsAsync();
    let status = existing.status;
    if (status !== 'granted') {
      const asked = await Notifications.requestPermissionsAsync();
      status = asked.status;
    }
    if (status !== 'granted') {
      return { ok: false, reason: 'notification permission was not granted' };
    }
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    if (!projectId) {
      return { ok: false, reason: 'no EAS project id configured' };
    }
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    lastPushToken = token;
    return { ok: true, token, platform: 'android' };
  } catch (error: any) {
    // Expected until the app has a real Firebase project and a new build —
    // the native module throws instead of returning a status in that case.
    return { ok: false, reason: error?.message || 'could not get a push token yet (needs the Firebase setup and a new build)' };
  }
}
