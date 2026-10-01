// Firebase Cloud Messaging for the web dashboard's browser push
// notifications — the same Firebase project the phone app already uses
// (project_id "koinonia-special-forces-6ad67"). Only the messaging module is
// used here; this app has its own auth, so auth/firestore/etc are never
// pulled in.
//
// VITE_FIREBASE_PROJECT_ID and VITE_FIREBASE_MESSAGING_SENDER_ID are not
// secret (they're already public in frontend/google-services.json for the
// phone app), so they're baked in as defaults below. VITE_FIREBASE_API_KEY
// and VITE_FIREBASE_APP_ID are real per-app values that don't exist yet —
// they require registering a Web app in the Firebase Console, a step the
// owner does separately. Until then this module exports an "unavailable"
// state instead of throwing, so the rest of the dashboard works exactly as
// before.
import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getMessaging, type Messaging } from 'firebase/messaging';

const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;
const appId = import.meta.env.VITE_FIREBASE_APP_ID;
const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID || 'koinonia-special-forces-6ad67';
const messagingSenderId = import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '518684194751';

export const firebaseConfig = {
  apiKey,
  authDomain: `${projectId}.firebaseapp.com`,
  projectId,
  storageBucket: `${projectId}.appspot.com`,
  messagingSenderId,
  appId,
};

// Push is only usable once both of the not-yet-configured values exist.
export const firebaseAvailable = Boolean(apiKey && appId);

let app: FirebaseApp | null = null;
let messaging: Messaging | null = null;

if (firebaseAvailable) {
  try {
    app = initializeApp(firebaseConfig);
    // getMessaging() throws in environments without the Push/Notification
    // APIs (older browsers, some embedded webviews) - never let that crash
    // the module at import time.
    messaging = getMessaging(app);
  } catch (err) {
    console.warn('Firebase messaging could not be initialized:', err);
    app = null;
    messaging = null;
  }
}

export { app as firebaseApp, messaging as firebaseMessaging };
