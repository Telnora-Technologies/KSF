import { configureStore, combineReducers, isAnyOf } from '@reduxjs/toolkit';
import { setupListeners } from '@reduxjs/toolkit/query';
import { AppState, AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { persistStore, persistReducer, createTransform, PersistConfig } from 'redux-persist';

import authReducer, { AuthState } from './features/authSlice';
import { apiSlice } from './features/apiSlice';
import { logout, sessionExpired } from './features/authSlice';
import { PERSISTED_KEYS, dropSavedApiCache } from './persistRules';
import { createLogoutResetMiddleware } from './logoutReset';
import { setActingRole } from '../api';

// Combine all your reducers
const rootReducer = combineReducers({
  auth: authReducer,
  [apiSlice.reducerPath]: apiSlice.reducer,
});

type RootReducerState = ReturnType<typeof rootReducer>;

// The bearer token lives in SecureStore (see src/api/index.ts) — it's the
// single credential that grants full API access, so it doesn't also belong
// in plaintext AsyncStorage. This transform always strips it from the
// 'auth' slice before redux-persist writes to disk; nothing reads
// state.auth.token as an auth signal (every actual request pulls the token
// from SecureStore via the axios interceptor, and screens gate on
// isAuthenticated instead), so omitting it here doesn't affect app
// behavior. Typed against RootReducerState (not just AuthState) so it
// doesn't widen the inferred RootState — an under-typed transform makes
// every `state.auth` access type as possibly-undefined app-wide.
//
// When the user didn't opt into "remember me", the whole slice is reset to
// its logged-out shape before persisting — otherwise isAuthenticated/user/
// selectedRole would survive a restart on their own even though the token
// (the only thing "remember me" was ever presented to the user as
// controlling) does not, leaving a UI that still looks logged in.
const stripTokenTransform = createTransform<AuthState, AuthState, RootReducerState>(
  (inboundState) =>
    inboundState.remember
      ? { ...inboundState, token: null }
      : { user: null, token: null, isAuthenticated: false, selectedRole: null, remember: true },
  (outboundState) => outboundState,
  { whitelist: ['auth'] }
);

// Configuration for redux-persist. Only the sign-in state is saved (see
// persistRules.ts): the API data cache is never written to the phone, and any
// copy an older version of the app saved is dropped when it is read back.
const persistConfig: PersistConfig<RootReducerState> = {
  key: 'root', // The key for the persisted state
  version: 1,
  storage: AsyncStorage, // The storage engine to use
  whitelist: PERSISTED_KEYS, // IMPORTANT: Only the 'auth' slice will be persisted
  transforms: [stripTokenTransform],
  migrate: (state) => Promise.resolve(dropSavedApiCache(state) as any),
};

// Create a persisted reducer
const persistedReducer = persistReducer(persistConfig, rootReducer);

export const store = configureStore({
  reducer: persistedReducer, // Use the persisted reducer
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      // This is needed to avoid non-serializable state issues with redux-persist
      serializableCheck: false,
      immutableCheck: false,
    })
      .concat(apiSlice.middleware)
      // Every logout empties the API data cache (all logout paths, one rule).
      .concat(createLogoutResetMiddleware(isAnyOf(logout, sessionExpired), apiSlice.util.resetApiState)),
});

// The acting role (hat): every request carries the selected role (X-Acting-Role) and the answers that
// depend on it (Guide, lessons) are fetched again as soon as the person switches role.
let lastActingRole: string | null | undefined = undefined;
const followActingRole = () => {
  const role = store.getState().auth?.selectedRole ?? null;
  if (role === lastActingRole) return;
  const first = lastActingRole === undefined;
  lastActingRole = role;
  setActingRole(role);
  if (!first) store.dispatch(apiSlice.util.invalidateTags(['Tutor', 'Guide']));
};
store.subscribe(followActingRole);
followActingRole();

// Create the persistor object
export const persistor = persistStore(store);

// RTK Query's refetchOnFocus/refetchOnReconnect (turned on for every query in
// apiSlice.ts) listen for the browser's 'visibilitychange'/'online' events by
// default — React Native has neither, so without this a screen that had been
// backgrounded would keep showing whatever it last fetched, no matter how
// long ago, until the person pulled to refresh by hand. AppState.addEventListener
// is the phone equivalent of "the tab became visible again": it fires when the
// app returns to the foreground (opened from the background, or unlocked),
// which is also when a real phone most often regains its network connection.
// There is no equivalent wiring for a Wi‑Fi/data drop while the app stays in
// the foreground — that needs @react-native-community/netinfo, a new native
// module (a new APK build), not added here; can be added for the release build.
export function installFocusRefetch(): () => void {
  return setupListeners(store.dispatch, (dispatch, { onFocus, onFocusLost }) => {
    const subscription = AppState.addEventListener('change', (status: AppStateStatus) => {
      dispatch(status === 'active' ? onFocus() : onFocusLost());
    });
    return () => subscription.remove();
  });
}

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;