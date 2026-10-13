// Extra tutor targets and screens for the "field" lessons. Each area keeps its own file so lessons can be added
// without touching the shared lists. Targets: ids of elements marked with data-tour. Screens: logical screen key -> page names.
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
] as const;
export const EXTRA_SCREENS_FIELD: Record<string, string[]> = {
  // the Routine Check page (the overview and the send form are the same page on the website)
  routine: ['routine-checks'],
  // the page where an incident is reported (each role has its own name for it)
  incidents: ['incident-tagging', 'tag-incident', 'report-incident', 'report'],
  // the Traffic officer's parking zones page
  zones: ['parking-zones'],
};
