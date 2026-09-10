import React from 'react'
import { useSelector } from 'react-redux'

import { RootState } from '../../src/state/store'
import AdminHubScreen from '../../src/features/admin/screens/AdminHubScreen'
import GideonBroadcastScreen from '../../src/features/gideon/screens/BroadcastScreen'
import ForceAlertScreen from '../../src/features/crowd_control/screens/ForceAlertScreen'
import UnitHeadBroadcastScreen from '../../src/features/unit_head/screens/UnitHeadBroadcastScreen'
import PlaceholderScreen from '../../src/features/shared/placeholder/PlaceholderScreen'

export default function BroadcastScreen() {
  // CORRECTED: Switched from `user.role` to `selectedRole` for consistency
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole)

  switch (selectedRole) {
    case 'admin':
      return <AdminHubScreen />
    case 'gideon':
      return <GideonBroadcastScreen />
    case 'crowd_control':
      return <ForceAlertScreen />
    case 'unit_head':
      return <UnitHeadBroadcastScreen />
    default:
      return <PlaceholderScreen />
  }
}
