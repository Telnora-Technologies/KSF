import type { UserRole } from '../types';

// Roles come and go with operations (a person is rostered on a running operation, and
// the role ends with it). The app re-reads them from the server; these are the pure
// rules for reading the answer and deciding what changed.

// Reads the role names out of the server's answer for GET /user (which may or may not
// be wrapped in `data`). The server leaves the `roles` field out completely for a person
// with no roles, so a real user record (it has an `id`) without `roles` means "no roles".
// An answer that is not a user record at all is a bad or partial answer: null, so it is
// never mistaken for "this person has no roles".
export function parseRoles(answer: any): UserRole[] | null {
  const raw = answer?.data ?? answer;
  if (!raw || typeof raw !== 'object') return null;
  if (!Array.isArray(raw.roles)) {
    return raw.id != null && raw.roles === undefined ? [] : null;
  }
  return raw.roles
    .map((r: any) => r?.role?.name?.toLowerCase().replace(/\s+/g, '_'))
    .filter(Boolean) as UserRole[];
}

export type RoleChange = 'same' | 'gained-first' | 'lost-all' | 'changed';

// What happened between the roles the app holds and the roles the server now reports.
//   gained-first: had none, now has some (an Admin put them on an operation)
//   lost-all:     had some, now has none (their last operation ended)
export function describeRoleChange(current: string[], next: string[]): RoleChange {
  const same = next.length === current.length && next.every((r) => current.includes(r));
  if (same) return 'same';
  if (current.length === 0 && next.length > 0) return 'gained-first';
  if (current.length > 0 && next.length === 0) return 'lost-all';
  return 'changed';
}

// The words shown to the person for each kind of change (null = say nothing).
export function roleChangeNotice(change: RoleChange): { title: string; message: string } | null {
  switch (change) {
    case 'gained-first':
      return { title: 'You have been added to an operation', message: 'Your access is ready. Choose your role to continue.' };
    case 'lost-all':
      return { title: 'Your access ended', message: 'You are not on a running operation any more. Your access returns when an Admin puts you on one.' };
    case 'changed':
      return { title: 'Your access changed', message: 'Your role was updated. Your screens have been refreshed.' };
    default:
      return null;
  }
}
