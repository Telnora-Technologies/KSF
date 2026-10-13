// Extra tutor targets and screens for the "field" lessons. Each area keeps its own file so lessons can be added
// without touching the shared lists. Targets: ids of elements wrapped in <TourTarget>. Candidates: logical screen key -> phone
// screen names (must already exist in canAccessScreen). PathKeys: phone screen name -> logical key.
export const EXTRA_TARGETS_FIELD = [
  'notifications.mark_all_read',
  'notifications.clear_read',
  'chat.new_button',
  'attendance.see_who_button',
  'routine.request_banner',
  'routine.requests_list',
  'team.members',
  'broadcast.send_button',
  'zone.status_section',
  'zone.update_count_button',
  'zone.mark_full_button',
  'analytics.tile',
  'analytics.hotspots',
] as const
export const EXTRA_CANDIDATES_FIELD: Record<string, string[]> = {
  chat: ['chat'],
  attendance: ['attendance'],
  'my-team': ['myLeadership'],
  'operation-map': ['operationMap'],
  analytics: ['analytics'],
  broadcast: ['broadcast'],
  zones: ['map'],
}
export const EXTRA_PATHKEYS_FIELD: Record<string, string> = {
  chat: 'chat',
  attendance: 'attendance',
  myLeadership: 'my-team',
  operationMap: 'operation-map',
  analytics: 'analytics',
  broadcast: 'broadcast',
  map: 'zones',
}
