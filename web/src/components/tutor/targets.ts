import { EXTRA_TARGETS_FIELD } from './extra_field';
import { EXTRA_TARGETS_FIELD_ROLES } from './extra_field_roles';
import { EXTRA_TARGETS_ADMIN } from './extra_admin';
import { EXTRA_TARGETS_OFFICE } from './extra_office';
import { EXTRA_TARGETS_RECENT } from './extra_recent';
import { EXTRA_TARGETS_FINANCE } from './extra_finance';
import { EXTRA_TARGETS_TRANSPORT } from './extra_transport';
import { EXTRA_TARGETS_ME } from './extra_me';
import { EXTRA_TARGETS_TRAFFIC_HISTORY } from './extra_traffic_history';
// The ids of the real buttons and cards the tutor can point at. A screen element carries
// data-tour="<id>"; a lesson step names the same id in its `target`. Keep this list in step with
// the markers in the pages (search the web/src folder for data-tour).
export const TUTOR_TARGETS = [
  ...EXTRA_TARGETS_FIELD,
  ...EXTRA_TARGETS_FIELD_ROLES,
  ...EXTRA_TARGETS_ADMIN,
  ...EXTRA_TARGETS_OFFICE,
  ...EXTRA_TARGETS_RECENT,
  ...EXTRA_TARGETS_FINANCE,
  ...EXTRA_TARGETS_TRANSPORT,
  ...EXTRA_TARGETS_ME,
  ...EXTRA_TARGETS_TRAFFIC_HISTORY,
  'header.notifications',
  'header.role_switch',
  'header.change_password',
  'header.logout',
  'nav.assistant',
  'nav.guide',
  'nav.settings',
  'settings.change_password',
  'settings.switch_role',
  'password.save_button',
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
  'problems.tab_seen',
  'problems.tab_closed',
  'problems.tab_settings',
  'problems.check_now',
  'problems.today_section',
  'problems.finding_card',
  'assistant.input',
  'assistant.mic',
  'assistant.reply',
  'assistant.yes_button',
] as const;

export type TutorTargetId = (typeof TUTOR_TARGETS)[number];

// Targets that have no element on the website (phone only). The server's phone-only targets
// (settings.pin, assistant.mic) are not listed in TUTOR_TARGETS at all; assistant.mic has a web
// button when the browser supports voice typing, so it stays here as a normal marker.
export const TARGETS_WITHOUT_WEB_ELEMENT: string[] = [];

export const targetSelector = (id: string): string => `[data-tour="${id.replace(/"/g, '')}"]`;
