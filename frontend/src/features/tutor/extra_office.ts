// Extra tutor targets and screens for the "office" lessons. Each area keeps its own file so lessons can be added
// without touching the shared lists. Targets: ids of elements wrapped in <TourTarget>. Candidates: logical screen key -> phone
// screen names (must already exist in canAccessScreen). PathKeys: phone screen name -> logical key.
export const EXTRA_TARGETS_OFFICE = [
  'sec.plan_meeting_button',
  'sec.plan_meeting_confirm',
  'sec.meeting_row',
  'sec.meeting_brief_button',
  'sec.minutes_write_button',
  'sec.minutes_lines',
  'sec.minutes_preview',
  'sec.minutes_file',
  'sec.letters_write_button',
  'sec.letters_send',
  'sec.letters_tabs',
  'sec.attendance_tabs',
  'sec.rollcall_start',
  'sec.rollcall_close',
  'sec.register_search',
  'sec.register_log',
  'inv.search',
  'inv.issue_button',
  'inv.issue_confirm',
  'inv.return_button',
  'inv.return_confirm',
  'inv.add_stock_button',
  'inv.add_kind',
  'inv.add_confirm',
  'inv.request_card',
  'inv.request_decide',
] as const
export const EXTRA_CANDIDATES_OFFICE: Record<string, string[]> = {
  'sec-meetings': ['secMeetings'],
  'sec-minutes': ['secMinutes'],
  'sec-letters': ['secLetters'],
  'sec-attendance': ['secAttendance'],
  'sec-register': ['secRegister'],
  'inv-items': ['inventoryItems'],
  'inv-requests': ['inventoryRequests'],
}
export const EXTRA_PATHKEYS_OFFICE: Record<string, string> = {
  secMeetings: 'sec-meetings',
  secMinutes: 'sec-minutes',
  secLetters: 'sec-letters',
  secAttendance: 'sec-attendance',
  secRegister: 'sec-register',
  inventoryItems: 'inv-items',
  inventoryRequests: 'inv-requests',
}
