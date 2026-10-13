
import React from 'react';
import { useSelector } from 'react-redux';
import { RootState } from '../../src/state/store';
import { View, Text, StyleSheet } from 'react-native';

// Import all the role-specific dashboard screens
import AdminDashboard from '../../src/features/admin/screens/DashboardScreen';
import GideonDashboard from '../../src/features/gideon/screens/CommandScreen';
import MandEDashboard from '../../src/features/m_and_e/screens/DashboardScreen';
import SurveillanceDashboard from '../../src/features/surveillance/screens/SurveillanceLogScreen'; // Updated from LiveFeedScreen
import TrafficUnitDashboard from '../../src/features/traffic_unit/screens/TrafficControlScreen';
import CrowdControlDashboard from '../../src/features/crowd_control/screens/CommandCenterScreen';
import AccessControlDashboard from '../../src/features/access_control/screens/DashboardScreen';
import QRFDashboard from '../../src/features/qrf/screens/DashboardScreen';
import CoordinatorDashboardScreen from '../../src/features/transport/screens/CoordinatorDashboardScreen'
import DispatcherDashboardScreen from '../../src/features/transport/screens/DispatcherDashboardScreen'
import ConductorDashboardScreen from '../../src/features/transport/screens/ConductorDashboardScreen'
import TransportLeadDashboardScreen from '../../src/features/transport/screens/TransportLeadDashboardScreen';
import InventoryDashboard from '../../src/features/inventory/screens/DashboardScreen';
import SecretariatDashboard from '../../src/features/secretariat/screens/DashboardScreen';
import FinanceDashboard from '../../src/features/finance/screens/DashboardScreen';

const AppDashboard = () => {
  // Get the currently selected role from the Redux store
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);

  // Use a switch statement to render the correct dashboard based on the role
  switch (selectedRole) {
    case 'admin':
      return <AdminDashboard />;
    case 'gideon':
      return <GideonDashboard />;
    case 'monitoring_evaluation':
      return <MandEDashboard />;
    case 'surveillance':
      return <SurveillanceDashboard />;
    case 'traffic_unit':
      return <TrafficUnitDashboard />;
    case 'crowd_control':
      return <CrowdControlDashboard />;
    case 'access_control':
      return <AccessControlDashboard />;
    case 'quick_response':
      return <QRFDashboard />;
    case 'transport_coordinator':
      return <CoordinatorDashboardScreen />;
    case 'transport_dispatcher':
      return <DispatcherDashboardScreen />;
    case 'transport_conductor':
      return <ConductorDashboardScreen />;
    case 'transport_lead':
      return <TransportLeadDashboardScreen />;
    case 'secretariat':
      return <SecretariatDashboard />;
    case 'inventory':
      return <InventoryDashboard />;
    case 'finance':
      return <FinanceDashboard />;
    default:
      // Fallback screen if the role is not recognized
      return (
        <View style={styles.container}>
          <Text style={styles.text}>No dashboard available for this role.</Text>
        </View>
      );
  }
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  text: {
    fontSize: 18,
    color: '#888',
  },
});

export default AppDashboard;
