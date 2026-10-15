import { canAccessScreen } from '../../utils/rolePermissions'
import type { UserRole } from '../../types'
import { EXTRA_CANDIDATES_FIELD, EXTRA_PATHKEYS_FIELD } from './extra_field'
import { EXTRA_CANDIDATES_FIELD_ROLES, EXTRA_PATHKEYS_FIELD_ROLES, EXTRA_LABELS_FIELD_ROLES } from './extra_field_roles'
import { EXTRA_CANDIDATES_ADMIN, EXTRA_PATHKEYS_ADMIN } from './extra_admin'
import { EXTRA_CANDIDATES_OFFICE, EXTRA_PATHKEYS_OFFICE } from './extra_office'
import { EXTRA_CANDIDATES_RECENT, EXTRA_PATHKEYS_RECENT } from './extra_recent'
import { EXTRA_CANDIDATES_FINANCE, EXTRA_PATHKEYS_FINANCE } from './extra_finance'
import { EXTRA_CANDIDATES_TRANSPORT, EXTRA_PATHKEYS_TRANSPORT, EXTRA_LABELS_TRANSPORT } from './extra_transport'
import { EXTRA_CANDIDATES_ME, EXTRA_PATHKEYS_ME, EXTRA_LABELS_ME } from './extra_me'

// The server talks about screens with logical keys. This maps them to the phone's real routes.
// No new route is added: these all exist already (and are already in allowedScreens / canAccessScreen).

// logical key -> candidate phone screens (the first one the person's role may open is used)
const SCREEN_CANDIDATES: Record<string, string[]> = {
  ...EXTRA_CANDIDATES_FIELD,
  ...EXTRA_CANDIDATES_FIELD_ROLES,
  ...EXTRA_CANDIDATES_ADMIN,
  ...EXTRA_CANDIDATES_OFFICE,
  ...EXTRA_CANDIDATES_RECENT,
  ...EXTRA_CANDIDATES_FINANCE,
  ...EXTRA_CANDIDATES_TRANSPORT,
  ...EXTRA_CANDIDATES_ME,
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
  ...EXTRA_PATHKEYS_FIELD,
  ...EXTRA_PATHKEYS_FIELD_ROLES,
  ...EXTRA_PATHKEYS_ADMIN,
  ...EXTRA_PATHKEYS_OFFICE,
  ...EXTRA_PATHKEYS_RECENT,
  ...EXTRA_PATHKEYS_FINANCE,
  ...EXTRA_PATHKEYS_TRANSPORT,
  ...EXTRA_PATHKEYS_ME,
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
    case 'operations':
      return 'Operations'
    case 'users':
      return 'Users'
    case 'broadcast':
      return 'Broadcast'
    case 'inv-people':
      return 'Hand-out desk'
    case 'sec-announce':
      return 'Announce'
    case 'operation-records':
      return 'Operation records'
    case 'insights':
      return 'Insights'
    case 'admin-roles':
      return 'Role Assignment'
    case 'dashboard':
    case '':
      return 'Home'
    default: {
      const own = EXTRA_LABELS_TRANSPORT[key] ?? EXTRA_LABELS_ME[key] ?? EXTRA_LABELS_FIELD_ROLES[key]
      if (own) return own
      // sec-meetings -> Meetings, inv-items -> Items: the last words of the key, in plain capitals
      const words = key.replace(/^(sec|inv|fin)-/, '').replace(/[-_]/g, ' ').trim()
      return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Home'
    }
  }
}
