// Where a signed-in (or signed-out) person belongs right now. One rule used at every way
// into the app (opening it, the main layout, links), so no entry skips a step.
//
//  1. not signed in                         -> the sign-in screen
//  2. an Admin reset their password         -> "choose a new password" (the server refuses
//                                              everything else until they do)
//  3. signed in but no role chosen yet      -> the role selector
//  4. otherwise                             -> the dashboard

export const ROUTE_LOGIN = '/(auth)/login';
export const ROUTE_PASSWORD_REQUIRED = '/(auth)/password-required';
export const ROUTE_ROLE_SELECTOR = '/(auth)/roleSelector';
export const ROUTE_DASHBOARD = '/(app)/dashboard';

export interface EntryState {
  isAuthenticated: boolean;
  mustChangePassword?: boolean;
  selectedRole?: string | null;
}

export function entryRoute({ isAuthenticated, mustChangePassword, selectedRole }: EntryState): string {
  if (!isAuthenticated) return ROUTE_LOGIN;
  if (mustChangePassword) return ROUTE_PASSWORD_REQUIRED;
  if (!selectedRole) return ROUTE_ROLE_SELECTOR;
  return ROUTE_DASHBOARD;
}

// The server refuses everything but changing the password with a 403 and this message
// (utils/http/request.go ErrPasswordChangeRequired). Recognising it lets the phone move
// the person to the right screen even if it had lost track of the flag.
export function isPasswordChangeRefusal(status: unknown, message: unknown): boolean {
  return status === 403 && typeof message === 'string' && /change your password/i.test(message);
}
