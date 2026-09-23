import { useSelector } from 'react-redux';
import { RootState } from '../../src/state/store';
import PlaceholderScreen from '../../src/features/shared/placeholder/PlaceholderScreen';
import VehicleAccessScreen from '../../src/features/access_control/screens/VehicleAccessScreen';

export default function VehiclesRoute() {
  // const { user } = useSelector((state: RootState) => state.auth);
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);
  switch (selectedRole) {
    case 'access_control':
    case 'traffic_unit':
    case 'admin':
      return <VehicleAccessScreen />;
    default:
      return <PlaceholderScreen />;
  }
}