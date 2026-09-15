import React, { useState, useMemo } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ActivityIndicator, Platform, KeyboardAvoidingView,
  ScrollView, Alert,
} from 'react-native';
import AppDialog from '../../../components/AppDialog';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDispatch } from 'react-redux';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { theme as defaultTheme } from '../../../theme/theme';
import { useAppTheme } from '../../../theme/useAppTheme';
import { apiLogin } from '../../../api';
import { useGetLockdownStatusQuery } from '../../../state/features/apiSlice';
import { loginSuccess } from '../../../state/features/authSlice';
import { isPinEnabled, getUserPin } from '../../../utils/pinStorage';

type AppTheme = ReturnType<typeof useAppTheme>;

type DialogConfig = {
  icon: React.ComponentProps<typeof import('@expo/vector-icons').Ionicons>['name'];
  title: string;
  message: string;
  danger?: boolean;
};

//  Focused Input 
const InputField = ({
  label, value, onChangeText, placeholder, secureTextEntry,
  keyboardType, autoCapitalize, icon, rightElement, theme,
}: {
  label: string; value: string; onChangeText: (v: string) => void;
  placeholder: string; secureTextEntry?: boolean; keyboardType?: any;
  autoCapitalize?: any; icon: keyof typeof Ionicons.glyphMap;
  rightElement?: React.ReactNode; theme: AppTheme;
}) => {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ marginBottom: 20 }}>
      <Text style={{ fontSize: 12, fontWeight: '700', color: theme.colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 8 }}>
        {label}
      </Text>
      <View style={{
        flexDirection: 'row', alignItems: 'center',
        backgroundColor: theme.colors.card,
        borderRadius: 14, borderWidth: 1.5,
        borderColor: focused ? theme.colors.primary : theme.colors.border,
        paddingHorizontal: 16, height: 54,
      }}>
        <Ionicons name={icon} size={18} color={focused ? theme.colors.primary : theme.colors.textSecondary} style={{ marginRight: 12 }} />
        <TextInput
          style={{ flex: 1, fontSize: 15, color: theme.colors.text, fontWeight: '500' }}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={theme.colors.textSecondary}
          secureTextEntry={secureTextEntry}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize || 'none'}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        {rightElement}
      </View>
    </View>
  );
};

