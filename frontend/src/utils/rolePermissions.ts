/**
 * Role-Based Access Control Configuration
 * 
 * Defines what each role can access in the system.
 * Used by route guards and dashboards to show/hide features.
 */

import { UserRole } from '../types';

export interface RolePermissions {
  /** Screens this role can navigate to */
  allowedScreens: string[];
  /** Features this role has access to */
  features: {
    incidentReporting: boolean;
    incidentManagement: boolean;
    incidentClose: boolean;
    incidentEscalate: boolean;
    incidentReassign: boolean;
    incidentDelete: boolean;
    incidentReopenClosed: boolean;
    viewOwnIncidents: boolean;
    viewAllIncidents: boolean;
    viewAssignedIncidents: boolean;
    
    vipManagement: boolean;
    vipView: boolean;
    vehicleControl: boolean;
    vehicleTracking: boolean;

    cameraFeeds: boolean;
    surveillance: boolean;
    facialRecognition: boolean;
    scannerIdVerify: boolean;

    zoneControl: boolean;
    
    liveGPS: boolean;
    gpsTrackOthers: boolean;
    gpsTrackSelf: boolean;
    
    broadcastSend: boolean;
    broadcastReceive: boolean;
    
    communication: boolean;
    commandChannel: boolean;
    qrfChannel: boolean;
    unitChat: boolean;
    
    shiftManagement: boolean;
    shiftCreate: boolean;
    shiftView: boolean;
    
    teamManagement: boolean;
    teamViewOwn: boolean;
    teamViewAll: boolean;
    
    userManagement: boolean;
    roleManagement: boolean;
    systemConfig: boolean;
    
    analytics: boolean;
    auditLogs: boolean;
    trainingSOPs: boolean;
    
    emergencyAlerts: boolean;
    sosButton: boolean;
    alertQRF: boolean;
    alertGideon: boolean;
    alertAdmin: boolean;
    
    
    badgeManagement: boolean;
    qrGeneration: boolean;
    
    parkingManagement: boolean;
    
    transportFeatures: boolean;
    
    operationManagement: boolean;
    
    performanceMetrics: boolean;
    performanceOwnUnit: boolean;
    performanceGlobal: boolean;
  };
}

