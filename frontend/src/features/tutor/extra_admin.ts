// Extra tutor targets and screens for the "admin" lessons. Each area keeps its own file so lessons can be added
// without touching the shared lists. Targets: ids of elements wrapped in <TourTarget>. Candidates: logical screen key -> phone
// screen names (must already exist in canAccessScreen). PathKeys: phone screen name -> logical key.
export const EXTRA_TARGETS_ADMIN = [
  'operations.new_button',
  'operations.roster_row',
  'users.search',
  'users.add_button',
  'users.audit_tile',
  'users.live_status',
  'broadcast.send_to',
  'admin.broadcast_send',
] as const
export const EXTRA_CANDIDATES_ADMIN: Record<string, string[]> = {
  operations: ['operations'],
  users: ['users'],
  broadcast: ['broadcast'],
}
export const EXTRA_PATHKEYS_ADMIN: Record<string, string> = {
  operations: 'operations',
  users: 'users',
  broadcast: 'broadcast',
}
