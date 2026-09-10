import { useSelector } from 'react-redux';
import { RootState } from '../../src/state/store';
import PlaceholderScreen from '../../src/features/shared/placeholder/PlaceholderScreen';
import AddVIPVehicleScreen from '../../src/features/traffic_unit/screens/AddVIPVehicleScreen';

export default function AddVipVehicleRoute() {
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);
  switch (selectedRole) {
    case 'traffic_unit':
    case 'admin':
    case 'gideon':
      return <AddVIPVehicleScreen />;
    default:
      return <PlaceholderScreen />;
  }
}
