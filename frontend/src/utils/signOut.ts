import { store } from '../state/store';
import { logout } from '../state/features/authSlice';
import { apiSlice } from '../state/features/apiSlice';
import apiClient, { clearAuthToken } from '../api';
import { getLastPushToken } from './pushNotifications';
import { stopBackgroundLocation } from './backgroundLocation';

// How long to wait for the server before signing out on the phone anyway (a bad signal
// must never trap someone on a screen they are trying to leave).
export const SERVER_SIGN_OUT_WAIT_MS = 3000;

// THE way to sign out. It first tells the server to cancel the sign-in pass (so a copied
// pass stops working), waiting at most SERVER_SIGN_OUT_WAIT_MS, and only then clears the
// phone: the request needs the pass, so it must go before the pass is wiped. The phone
// is signed out whether or not the server answered. Callers do their own navigation.
//
// keepPushToken is for the AUTOMATIC sign-out after the app has been away too long (the
// person did not choose to leave): their phone keeps getting alerts for the account, the
// way a messaging app does. Only a sign-out the person asked for removes the phone's
// notification address.
export async function signOut(options: { keepPushToken?: boolean } = {}): Promise<void> {
  // Stop sharing this phone's position in the background: the next person to use the phone
  // (or nobody) must not keep sending it under this account.
  await stopBackgroundLocation();
  // First, stop alerts for this account reaching this phone (someone else may hold it
  // next) - best effort and quick, like the rest of sign-out.
  const pushToken = options.keepPushToken ? null : getLastPushToken();
  if (pushToken) {
    try {
      await Promise.race([
        apiClient.delete('/notifications/push-token', { data: { token: pushToken } }).catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ]);
    } catch {
      // never let this stop the sign-out
    }
  }
  try {
    await Promise.race([
      store.dispatch(apiSlice.endpoints.logoutUser.initiate()).unwrap().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, SERVER_SIGN_OUT_WAIT_MS)),
    ]);
  } catch {
    // never let a failed server call stop the sign-out
  }
  store.dispatch(logout());
  await clearAuthToken().catch(() => {});
}