export const rolePermissions: Record<UserRole, RolePermissions> = {
  // ═══════════════════════════════════════════════════
  // ADMIN - System authority. Keeps everything except CCTV, facial recognition.
  // Owner rule (2026-09-24): Admin has no business with transport's own
  // operational screens (routes, fleet, vehicle detail, shift roster) - only
  // with assigning transport roles to people, which is handled entirely
  // separately via roleAssignment/specialRoles below, unaffected by this.
  // ═══════════════════════════════════════════════════
  admin: {
    allowedScreens: [
      'dashboard', 'users', 'operations', 'tracking', 'map', 'broadcast', 'reports',
      'addUser', 'addOperation', 'incidentHistory', 'operationHistory', 'operationRoster', 'rosterPicker', 'eventSummary', 'addVip', 'vipReport', 'assignGideon',
      'operationControl', 'specialRoles', 'personnelStatus',
      'rule_engine/index', 'rule_engine/logs', 'verificationLogs', 'onboardingWizard',
      'exportData', 'exportPersonnel', 'exportIncidents',
      'shiftScheduler', 'badgePass',
      'vehicles', 'notifications', 'analytics', 'settings',
      'bulkOperations', 'auditLogs', 'idManagement', 'manageStructure',
      'addRegion', 'addWorkforce', 'addDepartment', 'addOrganization', 'roleAssignment',
      'regionDepartments', 'departmentMembers',
      'createShift', 'emergencyPush',
      'alerts', 'sops', 'trainingCenter',
      'blacklist/index', 'blacklist/add', 'blacklist/details', 'blacklist/edit', 'blacklist/items', 'blacklist/bulk',
      'lost_and_found/index', 'lost_and_found/add', 'lost_and_found/[id]',
      'centralMap', 'dailySummary', 'insights', 'findings', 'operationRecords',
      // The Secretariat (the Admin approves the Secretary's letters, and can use every Secretariat screen).
      'secHome', 'secMeetings', 'secMinutes', 'secActions', 'secLetters', 'secNotices', 'secRegister', 'secOperationFile', 'secAttendance', 'secMatters',
    ],
    features: {
      incidentReporting: true, incidentManagement: true, incidentClose: true,
      incidentEscalate: true, incidentReassign: true, incidentDelete: true,
      incidentReopenClosed: true, viewOwnIncidents: true, viewAllIncidents: true,
      viewAssignedIncidents: true,
      vipManagement: true, vipView: true, vehicleControl: true, vehicleTracking: true,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      zoneControl: true,
      liveGPS: true, gpsTrackOthers: true, gpsTrackSelf: true,
      broadcastSend: true, broadcastReceive: true,
      communication: true, commandChannel: true, qrfChannel: true, unitChat: false,
      shiftManagement: true, shiftCreate: true, shiftView: true,
      teamManagement: true, teamViewOwn: true, teamViewAll: true,
      userManagement: true, roleManagement: true, systemConfig: true,
      analytics: true, auditLogs: true, trainingSOPs: true,
      emergencyAlerts: true, sosButton: true, alertQRF: true, alertGideon: true, alertAdmin: true,
      badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: false,
      operationManagement: true,
      performanceMetrics: true, performanceOwnUnit: true, performanceGlobal: true,
    },
  },

  // ═══════════════════════════════════════════════════
  // GIDEON - Operational commander. Sees everything operational, cannot configure system
  // ═══════════════════════════════════════════════════
  gideon: {
    allowedScreens: [
      // everyone may SEE the blacklist (read-only); only Admin and M&E manage it
      'blacklist/index', 'blacklist/details', 'blacklist/items',
      'dashboard', 'map', 'reports', 'broadcast', 'settings',
      'tracking', 'incidentHistory', 'team', 'emergencyPush',
      'notifications', 'alerts', 'shiftScheduler',
      'analytics', 'centralMap', 'sendOperationReport',
      'badgePass', 'gideonEscalation',
      // B13b: read-only access to their own operation's roster, so an
      // "operation" notification can deep-link straight to it. The screen
      // itself already hides every add/remove/lead control behind
      // canManage === (selectedRole === 'admin'), so a Gideon opening it
      // only ever sees a plain read-only list, same as the backend already
      // scopes ListSpecialRoleAssignments for them (their own operation only).
      'operationRoster',
    ],
    features: {
      incidentReporting: true, incidentManagement: true, incidentClose: false,
      incidentEscalate: true, incidentReassign: true, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: true,
      viewAssignedIncidents: true,
      vipManagement: false, vipView: true, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      zoneControl: false,
      liveGPS: true, gpsTrackOthers: true, gpsTrackSelf: true,
      broadcastSend: true, broadcastReceive: true,
      communication: true, commandChannel: true, qrfChannel: true, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: true,
      teamManagement: false, teamViewOwn: false, teamViewAll: true,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: true, sosButton: true, alertQRF: true, alertGideon: false, alertAdmin: true,
      badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: false,
      operationManagement: false,
      performanceMetrics: true, performanceOwnUnit: true, performanceGlobal: false,
    },
  },

  // ═══════════════════════════════════════════════════
  // CROWD CONTROL - Observes, reports, manages own incidents
  // Does NOT control vehicles, VIP, surveillance, zone controls
  // ═══════════════════════════════════════════════════
  crowd_control: {
    allowedScreens: [
      // everyone may SEE the blacklist (read-only); only Admin and M&E manage it
      'blacklist/index', 'blacklist/details', 'blacklist/items',
      'dashboard', 'reports', 'logging', 'map', 'incidentHistory',
      'notifications', 'settings', 'alerts', 'emergencyPush', 'team', 'broadcast',
      'myLeadership',
    ],
    features: {
      incidentReporting: true, incidentManagement: true, incidentClose: true,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      zoneControl: false,
      liveGPS: true, gpsTrackOthers: false, gpsTrackSelf: true,
      broadcastSend: true, broadcastReceive: true,
      communication: true, commandChannel: true, qrfChannel: true, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: false,
      teamManagement: false, teamViewOwn: true, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: true, sosButton: false, alertQRF: true, alertGideon: true, alertAdmin: true,
      badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: false,
      operationManagement: false,
      performanceMetrics: false, performanceOwnUnit: false, performanceGlobal: false,
    },
  },

  // ═══════════════════════════════════════════════════
  // ACCESS CONTROL - VIP arrival/departure, entry incidents
  // Does NOT manage surveillance, facial recognition, badges, zone control
  // ═══════════════════════════════════════════════════
  access_control: {
    allowedScreens: [
      // everyone may SEE the blacklist (read-only); only Admin and M&E manage it
      'blacklist/index', 'blacklist/details', 'blacklist/items',
      'dashboard', 'vehicles', 'badgePass', 'reports', 'incidentHistory',
      'accessControlIncidents', 'notifications', 'settings', 'emergencyPush', 'addVip',
      'myLeadership',
      // Owner decision 2026-09-29: Access Control and Admin are the only two
      // roles with real control of Lost & Found.
      'lost_and_found/index', 'lost_and_found/add', 'lost_and_found/[id]',
    ],
    features: {
      incidentReporting: true, incidentManagement: false, incidentClose: false,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: true, vipView: true, vehicleControl: true, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      zoneControl: false,
      liveGPS: true, gpsTrackOthers: false, gpsTrackSelf: true,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: true, qrfChannel: true, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: false,
      teamManagement: false, teamViewOwn: false, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: true, sosButton: false, alertQRF: true, alertGideon: true, alertAdmin: true,
      badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: false,
      operationManagement: false,
      performanceMetrics: false, performanceOwnUnit: false, performanceGlobal: false,
    },
  },

  // ═══════════════════════════════════════════════════
  // QRF (Quick Response) - Responds, resolves, reports assigned incidents
  // Does NOT monitor cameras, manage VIPs, control zones, analyze system-wide data
  // ═══════════════════════════════════════════════════
  quick_response: {
    allowedScreens: [
      // everyone may SEE the blacklist (read-only); only Admin and M&E manage it
      'blacklist/index', 'blacklist/details', 'blacklist/items',
      'dashboard', 'map', 'incidentHistory', 'settings', 'reports',
      'centralMap', 'emergencyPush', 'notifications',
      'qrfIncidentDetail', 'qrfIncidentHistory', 'myLeadership',
    ],
    features: {
      incidentReporting: true, incidentManagement: true, incidentClose: true,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: true,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      zoneControl: false,
      liveGPS: true, gpsTrackOthers: false, gpsTrackSelf: true,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: true, qrfChannel: true, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: false,
      teamManagement: false, teamViewOwn: true, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: true, sosButton: true, alertQRF: false, alertGideon: true, alertAdmin: false,
      badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: false,
      operationManagement: false,
      performanceMetrics: false, performanceOwnUnit: false, performanceGlobal: false,
    },
  },

  // ═══════════════════════════════════════════════════
  // SURVEILLANCE - Reports what they see, escalates, tracks status
  // Does NOT monitor cameras IN the app. Uses external CCTV monitors.
  // ═══════════════════════════════════════════════════
  surveillance: {
    allowedScreens: [
      // everyone may SEE the blacklist (read-only); only Admin and M&E manage it
      'blacklist/index', 'blacklist/details', 'blacklist/items',
      'dashboard', 'reports', 'incidentHistory', 'settings',
      'notifications', 'emergencyPush', 'myLeadership',
    ],
    features: {
      incidentReporting: true, incidentManagement: false, incidentClose: false,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      zoneControl: false,
      liveGPS: false, gpsTrackOthers: false, gpsTrackSelf: false,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: false, qrfChannel: false, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: false,
      teamManagement: false, teamViewOwn: false, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: true, sosButton: false, alertQRF: true, alertGideon: true, alertAdmin: true,
      badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: false,
      operationManagement: false,
      performanceMetrics: false, performanceOwnUnit: false, performanceGlobal: false,
    },
  },

  // ═══════════════════════════════════════════════════
  // TRAFFIC UNIT - Vehicles, parking, VIP vehicle flow, traffic incidents
  // Does NOT control people GPS, crowd analytics, zone lockdown, AI, people tracking
  // ═══════════════════════════════════════════════════
  traffic_unit: {
    allowedScreens: [
      // everyone may SEE the blacklist (read-only); only Admin and M&E manage it
      'blacklist/index', 'blacklist/details', 'blacklist/items',
      'dashboard', 'liveVehicleEntry', 'reports', 'settings', 'map',
      'incidentHistory', 'vehicles', 'notifications', 'addVipVehicle',
      'vipVehicles', 'myLeadership', 'emergencyPush',
      // Reachable by the whole role - the backend narrows creating a zone or
      // assigning the team to zones down to the actual Traffic Team Lead (or
      // Admin); a non-lead who taps through just gets a clean refusal.
      'trafficCreateZone', 'trafficAssignZoneOfficers',
    ],
    features: {
      incidentReporting: true, incidentManagement: true, incidentClose: true,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: true, vipView: false, vehicleControl: true, vehicleTracking: true,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      zoneControl: false,
      liveGPS: false, gpsTrackOthers: false, gpsTrackSelf: false,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: false, qrfChannel: false, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: false,
      teamManagement: false, teamViewOwn: false, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: true, sosButton: false, alertQRF: true, alertGideon: true, alertAdmin: true,
      badgeManagement: false, qrGeneration: false,
      parkingManagement: true, transportFeatures: false,
      operationManagement: false,
      performanceMetrics: false, performanceOwnUnit: false, performanceGlobal: false,
    },
  },

  // ═══════════════════════════════════════════════════
  // M&E - Monitoring & Evaluation
  // ═══════════════════════════════════════════════════
  monitoring_evaluation: {
    allowedScreens: [
      'dashboard', 'analytics', 'blacklist/index', 'blacklist/add', 'blacklist/details',
      'blacklist/edit', 'blacklist/items', 'blacklist/bulk', 'rule_engine/index', 'rule_engine/logs',
      'compliance/index', 'notifications', 'settings',
      'incidentHistory',
      'transportReports',
      'operationHistory', 'operationRoster', 'eventSummary', 'myLeadership', 'vipReport',
      // C13c: reviewing a report to link it to a blacklist entry - the same
      // blacklist authority Admin already has (C13b). Renders the read-only,
      // blacklist-link-only view of Admin's report screen, not the
      // Admin/Gideon-only note/reassign/close actions.
      'reports',
    ],
    features: {
      incidentReporting: false, incidentManagement: false, incidentClose: false,
      incidentEscalate: false, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: false, viewAllIncidents: true,
      viewAssignedIncidents: false,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      zoneControl: false,
      liveGPS: false, gpsTrackOthers: false, gpsTrackSelf: false,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: false, qrfChannel: false, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: false,
      teamManagement: false, teamViewOwn: false, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: true, auditLogs: true, trainingSOPs: false,
      emergencyAlerts: false, sosButton: false, alertQRF: false, alertGideon: false, alertAdmin: false,
      badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: false,
      operationManagement: false,
      performanceMetrics: true, performanceOwnUnit: false, performanceGlobal: true,
    },
  },

  // ═══════════════════════════════════════════════════
  // INVENTORY - the Guardian: keeps what the force owns and issues it (no money, no operation roster).
  // Every new screen of this role MUST be listed here, or the route guard sends the person back to the
  // dashboard (the lesson from the Guide card).
  // ═══════════════════════════════════════════════════
  inventory: {
    allowedScreens: [
      'dashboard', 'inventoryItems', 'inventoryPeople', 'inventoryRequests', 'inventoryReports',
      'notifications', 'settings', 'chat',
    ],
    features: {
      incidentReporting: false, incidentManagement: false, incidentClose: false,
      incidentEscalate: false, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: false, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      zoneControl: false,
      liveGPS: false, gpsTrackOthers: false, gpsTrackSelf: false,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: false, qrfChannel: false, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: false,
      teamManagement: false, teamViewOwn: false, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: false, sosButton: false, alertQRF: false, alertGideon: false, alertAdmin: false,
      badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: false,
      operationManagement: false,
      performanceMetrics: false, performanceOwnUnit: false, performanceGlobal: false,
    },
  },

  // ═══════════════════════════════════════════════════
  // FINANCE - the Faithful Steward: the department's money (at most two holders). Nobody else can open any of
  // these screens, the Admin included, and the server refuses everyone else too. No requests, no approvals.
  // Every new screen of this role MUST be listed here, or the route guard sends the person back to the dashboard.
  // ═══════════════════════════════════════════════════
  finance: {
    allowedScreens: [
      'dashboard', 'financeMoneyIn', 'financePayments', 'financeLedger', 'financeAccounts', 'financeBudgets',
      'financeReceipts', 'financeReports', 'financeSetup', 'financeAudit',
      'financeAdvances', 'financeReconcile', 'financeWarnings', 'financeDocuments',
      'notifications', 'settings', 'chat',
    ],
    features: {
      incidentReporting: false, incidentManagement: false, incidentClose: false,
      incidentEscalate: false, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: false, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      zoneControl: false,
      liveGPS: false, gpsTrackOthers: false, gpsTrackSelf: false,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: false, qrfChannel: false, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: false,
      teamManagement: false, teamViewOwn: false, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: false, sosButton: false, alertQRF: false, alertGideon: false, alertAdmin: false,
      badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: false,
      operationManagement: false,
      performanceMetrics: false, performanceOwnUnit: false, performanceGlobal: false,
    },
  },

  // ═══════════════════════════════════════════════════
  // SECRETARIAT - the Secretary: meetings, minutes, actions, letters, notices, register, library, operation
  // files. Works with and answers to the Admin (never a Gideon). No money, no operation roster.
  // Every new screen of this role MUST be listed here AND be reachable through canAccessScreen
  // (the person-facing ones - secMyWork, secLibrary - are open to every role further down).
  // ═══════════════════════════════════════════════════
  secretariat: {
    allowedScreens: [
      'dashboard', 'secHome', 'secMeetings', 'secMinutes', 'secActions', 'secLetters', 'secNotices', 'secRegister',
      'secOperationFile', 'secAttendance', 'secMatters', 'secMyWork', 'secLibrary',
      'notifications', 'settings', 'chat',
    ],
    features: {
      incidentReporting: false, incidentManagement: false, incidentClose: false,
      incidentEscalate: false, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: false, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      zoneControl: false,
      liveGPS: false, gpsTrackOthers: false, gpsTrackSelf: false,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: false, qrfChannel: false, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: false,
      teamManagement: false, teamViewOwn: false, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: false, sosButton: false, alertQRF: false, alertGideon: false, alertAdmin: false,
      badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: false,
      operationManagement: false,
      performanceMetrics: false, performanceOwnUnit: false, performanceGlobal: false,
    },
  },

  // ═══════════════════════════════════════════════════
  // TRANSPORT ROLES - Keep everything
  // ═══════════════════════════════════════════════════
  transport_coordinator: {
    allowedScreens: [
      // everyone may SEE the blacklist (read-only); only Admin and M&E manage it
      'blacklist/index', 'blacklist/details', 'blacklist/items',
      'dashboard', 'transportCoordinator', 'transportRouteDetail', 'transportUpdateReport',
      'transportAlertsTasks', // View All / Check Issue on the Coordinator dashboard (view only)
      'notifications', 'settings', 'chat', 'emergencyPush',
    ],
    features: {
      incidentReporting: true, incidentManagement: false, incidentClose: false,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      zoneControl: false,
      liveGPS: true, gpsTrackOthers: false, gpsTrackSelf: true,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: false, qrfChannel: false, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: true,
      teamManagement: false, teamViewOwn: false, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: true, sosButton: false, alertQRF: true, alertGideon: true, alertAdmin: true,
      badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: true,
      operationManagement: false,
      performanceMetrics: false, performanceOwnUnit: false, performanceGlobal: false,
    },
  },

  transport_dispatcher: {
    allowedScreens: [
      // everyone may SEE the blacklist (read-only); only Admin and M&E manage it
      'blacklist/index', 'blacklist/details', 'blacklist/items',
      'dashboard', 'transportRoutes', 'transportRouteDetail', 'transportAlertsTasks',
      'transportFleet', 'transportOperationsLog', 'centralMap', 'broadcast',
      'transportVehicleAssignment', 'emergencyPush',
      // The Fleet list opens a vehicle's detail and the header icon opens the Command
      // Center: both were offered to a Dispatcher but bounced back to the dashboard.
      'transportVehicleDetail', 'transportAICommand',
      'notifications', 'settings', 'chat',
    ],
    features: {
      incidentReporting: true, incidentManagement: false, incidentClose: false,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      zoneControl: false,
      liveGPS: true, gpsTrackOthers: false, gpsTrackSelf: true,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: false, qrfChannel: false, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: true,
      teamManagement: false, teamViewOwn: false, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: true, sosButton: false, alertQRF: true, alertGideon: true, alertAdmin: true,
      badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: true,
      operationManagement: false,
      performanceMetrics: false, performanceOwnUnit: false, performanceGlobal: false,
    },
  },

  transport_conductor: {
    allowedScreens: [
      // everyone may SEE the blacklist (read-only); only Admin and M&E manage it
      'blacklist/index', 'blacklist/details', 'blacklist/items',
      'dashboard', 'notifications', 'settings', 'chat', 'emergencyPush',
    ],
    features: {
      incidentReporting: true, incidentManagement: false, incidentClose: false,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      zoneControl: false,
      liveGPS: true, gpsTrackOthers: false, gpsTrackSelf: true,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: false, qrfChannel: false, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: true,
      teamManagement: false, teamViewOwn: false, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: true, sosButton: false, alertQRF: true, alertGideon: true, alertAdmin: true,
      badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: true,
      operationManagement: false,
      performanceMetrics: false, performanceOwnUnit: false, performanceGlobal: false,
    },
  },

  transport_lead: {
    allowedScreens: [
      // everyone may SEE the blacklist (read-only); only Admin and M&E manage it
      'blacklist/index', 'blacklist/details', 'blacklist/items',
      'dashboard', 'transportRoutesManagement', 'transportFleet', 'transportAlertsTasks',
      'transportVehicleAssignment', 'transportVehicleDetail', 'transportAddVehicle', 'transportOperationsLog',
      'transportRouteDetail', 'analytics',
      'centralMap', 'broadcast', 'notifications', 'settings',
      'transportCreateProgram', 'transportCreateRoute', 'myLeadership', 'transportMyTeam', 'emergencyPush',
      'transportAICommand', // the Command Center icon on the Fleet screen
      'chat',
    ],
    features: {
      incidentReporting: true, incidentManagement: true, incidentClose: true,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      zoneControl: false,
      liveGPS: true, gpsTrackOthers: true, gpsTrackSelf: true,
      broadcastSend: true, broadcastReceive: true,
      communication: true, commandChannel: false, qrfChannel: false, unitChat: false,
      shiftManagement: true, shiftCreate: true, shiftView: true,
      teamManagement: true, teamViewOwn: true, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: true, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: true, sosButton: false, alertQRF: false, alertGideon: false, alertAdmin: true,
      badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: true,
      operationManagement: false,
      performanceMetrics: true, performanceOwnUnit: true, performanceGlobal: false,
    },
  },
};

