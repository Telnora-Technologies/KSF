import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, AppStateStatus, Modal, View } from 'react-native';
import { useSelector } from 'react-redux';
import { router } from 'expo-router';
import type { RootState } from '../state/store';
import { getUserPin, isPinEnabled } from '../utils/pinStorage';
import { PinStatus, pinStatusFrom, shouldLock } from '../utils/pinLockRules';
import PinEntryPanel from '../features/auth/components/PinEntryPanel';
import { useAppTheme } from '../theme/useAppTheme';
import { signOut } from '../utils/signOut';

// U11b: the 5-minute background auto-logout used to live in (app)/_layout.tsx's
// own AppState listener, which is only mounted while sitting on a screen
// inside that layout - the 4 root-level edit screens (editRegion,
// editDepartment, editWorkforce, editOrganization) live outside it, so
// backgrounding the app for 5+ minutes while on one of those never tracked
// the time away at all. This context already tracks real background
// duration precisely, at the true root of the app, for the PIN cover below -
// reusing that same measurement here instead of a second, separate timer
// closes the gap for every screen at once, those 4 included.
const SESSION_TIMEOUT_MS = 5 * 60 * 1000;

// The PIN lock. It does not navigate anywhere: when it locks, a full-screen cover
// (a Modal) goes OVER whatever the person was doing, so a half-filled form or a
// results screen is still exactly there after the right PIN. It covers the whole app,
// including screens outside the main layout. It locks:
//   - when the app is opened fresh (a killed and reopened app asks for the PIN),
//   - when the app comes back after more than PIN_LOCK_GRACE_MS out of sight.
// It never opens by mistake: if the PIN cannot be read, the cover stays and the only
// way on is to sign in again. See utils/pinLockRules.ts for the rules.

interface PinLockValue {
  locked: boolean;
  unlock: () => void;
}

const PinLockContext = createContext<PinLockValue>({ locked: false, unlock: () => {} });

export const usePinLock = () => useContext(PinLockContext);

async function readPinStatus(userId?: string): Promise<PinStatus> {
  if (!userId) return 'off';
  try {
    const [enabledFlag, storedPin] = await Promise.all([isPinEnabled(userId), getUserPin(userId)]);
    return pinStatusFrom(enabledFlag, storedPin);
  } catch {
    return 'error'; // cannot read the phone's secure storage: treat as locked, never as open
  }
}

export function PinLockProvider({ children }: { children: React.ReactNode }) {
  const theme = useAppTheme();
  const { isAuthenticated, user } = useSelector((state: RootState) => state.auth);
  const userId = user?.id ? String(user.id) : undefined;
  const signedIn = isAuthenticated && !!userId;

  // A session restored at start-up is locked straight away (before anything shows);
  // the PIN check below then lifts the cover if this person has no PIN.
  const [locked, setLocked] = useState(signedIn);
  const [checking, setChecking] = useState(signedIn);
  const [status, setStatus] = useState<PinStatus | undefined>(undefined);

  const coldStartRef = useRef(signedIn);
  const statusRef = useRef<PinStatus | undefined>(undefined);
  const signedInRef = useRef(signedIn);
  const userIdRef = useRef(userId);
  const backgroundedAt = useRef<number | null>(null);
  const appState = useRef<AppStateStatus>(AppState.currentState);
  signedInRef.current = signedIn;
  userIdRef.current = userId;

  const refreshStatus = useCallback(async (): Promise<PinStatus> => {
    const s = await readPinStatus(userIdRef.current);
    statusRef.current = s;
    setStatus(s);
    return s;
  }, []);

  // Signing in or out, and the very first start.
  useEffect(() => {
    if (!signedIn) {
      coldStartRef.current = false;
      statusRef.current = undefined;
      setLocked(false);
      setChecking(false);
      return;
    }
    const wasColdStart = coldStartRef.current;
    coldStartRef.current = false;
    let cancelled = false;
    refreshStatus().then((s) => {
      if (cancelled) return;
      // Only a restored session is locked here; someone who has just typed their
      // password is not asked for a PIN straight after.
      if (wasColdStart) setLocked(shouldLock({ signedIn: true, status: s, coldStart: true, awayMs: 0 }));
      setChecking(false);
    });
    return () => {
      cancelled = true;
    };
  }, [signedIn, userId, refreshStatus]);

  // Leaving and returning.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next: AppStateStatus) => {
      const wasActive = appState.current === 'active';
      const wasAway = appState.current.match(/inactive|background/);
      appState.current = next;

      if (wasActive && next.match(/inactive|background/)) {
        backgroundedAt.current = Date.now();
        // Learn the PIN settings now, while away, so the cover can go up instantly on return.
        refreshStatus();
        return;
      }

      if (wasAway && next === 'active') {
        const awayMs = backgroundedAt.current ? Date.now() - backgroundedAt.current : 0;
        backgroundedAt.current = null;
        if (signedInRef.current && awayMs >= SESSION_TIMEOUT_MS) {
          // Automatic lock-out, not the person's choice: keep their phone's alerts.
          signOut({ keepPushToken: true });
          router.replace('/(auth)/login');
          return;
        }
        if (
          shouldLock({ signedIn: signedInRef.current, status: statusRef.current, coldStart: false, awayMs })
        ) {
          // Cover first, verify after: no moment where the screen shows unprotected.
          setChecking(statusRef.current === undefined);
          setLocked(true);
          refreshStatus().then((s) => {
            if (s === 'off') setLocked(false);
            setChecking(false);
          });
        }
      }
    });
    return () => subscription.remove();
  }, [refreshStatus]);

  const unlock = useCallback(() => setLocked(false), []);

  return (
    <PinLockContext.Provider value={{ locked, unlock }}>
      {children}
      <Modal visible={locked && signedIn} animationType="none" transparent={false} statusBarTranslucent onRequestClose={() => {}}>
        {checking ? (
          <View style={{ flex: 1, backgroundColor: theme.colors.background, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={theme.colors.primary} />
          </View>
        ) : (
          <PinEntryPanel onUnlocked={unlock} pinProblem={status === 'error'} />
        )}
      </Modal>
    </PinLockContext.Provider>
  );
}
