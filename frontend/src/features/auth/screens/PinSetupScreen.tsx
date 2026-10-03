import React, { useEffect, useState } from 'react'
import { View, Text, StyleSheet, TouchableOpacity, Alert, ScrollView, Dimensions, ActivityIndicator } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useSelector } from 'react-redux'
import { RootState } from '../../../state/store'
import { useAppTheme } from '../../../theme/useAppTheme'
import { setUserPin, setPinEnabled, isPinEnabled, getUserPin } from '../../../utils/pinStorage'
import { needsCurrentPin, pinStatusFrom, PinStatus } from '../../../utils/pinLockRules'
import PinEntryPanel from '../components/PinEntryPanel'

const { height: SCREEN_HEIGHT } = Dimensions.get('window');
const isSmallScreen = SCREEN_HEIGHT < 700;

const PIN_LENGTH = 4


export default function PinSetupScreen() {
  const theme = useAppTheme()
  const styles = createStyles(theme)
  const { user } = useSelector((state: RootState) => state.auth)
  const [pin, setPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [step, setStep] = useState<'create' | 'confirm'>('create')
  // Changing an EXISTING PIN first asks for the current one (checked here, so it also holds
  // when this screen is reached by a link). First-time setup, with no PIN yet, does not.
  const [existing, setExisting] = useState<'checking' | 'yes' | 'no'>('checking')
  const [readFailed, setReadFailed] = useState(false)
  const [verified, setVerified] = useState(false)

  useEffect(() => {
    let cancelled = false
    const check = async () => {
      let status: PinStatus
      try {
        status = user?.id ? pinStatusFrom(await isPinEnabled(user.id), await getUserPin(user.id)) : 'off'
      } catch {
        status = 'error'
        if (!cancelled) setReadFailed(true)
      }
      if (!cancelled) setExisting(needsCurrentPin(status) ? 'yes' : 'no')
    }
    check()
    return () => {
      cancelled = true
    }
  }, [user?.id])

  const handleNumberPress = (number: string) => {
    if (step === 'create') {
      if (pin.length < PIN_LENGTH) {
        setPin(pin + number)
      }
    } else {
      if (confirmPin.length < PIN_LENGTH) {
        setConfirmPin(confirmPin + number)
      }
    }
  }

  const handleDelete = () => {
    if (step === 'create') {
      setPin(pin.slice(0, -1))
    } else {
      setConfirmPin(confirmPin.slice(0, -1))
    }
  }

  const handleContinue = async () => {
    if (step === 'create' && pin.length === PIN_LENGTH) {
      setStep('confirm')
    } else if (step === 'confirm' && confirmPin.length === PIN_LENGTH) {
      if (pin === confirmPin) {
        try {
          if (!user?.id) throw new Error('no logged-in user')
          await setUserPin(user.id, pin)
          await setPinEnabled(user.id, true)
          Alert.alert('Success', 'PIN has been set successfully', [
            {
              text: 'OK',
              // Same destination LoginScreen uses once a PIN already exists -
              // never jump straight to the dashboard, which needs a role
              // already picked and has no way to send a role-less person
              // back to pick one (it just sits on a bare loading spinner).
              onPress: () => router.replace('/(auth)/roleSelector'),
            },
          ])
        } catch {
          Alert.alert('Error', 'Failed to save PIN')
        }
      } else {
        Alert.alert('Error', 'PINs do not match. Please try again.')
        setConfirmPin('')
        setPin('')
        setStep('create')
      }
    }
  }

  const handleSkip = async () => {
    Alert.alert(
      'Skip PIN Setup?',
      'You can set up a PIN later in Settings for added security.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Skip',
          onPress: async () => {
            if (user?.id) await setPinEnabled(user.id, false)
            // Same destination LoginScreen uses once a PIN already exists -
            // never jump straight to the dashboard (see the note above).
            router.replace('/(auth)/roleSelector')
          },
        },
      ]
    )
  }

  const currentPin = step === 'create' ? pin : confirmPin

  if (existing === 'checking') {
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator color={theme.colors.primary} style={{ marginTop: 100 }} />
      </SafeAreaView>
    )
  }
  if (existing === 'yes' && !verified) {
    return <PinEntryPanel onUnlocked={() => setVerified(true)} pinProblem={readFailed} onCancel={() => router.back()} />
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        {/* Skip only exists for first-time setup; it can never switch off a PIN that exists. */}
        {existing === 'no' && (
          <TouchableOpacity
            onPress={handleSkip}
            style={styles.skipButton}
            activeOpacity={0.7}
            accessibilityLabel="Skip Setup"
            accessibilityRole="button"
          >
            <Text style={styles.skipText}>Skip Setup</Text>
          </TouchableOpacity>
        )}
      </View>

      <ScrollView 
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        bounces={isSmallScreen}
      >
        <View style={styles.content}>
          <View style={styles.iconContainer}>
            <View style={styles.iconBackground}>
              <Ionicons name="lock-closed" size={isSmallScreen ? 32 : 40} color={theme.colors.primary} />
            </View>
          </View>

          <Text style={styles.title}>
            {step === 'create' ? 'Create Your PIN' : 'Confirm Your PIN'}
          </Text>
          <Text style={styles.subtitle}>
            {step === 'create'
              ? 'Enter a 4-digit PIN to secure your app'
              : 'Re-enter your PIN to confirm'}
          </Text>

          {/* PIN Dots Display */}
          <View style={styles.pinContainer}>
            {[...Array(PIN_LENGTH)].map((_, index) => (
              <View
                key={index}
                style={[
                  styles.pinDot,
                  index < currentPin.length && styles.pinDotFilled,
                ]}
              />
            ))}
          </View>

          {/* Custom Number Pad */}
          <View style={styles.numberPad}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((number) => (
              <TouchableOpacity
                key={number}
                style={styles.numberButton}
                onPress={() => handleNumberPress(number.toString())}
                activeOpacity={0.6}
                accessibilityLabel={`Number ${number}`}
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
              accessibilityLabel="Number 0"
              accessibilityRole="button"
            >
              <Text style={styles.numberText}>0</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.deleteButton}
              onPress={handleDelete}
              activeOpacity={0.6}
              accessibilityLabel="Delete last digit"
              accessibilityRole="button"
            >
              <Ionicons name="backspace-outline" size={isSmallScreen ? 24 : 28} color={theme.colors.text} />
            </TouchableOpacity>
          </View>

          <View style={styles.footer}>
            {currentPin.length === PIN_LENGTH && (
              <TouchableOpacity
                style={styles.continueButton}
                onPress={handleContinue}
                activeOpacity={0.8}
                accessibilityLabel={step === 'create' ? 'Continue' : 'Confirm & Finish'}
                accessibilityRole="button"
              >
                <Text style={styles.continueButtonText}>
                  {step === 'create' ? 'Continue' : 'Confirm & Finish'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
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
  header: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    padding: theme.spacing.m,
    zIndex: 10,
  },
  scrollContent: {
    flexGrow: 1,
  },
  // Decorative faint surface tint, not a card/border token - already
  // branches on theme.isDark so both modes are handled explicitly.
  skipButton: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: theme.isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)',
  },
  skipText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    fontWeight: '600',
  },
  content: {
    flex: 1,
    paddingHorizontal: isSmallScreen ? 24 : 32,
    alignItems: 'center',
    paddingBottom: 20,
  },
  iconContainer: {
    marginTop: isSmallScreen ? 10 : 20,
    marginBottom: isSmallScreen ? 16 : 24,
  },
  iconBackground: {
    width: isSmallScreen ? 64 : 80,
    height: isSmallScreen ? 64 : 80,
    borderRadius: isSmallScreen ? 32 : 40,
    backgroundColor: theme.isDark ? `${theme.colors.primary}26` : `${theme.colors.primary}14`,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: isSmallScreen ? 24 : 28,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: 8,
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: isSmallScreen ? 14 : 16,
    color: theme.colors.textSecondary,
    marginBottom: isSmallScreen ? 32 : 48,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  pinContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: isSmallScreen ? 16 : 20,
    marginBottom: isSmallScreen ? 32 : 48,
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
  numberPad: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: '100%',
    justifyContent: 'center',
    gap: isSmallScreen ? 16 : 20,
    marginBottom: 20,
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
  emptyButton: {
    width: isSmallScreen ? 65 : 75,
    height: isSmallScreen ? 65 : 75,
  },
  deleteButton: {
    width: isSmallScreen ? 65 : 75,
    height: isSmallScreen ? 65 : 75,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberText: {
    fontSize: isSmallScreen ? 28 : 32,
    fontWeight: '500',
    color: theme.colors.text,
  },
  footer: {
    width: '100%',
    height: isSmallScreen ? 70 : 80,
    justifyContent: 'center',
    marginTop: 'auto',
  },
  continueButton: {
    backgroundColor: theme.colors.primary,
    height: 56,
    borderRadius: theme.borderRadius.m,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: theme.colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  continueButtonText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: theme.colors.white,
  },
});
