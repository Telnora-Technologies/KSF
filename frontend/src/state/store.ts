import { configureStore, combineReducers } from '@reduxjs/toolkit';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { persistStore, persistReducer, createTransform, PersistConfig, FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER } from 'redux-persist';

import authReducer, { AuthState } from './features/authSlice';
import { apiSlice } from './features/apiSlice';

// Combine all your reducers
const rootReducer = combineReducers({
  auth: authReducer,
  [apiSlice.reducerPath]: apiSlice.reducer,
});

type RootReducerState = ReturnType<typeof rootReducer>;

// The bearer token lives in SecureStore (see src/api/index.ts) — it's the
// single credential that grants full API access, so it doesn't also belong
// in plaintext AsyncStorage. This transform strips it from the 'auth' slice
// before redux-persist writes to disk; nothing else reads state.auth.token
// (every actual request pulls the token from SecureStore via the axios
// interceptor), so omitting it here doesn't affect app behavior. Typed
// against RootReducerState (not just AuthState) so it doesn't widen the
// inferred RootState — an under-typed transform makes every `state.auth`
// access type as possibly-undefined app-wide.
const stripTokenTransform = createTransform<AuthState, AuthState, RootReducerState>(
  (inboundState) => ({ ...inboundState, token: null }),
  (outboundState) => outboundState,
  { whitelist: ['auth'] }
);

// Configuration for redux-persist
const persistConfig: PersistConfig<RootReducerState> = {
  key: 'root', // The key for the persisted state
  storage: AsyncStorage, // The storage engine to use
  whitelist: ['auth', apiSlice.reducerPath], // IMPORTANT: Only the 'auth' slice will be persisted
  transforms: [stripTokenTransform],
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
    }).concat(apiSlice.middleware),
});

// Create the persistor object
export const persistor = persistStore(store);

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;