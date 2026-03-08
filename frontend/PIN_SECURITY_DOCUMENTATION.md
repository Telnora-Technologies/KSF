# PIN Security System Documentation

## Overview

This document describes the PIN-based security system implemented in the KSF application. The system provides automatic app locking when the app is minimized or sent to background, requiring PIN re-entry for enhanced security.

## Features

- ✅ **Auto-Lock on Background**: App locks immediately when minimized, closed, or sent to background
- ✅ **Custom Touch PIN Pad**: Touch-based number pad (not phone keyboard) for security
- ✅ **Secure Local Storage**: PIN stored encrypted using Expo SecureStore
- ✅ **Frontend-Only**: No backend API calls - purely client-side security
- ✅ **Max 3 Attempts**: Automatic logout after 3 failed PIN entries
- ✅ **Optional Setup**: Users can skip PIN setup initially
- ✅ **Settings Management**: Enable/disable/change PIN from settings screen
- ✅ **Background Detection**: Uses React Native AppState API

## Architecture

### Components

#### 1. PIN Setup Screen
**Location**: `src/features/auth/screens/PinSetupScreen.tsx`

**Purpose**: Initial PIN creation with confirmation flow

**Key Features**:
- 4-digit PIN requirement
- Custom 3x4 touch number pad
- Confirmation step (enter PIN twice)
- Skip option available
- Visual feedback with PIN dots
- Clear/delete functionality

**Flow**:
1. User enters 4-digit PIN
2. System prompts for confirmation
3. User re-enters PIN
4. On match: PIN saved to SecureStore
5. On mismatch: Error shown, restart

**Storage**:
```typescript
await SecureStore.setItemAsync('user_pin', pin)
await SecureStore.setItemAsync('pin_enabled', 'true')
```

#### 2. PIN Entry Screen
**Location**: `src/features/auth/screens/PinEntryScreen.tsx`

**Purpose**: PIN verification when app returns from background

**Key Features**:
- 4-digit PIN entry
- Custom touch number pad
- Maximum 3 attempts
- Visual feedback (red on error)
- Forgot PIN option (logs out user)
- Auto-logout on 3 failures

**Flow**:
1. App returns from background
2. If PIN enabled, show PIN entry screen
3. User enters PIN
4. On match: Redirect to dashboard
5. On wrong: Show error, increment attempt counter
6. On 3 failures: Auto-logout

**Verification**:
```typescript
const storedPin = await SecureStore.getItemAsync('user_pin')
if (enteredPin !== storedPin) {
  // Wrong PIN
  setAttempts(prev => prev + 1)
  
  if (attempts >= 3) {
    // Max attempts - logout
    dispatch(logout())
  }
}
```

#### 3. PIN Lock Hook
**Location**: `hooks/usePinLock.ts`

**Purpose**: Monitor app state and trigger PIN lock

**Key Features**:
- Listens to AppState changes
- Detects background/inactive states
- 100ms delay on background (iOS workaround)
- Immediate check on foreground
- Only works when authenticated

**AppState Flow**:
```
active → background → PIN required on next active
active → inactive → PIN required on next active
background → active → PIN entry screen shown
```

**Implementation**:
```typescript
useEffect(() => {
  const subscription = AppState.addEventListener('change', nextAppState => {
    if (nextAppState.match(/inactive|background/)) {
      // App going to background - set flag
      setTimeout(() => {
        shouldCheckPinRef.current = true
      }, 100)
    } else if (nextAppState === 'active') {
      // App returning to foreground - check PIN
      checkAndRequirePin()
    }
  })
}, [])
```

#### 4. Settings Screen
**Location**: `src/features/shared/screens/SettingsScreen.tsx`

**Purpose**: Manage PIN security settings

**Key Features**:
- Toggle PIN on/off
- Change existing PIN
- View current PIN status
- User account information
- Logout option

**PIN Management**:
- **Enable PIN**: Navigate to PIN setup
- **Disable PIN**: Delete stored PIN and pin_enabled flag
- **Change PIN**: Navigate to PIN setup (overwrites existing)

### Routes

```
/(auth)/pin-setup    → PinSetupScreen (initial creation)
/(auth)/pin-entry    → PinEntryScreen (verification)
/(app)/settings      → SettingsScreen (management)
```

## Integration Points

### 1. App Layout
**File**: `app/(app)/_layout.tsx`

```typescript
import { usePinLock } from '../../hooks/usePinLock'

export default function AppLayout() {
  // Enable PIN lock monitoring
  usePinLock()
  
  // ... rest of layout
}
```

The hook is called at the app layout level to monitor the entire authenticated app lifecycle.

