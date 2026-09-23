// When the PIN cover goes over the app. Kept free of React and phone code so the rules
// can be tested on their own.

// Leaving the app for less than this (a quick look at another app, copying a password
// from WhatsApp) does not lock it. Longer does.
export const PIN_LOCK_GRACE_MS = 20_000;

// What is known about this person's PIN on this phone:
//  on    - a PIN is set and switched on
//  off   - no PIN is switched on for this person
//  error - the PIN settings could not be read, or say "on" while the PIN itself is
//          missing (for example after restoring a phone). This must lock, never open.
export type PinStatus = 'on' | 'off' | 'error';

// Turns what the phone's secure storage returned into a PinStatus.
export function pinStatusFrom(enabledFlag: string | null, storedPin: string | null): PinStatus {
  if (enabledFlag === 'true') return storedPin ? 'on' : 'error';
  return 'off';
}

// Changing or switching off a PIN must first prove the CURRENT PIN, or anyone holding an
// unlocked phone could remove the lock. Needed whenever a PIN exists ('on') or cannot be
// read ('error', fail closed); not needed when there is none yet ('off': first-time setup).
export function needsCurrentPin(status: PinStatus | undefined): boolean {
  return status !== 'off';
}

export interface LockInput {
  signedIn: boolean;
  status: PinStatus | undefined; // undefined = not known yet
  coldStart: boolean; // the app was just opened (not returned to)
  awayMs: number; // how long the app was out of sight (ignored on a cold start)
}

// Should the PIN cover be shown right now?
export function shouldLock({ signedIn, status, coldStart, awayMs }: LockInput): boolean {
  if (!signedIn) return false; // nobody to protect; the sign-in screen is showing
  if (status === 'off') return false;
  // 'on', 'error' and "not known yet" all lock: when in doubt, keep the door shut.
  if (coldStart) return true;
  return awayMs > PIN_LOCK_GRACE_MS;
}
