import { useEffect, useRef } from 'react'
import { AppState, AppStateStatus } from 'react-native'
import { router } from 'expo-router'
import { useSelector } from 'react-redux'
import { RootState } from '../src/state/store'
import { isPinEnabled, getUserPin } from '../src/utils/pinStorage'

export function usePinLock() {
  const { user } = useSelector((state: RootState) => state.auth)
  const appState = useRef(AppState.currentState)
  const lockTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const backgroundTimeRef = useRef<number | null>(null)
  const isLockedRef = useRef(false)
  // Kept current via a ref (rather than an effect dependency) so the
  // AppState subscription below doesn't need to re-subscribe every time the
  // logged-in user changes.
  const userIdRef = useRef(user?.id)
  userIdRef.current = user?.id

  useEffect(() => {
    const handleAppStateChange = async (nextAppState: AppStateStatus) => {
      // App is going to background or inactive
      if (
        appState.current.match(/active/) &&
        nextAppState.match(/inactive|background/)
      ) {
        console.log('App going to background')
        backgroundTimeRef.current = Date.now()
        
        // Clear any existing timeout
        if (lockTimeoutRef.current) {
          clearTimeout(lockTimeoutRef.current)
        }
      }

      // App is coming back to foreground
      if (
        appState.current.match(/inactive|background/) &&
        nextAppState === 'active'
      ) {
        console.log('App returning to foreground')
        
        // Only lock if not already locked
        if (!isLockedRef.current && backgroundTimeRef.current) {
          const timeInBackground = Date.now() - backgroundTimeRef.current
          
          // Lock if app was in background for more than 1 second
          if (timeInBackground > 1000) {
            const userId = userIdRef.current
            const pinEnabled = userId ? await isPinEnabled(userId) : null
            const hasPin = userId ? await getUserPin(userId) : null

            if (pinEnabled === 'true' && hasPin) {
              await lockApp()
            }
          }
        }
        
        backgroundTimeRef.current = null
      }

      appState.current = nextAppState
    }

    const subscription = AppState.addEventListener('change', handleAppStateChange)

    return () => {
      subscription.remove()
      if (lockTimeoutRef.current) {
        clearTimeout(lockTimeoutRef.current)
      }
    }
  }, [])

  const lockApp = async () => {
    try {
      // Prevent multiple lock attempts
      if (isLockedRef.current) {
        return
      }

      const userId = userIdRef.current
      const pinEnabled = userId ? await isPinEnabled(userId) : null
      const hasPin = userId ? await getUserPin(userId) : null

      if (pinEnabled === 'true' && hasPin) {
        console.log('Locking app - navigating to PIN entry')
        isLockedRef.current = true
        router.replace('/(auth)/pin-entry')
      }
    } catch (error) {
      console.error('Error checking PIN status:', error)
    }
  }

  const unlockApp = () => {
    isLockedRef.current = false
    backgroundTimeRef.current = null
  }

  return {
    lockApp,
    unlockApp,
  }
}
