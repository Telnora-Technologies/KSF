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

export const isPinEnabled = (userId: string) => SecureStore.getItemAsync(pinEnabledKey(userId));
export const setPinEnabled = (userId: string, enabled: boolean) =>
  SecureStore.setItemAsync(pinEnabledKey(userId), enabled ? 'true' : 'false');
export const deletePinEnabled = (userId: string) => SecureStore.deleteItemAsync(pinEnabledKey(userId));
