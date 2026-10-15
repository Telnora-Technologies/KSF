// The "acting role" (the hat): when a person holds several roles, the Assistant, the Guide and the
// lessons follow only the role they are acting as. The phone tells the server with the header
// X-Acting-Role on every request. An older server ignores the header; nothing here depends on it.

export const ACTING_ROLE_HEADER = 'X-Acting-Role'

// Names a screen might use that differ from the server's role name.
const ALIASES: Record<string, string> = {
  m_and_e: 'monitoring_evaluation',
  me: 'monitoring_evaluation',
  monitoring: 'monitoring_evaluation',
  monitoringevaluation: 'monitoring_evaluation',
  quick_response_force: 'quick_response',
  qrf: 'quick_response',
}

// Not real roles: derived from the roster, never sent.
const NOT_A_ROLE = new Set(['team_lead', 'teamlead', 'none', 'null', 'undefined'])

// Returns the server's role name for the selected role, or undefined when no header should be sent.
export function toServerRoleName(role: string | null | undefined): string | undefined {
  if (typeof role !== 'string') return undefined
  const key = role.trim().toLowerCase().replace(/[\s-]+/g, '_')
  if (!key || NOT_A_ROLE.has(key)) return undefined
  const name = ALIASES[key] ?? key
  return /^[a-z][a-z_]{1,40}$/.test(name) ? name : undefined
}

// The words the server uses when the hat the phone sends is no longer one of the person's roles.
export const ROLE_CHANGED_MESSAGE = 'Your role changed. Please choose your role again.'

let roleChangedHandler: (() => unknown) | null = null
let lastRoleChangedAt = 0
const ROLE_CHANGED_GAP_MS = 30000

// The roles-check context registers its "check my roles again" path here (null to unregister).
export const setRoleChangedHandler = (handler: (() => unknown) | null): void => {
  roleChangedHandler = handler
}

// Called for every refused request. When it is the "role changed" refusal, runs the roles check again, at most once
// every 30 seconds so a refusal that keeps coming can never loop. Returns true when the check was started.
export const noticeRoleChanged = (status: number | undefined, message: unknown, now: number = Date.now()): boolean => {
  if (status !== 403 || message !== ROLE_CHANGED_MESSAGE || !roleChangedHandler) return false
  if (now - lastRoleChangedAt < ROLE_CHANGED_GAP_MS) return false
  lastRoleChangedAt = now
  try { void roleChangedHandler() } catch { /* the person can still choose their role by hand */ }
  return true
}