/**
 * Check if a role has access to a specific screen
 * Handles nested routes like 'blacklist/index', 'blacklist/add', etc.
 * `extraScreens` (e.g. a Team Lead's currently-led functional screens) are
 * merged in on top of the role's own allowedScreens.
 */
export const canAccessScreen = (role: UserRole, screenName: string, extraScreens: string[] = []): boolean => {
  const perms = rolePermissions[role];
  if (!perms) return false;

  if (screenName === 'chat') return true;

  // B13b: the shift-detail deep-link never shows anything but the caller's
  // own shift (useGetShiftsByUserQuery, self-scoped on the backend) -
  // reachable by any role, same reasoning as 'chat' above.
  if (screenName === 'shiftDetail') return true;

  // Attendance (who has checked in): any signed-in role may open it - the server
  // decides whose check-ins each person sees (everyone / their operations / their team).
  if (screenName === 'attendance') return true;

  // Routine checks: any signed-in role may send one and read the ones the server
  // lets them see (own/team, Gideon's operations, Admin and M&E everything).
  if (screenName === 'routineCheck') return true;

  // Operation map: any signed-in role may open it; the server decides what each
  // person sees (everything for Admin/M&E/the operation's Gideon, their own team
  // for a roster member) and refuses anyone not on the operation.
  if (screenName === 'operationMap') return true;

  // KSF Guide: every signed-in role has it (the server decides which guides each person sees).
  // Without this line the route guard sent everyone straight back to the dashboard, so the
  // Guide card "did nothing" on the phone.
  if (screenName === 'guide') return true;

  // KSF Assistant: every signed-in role. What each role is offered, and what it may do, is
  // decided by the server per role (the Admin-only actions stay Admin only there).
  if (screenName === 'assistant') return true;

  // Secretariat, the person-facing screens: "my actions, invitations and notices" and the read-only
  // Library are for every signed-in role (the server only shows each person what is theirs).
  if (screenName === 'secMyWork' || screenName === 'secLibrary') return true;

  // Finance, "My advances": a person who was given an advance confirms it and reports on it. Every signed-in role may open
  // this screen; the server (finance-me) only ever answers with the caller's OWN advances, and an empty list for everyone else.
  // Without this line the route guard would send the person back to the dashboard.
  if (screenName === 'financeMyAdvances') return true;

  const allowed = extraScreens.length ? [...perms.allowedScreens, ...extraScreens] : perms.allowedScreens;

  // A screen built as an Expo Router dynamic segment (e.g. app/(app)/lost_and_found/[id].tsx)
  // resolves, at runtime, to the real id in the URL ("lost_and_found/42"), never the
  // literal "[id]" the route is registered under here — so it never matched either
  // check below and every such screen bounced every role straight back to the
  // dashboard, including a role that DOES hold the "lost_and_found/[id]" entry.
  // Normalizing a trailing numeric segment back to "[id]" before matching fixes this
  // for lost_and_found and any future dynamic-segment screen, not just this one.
  const normalized = screenName.replace(/\/\d+$/, '/[id]');

  // Exact match
  if (allowed.includes(screenName) || allowed.includes(normalized)) return true;

  // Check if any allowed screen starts with screenName/ (for nested routes)
  // e.g., screenName='blacklist' should match 'blacklist/index', 'blacklist/add', etc.
  const hasNestedAccess = allowed.some(
    (allowed) => allowed.startsWith(screenName + '/')
  );

  return hasNestedAccess;
};

/**
 * Only Admin and Monitoring/M&E may add, edit or remove blacklist entries. EVERY role
 * may see the blacklist (it is the organisation's record book of outsiders barred
 * from entry). The server enforces this too; this only decides which buttons show.
 */
export const canManageBlacklist = (roles: readonly string[] | undefined | null): boolean =>
  !!roles && roles.some((r) => r === 'admin' || r === 'monitoring_evaluation');

/**
 * Check if a role has a specific feature permission
 */
export const hasFeature = (role: UserRole, feature: keyof RolePermissions['features']): boolean => {
  const perms = rolePermissions[role];
  if (!perms) return false;
  return perms.features[feature];
};

/**
 * Get all allowed screens for a role
 */
export const getAllowedScreens = (role: UserRole): string[] => {
  const perms = rolePermissions[role];
  if (!perms) return ['dashboard'];
  return perms.allowedScreens;
};
