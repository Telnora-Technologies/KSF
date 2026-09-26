import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import { router } from 'expo-router';
import { RootState } from '../store';
import { entryRoute, ROUTE_DASHBOARD } from '../../utils/entryRoute';

// A handful of edit screens (editRegion, editDepartment, editWorkforce,
// editOrganization) live at the app's ROOT, outside the (app) layout group,
// so they never get that layout's own auth gate, forced-password-change
// redirect, or role-based route guard - a direct deep link into one of them
// bypasses all of that. This hook gives them the same "am I actually allowed
// to be here right now" check the (app) layout already does for everything
// else, so they don't stay a quiet exception to it.
//
// Returns true once it's safe to render the screen's real content; false
// while a redirect is in flight (render nothing/a spinner in that case).
export function useRequireAuth(): boolean {
  const { isAuthenticated, user } = useSelector((state: RootState) => state.auth);
  const mustChangePassword = !!user?.must_change_password;

  useEffect(() => {
    if (!isAuthenticated || mustChangePassword) {
      const target = entryRoute({ isAuthenticated, mustChangePassword });
      if (target !== ROUTE_DASHBOARD) router.replace(target as any);
    }
  }, [isAuthenticated, mustChangePassword]);

  return isAuthenticated && !mustChangePassword;
}