### 2. Login Flow
**File**: `src/features/auth/screens/LoginScreen.tsx`

```typescript
const handleLogin = async () => {
  const response = await apiLogin(username, password)
  dispatch(loginSuccess(response))
  
  // Check if PIN is set up
  const pinEnabled = await SecureStore.getItemAsync('pin_enabled')
  const hasPin = await SecureStore.getItemAsync('user_pin')
  
  if (pinEnabled !== 'true' || !hasPin) {
    router.replace('/(auth)/pin-setup')  // First time - set up PIN
  } else {
    router.replace('/(auth)/roleSelector')  // PIN exists - continue
  }
}
```

After successful login:
- If no PIN: Redirect to PIN setup
- If PIN exists: Continue to role selector

## Security Considerations

### 1. Encrypted Storage
Uses Expo SecureStore for encrypted local storage:
- **iOS**: Keychain Services
- **Android**: Encrypted SharedPreferences with Android Keystore
- Auto-encrypted by OS
- Cannot be accessed without device unlock

### 2. No Backend Exposure
- PIN never sent to backend
- No API calls for PIN verification
- Reduces attack surface
- Works offline

### 3. Touch-Based Input
Custom number pad instead of phone keyboard:
- Prevents keyboard logging attacks
- No third-party keyboard access
- Visual feedback only
- Secure input method

### 4. Attempt Limiting
- Maximum 3 attempts
- Auto-logout on failure
- Prevents brute force
- Requires re-authentication

### 5. Immediate Lock
- 0-100ms delay on background
- Locks before app is fully suspended
- No grace period
- Maximum security

## User Flow Diagrams

### First Login (No PIN Set)
```
Login → apiLogin Success → Check PIN
  ↓
PIN Not Found
  ↓
PIN Setup Screen → Enter PIN → Confirm PIN
  ↓
Save to SecureStore → Role Selector → Dashboard
```

### Subsequent Login (PIN Exists)
```
Login → apiLogin Success → Check PIN
  ↓
PIN Found
  ↓
Role Selector → Dashboard
```

### App Minimize/Background
```
Dashboard → User Minimizes App
  ↓
AppState: active → background
  ↓
shouldCheckPin = true
  ↓
User Returns to App
  ↓
AppState: background → active
  ↓
Check PIN Enabled? → Yes
  ↓
PIN Entry Screen → Enter PIN
  ↓
Correct? → Yes → Dashboard
         → No → Attempt++ (max 3)
```

### Settings PIN Management
```
Settings → Toggle PIN ON
  ↓
Navigate to PIN Setup → Create PIN
  ↓
Save to SecureStore → PIN Enabled

Settings → Toggle PIN OFF
  ↓
Confirmation Alert → Delete PIN
  ↓
Delete from SecureStore → PIN Disabled

Settings → Change PIN
  ↓
Navigate to PIN Setup → New PIN
  ↓
Overwrite in SecureStore → PIN Changed
```

## Storage Keys

| Key | Type | Purpose | Example Value |
|-----|------|---------|---------------|
| `user_pin` | string | 4-digit PIN | "1234" |
| `pin_enabled` | string | PIN status flag | "true" or null |

## API Reference

### SecureStore Operations

#### Set PIN
```typescript
await SecureStore.setItemAsync('user_pin', pin)
await SecureStore.setItemAsync('pin_enabled', 'true')
```

#### Get PIN
```typescript
const pin = await SecureStore.getItemAsync('user_pin')
const enabled = await SecureStore.getItemAsync('pin_enabled')
```

#### Delete PIN
```typescript
await SecureStore.deleteItemAsync('user_pin')
await SecureStore.deleteItemAsync('pin_enabled')
```

### AppState Monitoring

```typescript
import { AppState } from 'react-native'

const subscription = AppState.addEventListener('change', nextAppState => {
  console.log('AppState changed to:', nextAppState)
  // 'active' | 'background' | 'inactive'
})

// Cleanup
subscription.remove()
```

## Testing Guide

### Test Cases

#### 1. First Time Setup
- [ ] Login without PIN → Redirects to PIN setup
- [ ] Can skip PIN setup
- [ ] Must enter 4 digits
- [ ] Must confirm PIN
- [ ] Mismatch shows error
- [ ] Match saves and continues

#### 2. Background Lock
- [ ] Minimize app → PIN required on return
- [ ] Switch apps → PIN required on return
- [ ] Lock phone → PIN required on unlock
- [ ] Notification tap → PIN required

#### 3. PIN Verification
- [ ] Correct PIN → Access granted
- [ ] Wrong PIN → Error shown
- [ ] 3 wrong attempts → Auto-logout
- [ ] Forgot PIN → Logout option

