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
