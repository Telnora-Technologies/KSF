import { useSelector } from 'react-redux';
import { RootState } from '../../src/state/store';
import PlaceholderScreen from '../../src/features/shared/placeholder/PlaceholderScreen';
import VIPVehiclesScreen from '../../src/features/traffic_unit/screens/VIPVehiclesScreen';

export default function VipVehiclesRoute() {
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);
  switch (selectedRole) {
    case 'traffic_unit':
    case 'admin':
    case 'gideon':
      return <VIPVehiclesScreen />;
    default:
      return <PlaceholderScreen />;
  }
}
