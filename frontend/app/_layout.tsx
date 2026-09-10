import React from 'react';
import { Provider } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';
import { Slot } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { store, persistor } from '../src/state/store';
import { ActivityIndicator } from 'react-native';
import { NotificationProvider } from '../src/contexts/NotificationContext';
import { ThemeProvider, useTheme } from '../src/theme/ThemeContext';

function RootLayoutInner() {
  const { isDark } = useTheme();

  return (
    <SafeAreaProvider>
      <NotificationProvider>
        <Slot />
        <StatusBar style={isDark ? 'light' : 'dark'} />
      </NotificationProvider>
    </SafeAreaProvider>
  );
}

export default function RootLayout() {
  return (
    <Provider store={store}>
      <PersistGate loading={<ActivityIndicator />} persistor={persistor}>
        <ThemeProvider>
          <RootLayoutInner />
        </ThemeProvider>
      </PersistGate>
    </Provider>
  );
}
