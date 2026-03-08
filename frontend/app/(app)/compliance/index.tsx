import { useSelector } from 'react-redux';
import { RootState } from '../../../src/state/store';
import { Redirect } from 'expo-router';

import AuditLogsScreen from '../../../src/features/admin/screens/AuditLogsScreen';
import MEComplianceScreen from '../../../src/features/m_and_e/screens/ComplianceScreen';

export default function ComplianceRoute() {
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);

  if (!selectedRole) {
    return <Redirect href="/(auth)/login" />;
  }

  switch (selectedRole) {
    case 'monitoring_evaluation':
      return <MEComplianceScreen />;
    default:
      return <AuditLogsScreen />;
  }
}
