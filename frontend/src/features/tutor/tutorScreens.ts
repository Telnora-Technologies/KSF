import { canAccessScreen } from '../../utils/rolePermissions'
import type { UserRole } from '../../types'

// The server talks about screens with logical keys. This maps them to the phone's real routes.
// No new route is added: these all exist already (and are already in allowedScreens / canAccessScreen).

// logical key -> candidate phone screens (the first one the person's role may open is used)
const SCREEN_CANDIDATES: Record<string, string[]> = {
  dashboard: ['dashboard'],
  settings: ['settings'],
  notifications: ['notifications'],
  problems: ['findings'],
  assistant: ['assistant'],
  routine: ['routineCheck'],
  incidents: ['reports', 'incidentHistory'],
  // change_password is a pop-up on the Settings screen, not a route of its own
  change_password: ['settings'],
}

// phone screen name (first path part) -> logical key
const PATH_TO_KEY: Record<string, string> = {
  dashboard: 'dashboard',
  settings: 'settings',
  notifications: 'notifications',
  findings: 'problems',
  assistant: 'assistant',
  routineCheck: 'routine',
  reports: 'incidents',
  incidentHistory: 'incidents',
}

export const screenKeyFromPathname = (pathname: string | null | undefined): string => {
  const name = (pathname || '').replace('/(app)/', '').replace(/^\//, '').split('/')[0]
  return PATH_TO_KEY[name] ?? ''
}

// The route to open for a logical screen key, or null when the key is unknown or this role may not open it.
export const routeForScreen = (key: string, role: string | null | undefined): string | null => {
  if (!key) return '/(app)/dashboard'
  const candidates = SCREEN_CANDIDATES[key]
  if (!candidates || !role) return null
  for (const name of candidates) {
    if (name === 'dashboard' || name === 'settings' || canAccessScreen(role as UserRole, name)) return `/(app)/${name}`
  }
  return null
}

// What the "Take me there" button says.
export const screenLabel = (key: string): string => {
  switch (key) {
    case 'settings':
    case 'change_password':
      return 'Settings'
    case 'problems':
      return 'Problems'
    case 'assistant':
      return 'Assistant'
    case 'routine':
      return 'Routine Check'
    case 'incidents':
      return 'Incidents'
    case 'notifications':
      return 'Notifications'
    default:
      return 'Home'
  }
}
