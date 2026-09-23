import React from 'react';
import { useSelector } from 'react-redux';
import { RootState } from '../../src/state/store';
import GedeonMapScreen from '@/src/features/gideon/screens/GedeonMapScreen';
import UnitHeadMapScreen from '../../src/features/unit_head/screens/MapScreen';
import SOSScreen from '../../src/features/team_member/screens/SOSScreen';
import CameraMapScreen from '../../src/features/surveillance/screens/CameraMapScreen';
import ParkingMapScreen from '../../src/features/traffic_unit/screens/ParkingMapScreen';
import PlaceholderScreen from '../../src/features/shared/placeholder/PlaceholderScreen';
import CrowdControlMapScreen from '../../src/features/crowd_control/screens/CrowdControlMapScreen';
import QRFMapScreen from '@/src/features/qrf/screens/MapScreen';
import CentralMapScreen from '../../src/features/qrf/screens/CentralMapScreen';

export default function MapScreen() {
  // const { user } = useSelector((state: RootState) => state.auth);
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);


  switch (selectedRole) {
    case 'gideon':
      return <GedeonMapScreen />;
    case 'unit_head':
      return <UnitHeadMapScreen />;
    case 'team_member':
      return <SOSScreen />;
    case 'surveillance':
      return <CameraMapScreen />;
    case 'traffic_unit':
      return <ParkingMapScreen />;
    case 'crowd_control':
        return <CrowdControlMapScreen />;
    case 'quick_response':
      return <QRFMapScreen />;
    case 'admin':
      return <CentralMapScreen />;
    default:
      return <PlaceholderScreen />;
  }
}