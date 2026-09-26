/**
 * Transport Role-Based Permission Utilities
 * 
 * Provides centralized permission checking for transport features
 * based on user roles and transport-specific access controls.
 */

import { UserRole } from '../../../types'
import { hasFeature, canAccessScreen } from '../../../utils/rolePermissions'
// U5b: this is a plain data-config file (menu-item definitions), not a
// component, so it has no access to useAppTheme() - importing the static
// theme object directly is safe ONLY for the tokens that are identical in
// light and dark mode (error/success/warning/info), which is all this file
// uses.
import { theme as staticTheme } from '../../../theme/theme'

export interface TransportPermissions {
  // Dashboard Access
  canAccessLeadDashboard: boolean
  canAccessDispatcherDashboard: boolean
  canAccessCoordinatorDashboard: boolean
  canAccessConductorDashboard: boolean
  canAccessAICommand: boolean
  
  // Route Management
  canCreateRoutes: boolean
  canEditRoutes: boolean
  canDeleteRoutes: boolean
  canViewAllRoutes: boolean
  canViewAssignedRouteOnly: boolean
  
  // Vehicle Management
  canManageFleet: boolean
  canAssignVehicles: boolean
  canUpdateVehicleStatus: boolean
  canViewVehicleDetails: boolean
  
  // Coordinator Functions
  canSubmitFieldData: boolean
  canViewCoordinatorData: boolean
  canAssignCoordinators: boolean
  
  // Alert Management
  canCreateAlerts: boolean
  canResolveAlerts: boolean
  canViewAlerts: boolean
  canEscalateToLead: boolean
  
  // Program Management
  canCreatePrograms: boolean
  canUpdateProgramStatus: boolean
  canViewPrograms: boolean
  
  // Reports & Analytics
  canViewReports: boolean
  canViewOperationsLog: boolean
  canViewAnalytics: boolean
  
  // Shift Management
  canManageShifts: boolean
  canViewShifts: boolean

  // Conductor & Vehicle Request Workflow
  canSubmitConductorReport: boolean
  canRequestVehicles: boolean
  canFulfillVehicleRequests: boolean
  canAssignConductor: boolean
}

/**
 * Get comprehensive transport permissions for a user role
 */
export const getTransportPermissions = (role: UserRole | null): TransportPermissions => {
  const isTransportLead = role !== null && ['transport_lead', 'admin', 'gideon'].includes(role)
  const isDispatcher = role === 'transport_dispatcher'
  const isCoordinator = role === 'transport_coordinator'
  const isConductor = role === 'transport_conductor'
  const isME = role === 'monitoring_evaluation'
  
  return {
    // Dashboard Access
    canAccessLeadDashboard: isTransportLead,
    canAccessDispatcherDashboard: isDispatcher || isTransportLead,
    canAccessCoordinatorDashboard: isCoordinator || isTransportLead,
    canAccessConductorDashboard: isConductor || isTransportLead,
    canAccessAICommand: isTransportLead || isDispatcher,
    
    // Route Management
    canCreateRoutes: isTransportLead,
    canEditRoutes: isTransportLead,
    canDeleteRoutes: isTransportLead,
    canViewAllRoutes: isTransportLead || isDispatcher,
    canViewAssignedRouteOnly: isCoordinator,

    // Vehicle Management
    canManageFleet: isTransportLead,
    canAssignVehicles: isTransportLead,
    canUpdateVehicleStatus: isTransportLead || isDispatcher,
    canViewVehicleDetails: isTransportLead || isDispatcher || isCoordinator,
    
    // Coordinator Functions
    canSubmitFieldData: isCoordinator || isTransportLead,
    canViewCoordinatorData: isTransportLead || isDispatcher,
    canAssignCoordinators: isTransportLead,
    
    // Alert Management
    canCreateAlerts: isTransportLead || isDispatcher || isCoordinator,
    canResolveAlerts: isTransportLead || isDispatcher,
    canViewAlerts: isTransportLead || isDispatcher || isCoordinator,
    canEscalateToLead: isDispatcher || isCoordinator,
    
    // Program Management
    canCreatePrograms: isTransportLead,
    canUpdateProgramStatus: isTransportLead,
    canViewPrograms: isTransportLead || isDispatcher || isCoordinator || isME,
    
    // Reports & Analytics
    canViewReports: isTransportLead || isME,
    canViewOperationsLog: isTransportLead || isDispatcher,
    canViewAnalytics: isTransportLead || isME,
    
    // Shift Management
    canManageShifts: isTransportLead,
    canViewShifts: isTransportLead || isDispatcher || isCoordinator,

    // Conductor & Vehicle Request Workflow
    canSubmitConductorReport: isConductor || isTransportLead,
    // G5b: a Coordinator REQUESTS vehicles for their route; the Transport
    // Lead owns the vehicle pool and, together with the Dispatcher, FULFILS
    // that request (see canFulfillVehicleRequests) - the Lead doesn't also
    // request, so was wrongly included here (matches the backend rule,
    // which only ever accepted the route's own assigned coordinator).
    canRequestVehicles: isCoordinator,
    canFulfillVehicleRequests: isDispatcher || isTransportLead,
    canAssignConductor: isCoordinator || isTransportLead,
  }
}