//  Main Screen 
const LoginScreen = () => {
  const theme = useAppTheme();
  const dispatch = useDispatch();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [dialogVisible, setDialogVisible] = useState(false);
  const [dialogConfig, setDialogConfig] = useState<DialogConfig>({
    icon: 'warning-outline',
    title: '',
    message: '',
  });

  const { data: lockdownData } = useGetLockdownStatusQuery();

  const showDialog = (config: DialogConfig) => {
    setDialogConfig(config);
    setDialogVisible(true);
  };

  const handleLogin = async () => {
    if (!username.trim() || !password.trim()) {
      showDialog({
        icon: 'alert-circle-outline',
        title: 'Missing Credentials',
        message: 'Please enter your username and password.',
      });
      return;
    }
    setLoading(true);
    try {
      const response = await apiLogin(username, password, rememberMe);
      const userId = response.user?.id;

      // Check if PIN is already set up — scoped to this specific account so
      // a shared device doesn't carry one user's PIN into another's session.
      const pinEnabled = userId ? await isPinEnabled(userId) : null;
      const hasPin = userId ? await getUserPin(userId) : null;
      
      // Check lockdown status
      const isLockdown = lockdownData?.lockdown || false;
      
      // Check if user has admin or gideon role
      const userRoles = response.user?.roles || [];
      const hasElevatedRole = userRoles.some((role: string) => 
        role === 'admin' || role === 'gideon'
      );
      
      // If lockdown is active and user doesn't have elevated role, block access
      if (isLockdown && !hasElevatedRole) {
        const { clearAuthToken } = await import('../../../api');
        await clearAuthToken(); // Remove token since login is rejected
        Alert.alert(
          'System Lockdown',
          'The system is currently in lockdown mode. Only administrators can access the system. Please contact your administrator.',
          [{ text: 'OK' }]
        );
        // Don't proceed - user stays on login screen
        setLoading(false);
        return;
      }
      
      // Lockdown check passed, now we can safely dispatch loginSuccess
      dispatch(loginSuccess({ ...response, remember: rememberMe }));
      
      // If PIN not set up, go to PIN setup, otherwise go to role selector
      if (pinEnabled !== 'true' || !hasPin) {
        router.replace('/(auth)/pin-setup');
      } else {
        router.replace('/(auth)/roleSelector');
      }
    } catch (error) {
      showDialog({
        icon: 'close-circle-outline',
        title: 'Authentication Failed',
        message: (error as Error).message || 'Invalid credentials. Please try again.',
        danger: true,
      });
    } finally {
      setLoading(false);
    }
  };



  const styles = createStyles(theme);

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Main Card */}
        <View style={styles.card}>
          {/* Logo and Branding Section - Dark Background */}
          <View style={styles.brandingSection}>
            <View style={styles.logoContainer}>
              <View style={styles.logoPlaceholder}>
                <Ionicons name="shield-checkmark" size={30} color={theme.colors.primary} />
              </View>
            </View>

            {/* Brand text */}
            <Text style={styles.brandTitle}>KSF Security</Text>
            <Text style={styles.brandSubtitle}>Koinonia Special Forces</Text>
            <Text style={styles.brandDescription}>OPERATIONAL CONTROL SYSTEM</Text>
          </View>

          {/* Login Form Section - Adaptive Background */}
          <ScrollView style={styles.formScrollView} showsVerticalScrollIndicator={false}>
            <View style={styles.formSection}>
              <Text style={styles.welcomeTitle}>Welcome Back</Text>
              <Text style={styles.welcomeSubtitle}>Sign in to access your dashboard</Text>

              {/* Username Field */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Username</Text>
                <View style={styles.inputContainer}>
                  <TextInput 
                    style={styles.input} 
                    placeholder="Enter your username" 
                    placeholderTextColor={theme.colors.textSecondary}
                    value={username} 
                    onChangeText={setUsername}
                    autoCapitalize="none"
                  />
                  <Ionicons 
                    name="person-outline" 
                    size={20} 
                    color={theme.colors.textSecondary} 
                    style={styles.inputIcon} 
                  />
                </View>
              </View>

              {/* Password Field */}
              <View style={styles.inputGroup}>
                <Text style={styles.inputLabel}>Password</Text>
                <View style={styles.inputContainer}>
                  <TextInput 
                    style={styles.input} 
                    placeholder="Enter your password" 
                    placeholderTextColor={theme.colors.textSecondary}
                    value={password} 
                    onChangeText={setPassword} 
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                  />
                  <TouchableOpacity 
                    onPress={() => setShowPassword(!showPassword)}
                    style={styles.inputIcon}
                  >
                    <Ionicons 
                      name={showPassword ? "eye-outline" : "eye-off-outline"} 
                      size={20} 
                      color={theme.colors.textSecondary} 
                    />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Remember Me & Forgot Password */}
              <View style={styles.optionsRow}>
                <TouchableOpacity style={styles.rememberMeContainer} onPress={() => setRememberMe(!rememberMe)}>
                  <View style={[styles.checkbox, rememberMe && styles.checkboxChecked]}>
                    {rememberMe && <Ionicons name="checkmark" size={14} color="#FFFFFF" />}
                  </View>
                  <Text style={styles.rememberMeText}>Remember me</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  onPress={() => showDialog({
                    icon: 'lock-closed-outline',
                    title: 'Forgot Your Password?',
                    message: 'Self-service password reset isn\'t available yet. Please contact your Unit Head or Administrator directly and they can reset it for you.',
                  })}
                >
                  <Text style={styles.forgotPasswordText}>Forgot password?</Text>
                </TouchableOpacity>
              </View>

            {/* Sign In Button */}
            <TouchableOpacity
              style={[styles.signInButton, loading && { opacity: 0.75 }]}
              onPress={handleLogin}
              disabled={loading}
              activeOpacity={0.88}
            >
              {loading
                ? <ActivityIndicator color="#fff" size="small" />
                : <Text style={styles.signInButtonText}>Sign In</Text>
              }
            </TouchableOpacity>

            {/* Emergency Access */}
            <TouchableOpacity
              style={styles.emergencyButton}
              activeOpacity={0.85}
              onPress={() => showDialog({
                icon: 'alert-circle-outline',
                title: 'Emergency Access',
                message: 'This requires prior authorization from your Administrator or Gideon. If you need urgent access outside normal login, contact them directly by phone.',
              })}
            >
              <Ionicons name="alert-circle-outline" size={18} color="#fff" />
              <Text style={styles.emergencyButtonText}>Emergency Access</Text>
            </TouchableOpacity>
            <Text style={styles.emergencyNote}>For critical situations only  Proper authorization required</Text>
          </View>
        </ScrollView>
      </View>
      </KeyboardAvoidingView>

      {/* App Dialog */}
      <AppDialog
        visible={dialogVisible}
        icon={dialogConfig.icon}
        iconColor={dialogConfig.danger ? '#E74C3C' : theme.colors.primary}
        iconBg={dialogConfig.danger ? '#FFF0F0' : `${theme.colors.primary}18`}
        title={dialogConfig.title}
        message={dialogConfig.message}
        confirmLabel="OK"
        danger={dialogConfig.danger}
        onConfirm={() => setDialogVisible(false)}
        onCancel={() => setDialogVisible(false)}
      />
    </SafeAreaView>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.isDark ? theme.colors.black : theme.colors.primaryDark,
  },
  container: {
    flex: 1,
    justifyContent: 'flex-start',
  },
  card: {
    flex: 1,
    backgroundColor: theme.isDark ? theme.colors.black : theme.colors.primaryDark,
  },
  brandingSection: {
    backgroundColor: theme.isDark ? theme.colors.black : theme.colors.primaryDark,
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  logoContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: theme.colors.white,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  logoPlaceholder: {
    width: 50,
    height: 50,
    borderRadius: 25,
    justifyContent: 'center',
    alignItems: 'center',
  },
  brandTitle: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 8,
    textAlign: 'center',
  },
  brandSubtitle: {
    fontSize: 16,
    color: 'rgba(255,255,255,0.8)',
    marginBottom: 4,
    textAlign: 'center',
  },
  brandDescription: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.6)',
    textAlign: 'center',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  formScrollView: {
    flex: 1,
    backgroundColor: theme.colors.background,
    borderTopLeftRadius: theme.borderRadius.xl,
    borderTopRightRadius: theme.borderRadius.xl,
  },
  formSection: {
    paddingHorizontal: 24,
    paddingTop: 32,
    paddingBottom: 40,
  },
  welcomeTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: theme.colors.text,
    textAlign: 'center',
    marginBottom: 8,
  },
  welcomeSubtitle: {
    fontSize: 16,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: 40,
  },
  inputGroup: {
    marginBottom: 20,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: 8,
    marginLeft: 4,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderRadius: theme.borderRadius.m,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 16,
    height: 56,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: theme.isDark ? 0.2 : 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  input: {
    flex: 1,
    fontSize: 16,
    color: theme.colors.text,
  },
  inputIcon: {
    marginLeft: 8,
  },
  optionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 32,
  },
  rememberMeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: theme.colors.border,
    marginRight: 10,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
  },
  checkboxChecked: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  rememberMeText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    fontWeight: '500',
  },
  forgotPasswordText: {
    fontSize: 14,
    color: theme.colors.primary,
    fontWeight: '600',
  },
  signInButton: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.m,
    height: 56,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    shadowColor: theme.colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  signInButtonText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  emergencyButton: {
    backgroundColor: theme.colors.error,
    borderRadius: theme.borderRadius.m,
    height: 56,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  emergencyButtonText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  emergencyNote: {
    fontSize: 12,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    fontWeight: '500',
    opacity: 0.7,
  },
});

export default LoginScreen;
