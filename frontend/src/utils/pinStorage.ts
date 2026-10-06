import * as SecureStore from 'expo-secure-store';

// PIN lock used to be stored under bare, unscoped SecureStore keys
// ('user_pin', 'pin_enabled') — since SecureStore persists per-device, not
// per-account, a shared/handoff device would carry one user's PIN into a
// different user's session after they logged in. Namespacing every key by
// user ID keeps each account's PIN independent on the same device.
const pinKey = (userId: string) => `user_pin_${userId}`;
const pinEnabledKey = (userId: string) => `pin_enabled_${userId}`;

export const getUserPin = (userId: string) => SecureStore.getItemAsync(pinKey(userId));
export const setUserPin = (userId: string, pin: string) => SecureStore.setItemAsync(pinKey(userId), pin);
export const deleteUserPin = (userId: string) => SecureStore.deleteItemAsync(pinKey(userId));

// Wrong-PIN count, kept on the phone so killing the app does not hand out a fresh set of
// guesses each time.
const pinAttemptsKey = (userId: string) => `pin_attempts_${userId}`;
export const getFailedPinAttempts = async (userId: string): Promise<number> => {
  try {
    const raw = await SecureStore.getItemAsync(pinAttemptsKey(userId));
    const n = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
};
export const setFailedPinAttempts = (userId: string, count: number) =>
  count > 0 ? SecureStore.setItemAsync(pinAttemptsKey(userId), String(count)) : SecureStore.deleteItemAsync(pinAttemptsKey(userId));

export const isPinEnabled = (userId: string) => SecureStore.getItemAsync(pinEnabledKey(userId));
export const setPinEnabled = (userId: string, enabled: boolean) =>
  SecureStore.setItemAsync(pinEnabledKey(userId), enabled ? 'true' : 'false');
export const deletePinEnabled = (userId: string) => SecureStore.deleteItemAsync(pinEnabledKey(userId));
