import { Alert } from 'react-native';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import apiClient from '../api';

// Background location: keeps sending the phone's position while the person is ON DUTY
// (checked in and not yet checked out), even with the app closed or the phone locked.
//
// How it works on Android: a "foreground service" keeps the app alive and shows a
// permanent notification ("KSF is sharing your location") - Android requires that
// notification, and it is also the person's reminder that sharing is on. It stops
// by itself at check-out, at sign-out, and when the app finds the person is off duty.
//
// This file is imported once from the root layout, because TaskManager.defineTask has
// to run when the app process starts - also when Android starts the app headless.
export const BACKGROUND_LOCATION_TASK = 'ksf-background-location';

// Do not send more often than this, however often the phone reports a position.
const MIN_SEND_GAP_MS = 25_000;
// Look the street name up again only after the person has moved this far (metres).
const REGEOCODE_AFTER_M = 150;

// Straight-line distance in metres between two positions.
const getDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
};

let lastSentAt = 0;
let last: { latitude: number; longitude: number; address: string } | null = null;

const withTimeout = <T,>(promise: Promise<T>, ms: number) =>
  Promise.race([promise, new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);

TaskManager.defineTask(BACKGROUND_LOCATION_TASK, async ({ data, error }: TaskManager.TaskManagerTaskBody<{ locations?: Location.LocationObject[] }>) => {
  try {
    if (__DEV__) console.log('[bg-location] task fired', !!error, data?.locations?.length ?? 0);
    if (error || !data?.locations?.length) return;
    const now = Date.now();
    if (now - lastSentAt < MIN_SEND_GAP_MS) {
      if (__DEV__) console.log('[bg-location] skipped: sent less than 25s ago');
      return;
    }
    const { latitude, longitude } = data.locations[data.locations.length - 1].coords;
    if (!latitude || !longitude) return;

    let address = last?.address || '';
    const moved = last ? getDistance(last.latitude, last.longitude, latitude, longitude) : Infinity;
    if (!address || moved > REGEOCODE_AFTER_M) {
      try {
        const geo = await withTimeout(Location.reverseGeocodeAsync({ latitude, longitude }), 10_000);
        if (geo && geo.length > 0) {
          const { name, street, city } = geo[0];
          address = name || [street, city].filter(Boolean).join(', ') || address;
        }
      } catch {
        // The position is still worth sending without a fresh street name.
      }
    }
    if (!address.trim()) address = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;

    lastSentAt = now;
    if (__DEV__) console.log('[bg-location] sending');
    await apiClient.post('/user/location', { address, latitude, longitude });
    if (__DEV__) console.log('[bg-location] sent ok');
    last = { latitude, longitude, address };
  } catch (e: any) {
    if (__DEV__) console.log('[bg-location] send failed:', e?.message || String(e));
    // A failed send is simply tried again with the next position.
  }
});

export const hasBackgroundLocationPermission = async (): Promise<boolean> => {
  try {
    const bg = await Location.getBackgroundPermissionsAsync();
    return bg.status === 'granted';
  } catch {
    return false;
  }
};

export const isBackgroundLocationRunning = async (): Promise<boolean> => {
  try {
    return await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
  } catch {
    return false;
  }
};

// Begin sharing with the app closed. Returns false when the person has not allowed
// "all the time" location (the foreground reading keeps working while the app is open).
// True once sharing has been (re)started since this app process began. Android remembers a
// registered location task across an app update, a phone restart or the app being killed, so
// 'already started' can be true while its notification service is actually gone. Starting it
// afresh once per launch makes the service (and its notice) come back.
let startedThisLaunch = false;

export const startBackgroundLocation = async (): Promise<boolean> => {
  try {
    if (!(await hasBackgroundLocationPermission())) return false;
    if (await isBackgroundLocationRunning()) {
      if (startedThisLaunch) return true;
      try {
        await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
      } catch {
        // fall through and start it again
      }
    }
    await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
      // High, like check-in: 'left the venue' and 'gone quiet' depend on a true position, and
      // 'Balanced' relies on wifi / cell positioning, which can report nothing in some places.
      accuracy: Location.Accuracy.High,
      // A position about every minute even when the person is standing still. With a distance
      // filter (it was 25 m) Android sends nothing while someone stays at a post, so their last
      // seen went stale and the system could raise a false 'gone quiet'. 0 = report by time only.
      timeInterval: 60_000,
      distanceInterval: 0,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'KSF is sharing your location',
        notificationBody: 'Your team can see where you are while you are checked in. Check out to stop.',
        notificationColor: '#2563EB',
      },
    });
    startedThisLaunch = true;
    return true;
  } catch {
    return false;
  }
};

export const stopBackgroundLocation = async (): Promise<void> => {
  try {
    if (await isBackgroundLocationRunning()) {
      await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    }
  } catch {
    // Nothing to stop.
  }
  last = null;
  lastSentAt = 0;
  startedThisLaunch = false;
};

// Ask for "allow all the time", once the person has checked in. Explains why first,
// because Android sends them to a Settings page for this one. Returns true if granted.
export const askForBackgroundLocation = (): Promise<boolean> =>
  new Promise(async (resolve) => {
    if (await hasBackgroundLocationPermission()) {
      resolve(true);
      return;
    }
    Alert.alert(
      'Share your location while on duty?',
      'So your team lead and Gideon can see you even when the app is closed, KSF needs to be allowed to use your location "all the time". It only shares while you are checked in, and you will see a notice on your phone while it does. Check out to stop.',
      [
        { text: 'Not now', style: 'cancel', onPress: () => resolve(false) },
        {
          text: 'Allow',
          onPress: async () => {
            try {
              const fg = await Location.requestForegroundPermissionsAsync();
              if (fg.status !== 'granted') {
                resolve(false);
                return;
              }
              const bg = await Location.requestBackgroundPermissionsAsync();
              resolve(bg.status === 'granted');
            } catch {
              resolve(false);
            }
          },
        },
      ],
    );
  });