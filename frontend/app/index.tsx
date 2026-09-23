import { Redirect } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../src/state/store';
import { entryRoute } from '../src/utils/entryRoute';

// This is the main entry point of the app. Where the person belongs comes from one rule
// (see utils/entryRoute.ts): sign-in, a forced new password, the role selector, or the
// dashboard. Reopening the app therefore cannot skip the password screen.
export default function Index() {
  const { isAuthenticated, selectedRole, user } = useSelector((state: RootState) => state.auth);
  return <Redirect href={entryRoute({ isAuthenticated, mustChangePassword: !!user?.must_change_password, selectedRole }) as any} />;
}
