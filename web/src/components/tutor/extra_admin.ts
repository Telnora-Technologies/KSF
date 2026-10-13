// Extra tutor targets and screens for the "admin" lessons. Each area keeps its own file so lessons can be added
// without touching the shared lists. Targets: ids of elements marked with data-tour. Screens: logical screen key -> page names.
export const EXTRA_TARGETS_ADMIN = [
  'operations.new_button',
  'operations.roster_row',
  'users.search',
  'users.add_button',
  'users.audit_tile',
  'users.live_status',
  'broadcast.send_to',
  'admin.broadcast_send',
] as const;
// The logical screens the Admin lessons use ('dashboard', 'problems', 'operations', 'users', 'assistant') already exist in screens.ts.
// 'broadcast' has no ?page= name in LAYOUT_PAGES for the Admin, so the broadcast steps show no "Take me there" button here.
export const EXTRA_SCREENS_ADMIN: Record<string, string[]> = {};
