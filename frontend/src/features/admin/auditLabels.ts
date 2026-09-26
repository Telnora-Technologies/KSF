// Plain-language labels for the audit trail. The server writes a short action
// code for each entry (for example "reset_password"); this turns it into a title,
// an icon and a colour, and formats the date so an entry always shows WHEN it
// happened, not just the time of day.

export type AuditBadgeType = 'success' | 'warning' | 'error' | 'info' | 'neutral';

export interface AuditActionInfo {
  title: string;
  icon: string; // an Ionicons name
  type: AuditBadgeType;
}

export const AUDIT_ACTIONS: Record<string, AuditActionInfo> = {
  login: { title: 'Signed In', icon: 'log-in', type: 'success' },
  logout: { title: 'Signed Out', icon: 'log-out', type: 'neutral' },
  failed_login: { title: 'Sign-in Failed', icon: 'alert-circle', type: 'error' },
  login_locked: { title: 'Sign-in Locked', icon: 'lock-closed', type: 'error' },
  login_refused: { title: 'Sign-in Refused', icon: 'ban', type: 'error' },
  change_password: { title: 'Password Changed', icon: 'key', type: 'info' },
  reset_password: { title: 'Password Reset', icon: 'key', type: 'warning' },
  create_user: { title: 'Account Created', icon: 'person-add', type: 'success' },
  update_profile: { title: 'Profile Edited', icon: 'create', type: 'info' },
  update_roles: { title: 'Roles Changed', icon: 'shield-checkmark', type: 'warning' },
  update_address: { title: 'Address Updated', icon: 'home', type: 'neutral' },
  update_photo: { title: 'Photo Updated', icon: 'camera', type: 'neutral' },
  delete_user: { title: 'Account Deleted', icon: 'trash', type: 'error' },
  gideon_removed: { title: 'Commander Removed', icon: 'remove-circle', type: 'warning' },
  bulk_import: { title: 'Spreadsheet Import', icon: 'cloud-upload', type: 'info' },
  roster_add: { title: 'Added to Roster', icon: 'people', type: 'success' },
  roster_remove: { title: 'Removed from Roster', icon: 'people', type: 'warning' },
  roster_lead_set: { title: 'Team Lead Set', icon: 'star', type: 'info' },
  roster_lead_unset: { title: 'Team Lead Cleared', icon: 'star-outline', type: 'neutral' },
  blacklist_add: { title: 'Blacklist: Added', icon: 'close-circle', type: 'warning' },
  blacklist_edit: { title: 'Blacklist: Edited', icon: 'create', type: 'info' },
  blacklist_remove: { title: 'Blacklist: Removed', icon: 'close-circle-outline', type: 'warning' },
  id_assign: { title: 'ID Assigned', icon: 'card', type: 'success' },
  id_revoke: { title: 'ID Revoked', icon: 'card', type: 'warning' },
  organization_create: { title: 'Organisation Created', icon: 'business', type: 'info' },
  department_create: { title: 'Department Created', icon: 'business', type: 'info' },
  department_edit: { title: 'Department Edited', icon: 'business', type: 'info' },
  location_create: { title: 'Location Created', icon: 'location', type: 'info' },
  location_edit: { title: 'Location Edited', icon: 'location', type: 'info' },
  incident_export: { title: 'Incidents Exported', icon: 'download', type: 'warning' },
  incident_note: { title: 'Report: Note Added', icon: 'document-text', type: 'neutral' },
  incident_close: { title: 'Report: Closed', icon: 'checkmark-done', type: 'success' },
  incident_reassign: { title: 'Report: Reassigned', icon: 'swap-horizontal', type: 'info' },
  broadcast: { title: 'Broadcast Sent', icon: 'megaphone', type: 'info' },
  operation: { title: 'Operation Change', icon: 'flag', type: 'info' },
  operation_zone: { title: 'Zone Change', icon: 'map', type: 'info' },
  trigger_create: { title: 'Rule Created', icon: 'flash', type: 'success' },
  trigger_edit: { title: 'Rule Edited', icon: 'create', type: 'info' },
  trigger_delete: { title: 'Rule Deleted', icon: 'trash', type: 'warning' },
  trigger_fired: { title: 'Rule Fired', icon: 'alert-circle', type: 'warning' },
  // Older entries from before the current rules; still shown if they exist.
  view: { title: 'Viewed Data', icon: 'eye', type: 'neutral' },
  edit_unit: { title: 'Unit Edited', icon: 'create', type: 'warning' },
};

function titleFromCode(action: string): string {
  const words = (action || 'activity').replace(/_/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// Every action gets a readable title, even one this list does not know yet.
export function auditActionInfo(action: string): AuditActionInfo {
  return AUDIT_ACTIONS[action] || { title: titleFromCode(action), icon: 'settings', type: 'neutral' };
}

// True for entries that mean something went wrong or was refused (shown in red
// and counted under "Failures").
export function isAuditFailure(action: string): boolean {
  return /failed|locked|refused/.test(action || '');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "21 Sep 2026, 14:05" in the phone's own time zone. Returns '' for a bad date.
export function formatAuditWhen(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// A person's display name from an audit entry's user object.
export function auditPersonName(p?: { firstname?: string; lastname?: string; user_name?: string } | null): string | null {
  if (!p) return null;
  const name = [p.firstname, p.lastname].filter(Boolean).join(' ');
  return name || p.user_name || null;
}
