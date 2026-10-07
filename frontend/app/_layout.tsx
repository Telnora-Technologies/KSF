import React, { useEffect } from 'react';
import { Provider } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';
import { Slot } from 'expo-router';
import type { ErrorBoundaryProps } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { store, persistor, installFocusRefetch } from '../src/state/store';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { NotificationProvider } from '../src/contexts/NotificationContext';
import { ThemeProvider, useTheme } from '../src/theme/ThemeContext';
import { PinLockProvider } from '../src/contexts/PinLockContext';
import { RoleRefreshProvider } from '../src/contexts/RoleRefreshContext';
import { PushNotificationsProvider } from '../src/contexts/PushNotificationsProvider';
import CrashNotice from '../src/components/CrashNotice';
import { installCrashRecorder, saveCrashNote } from '../src/utils/crashRecorder';
import { initSentryIfConfigured } from '../src/utils/sentry';
import { signOut } from '../src/utils/signOut';
// Defines the background location task when the app process starts (also when Android starts
// the app with no screen, to deliver a position) - it must run at this top level.
import '../src/utils/backgroundLocation';

// Note every error the app does not catch, from here on.
installCrashRecorder();

// Does nothing on a build with no DSN configured, or one without Sentry's
// native piece compiled in yet - see sentry.ts.
initSentryIfConfigured();

// A screen with an open query now refetches by itself when the app comes back
// to the foreground (see store.ts's installFocusRefetch), instead of only
// ever fetching once on first open.
installFocusRefetch();

// The safety net. If any screen breaks, this replaces it with a calm message instead of
// the app closing. It sits outside the app's providers (they may be what broke), so it
// uses plain styling and talks to the store directly.
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    saveCrashNote(error, false);
  }, [error]);

  const handleSignOut = async () => {
    await signOut();
    retry();
  };

  return (
    <View style={boundaryStyles.container}>
      <Text style={boundaryStyles.title}>Something went wrong</Text>
      <Text style={boundaryStyles.body}>
        This screen ran into a problem. Your information is safe. Try again, and if it keeps happening, sign out and sign in
        again.
      </Text>
      <TouchableOpacity style={boundaryStyles.primary} onPress={retry} accessibilityRole="button">
        <Text style={boundaryStyles.primaryText}>Try again</Text>
      </TouchableOpacity>
      <TouchableOpacity style={boundaryStyles.secondary} onPress={handleSignOut} accessibilityRole="button">
        <Text style={boundaryStyles.secondaryText}>Sign out</Text>
      </TouchableOpacity>
    </View>
  );
}

const boundaryStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', padding: 32 },
  title: { fontSize: 24, fontWeight: '800', color: '#111827', marginBottom: 12, textAlign: 'center' },
  body: { fontSize: 16, color: '#4B5563', textAlign: 'center', lineHeight: 24, marginBottom: 32 },
  primary: { backgroundColor: '#4A5CFF', paddingVertical: 16, paddingHorizontal: 40, borderRadius: 14, marginBottom: 14, minWidth: 220, alignItems: 'center' },
  primaryText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  secondary: { paddingVertical: 14, paddingHorizontal: 40, minWidth: 220, alignItems: 'center' },
  secondaryText: { color: '#4A5CFF', fontSize: 16, fontWeight: '700' },
});

function RootLayoutInner() {
  const { isDark } = useTheme();

  return (
    <SafeAreaProvider>
      <NotificationProvider>
        {/* The PIN cover goes over everything below, so it also protects screens
            outside the main layout, and never throws the person out of their screen. */}
        <PinLockProvider>
          {/* Keeps roles up to date everywhere the person is signed in, including the
              screen for people who are not on an operation right now. */}
          <RoleRefreshProvider>
            {/* Groundwork for B8 (real push notifications): once signed in, tries to
                get this phone a push token and tell the server about it. Does nothing
                live yet — see PushNotificationsProvider's own comment. */}
            <PushNotificationsProvider>
              <Slot />
              <StatusBar style={isDark ? 'light' : 'dark'} />
              <CrashNotice />
            </PushNotificationsProvider>
          </RoleRefreshProvider>
        </PinLockProvider>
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
