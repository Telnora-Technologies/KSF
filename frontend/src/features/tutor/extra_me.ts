// Extra tutor targets and screens for the M&E lessons (home, My Team overview, routine checks, incident history, reports).
export const EXTRA_TARGETS_ME = [
  'me.stats',
  'me.controls',
  'me.recent_events',
  'me.quick_actions',
  'me.routine_tile',
  'me.transport_reports_row',
  'me.incident_history_row',
  'me.vip_report_row',
  'me.team_card',
  'me.operation_teams',
  'me.routine_filters',
  'me.incident_search',
  'me.incident_severity',
  'me.vip_stats',
  'me.vip_search',
] as const
export const EXTRA_CANDIDATES_ME: Record<string, string[]> = {
  'me-transport': ['transportReports'],
  'me-vip': ['vipReport'],
}
export const EXTRA_PATHKEYS_ME: Record<string, string> = {
  transportReports: 'me-transport',
  vipReport: 'me-vip',
}
export const EXTRA_LABELS_ME: Record<string, string> = {
  'me-transport': 'Transport Reports',
  'me-vip': 'VIP Report',
}
