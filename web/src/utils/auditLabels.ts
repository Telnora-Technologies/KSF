import {
  LogIn, LogOut, AlertCircle, Lock, Ban, Key, UserPlus, Pencil, ShieldCheck, Home, Camera,
  Trash2, MinusCircle, Upload, Users, Star, XCircle, CreditCard, Building2, MapPin, Download,
  FileText, CheckCheck, ArrowLeftRight, Megaphone, Flag, Map, Zap, Eye, Settings,
  type LucideIcon,
} from 'lucide-react';

// Plain-language labels for the audit trail. Mirrors the phone app's
// frontend/src/features/admin/auditLabels.ts exactly (same titles, same
// failure rule, same date format) so both show the same words for the same entry.

export interface AuditActionInfo {
  title: string;
  Icon: LucideIcon;
}

export const AUDIT_ACTIONS: Record<string, AuditActionInfo> = {
  login: { title: 'Signed In', Icon: LogIn },
  logout: { title: 'Signed Out', Icon: LogOut },
  failed_login: { title: 'Sign-in Failed', Icon: AlertCircle },
  login_locked: { title: 'Sign-in Locked', Icon: Lock },
  login_refused: { title: 'Sign-in Refused', Icon: Ban },
  change_password: { title: 'Password Changed', Icon: Key },
  reset_password: { title: 'Password Reset', Icon: Key },
  create_user: { title: 'Account Created', Icon: UserPlus },
  update_profile: { title: 'Profile Edited', Icon: Pencil },
  update_roles: { title: 'Roles Changed', Icon: ShieldCheck },
  update_address: { title: 'Address Updated', Icon: Home },
  update_photo: { title: 'Photo Updated', Icon: Camera },
  delete_user: { title: 'Account Deleted', Icon: Trash2 },
  gideon_removed: { title: 'Commander Removed', Icon: MinusCircle },
  bulk_import: { title: 'Spreadsheet Import', Icon: Upload },
  roster_add: { title: 'Added to Roster', Icon: Users },
  roster_remove: { title: 'Removed from Roster', Icon: Users },
  roster_lead_set: { title: 'Team Lead Set', Icon: Star },
  roster_lead_unset: { title: 'Team Lead Cleared', Icon: Star },
  blacklist_add: { title: 'Blacklist: Added', Icon: XCircle },
  blacklist_edit: { title: 'Blacklist: Edited', Icon: Pencil },
  blacklist_remove: { title: 'Blacklist: Removed', Icon: XCircle },
  id_assign: { title: 'ID Assigned', Icon: CreditCard },
  id_revoke: { title: 'ID Revoked', Icon: CreditCard },
  organization_create: { title: 'Organisation Created', Icon: Building2 },
  department_create: { title: 'Department Created', Icon: Building2 },
  department_edit: { title: 'Department Edited', Icon: Building2 },
  location_create: { title: 'Location Created', Icon: MapPin },
  location_edit: { title: 'Location Edited', Icon: MapPin },
  incident_export: { title: 'Incidents Exported', Icon: Download },
  incident_note: { title: 'Report: Note Added', Icon: FileText },
  incident_close: { title: 'Report: Closed', Icon: CheckCheck },
  incident_reassign: { title: 'Report: Reassigned', Icon: ArrowLeftRight },
  broadcast: { title: 'Broadcast Sent', Icon: Megaphone },
  operation: { title: 'Operation Change', Icon: Flag },
  operation_zone: { title: 'Zone Change', Icon: Map },
  trigger_create: { title: 'Rule Created', Icon: Zap },
  trigger_edit: { title: 'Rule Edited', Icon: Pencil },
  trigger_delete: { title: 'Rule Deleted', Icon: Trash2 },
  trigger_fired: { title: 'Rule Fired', Icon: AlertCircle },
  // Older entries from before the current rules; still shown if they exist.
  view: { title: 'Viewed Data', Icon: Eye },
  edit_unit: { title: 'Unit Edited', Icon: Pencil },
};

function titleFromCode(action: string): string {
  const words = (action || 'activity').replace(/_/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// Every action gets a readable title, even one this list does not know yet.
export function auditActionInfo(action: string): AuditActionInfo {
  return AUDIT_ACTIONS[action] || { title: titleFromCode(action), Icon: Settings };
}

// True for entries that mean something went wrong or was refused (shown with a
// red border and counted under "Failures").
export function isAuditFailure(action: string): boolean {
  return /failed|locked|refused/.test(action || '');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "21 Sep 2026, 14:05" in the browser's own time zone. Returns '' for a bad date.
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
