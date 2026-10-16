import { EXTRA_TARGETS_FIELD } from './extra_field'
import { EXTRA_TARGETS_FIELD_ROLES } from './extra_field_roles'
import { EXTRA_TARGETS_ADMIN } from './extra_admin'
import { EXTRA_TARGETS_OFFICE } from './extra_office'
import { EXTRA_TARGETS_RECENT } from './extra_recent'
import { EXTRA_TARGETS_FINANCE } from './extra_finance'
import { EXTRA_TARGETS_TRANSPORT } from './extra_transport'
import { EXTRA_TARGETS_ME } from './extra_me'
import { EXTRA_TARGETS_TRAFFIC_HISTORY } from './extra_traffic_history'
// Every target id the server's lessons may point at (TUTOR_CONTRACT.md, "Target registry").
// The phone marks the real screen elements with <TourTarget id="...">; the tutor looks them up here.
export const ALL_TARGET_IDS = [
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
  'settings.pin',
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
] as const

export type TutorTargetId = (typeof ALL_TARGET_IDS)[number]

// The phone's own extra marker: the menu (hamburger) button. When a step points at something that
// lives in the side menu and the menu is closed, the tutor highlights this one ("Open the menu first").
export const MENU_BUTTON_ID = 'phone.menu_button'

// Targets in the contract that have no matching element on the phone.
// - header.change_password: the phone has no account menu; Change Account Password lives in Settings
//   (settings.change_password) and the signed-in header only has the bell, role switch and sign out.
export const TARGETS_WITHOUT_PHONE_ELEMENT: readonly string[] = ['header.change_password']
