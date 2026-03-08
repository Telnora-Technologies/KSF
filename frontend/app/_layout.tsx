import React from 'react';
import { Provider } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';
import { Slot } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { store, persistor } from '../src/state/store';
import { ActivityIndicator } from 'react-native';
import { NotificationProvider } from '../src/contexts/NotificationContext';

export default function RootLayout() {
  return (
    <Provider store={store}>
      <PersistGate loading={<ActivityIndicator />} persistor={persistor}>
        <SafeAreaProvider>
          <NotificationProvider>
            <Slot />
            <StatusBar style="light" backgroundColor="#000000" />
          </NotificationProvider>
        </SafeAreaProvider>
      </PersistGate>
    </Provider>
  );
}
