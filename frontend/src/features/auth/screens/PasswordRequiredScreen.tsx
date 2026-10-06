import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { router, Redirect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { RootState } from '../../../state/store';
import { passwordChangeCompleted } from '../../../state/features/authSlice';
import { signOut } from '../../../utils/signOut';
import { ROUTE_LOGIN } from '../../../utils/entryRoute';
import { isPinEnabled, getUserPin } from '../../../utils/pinStorage';
import { useAppTheme } from '../../../theme/useAppTheme';
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import ChangePasswordModal from '../../shared/components/ChangePasswordModal';

// Shown right after sign-in when an Admin has reset the person's password. The
// server refuses everything else until they choose their own, so this is the
// only thing they can do (or sign out).
const PasswordRequiredScreen = () => {
  const theme = useAppTheme();
  const dispatch = useDispatch();
  const user = useSelector((state: RootState) => state.auth.user);
  const isAuthenticated = useSelector((state: RootState) => state.auth.isAuthenticated);

  const handleChanged = async () => {
    dispatch(passwordChangeCompleted());
    // Same next step as a normal sign-in.
    const userId = user?.id;
    const pinEnabled = userId ? await isPinEnabled(userId) : null;
    const hasPin = userId ? await getUserPin(userId) : null;
    if (pinEnabled !== 'true' || !hasPin) {
      router.replace('/(auth)/pin-setup');
    } else {
      router.replace('/(auth)/roleSelector');
    }
  };

  const handleSignOut = async () => {
    await signOut();
    router.replace('/(auth)/login');
  };

  // Signed out meanwhile (session expired): back to sign-in rather than a dead screen.
  if (!isAuthenticated) {
    return <Redirect href={ROUTE_LOGIN as any} />;
  }

  return (
    <ScreenContainer edges={['top']}>
      <View style={styles.body}>
        <Ionicons name="key-outline" size={48} color={theme.colors.primary} />
        <Text style={[styles.title, { color: theme.colors.text }]}>Choose a new password</Text>
        <Text style={[styles.text, { color: theme.colors.textSecondary }]}>
          Your password was reset by an administrator. You need to set your own before you can use the app.
        </Text>
        <TouchableOpacity
          style={styles.signOut}
          onPress={handleSignOut}
          accessibilityLabel="Sign out"
          accessibilityRole="button"
        >
          <Text style={[styles.signOutText, { color: theme.colors.textSecondary }]}>Sign out</Text>
        </TouchableOpacity>
      </View>
      <ChangePasswordModal visible required onClose={() => {}} onChanged={handleChanged} />
    </ScreenContainer>
  );
};

const styles = StyleSheet.create({
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12 },
  title: { fontSize: 20, fontWeight: '800', textAlign: 'center' },
  text: { fontSize: 14, textAlign: 'center' },
  signOut: { marginTop: 24, padding: 12 },
  signOutText: { fontSize: 14, fontWeight: '600' },
});

export default PasswordRequiredScreen;
