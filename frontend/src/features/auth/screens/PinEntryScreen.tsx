import React from 'react'
import { router } from 'expo-router'
import PinEntryPanel from '../components/PinEntryPanel'
import { usePinLock } from '../../../contexts/PinLockContext'

// The PIN now covers the app from the root (see PinLockContext) instead of closing the
// app and opening this route. The route is kept for any old link to it: it shows the
// same pad and, once unlocked, goes to the Dashboard.
export default function PinEntryScreen() {
  const { unlock } = usePinLock()
  return (
    <PinEntryPanel
      onUnlocked={() => {
        unlock()
        router.replace('/(app)/dashboard')
      }}
    />
  )
}
