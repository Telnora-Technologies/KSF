import { useSelector } from 'react-redux';
import { RootState } from '../../src/state/store';
import AdminOperationsScreen from '../../src/features/admin/screens/OperationsScreen';
import UnitHeadScheduleScreen from '../../src/features/unit_head/screens/ScheduleScreen';
import AnalyticsScreen from '../../src/features/m_and_e/screens/AnalyticsScreen';
import SurveillanceSettingsScreen from '../../src/features/surveillance/screens/SettingsScreen';
import SurveillanceActivityLogScreen from 
'../../src/features/surveillance/screens/SurveillanceLogScreen'
import PlaceholderScreen from '../../src/features/shared/placeholder/PlaceholderScreen';

export default function OperationsPage() {
  // const userRole = useSelector((state: RootState) => state.auth.user?.role);
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);

  switch (selectedRole) {
    case 'admin':
      return <AdminOperationsScreen />;
    case 'unit_head':
      return <UnitHeadScheduleScreen />;
    case 'monitoring_evaluation':
      return <PlaceholderScreen />;
    case 'surveillance':
      return <SurveillanceActivityLogScreen />;
    default:
      return <PlaceholderScreen />;
  }
}