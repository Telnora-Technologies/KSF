import { useSelector } from 'react-redux';
import { RootState } from '../../src/state/store';
import { Redirect } from 'expo-router';

// Correctly import the screen components for different roles
import MEAnalyticsScreen from '../../src/features/m_and_e/screens/AnalyticsScreen';
import SurveillanceLogScreen from '../../src/features/surveillance/screens/SurveillanceLogScreen';
import QRFAnalyticsScreen from '../../src/features/qrf/screens/AnalyticsScreen';
import CrowdAnalyticsScreen from '../../src/features/qrf/screens/CrowdAnalyticsScreen';
// import crowdAnalytics
import PlaceholderScreen from '../../src/features/shared/placeholder/PlaceholderScreen';

/**
 * This component acts as a router for the /analytics URL.
 * It checks the user's role from the Redux store and renders the
 * appropriate analytics screen.
 */
export default function AnalyticsRoute() {
  // const { user } = useSelector((state: RootState) => state.auth);
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);

  // If the user is not logged in, redirect to the login screen.
  if (!selectedRole) {
    return <Redirect href="/(auth)/login" />;
  }

  // Render the correct analytics screen based on the user's role.
  switch (selectedRole) {
    case 'monitoring_evaluation':
      // M&E users see their specific analytics screen.
      return <MEAnalyticsScreen />;
    case 'surveillance':
        // Surveillance users see the activity log screen.
        return <SurveillanceLogScreen />;

    case 'quick_response':
      // Quick Response Force users see their specific analytics screen.
      return <CrowdAnalyticsScreen />;
    default:
      // For any other role, show a generic placeholder screen.
      return <PlaceholderScreen />;
  }
}