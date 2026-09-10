import { useSelector } from 'react-redux';
import { RootState } from '../../src/state/store';
import UsersScreen from '../../src/features/admin/screens/UsersScreen';
import BlacklistScreen from '../../src/features/m_and_e/screens/BlacklistScreen';
import PlaceholderScreen from '../../src/features/shared/placeholder/PlaceholderScreen';

export default function UsersPage() {
  // const userRole = useSelector((state: RootState) => state.auth.user?.role);
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);

  switch (selectedRole) {
    case 'admin':
      return <UsersScreen />;
    case 'monitoring_evaluation':
      return <BlacklistScreen />;
    default:
      return <PlaceholderScreen />;
  }
}