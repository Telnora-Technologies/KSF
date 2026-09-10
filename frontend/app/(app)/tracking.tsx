import { useSelector } from 'react-redux';
import { RootState } from '../../src/state/store';
import TrackingScreen from '../../src/features/admin/screens/TrackingScreen';
import GPSCheckInScreen from '../../src/features/team_member/screens/GPSCheckInScreen';
import LiveTrackingScreen from '../../src/features/traffic_unit/screens/LiveTrackingScreen';
import GedeonMapScreen from '../../src/features/gideon/screens/GedeonMapScreen';
import PlaceholderScreen from '../../src/features/shared/placeholder/PlaceholderScreen';

export default function TrackingPage() {
  // const userRole = useSelector((state: RootState) => state.auth.user?.role);
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);

  switch (selectedRole) {
    case 'admin':
      return <TrackingScreen />;
    case 'gideon':
      return <GedeonMapScreen />;
    case 'team_member':
      return <GPSCheckInScreen />;
    case 'traffic_unit':
      return <LiveTrackingScreen />;
    default:
      return <PlaceholderScreen />;
  }
}