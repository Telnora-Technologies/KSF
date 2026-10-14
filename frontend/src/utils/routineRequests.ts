// Helpers for the routine-check REQUESTS that were sent to the signed-in person
// (a team lead, Gideon or Admin asked them for a routine check). The server keeps
// requests for 48 hours; one routine check sent on an operation answers every open
// request that asked this person on that operation.

export const REQUEST_WINDOW_MS = 48 * 3600 * 1000;

export interface AskedRequest {
  id: number;
  created_at: string;
  requester_name: string;
  requester_role: string;
  operation_id: number;
  operation_name: string;
  message: string;
  for_me: boolean;
  my_answered_at?: string | null;
}

const ASKER_ROLE_LABELS: Record<string, string> = { admin: 'Admin', gideon: 'Gideon', team_lead: 'team lead' };

export const askerRoleLabel = (role: string): string => ASKER_ROLE_LABELS[role] || role.replace(/_/g, ' ');
// "Mia" (or the role when the name is missing).
export const askerName = (r: AskedRequest): string => r.requester_name || askerRoleLabel(r.requester_role);
// "Mia (team lead)"
export const askerLine = (r: AskedRequest): string => (r.requester_name ? `${r.requester_name} (${askerRoleLabel(r.requester_role)})` : askerRoleLabel(r.requester_role));

export const isExpired = (r: AskedRequest, now: number = Date.now()): boolean => now - new Date(r.created_at).getTime() >= REQUEST_WINDOW_MS;

// "5 minutes ago", "2 hours ago", "1 day ago"
export function agoText(iso: string, now: number = Date.now()): string {
  const mins = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} ${mins === 1 ? 'minute' : 'minutes'} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} days ago`;
}

// "expires in 46 hours" (or minutes when under an hour)
export function expiresText(iso: string, now: number = Date.now()): string {
  const left = new Date(iso).getTime() + REQUEST_WINDOW_MS - now;
  const mins = Math.max(0, Math.ceil(left / 60000));
  if (mins < 60) return `expires in ${mins} ${mins === 1 ? 'minute' : 'minutes'}`;
  const hours = Math.floor(mins / 60);
  return `expires in ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
}

// Requests asked of this person: still open (waiting) and the rest (answered or expired).
export function splitMyRequests<T extends AskedRequest>(requests: T[], now: number = Date.now()): { waiting: T[]; recent: T[] } {
  const mine = requests.filter((r) => r.for_me);
  return {
    waiting: mine.filter((r) => !r.my_answered_at && !isExpired(r, now)),
    recent: mine.filter((r) => !!r.my_answered_at || isExpired(r, now)),
  };
}

// How many open requests one check on this operation will answer.
export const sameOperationCount = (waiting: AskedRequest[], operationId: number): number => waiting.filter((r) => r.operation_id === operationId).length;

// The plain sentence a waiting request shows.
export const waitingTitle = (r: AskedRequest): string => `${askerLine(r)} asked you for a routine check`;
export const waitingDetail = (r: AskedRequest, now: number = Date.now()): string =>
  `${agoText(r.created_at, now)} - ${r.operation_name || 'your operation'} - ${expiresText(r.created_at, now)}`;
