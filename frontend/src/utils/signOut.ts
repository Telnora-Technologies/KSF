import { store } from '../state/store';
import { logout } from '../state/features/authSlice';
import { apiSlice } from '../state/features/apiSlice';
import { clearAuthToken } from '../api';

// How long to wait for the server before signing out on the phone anyway (a bad signal
// must never trap someone on a screen they are trying to leave).
export const SERVER_SIGN_OUT_WAIT_MS = 3000;

// THE way to sign out. It first tells the server to cancel the sign-in pass (so a copied
// pass stops working), waiting at most SERVER_SIGN_OUT_WAIT_MS, and only then clears the
// phone: the request needs the pass, so it must go before the pass is wiped. The phone
// is signed out whether or not the server answered. Callers do their own navigation.
export async function signOut(): Promise<void> {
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
