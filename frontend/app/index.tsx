import { Redirect } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../src/state/store';

// This is the main entry point of the app
export default function Index() {
  const { isAuthenticated, selectedRole } = useSelector((state: RootState) => state.auth);

  if (isAuthenticated && selectedRole) {
    // If user is logged in and has a role, go to the dashboard
    return <Redirect href="/(app)/dashboard" />;
  } else if (isAuthenticated && !selectedRole) {
    // If user is logged in but hasn't selected a role, go to the selector
    return <Redirect href="/(auth)/roleSelector" />;
  } else {
    // If user is not logged in, go to the login screen
    return <Redirect href="/(auth)/login" />;
  }
}