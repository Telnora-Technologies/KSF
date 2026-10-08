// Web dashboard's half of real browser push notifications, backed by
// Firebase Cloud Messaging. Mirrors the phone app's requestPushToken()
// (frontend/src/utils/pushNotifications.ts): checks permission, gets a
// token, and the caller POSTs it to the backend's existing /push-token
// endpoint. Only ever called from an explicit user action (a button in
// Settings) - never auto-prompted on page load, since browsers
// penalize/block permission requests that aren't tied to user intent.
import { getToken, onMessage } from 'firebase/messaging';
import { firebaseAvailable, firebaseMessaging } from '../lib/firebase';

export type WebPushTokenResult =
  | { ok: true; token: string; platform: 'web' }
  | { ok: false; reason: string };

// Mirrors the phone's PushTokenResult shape/behavior - never throws. A
// browser that can't get a token (unsupported, permission denied, no VAPID
// key configured, Firebase not set up yet) must not break anything else the
// dashboard does.
export async function requestWebPushPermission(): Promise<WebPushTokenResult> {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return { ok: false, reason: 'this browser does not support push notifications' };
    }
    if (!firebaseAvailable || !firebaseMessaging) {
      return { ok: false, reason: 'push notifications are not configured for this deployment yet' };
    }

    let status = Notification.permission;
    if (status === 'default') {
      status = await Notification.requestPermission();
    }
    if (status !== 'granted') {
      return { ok: false, reason: 'notification permission was not granted' };
    }

    const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
    if (!vapidKey) {
      return { ok: false, reason: 'no VAPID key configured for web push yet' };
    }

    // Its own scope: a browser keeps ONE worker per scope, and the app's normal
    // PWA worker (sw.js) already owns '/'. Registering this one on '/' too made
    // them replace each other, so pushes reached a worker that never showed them.
    const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
      scope: '/firebase-cloud-messaging-push-scope',
    });
    const token = await getToken(firebaseMessaging, {
      vapidKey,
      serviceWorkerRegistration: registration,
    });
    if (!token) {
      return { ok: false, reason: 'could not get a push token from Firebase' };
    }
    return { ok: true, token, platform: 'web' };
  } catch (error: any) {
    return { ok: false, reason: error?.message || 'could not get a push token yet' };
  }
}

// While a KSF window is open and visible, Firebase hands an incoming push to that
// window instead of showing a pop-up, so the page has to show it itself.
// Safe to call more than once: it only listens once per page load.
let foregroundListening = false;
export function startForegroundPushListener(): void {
  if (foregroundListening || !firebaseAvailable || !firebaseMessaging) return;
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return;
  foregroundListening = true;
  onMessage(firebaseMessaging, async (payload) => {
    try {
      const title = payload.notification?.title || payload.data?.title || 'KSF';
      const body = payload.notification?.body || payload.data?.body || '';
      const registration = await navigator.serviceWorker.getRegistration('/firebase-cloud-messaging-push-scope');
      await registration?.showNotification(title, { body, icon: '/pwa-192x192.png', badge: '/pwa-192x192.png', data: payload.data || {} });
    } catch {
      // a display problem must never break the page
    }
  });
}

// Current notification permission, for display purposes (so Settings can
// show the current state without triggering a new prompt).
export function currentWebPushPermission(): 'granted' | 'denied' | 'default' | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}
