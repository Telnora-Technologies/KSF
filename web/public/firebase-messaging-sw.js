// Firebase Cloud Messaging background service worker for the web dashboard.
// Must be a plain static JS file served from the origin root (Firebase's web
// SDK requirement) - it is NOT bundled by Vite. This coexists alongside the
// Workbox-generated service worker (dist/sw.js) from vite-plugin-pwa; two
// service workers registered at the root is a standard, supported pattern -
// this file does not replace or interfere with the PWA one.
//
// The config values below are the same ones used by src/lib/firebase.ts. The
// project id and sender id are not secret (already public in the phone app's
// google-services.json); the API key and app id are read at build time from
// Vite env vars and inlined here by a tiny build step - see note below. Until
// those are configured, this worker will fail to initialize messaging, which
// is fine: it simply means no background push arrives, same as everywhere
// else in this feature degrading gracefully.

importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');

// NOTE: this file is served as-is (not processed by Vite), so it cannot read
// import.meta.env. The API key/app id are not secret enough to justify a
// build step just for this file (an FCM Web API key is restricted to
// receiving push for this project, not a general credential), but they are
// not yet issued at all - placeholders here are harmless no-ops until the
// owner registers a Web app in the Firebase Console and these are filled in.
firebase.initializeApp({
  apiKey: self.__FIREBASE_API_KEY__ || '',
  authDomain: 'koinonia-special-forces-6ad67.firebaseapp.com',
  projectId: 'koinonia-special-forces-6ad67',
  storageBucket: 'koinonia-special-forces-6ad67.appspot.com',
  messagingSenderId: '518684194751',
  appId: self.__FIREBASE_APP_ID__ || '',
});

let messaging = null;
try {
  messaging = firebase.messaging();
} catch (err) {
  // No valid config yet (api key/app id not issued) - the worker still
  // installs/activates fine, it just never receives a push.
  console.warn('[firebase-messaging-sw] messaging unavailable:', err);
}

if (messaging) {
  messaging.onBackgroundMessage((payload) => {
    const title = payload.notification?.title || payload.data?.title || 'KSF';
    const body = payload.notification?.body || payload.data?.body || '';
    self.registration.showNotification(title, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      data: payload.data || {},
    });
  });
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow('/');
    })
  );
});
