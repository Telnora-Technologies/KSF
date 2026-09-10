import { configureStore, combineReducers } from '@reduxjs/toolkit';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { persistStore, persistReducer, FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER } from 'redux-persist';

import authReducer from './features/authSlice';
import { apiSlice } from './features/apiSlice';

// Configuration for redux-persist
const persistConfig = {
  key: 'root', // The key for the persisted state
  storage: AsyncStorage, // The storage engine to use
  whitelist: ['auth', apiSlice.reducerPath], // IMPORTANT: Only the 'auth' slice will be persisted
};

// Combine all your reducers
const rootReducer = combineReducers({
  auth: authReducer,
  [apiSlice.reducerPath]: apiSlice.reducer,
});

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