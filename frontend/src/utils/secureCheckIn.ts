import * as LocalAuthentication from 'expo-local-authentication'

// Unlock with the phone's own method (fingerprint, or the phone's PIN on a phone that cannot read fingerprints).
// Check-in no longer uses this (2026-10-15: check-in is location-only); it is used only to confirm received equipment.

export type UnlockMethod = 'biometric' | 'pin'

// Asks the person to prove it is them. Throws a plain-language Error when they cannot or do not.
export async function confirmItIsYou(reason: string): Promise<UnlockMethod> {
  const hasHardware = await LocalAuthentication.hasHardwareAsync()
  const enrolledLevel = await LocalAuthentication.getEnrolledLevelAsync()
  if (enrolledLevel === LocalAuthentication.SecurityLevel.NONE) {
    throw new Error('Your phone has no screen lock. Set a fingerprint or a PIN in your phone settings, then try again.')
  }
  const enrolled = hasHardware && (await LocalAuthentication.isEnrolledAsync())
  // A phone that CAN read fingerprints must have one saved: the person has to add their own first.
  if (hasHardware && !enrolled) {
    throw new Error('Your phone can use a fingerprint but none is saved. Open your phone Settings, go to Security, add your fingerprint, then try again.')
  }
  const fingerprint = enrolled
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: reason,
    cancelLabel: 'Cancel',
    // With a saved fingerprint only the fingerprint is accepted; phones that cannot read
    // fingerprints use the phone's PIN / pattern instead.
    disableDeviceFallback: fingerprint,
  })
  if (!result.success) {
    throw new Error('We could not confirm it is you, so nothing was recorded. Try again. If your fingerprint keeps failing, ask your Admin.')
  }
  return fingerprint ? 'biometric' : 'pin'
}
