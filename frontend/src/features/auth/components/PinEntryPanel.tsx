import React, { useEffect, useState } from 'react'
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, ScrollView, Dimensions } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useSelector } from 'react-redux'
import { useAppTheme } from '../../../theme/useAppTheme'
import { RootState } from '../../../state/store'
import { getUserPin, deleteUserPin, deletePinEnabled, getFailedPinAttempts, setFailedPinAttempts } from '../../../utils/pinStorage'
import { signOut } from '../../../utils/signOut'

const { height: SCREEN_HEIGHT } = Dimensions.get('window');
const isSmallScreen = SCREEN_HEIGHT < 700;

const PIN_LENGTH = 4
const MAX_ATTEMPTS = 3


// The PIN pad. Shown inside the full-screen cover (see PinLockContext) and by the
// pin-entry route. onUnlocked is called after the right PIN; pinProblem says the
// PIN could not be checked on this phone, in which case the only way on is to sign in
// again.
// onCancel, when given, adds a Cancel link (used when the pad asks for the PIN before a
// sensitive change, so the person can back out).
export default function PinEntryPanel({ onUnlocked, pinProblem = false, onCancel }: { onUnlocked: () => void; pinProblem?: boolean; onCancel?: () => void }) {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { user } = useSelector((state: RootState) => state.auth)
  const [pin, setPin] = useState('')
  const [attempts, setAttempts] = useState(0)
  // Start from the wrong guesses already made before the app was last closed.
  useEffect(() => {
    if (!user?.id) return
    let cancelled = false
    getFailedPinAttempts(user.id).then((n) => { if (!cancelled && n > 0) setAttempts(n) })
    return () => { cancelled = true }
  }, [user?.id])
  const [isError, setIsError] = useState(false)
  const [isVerifying, setIsVerifying] = useState(false)
  // True when the PIN could not be read on this phone (secure storage error).
  const [cannotCheck, setCannotCheck] = useState(pinProblem)

  const handleNumberPress = (number: string) => {
    if (pin.length < PIN_LENGTH && !isVerifying) {
      const newPin = pin + number
      setPin(newPin)
      setIsError(false)

      if (newPin.length === PIN_LENGTH) {
        verifyPin(newPin)
      }
    }
  }

  const handleDelete = () => {
    if (!isVerifying) {
      setPin(pin.slice(0, -1))
      setIsError(false)
    }
  }

  const verifyPin = async (enteredPin: string) => {
    setIsVerifying(true)
    try {
      const storedPin = user?.id ? await getUserPin(user.id) : null
      
      // Simulate small delay for better UX feel
      await new Promise(resolve => setTimeout(resolve, 300))

      if (storedPin === enteredPin) {
        setPin('')
        setAttempts(0)
        if (user?.id) setFailedPinAttempts(user.id, 0).catch(() => undefined)
        onUnlocked() // lift the cover; the person is back exactly where they were
      } else {
        setIsError(true)
        setPin('')
        const newAttempts = attempts + 1
        setAttempts(newAttempts)
        if (user?.id) setFailedPinAttempts(user.id, newAttempts).catch(() => undefined)

        if (newAttempts >= MAX_ATTEMPTS) {
          Alert.alert(
            'Maximum Attempts Exceeded',
            'For security reasons, you have been logged out. Please sign in again.',
            [{ text: 'OK', onPress: handleLogout }]
          )
        }
      }
    } catch {
      // Cannot read the PIN: never open. Offer sign-out instead.
      setCannotCheck(true)
    } finally {
      setIsVerifying(false)
    }
  }

  const handleLogout = async () => {
    if (user?.id) {
      await deleteUserPin(user.id)
      await deletePinEnabled(user.id)
      await setFailedPinAttempts(user.id, 0).catch(() => undefined)
    }
    // The shared sign-out: cancels the pass on the server (at most 3 seconds), then clears the phone.
    await signOut()
    router.replace('/(auth)/login')
  }

  const handleForgotPin = () => {
    Alert.alert(
      'Reset PIN?',
      'You must sign out and authenticate again to reset your PIN.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Logout', style: 'destructive', onPress: handleLogout },
      ]
    )
  }

  // The PIN cannot be read on this phone (secure storage error, or the PIN is gone
  // after restoring the phone). The app stays shut: the only way on is to sign in.
  if (cannotCheck) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.content}>
          <View style={styles.iconContainer}>
            <View style={[styles.iconBackground, styles.iconBackgroundError]}>
              <Ionicons name="alert-circle" size={isSmallScreen ? 32 : 40} color={theme.colors.error} />
            </View>
          </View>
          <Text style={styles.title}>PIN unavailable</Text>
          <Text style={styles.subtitle}>
            Your PIN could not be checked on this phone. For your safety, sign out and sign in again.
          </Text>
          <TouchableOpacity
            onPress={handleLogout}
            style={styles.forgotButton}
            accessibilityLabel="Sign out"
            accessibilityRole="button"
          >
            <Text style={styles.forgotText}>Sign out</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        bounces={isSmallScreen}
      >
        <View style={styles.content}>
          <View style={styles.iconContainer}>
            <View style={[styles.iconBackground, isError && styles.iconBackgroundError]}>
              <Ionicons
                name={isError ? "alert-circle" : "lock-closed"}
                size={isSmallScreen ? 32 : 40}
                color={isError ? theme.colors.error : theme.colors.primary}
              />
            </View>
          </View>

          <Text style={styles.title}>Secure Access</Text>
          <Text style={styles.subtitle}>
            Enter your 4-digit security PIN
          </Text>

          <View style={styles.pinContainer}>
            {[...Array(PIN_LENGTH)].map((_, index) => (
              <View
                key={index}
                style={[
                  styles.pinDot,
                  index < pin.length && styles.pinDotFilled,
                  isError && styles.pinDotError,
                ]}
              />
            ))}
          </View>

          <View style={styles.statusContainer}>
            {isVerifying ? (
              <ActivityIndicator color={theme.colors.primary} />
            ) : isError ? (
              <Text style={styles.errorText}>
                Incorrect PIN. {MAX_ATTEMPTS - attempts} left.
              </Text>
            ) : null}
          </View>

          <View style={styles.numberPad}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((number) => (
              <TouchableOpacity
                key={number}
                style={styles.numberButton}
                onPress={() => handleNumberPress(number.toString())}
                activeOpacity={0.6}
                disabled={isVerifying}
                accessibilityLabel={number.toString()}
                accessibilityRole="button"
              >
                <Text style={styles.numberText}>{number}</Text>
              </TouchableOpacity>
            ))}
            <View style={styles.emptyButton} />
            <TouchableOpacity
              style={styles.numberButton}
              onPress={() => handleNumberPress('0')}
              activeOpacity={0.6}
              disabled={isVerifying}
              accessibilityLabel="0"
              accessibilityRole="button"
            >
              <Text style={styles.numberText}>0</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.deleteButton}
              onPress={handleDelete}
              activeOpacity={0.6}
              disabled={isVerifying}
              accessibilityLabel="Backspace"
              accessibilityRole="button"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="backspace-outline" size={isSmallScreen ? 24 : 28} color={theme.colors.text} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            onPress={handleForgotPin}
            style={styles.forgotButton}
            accessibilityLabel="Forgot security PIN"
            accessibilityRole="button"
          >
            <Text style={styles.forgotText}>Forgot Security PIN?</Text>
          </TouchableOpacity>
          {onCancel && (
            <TouchableOpacity
              onPress={onCancel}
              style={styles.forgotButton}
              accessibilityLabel="Cancel"
              accessibilityRole="button"
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  )
}

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  scrollContent: {
    flexGrow: 1,
  },
  content: {
    flex: 1,
    paddingHorizontal: isSmallScreen ? 24 : 32,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
  },
  iconContainer: {
    marginBottom: isSmallScreen ? 16 : 24,
  },
  iconBackground: {
    width: isSmallScreen ? 64 : 80,
    height: isSmallScreen ? 64 : 80,
    borderRadius: isSmallScreen ? 32 : 40,
    backgroundColor: theme.isDark ? 'rgba(74, 92, 255, 0.15)' : 'rgba(74, 92, 255, 0.08)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconBackgroundError: {
    backgroundColor: theme.isDark ? 'rgba(217, 62, 77, 0.15)' : 'rgba(217, 62, 77, 0.08)',
  },
  title: {
    fontSize: isSmallScreen ? 24 : 28,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: isSmallScreen ? 14 : 16,
    color: theme.colors.textSecondary,
    marginBottom: isSmallScreen ? 24 : 40,
    textAlign: 'center',
  },
  pinContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: isSmallScreen ? 16 : 20,
    marginBottom: isSmallScreen ? 16 : 24,
  },
  pinDot: {
    width: isSmallScreen ? 14 : 16,
    height: isSmallScreen ? 14 : 16,
    borderRadius: isSmallScreen ? 7 : 8,
    borderWidth: 2,
    borderColor: theme.colors.border,
    backgroundColor: 'transparent',
  },
  pinDotFilled: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
    transform: [{ scale: 1.2 }],
  },
  pinDotError: {
    borderColor: theme.colors.error,
    backgroundColor: theme.colors.error,
  },
  statusContainer: {
    height: isSmallScreen ? 30 : 40,
    justifyContent: 'center',
    marginBottom: isSmallScreen ? 10 : 20,
  },
  errorText: {
    fontSize: 14,
    color: theme.colors.error,
    fontWeight: '600',
  },
  numberPad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: '100%',
    justifyContent: 'center',
    gap: isSmallScreen ? 16 : 20,
    marginBottom: isSmallScreen ? 24 : 40,
  },
  numberButton: {
    width: isSmallScreen ? 65 : 75,
    height: isSmallScreen ? 65 : 75,
    borderRadius: isSmallScreen ? 33 : 38,
    backgroundColor: theme.colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: theme.isDark ? 0.2 : 0.05,
    shadowRadius: 4,
    elevation: 2,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  emptyButton: { width: isSmallScreen ? 65 : 75, height: isSmallScreen ? 65 : 75 },
  deleteButton: { width: isSmallScreen ? 65 : 75, height: isSmallScreen ? 65 : 75, alignItems: 'center', justifyContent: 'center' },
  numberText: {
    fontSize: isSmallScreen ? 28 : 32,
    fontWeight: '500',
    color: theme.colors.text,
  },
  forgotButton: {
    padding: 12,
  },
  cancelText: {
    fontSize: 15,
    color: theme.colors.textSecondary,
    fontWeight: '600',
  },
  forgotText: {
    fontSize: 15,
    color: theme.colors.primary,
    fontWeight: '700',
  },
});
