// Where tapping a notification's "Open" button goes on the web dashboard, for the
// person's own role. The phone does the same job in
// frontend/src/utils/notificationNavigation.ts; the web has no per-screen URLs, each
// role's section swaps pages with ?page=<id>, so the answer here is a page id that the
// role's section really has, or null when there is no screen for it (then the
// notification is only shown in full, with no Open button).

// Page ids each role section understands (taken from the *Layout.tsx switch cases).
const PAGES: Record<string, string[]> = {
  '/admin': ['reports', 'incidents', 'operations', 'chat', 'operation-map', 'routine-checks', 'bulk-import', 'attendance', 'schedules', 'alerts', 'findings'],
  '/gideon': ['incidents', 'shifts', 'chat', 'operation-map', 'routine-checks', 'attendance', 'alerts'],
  '/inventory': ['items', 'requests', 'reports', 'chat'],
  '/finance': ['chat', 'advances', 'warnings'],
  '/secretariat': ['meetings', 'minutes', 'actions', 'letters', 'notices', 'register', 'library', 'chat'],
  '/m-and-e': ['reports', 'incident-history', 'my-leadership', 'chat', 'operation-map', 'routine-checks', 'attendance'],
  '/surveillance': ['incident-history', 'my-leadership', 'chat', 'operation-map', 'routine-checks', 'attendance'],
  '/access-control': ['incident-history', 'my-leadership', 'chat', 'operation-map', 'routine-checks', 'attendance'],
  '/crowd-control': ['incident-history', 'my-leadership', 'chat', 'operation-map', 'routine-checks', 'attendance', 'alerts'],
  '/traffic-unit': ['incident-history', 'my-leadership', 'chat', 'operation-map', 'routine-checks', 'attendance', 'parking-zones'],
  '/quick-response': ['assigned-incidents', 'incident-history', 'my-leadership', 'chat', 'operation-map', 'routine-checks', 'attendance'],
  '/transport': ['alerts', 'routes', 'myteam', 'chat'],
  '/coordinator': ['alerts', 'routes', 'myteam', 'chat'],
  '/conductor': ['chat'],
};

// Preferred pages for each kind of notification, best first. `bases` limits a kind to the
// sections where that page id means the right thing (e.g. 'alerts' is the transport
// alerts page only inside the transport sections).
const TARGETS: Record<string, { pages: string[]; bases?: string[] }> = {
  chat_message: { pages: ['chat'] },
  incident: { pages: ['assigned-incidents', 'incidents', 'reports', 'incident-history'] },
  shift: { pages: ['shifts'] },
  routine_check: { pages: ['routine-checks'] },
  routine_check_request: { pages: ['routine-checks'] },
  left_area: { pages: ['operation-map'] },
  gone_quiet: { pages: ['operation-map'] },
  bulk_import_job: { pages: ['bulk-import'] },
  transport_alert: { pages: ['alerts'], bases: ['/transport', '/coordinator'] },
  transport_message: { pages: ['routes'], bases: ['/transport', '/coordinator'] },
  special_role_assignment: { pages: ['my-leadership'] },
  parking_zone_full: { pages: ['parking-zones'], bases: ['/traffic-unit'] },
  parking_zone: { pages: ['parking-zones'], bases: ['/traffic-unit'] },
  // A problem the system found by itself (Admin only): opens the Problems page on that one finding.
  finding: { pages: ['findings'], bases: ['/admin'] },
  // The daily morning summary (Admin only): opens the Problems page, where the Today section is at the top.
  morning_summary: { pages: ['findings'], bases: ['/admin'] },
};

export const NOTIFICATION_TYPE_LABELS: Record<string, string> = {
  new_report: 'Report',
  new_assignment: 'Assignment',
  shift_reminder: 'Shift',
  operational_update: 'Update',
  message: 'Message',
  broadcast: 'Broadcast',
};

// Secretariat notifications (meetings, actions, notices, letters, register). The Secretary opens the matching page;
// the Admin opens the same page inside the Admin section (sec-<page>); every other working role has the "For you"
// card on its dashboard, so the Open button goes to that dashboard.
const SEC_PAGES: Record<string, string> = {
  sec_meeting: 'meetings',
  sec_action: 'actions',
  sec_notice: 'notices',
  sec_document: 'letters',
  sec_register: 'register',
};
function secretariatOpenPath(referenceType: string, base: string, referenceId?: number): string | null {
  const page = SEC_PAGES[referenceType];
  if (!page) return null;
  // A letter sent to the person (the Admin included) opens "Letters for me" from the dashboard's "For you" card.
  // The Secretary keeps her own Letters page.
  if (referenceType === 'sec_document' && base !== '/secretariat') {
    return PAGES[base] ? (referenceId ? `${base}?letter=${referenceId}` : base) : null;
  }
  if (base === '/secretariat') return `/secretariat?page=${page}`;
  if (base === '/admin') return `/admin?page=sec-${page}`;
  return PAGES[base] ? base : null;
}

// `pathname` is the current address (the first part is the role's section, e.g. /m-and-e).
// Returns the address to go to, or null when this role has no screen for the notification.
export function notificationOpenPath(referenceType: string | undefined, pathname: string, referenceId?: number): string | null {
  if (!referenceType) return null;
  const base = '/' + (pathname.split('/')[1] || '');
  if (referenceType.startsWith('sec_')) return secretariatOpenPath(referenceType, base, referenceId);
  // Finance. A Finance holder opens the advance itself. There is no "My advances" screen any more (owner decision
  // 2026-10-15), so an old advance notice kept by anybody else has nowhere to go. The private morning notice opens the
  // Warnings page. No notification here ever carries an amount.
  if (referenceType === 'finance_advance') {
    if (base === '/finance') return referenceId ? `/finance?page=advances&id=${referenceId}` : '/finance?page=advances';
    return null;
  }
  if (referenceType === 'finance_digest') return base === '/finance' ? '/finance?page=warnings' : null;
  const available = PAGES[base];
  const target = TARGETS[referenceType];
  if (!available || !target) return null;
  if (target.bases && !target.bases.includes(base)) return null;
  const page = target.pages.find((p) => available.includes(p));
  if (!page) return null;
  if (referenceType === 'routine_check_request' && referenceId) return `${base}?page=${page}&request=${referenceId}`;
  // A routine check that was answered or reported an issue: the page opens the day of that check and highlights it.
  if (referenceType === 'routine_check' && referenceId) return `${base}?page=${page}&check=${referenceId}`;
  if (referenceType === 'finding' && referenceId) return `${base}?page=${page}&id=${referenceId}`;
  return `${base}?page=${page}`;
}
