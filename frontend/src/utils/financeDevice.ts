import * as SecureStore from 'expo-secure-store'
import AsyncStorage from '@react-native-async-storage/async-storage'

// The Finance phone id (protected Finance seat, 2026-10-16). A random id made once and kept for Finance only; it is NOT the
// check-in device id. The server keeps only a fingerprint of it. It is sent in the header X-Device-Id on every Finance call
// and on the Assistant, Guide and Tutor calls. It is never shown and never logged.

export const FINANCE_DEVICE_KEY = 'ksf_finance_device_id'
export const DEVICE_ID_HEADER = 'X-Device-Id'

const randomId = (): string => {
  let s = ''
  for (let i = 0; i < 32; i += 1) s += Math.floor(Math.random() * 16).toString(16)
  return s
}

// Kept in memory too, so a phone whose storage fails still sends the same id for the rest of the session.
let cached: string | undefined

export async function getFinanceDeviceId(): Promise<string> {
  if (cached) return cached
  try {
    const existing = await SecureStore.getItemAsync(FINANCE_DEVICE_KEY)
    if (existing) { cached = existing; return existing }
  } catch { /* try the other store */ }
  try {
    const existing = await AsyncStorage.getItem(FINANCE_DEVICE_KEY)
    if (existing) { cached = existing; return existing }
  } catch { /* make a new one */ }
  const fresh = randomId()
  cached = fresh
  try { await SecureStore.setItemAsync(FINANCE_DEVICE_KEY, fresh) } catch {
    try { await AsyncStorage.setItem(FINANCE_DEVICE_KEY, fresh) } catch { /* memory only */ }
  }
  return fresh
}

// Only these parts of the server get the id.
const NEEDS_DEVICE_ID = /^(finance|assistant|guide|tutor)(\/|\?|$)/

export const needsFinanceDeviceId = (url: string | undefined): boolean => {
  if (!url) return false
  const path = url.replace(/^https?:\/\/[^/]+\/api\/v1/i, '').replace(/^\/+/, '')
  return NEEDS_DEVICE_ID.test(path)
}
