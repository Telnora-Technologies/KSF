import React from 'react';
import ParkingManagement from '../access-control/ParkingManagement';

// Parking zones (live monitor + zone config) are the exact same backend
// data/endpoints (trafficControlApi/parkingApi) that access-control's
// ParkingManagement.tsx already covers in full (check-in, status updates,
// plate check, zone create/capacity/open-close) - matches the phone's
// traffic_unit ParkingMapScreen feature set as a list/grid rather than a
// live map, since there's no existing web mapping infrastructure to reuse
// for this (GPSTracking.tsx is transport-fleet specific). Reused as-is
// rather than duplicated.
const ParkingZones: React.FC = () => <ParkingManagement />;

export default ParkingZones;
