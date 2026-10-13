// The ids of the real buttons and cards the tutor can point at. A screen element carries
// data-tour="<id>"; a lesson step names the same id in its `target`. Keep this list in step with
// the markers in the pages (search the web/src folder for data-tour).
export const TUTOR_TARGETS = [
  'header.notifications',
  'header.role_switch',
  'header.change_password',
  'header.logout',
  'nav.assistant',
  'nav.guide',
  'settings.change_password',
  'dashboard.attendance_card',
  'dashboard.checkin_button',
  'dashboard.checkout_button',
  'dashboard.problems_card',
  'dashboard.for_you_card',
  'dashboard.assistant_card',
  'routine.send_button',
  'routine.ask_button',
  'incident.report_button',
  'team.my_team',
  'chat.open',
  'admin.operations_tile',
  'admin.problems_tile',
  'admin.users_tile',
  'admin.broadcast_tile',
  'problems.tab_open',
  'problems.tab_settings',
  'problems.check_now',
  'problems.today_section',
  'assistant.input',
  'assistant.mic',
] as const;

export type TutorTargetId = (typeof TUTOR_TARGETS)[number];

// Targets that have no element on the website (phone only). Currently none.
export const TARGETS_WITHOUT_WEB_ELEMENT: string[] = [];

export const targetSelector = (id: string): string => `[data-tour="${id.replace(/"/g, '')}"]`;
