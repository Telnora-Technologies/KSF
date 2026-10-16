// Sign-in: does the person choose a role, or go straight in? One rule, used by the role selector screen.
//
//  - exactly ONE role they can use  -> that role is selected for them (no selector screen)
//  - two or more                    -> the selector
//  - none (not on a running operation) -> the selector, which explains it and offers "Check again"
//
// "Roles they can use" are the roles the app knows how to show (the selector already hides the others), so `isShowable`
// is passed in. Pure function: no store, no screen.

export function autoSelectableRole<R extends string>(
  roles: readonly R[] | null | undefined,
  isShowable: (role: R) => boolean = () => true,
): R | null {
  if (!roles) return null;
  const usable: R[] = [];
  for (const r of roles) {
    if (isShowable(r) && !usable.includes(r)) usable.push(r);
  }
  return usable.length === 1 ? usable[0] : null;
}

// Whether the selector screen may select a role by itself right now: signed in, and no forced password change waiting.
export function mayAutoSelect(state: { isAuthenticated: boolean; mustChangePassword?: boolean; selectedRole?: string | null }): boolean {
  return state.isAuthenticated && !state.mustChangePassword && !state.selectedRole;
}