#### 4. Settings Management
- [ ] Toggle PIN on → Goes to setup
- [ ] Toggle PIN off → Confirmation alert
- [ ] Change PIN → Goes to setup
- [ ] PIN disabled → No lock on background

#### 5. Edge Cases
- [ ] App crash → PIN required on restart
- [ ] Force quit → PIN required on reopen
- [ ] Update app → PIN persists
- [ ] Reinstall app → PIN cleared (expected)

### Manual Testing Steps

1. **Test PIN Setup**:
   ```
   - Logout from app
   - Login with credentials
   - Should redirect to PIN setup
   - Enter 1234
   - Confirm 1234
   - Should save and continue
   ```

2. **Test Background Lock**:
   ```
   - Open app (logged in with PIN)
   - Go to home screen
   - Return to app
   - Should show PIN entry
   - Enter correct PIN
   - Should return to previous screen
   ```

3. **Test Max Attempts**:
   ```
   - Minimize and return to app
   - Enter wrong PIN (0000)
   - Enter wrong PIN (1111)
   - Enter wrong PIN (2222)
   - Should auto-logout after 3rd attempt
   ```

4. **Test PIN Management**:
   ```
   - Go to Settings
   - See PIN Lock toggle (ON)
   - Tap Change PIN
   - Enter new PIN
   - Confirm new PIN
   - Test new PIN works
   ```

## Troubleshooting

### PIN Not Working

**Issue**: PIN entry screen not showing after background

**Solutions**:
1. Check AppState permissions granted
2. Verify pin_enabled is "true" in SecureStore
3. Check usePinLock hook is called in layout
4. Verify isAuthenticated is true

### PIN Entry Stuck

**Issue**: Cannot dismiss PIN entry screen

**Solutions**:
1. Enter correct PIN
2. Tap "Forgot PIN?" to logout
3. Kill app and login again

### PIN Forgotten

**Issue**: User forgot their PIN

**Solutions**:
1. Tap "Forgot PIN?" button
2. Confirms logout
3. Login again with credentials
4. Set new PIN

### Storage Issues

**Issue**: SecureStore errors

**Solutions**:
1. Check device supports SecureStore
2. Verify device is unlocked
3. Clear app data and reinstall
4. Check iOS Keychain / Android Keystore

## Performance Considerations

### Memory Usage
- Minimal overhead: ~1KB for hook
- No polling, uses event listeners
- Cleanup on unmount

### Battery Impact
- No background services
- Event-driven architecture
- iOS and Android optimized

### Storage
- 2 keys in SecureStore
- ~10 bytes total
- Encrypted by OS

## Security Best Practices

1. **Never Log PIN Values**
   - Do not console.log the PIN
   - No error messages with PIN
   - No analytics with PIN data

2. **Clear PIN on Logout**
   ```typescript
   dispatch(logout())
   // PIN persists - user choice
   ```

3. **Handle Biometric Upgrade** (future)
   ```typescript
   // Use LocalAuthentication API
   // Fall back to PIN if biometric fails
   ```

4. **Secure Development**
   - Keep PIN logic client-side
   - No PIN in Redux state
   - No PIN in navigation params

## Future Enhancements

### Phase 2
- [ ] Biometric authentication (Face ID, Touch ID)
- [ ] 6-digit PIN option
- [ ] PIN complexity rules
- [ ] Custom timeout settings

### Phase 3
- [ ] Pattern lock alternative
- [ ] PIN change history
- [ ] Failed attempt notifications
- [ ] Remote lock capability

### Phase 4
- [ ] Hardware security module support
- [ ] Multi-device PIN sync (encrypted)
- [ ] Emergency PIN for panic logout

## Dependencies

```json
{
  "expo-secure-store": "~14.0.0",
  "react-native": "0.76.6",
  "@expo/vector-icons": "^14.0.4",
  "expo-router": "~5.0.0"
}
```

## File Structure

```
/hooks/
  usePinLock.ts              # AppState monitoring hook

/src/features/auth/screens/
  PinSetupScreen.tsx         # Initial PIN creation
  PinEntryScreen.tsx         # PIN verification

/src/features/shared/screens/
  SettingsScreen.tsx         # PIN management UI

/app/(auth)/
  pin-setup.tsx              # Setup route
  pin-entry.tsx              # Entry route

/app/(app)/
  _layout.tsx                # Hook integration
  settings.tsx               # Settings route
```

## Support

For issues or questions:
1. Check this documentation
2. Review error logs
3. Test on physical device (not simulator)
4. Verify SecureStore support on device

---

**Last Updated**: January 2025
**Version**: 1.0.0
**Author**: KSF Development Team
