import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, ActivityIndicator } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { router, Redirect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { RootState } from '../../../state/store';
import { setSelectedRole } from '../../../state/features/authSlice';
import { signOut } from '../../../utils/signOut';
import { UserRole } from '../../../types';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';
import ChangePasswordModal from '../../shared/components/ChangePasswordModal';
import { useRoleRefresh } from '../../../contexts/RoleRefreshContext';
import { ROUTE_PASSWORD_REQUIRED, ROUTE_LOGIN } from '../../../utils/entryRoute';
import { roleDetails } from '../roleDetails';
import { autoSelectableRole, mayAutoSelect } from '../../../utils/autoSelectRole';

export { roleDetails };

const RoleSelectorScreen = () => {
  const theme = useAppTheme();
  const dispatch = useDispatch();
  const user = useSelector((state: RootState) => state.auth.user);
  const isAuthenticated = useSelector((state: RootState) => state.auth.isAuthenticated);
  const styles = createStyles(theme);
  const [isPasswordModalVisible, setPasswordModalVisible] = React.useState(false);
  const { refreshNow } = useRoleRefresh();
  const [checking, setChecking] = React.useState(false);
  const [checkedNothing, setCheckedNothing] = React.useState(false);
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);

  // Exactly one role the app can show: nothing to choose, so go straight in with it (the same as the website). Two or more,
  // or none, keep this screen. Done here because every way in (sign-in, PIN setup, forced password change, opening the app)
  // ends on this screen, and setSelectedRole is what the acting-role header, push token and location start follow.
  const onlyRole = autoSelectableRole<UserRole>(user?.roles as UserRole[] | undefined, (r) => !!roleDetails[r]);
  const mustChange = !!user?.must_change_password;
  const autoRole = onlyRole && mayAutoSelect({ isAuthenticated, mustChangePassword: mustChange, selectedRole }) ? onlyRole : null;
  React.useEffect(() => {
    if (!autoRole) return;
    dispatch(setSelectedRole(autoRole));
    router.replace('/(app)/dashboard');
  }, [autoRole, dispatch]);

  // Ask the server now whether an Admin has put this person on an operation.
  const handleCheckAgain = async () => {
    setChecking(true);
    setCheckedNothing(false);
    const result = await refreshNow();
    setChecking(false);
    // 'gained-first' shows its own notice and the role appears on this screen.
    if (result === 'same' || result === 'error') setCheckedNothing(true);
  };

  const handleRoleSelect = (role: UserRole) => {
    dispatch(setSelectedRole(role));
    router.replace('/(app)/dashboard');
  };

  const handleBackToLogin = async () => {
    // Invalidate the token server-side before clearing it locally —
    // best-effort, local logout proceeds regardless of the result. Must be
    // awaited: clearAuthToken() wipes the token this request needs to
    // authenticate itself, so firing them concurrently can send the logout
    // request with no Authorization header.
    await signOut();
    router.replace('/(auth)/login');
  };

  // A pending forced password change comes first, even if someone lands here by a link.
  if (user?.must_change_password) {
    return <Redirect href={ROUTE_PASSWORD_REQUIRED as any} />;
  }

  // Signed out (the session expired while waiting here): back to sign-in, not a
  // spinner with no way out.
  if (!isAuthenticated) {
    return <Redirect href={ROUTE_LOGIN as any} />;
  }

  // Going straight in with the only role: a spinner for a moment, not the selector.
  if (autoRole) {
    return (
      <ScreenContainer edges={['top']}>
        <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 100 }} />
      </ScreenContainer>
    );
  }

  if (!user || !user.roles) {
    return (
      <ScreenContainer edges={['top']}>
        <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 100 }} />
      </ScreenContainer>
    );
  }

  // Only roles the app knows how to show; a person on no active operation
  // (roster roles come and go with operations) may have none.
  const availableRoles = user.roles.filter((role) => !!roleDetails[role]);

  return (
    <ScreenContainer edges={['top']}>
      {/* minimal removed: a role-less person still has notifications addressed to
          them personally (including the one telling them a role arrived), so the
          bell belongs here too — the unit/role pickers it would otherwise also
          show stay hidden on their own, since a role-less person has neither. */}
      <AppHeader title="Role Selection" subtitle="Tactical Identity" icon="person" userAvatar={user.avatar} />

      <View style={styles.welcomeSection}>
        <View style={styles.avatarBox}>
            <Image source={{ uri: user.avatar }} style={styles.avatarImg} />
        </View>
        <Text style={styles.welcomeText}>WELCOME, {user.name?.toUpperCase() ?? ''}</Text>
        <Text style={styles.hintText}>Choose your operational role for this session</Text>
      </View>

      <View style={styles.grid}>
          {availableRoles.length === 0 && (
            <View style={styles.noRoleBox}>
              <Ionicons name="information-circle-outline" size={28} color={theme.colors.textSecondary} />
              <Text style={styles.noRoleTitle}>You&apos;re not on an active operation right now.</Text>
              <Text style={styles.noRoleText}>
                Your access returns when an admin puts you on an operation that is running. This screen checks by itself every minute, or you can check now. You can still change your password below.
              </Text>
              <TouchableOpacity
                style={styles.checkAgainButton}
                onPress={handleCheckAgain}
                disabled={checking}
                accessibilityLabel="Check again"
                accessibilityRole="button"
              >
                {checking ? <ActivityIndicator color={theme.colors.primary} /> : <Text style={styles.checkAgainText}>Check again</Text>}
              </TouchableOpacity>
              {checkedNothing && <Text style={styles.noRoleText}>Still not on an active operation.</Text>}
            </View>
          )}
          {availableRoles.map((role) => {
            const details = roleDetails[role]!;
            return (
              <TouchableOpacity
                key={role}
                style={styles.card}
                onPress={() => handleRoleSelect(role)}
                accessibilityLabel={`Select role ${details.title}`}
                accessibilityRole="button"
              >
                <View style={styles.iconBox}>
                  <Ionicons name={details.icon} size={32} color={theme.colors.primary} />
                </View>
                <Text style={styles.cardTitle}>{details.title.toUpperCase()}</Text>
                <Ionicons name="chevron-forward" size={14} color={theme.colors.textSecondary} style={styles.chevron} />
              </TouchableOpacity>
            );
          })}
      </View>

      {/* Reachable even with no role right now — chat shows nobody until an active
          team exists (its own scoping), but there is no reason to hide it. */}
      <TouchableOpacity
        style={styles.passwordButton}
        onPress={() => router.push('/(app)/chat')}
        accessibilityLabel="Chat"
        accessibilityRole="button"
      >
        <Ionicons name="chatbubbles-outline" size={18} color={theme.colors.primary} />
        <Text style={styles.passwordButtonText}>Chat</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.passwordButton}
        onPress={() => setPasswordModalVisible(true)}
        accessibilityLabel="Change password"
        accessibilityRole="button"
      >
        <Ionicons name="key-outline" size={18} color={theme.colors.primary} />
        <Text style={styles.passwordButtonText}>Change password</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.backButton}
        onPress={handleBackToLogin}
        accessibilityLabel="Back to Login"
        accessibilityRole="button"
      >
        <Ionicons name="arrow-back" size={18} color={theme.colors.textSecondary} />
        <Text style={styles.backButtonText}>Back to Login</Text>
      </TouchableOpacity>

      <ChangePasswordModal visible={isPasswordModalVisible} onClose={() => setPasswordModalVisible(false)} />
    </ScreenContainer>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  welcomeSection: { alignItems: 'center', marginTop: -40, marginBottom: 30 },
  avatarBox: { padding: 4, borderRadius: 54, backgroundColor: theme.colors.card, elevation: 8, marginBottom: 16 },
  avatarImg: { width: 100, height: 100, borderRadius: 50, borderWidth: 2, borderColor: theme.colors.primary },
  welcomeText: { fontSize: 18, fontWeight: '900', color: theme.colors.text, letterSpacing: 1 },
  hintText: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 8, fontWeight: '600' },
  grid: { paddingHorizontal: 20, gap: 12 },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.card, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, elevation: 2 },
  // Pastel tint of primary, at the same 10% alpha in both themes - primary is
  // identical light/dark, so this blends correctly against either background
  // without needing a separate light-mode literal.
  iconBox: { width: 56, height: 56, borderRadius: 14, backgroundColor: `${theme.colors.primary}19`, justifyContent: 'center', alignItems: 'center', marginRight: 16 },
  cardTitle: { flex: 1, fontSize: 14, fontWeight: '800', color: theme.colors.text, letterSpacing: 0.5 },
  chevron: { marginLeft: 8 },
  noRoleBox: { alignItems: 'center', backgroundColor: theme.colors.card, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: theme.colors.border, gap: 8 },
  noRoleTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.text, textAlign: 'center' },
  noRoleText: { fontSize: 13, color: theme.colors.textSecondary, textAlign: 'center' },
  checkAgainButton: { marginTop: 4, paddingVertical: 10, paddingHorizontal: 24, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.primary, minWidth: 140, alignItems: 'center' },
  checkAgainText: { fontSize: 14, fontWeight: '800', color: theme.colors.primary },
  passwordButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 20, paddingVertical: 12, paddingHorizontal: 20, alignSelf: 'center' },
  passwordButtonText: { fontSize: 14, fontWeight: '700', color: theme.colors.primary },
  backButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 24, marginBottom: 32, paddingVertical: 12, paddingHorizontal: 20, alignSelf: 'center' },
  backButtonText: { fontSize: 14, fontWeight: '600', color: theme.colors.textSecondary },
});

export default RoleSelectorScreen;
