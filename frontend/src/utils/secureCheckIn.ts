import * as SecureStore from 'expo-secure-store'
import * as LocalAuthentication from 'expo-local-authentication'

// Two separate things live here.
// 1) getDeviceId: the one-device check-in rule (2026-10-16). The server accepts a check-in only from the ONE device
//    registered to the person (the first accepted check-in registers it; the phone and the website share the single
//    slot; the Admin can reset it). There is NO fingerprint or PIN at check-in.
// 2) confirmItIsYou: unlock with the phone's own method (fingerprint, or the phone's PIN on a phone that cannot read
//    fingerprints). Check-in does NOT use this; it is used only to confirm received equipment.

const DEVICE_KEY = 'ksf_checkin_device_id'

const randomId = () => {
  let s = ''
  for (let i = 0; i < 32; i += 1) s += Math.floor(Math.random() * 16).toString(16)
  return s
}

// A random id made once and kept in the phone's secure storage. The server remembers it as "this
// person's phone". Someone else's phone has a different id, even with the same login. Never shown.
export async function getDeviceId(): Promise<string> {
  try {
    const existing = await SecureStore.getItemAsync(DEVICE_KEY)
    if (existing) return existing
    const fresh = randomId()
    await SecureStore.setItemAsync(DEVICE_KEY, fresh)
    return fresh
  } catch {
    return ''
  }
}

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
