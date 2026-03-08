import { useSelector } from 'react-redux';
import { RootState } from '../../src/state/store';
import { Redirect } from 'expo-router';

// Import the screen components for different roles
import CrowdControlTeamCommunicationScreen from '../../src/features/crowd_control/screens/TeamCommunicationScreen';
import TeamMemberCommunicationScreen from '../../src/features/team_member/screens/CommunicationScreen';
import UnitHeadCommunicationScreen from '../../src/features/unit_head/screens/CommunicationScreen';
import PlaceholderScreen from '../../src/features/shared/placeholder/PlaceholderScreen';

/**
 * This component acts as a router for the /teamCommunication URL.
 * It checks the user's role and renders the appropriate communication screen.
 */
export default function TeamCommunicationRoute() {
  // const { user } = useSelector((state: RootState) => state.auth);
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);

  if (!selectedRole) {
    return <Redirect href="/(auth)/login" />;
  }

  // Render the correct screen based on the user's role.
  switch (selectedRole) {
    case 'crowd_control':
      return <CrowdControlTeamCommunicationScreen />;
    case 'team_member':
      return <TeamMemberCommunicationScreen />;
    case 'unit_head':
      return <UnitHeadCommunicationScreen />;
    default:
      return <PlaceholderScreen />;
  }
}