/**
 * Check if user can access a specific transport screen
 */
export const canAccessTransportScreen = (role: UserRole | null, screenName: string): boolean => {
  if (!role) return false

  if (!hasFeature(role, 'transportFeatures') && role !== 'monitoring_evaluation') {
    return false
  }

  return canAccessScreen(role, screenName)
}

/**
 * Get allowed navigation items for transport dashboard based on role
 */
export const getTransportNavigationItems = (role: UserRole | null) => {
  const permissions = getTransportPermissions(role)
  const items = []
  
  // Lead Dashboard Items
  if (permissions.canAccessLeadDashboard) {
    items.push(
      { icon: "speedometer", iconColor: staticTheme.colors.warning, title: "Command Overview", subtitle: "Real-time View", href: "/(app)/dashboard" },
      { icon: "map", iconColor: "#8B5CF6", title: "Routes", subtitle: "Management", href: "/(app)/transportRoutesManagement" }, // decorative accent, no matching token
      { icon: "car", iconColor: "#6366F1", title: "Fleet", subtitle: "Vehicle Allocation", href: "/(app)/transportFleet" }, // decorative accent, no matching token
      { icon: "warning", iconColor: staticTheme.colors.error, title: "Alerts", subtitle: "Active Issues", href: "/(app)/transportAlertsTasks" },
      { icon: "list", iconColor: staticTheme.colors.success, title: "Operations Log", subtitle: "Activity Audit", href: "/(app)/transportOperationsLog" },
      { icon: "calendar", iconColor: staticTheme.colors.info, title: "Shift & Roster", subtitle: "Duty Assignments", href: "/(app)/transportShiftRoster" },
      { icon: "analytics", iconColor: staticTheme.colors.warning, title: "Reports", subtitle: "Unit Analytics", href: "/(app)/analytics" }
    )
  }
  
  // Dispatcher Dashboard Items
  if (permissions.canAccessDispatcherDashboard && !permissions.canAccessLeadDashboard) {
    items.push(
      { icon: "speedometer", iconColor: staticTheme.colors.warning, title: "Command Overview", subtitle: "Live Ops", href: "/(app)/dashboard" },
      { icon: "car", iconColor: "#6366F1", title: "Fleet", subtitle: "Movement Tracking", href: "/(app)/transportFleet" }, // decorative accent, no matching token
      { icon: "warning", iconColor: staticTheme.colors.error, title: "Alerts", subtitle: "Route Alerts", href: "/(app)/transportAlertsTasks" },
      { icon: "list", iconColor: staticTheme.colors.success, title: "Operations Log", subtitle: "View Logs", href: "/(app)/transportOperationsLog" },
      { icon: "calendar", iconColor: staticTheme.colors.info, title: "Shift & Roster", subtitle: "My Shift", href: "/(app)/transportShiftRoster" }
    )
  }
  
  // Coordinator Dashboard Items
  if (permissions.canAccessCoordinatorDashboard && !permissions.canAccessDispatcherDashboard) {
    items.push(
      { icon: "pin", iconColor: staticTheme.colors.info, title: "My Assigned Route", subtitle: "Field Entry", href: "/(app)/transportCoordinator" },
      { icon: "repeat", iconColor: "#8B5CF6", title: "Return Update", subtitle: "Return Data", href: "/(app)/transportUpdateReport" } // decorative accent, no matching token
    )
  }

  return items
}

/**
 * Check if user can perform specific transport actions
 */
export const canPerformTransportAction = (role: UserRole | null, action: keyof TransportPermissions): boolean => {
  const permissions = getTransportPermissions(role)
  return permissions[action]
}

/**
 * Get role-appropriate button configurations for transport screens
 */
export const getTransportButtonConfig = (role: UserRole | null, screenContext: string) => {
  const permissions = getTransportPermissions(role)

  switch (screenContext) {
    case 'route_detail':
      return {
        showUpdateStatusButton: permissions.canUpdateVehicleStatus,
        showSendReportButton: permissions.canSubmitFieldData,
        showAssignVehicleButton: permissions.canAssignVehicles,
        showEditRouteButton: permissions.canEditRoutes,
        showMapButton: role ? canAccessScreen(role, 'centralMap') : false,
        showEscalateButton: permissions.canEscalateToLead,
      }
      
    case 'fleet_overview':
      return {
        showAddVehicleButton: permissions.canManageFleet,
        showAssignButton: permissions.canAssignVehicles,
        showBroadcastButton: permissions.canCreateAlerts,
        showAICommandButton: permissions.canAccessAICommand,
      }
      
    case 'alerts_screen':
      return {
        showResolveButton: permissions.canResolveAlerts,
        showCreateAlertButton: permissions.canCreateAlerts,
        showEscalateButton: permissions.canEscalateToLead,
      }
      
    default:
      return {}
  }
}

/**
 * Validate if coordinator can access specific route
 * This should be used in conjunction with backend validation
 */
export const canCoordinatorAccessRoute = (
  role: UserRole | null,
  routeId: number,
  assignedRouteId?: number
): boolean => {
  if (role !== 'transport_coordinator') {
    return true // Non-coordinators can access all routes
  }
  
  return assignedRouteId === routeId
}
