import { useSelector } from 'react-redux';
import { RootState } from '../../src/state/store';
import { Redirect } from 'expo-router';

// Import the screen components for different roles
// import SurveillanceScannerScreen from '../../src/features/surveillance/screens/ScannerScreen';
import ScannerScreen from '../../src/features/surveillance/screens/ScannerScreen';
import AccessControlScannerScreen from '../../src/features/access_control/screens/ScannerScreen';
import PlaceholderScreen from '../../src/features/shared/placeholder/PlaceholderScreen';

/**
 * This component acts as a router for the /scanner URL.
 * It checks the user's role from the Redux store and renders the
 * appropriate scanner screen.
 */
export default function ScannerRoute() {
  // const { user } = useSelector((state: RootState) => state.auth);
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);

  if (!selectedRole) {
    return <Redirect href="/(auth)/login" />;
  }

  // Render the correct screen based on the user's role.
  switch (selectedRole) {
    case 'surveillance':
      return <ScannerScreen />;
    case 'access_control':
      return <AccessControlScannerScreen />;
    default:
      return <PlaceholderScreen />;
  }
}