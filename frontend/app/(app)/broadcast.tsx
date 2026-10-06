import React from 'react'
import { useSelector } from 'react-redux'

import { RootState } from '../../src/state/store'
import AdminHubScreen from '../../src/features/admin/screens/AdminHubScreen'
import GideonBroadcastScreen from '../../src/features/gideon/screens/BroadcastScreen'
import ForceAlertScreen from '../../src/features/crowd_control/screens/ForceAlertScreen'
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
    // Transport Lead and Dispatcher: the server lets them sound an emergency alert to
    // their transport team and the command roles (the same shape as a field alert), so
    // that is what their Broadcast screen is.
    case 'transport_lead':
    case 'transport_dispatcher':
      return <ForceAlertScreen headerTitle="Broadcast" headerSubtitle="Alert your transport team and command" />
    default:
      return <PlaceholderScreen />
  }
}
