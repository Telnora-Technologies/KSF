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
// import.meta.env. These two values are public Firebase web-app identifiers
// (the same ones already shipped in the page bundle), so they are written here
// directly. They were empty placeholders until 2026-10-08, which stopped the
// worker from starting and so no push pop-up was ever shown.
firebase.initializeApp({
  apiKey: 'AIzaSyAddn9rv2aP4uphyQyiTQe0bkcYSV9Qyg8',
  authDomain: 'koinonia-special-forces-6ad67.firebaseapp.com',
  projectId: 'koinonia-special-forces-6ad67',
  storageBucket: 'koinonia-special-forces-6ad67.appspot.com',
  messagingSenderId: '518684194751',
  appId: '1:518684194751:web:ba9c281d91e911184c530a',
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
