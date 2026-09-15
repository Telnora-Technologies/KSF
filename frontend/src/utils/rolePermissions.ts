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
    
    geofencing: boolean;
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
    
    lockdownControl: boolean;
    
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
  // ADMIN - System authority. Keeps everything except CCTV, geofencing restrictions, facial recognition
  // ═══════════════════════════════════════════════════
  admin: {
    allowedScreens: [
      'dashboard', 'users', 'operations', 'tracking', 'map', 'broadcast', 'reports',
      'addUser', 'addOperation', 'incidentHistory', 'operationHistory', 'operationRoster', 'eventSummary', 'addVip', 'assignGideon',
      'operationControl', 'operationReports', 'operationTemplates', 'specialRoles',
      'geofencing', 'rule_engine/index', 'rule_engine/logs', 'verificationLogs', 'onboardingWizard',
      'exportData', 'exportPersonnel', 'exportIncidents',
      'shiftScheduler', 'team', 'status', 'badgePass',
      'vehicles', 'liveVehicleEntry', 'notifications', 'analytics', 'settings',
      'bulkOperations', 'auditLogs', 'idManagement', 'roleSelector', 'manageStructure',
      'addUnit', 'addRegion', 'addWorkforce', 'addDepartment', 'roleAssignment',
      'regionDepartments', 'departmentMembers',
      'createShift', 'emergencyPush', 'unitHeadAssignment', 'roleHeadAssignment', 'lockdown',
      'unitPerformance', 'dailySummary', 'alerts', 'sops', 'trainingCenter', 'addSubUnit',
      'blacklist/index', 'blacklist/add', 'blacklist/details', 'blacklist/edit', 'blacklist/items',
      'lost_and_found/index', 'lost_and_found/add', 'lost_and_found/[id]',
      'transportRoutesManagement', 'transportFleet', 'transportAlertsTasks', 'transportVehicleAssignment',
      'transportVehicleDetail', 'transportOperationsLog', 'transportShiftRoster',
      'transportCoordinator', 'transportDispatcher', 'transportRouteDetail', 'transportUpdateReport',
      'transportAICommand', 'transportCreateProgram',
      'centralMap',
    ],
    features: {
      incidentReporting: true, incidentManagement: true, incidentClose: true,
      incidentEscalate: true, incidentReassign: true, incidentDelete: true,
      incidentReopenClosed: true, viewOwnIncidents: true, viewAllIncidents: true,
      viewAssignedIncidents: true,
      vipManagement: true, vipView: true, vehicleControl: true, vehicleTracking: true,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      geofencing: false, zoneControl: true,
      liveGPS: true, gpsTrackOthers: true, gpsTrackSelf: true,
      broadcastSend: true, broadcastReceive: true,
      communication: true, commandChannel: true, qrfChannel: true, unitChat: false,
      shiftManagement: true, shiftCreate: true, shiftView: true,
      teamManagement: true, teamViewOwn: true, teamViewAll: true,
      userManagement: true, roleManagement: true, systemConfig: true,
      analytics: true, auditLogs: true, trainingSOPs: true,
      emergencyAlerts: true, sosButton: true, alertQRF: true, alertGideon: true, alertAdmin: true,
      lockdownControl: true, badgeManagement: false, qrGeneration: false,
      parkingManagement: true, transportFeatures: true,
      operationManagement: true,
      performanceMetrics: true, performanceOwnUnit: true, performanceGlobal: true,
    },
  },

  // ═══════════════════════════════════════════════════
  // GIDEON - Operational commander. Sees everything operational, cannot configure system
  // ═══════════════════════════════════════════════════
  gideon: {
    allowedScreens: [
      'dashboard', 'map', 'reports', 'broadcast', 'settings',
      'tracking', 'incidentHistory', 'team', 'emergencyPush',
      'notifications', 'unitPerformance', 'dailySummary', 'alerts',
      'analytics', 'trainingCenter', 'centralMap', 'sendOperationReport',
      'badgePass',
    ],
    features: {
      incidentReporting: true, incidentManagement: true, incidentClose: false,
      incidentEscalate: true, incidentReassign: true, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: true,
      viewAssignedIncidents: true,
      vipManagement: false, vipView: true, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      geofencing: false, zoneControl: false,
      liveGPS: true, gpsTrackOthers: true, gpsTrackSelf: true,
      broadcastSend: true, broadcastReceive: true,
      communication: true, commandChannel: true, qrfChannel: true, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: true,
      teamManagement: false, teamViewOwn: false, teamViewAll: true,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: true, sosButton: true, alertQRF: true, alertGideon: false, alertAdmin: true,
      lockdownControl: false, badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: false,
      operationManagement: false,
      performanceMetrics: true, performanceOwnUnit: true, performanceGlobal: false,
    },
  },

  // ═══════════════════════════════════════════════════
  // UNIT HEAD - Tactical leader of ONE unit
  // ═══════════════════════════════════════════════════
  unit_head: {
    allowedScreens: [
      'dashboard', 'team', 'status', 'reports', 'settings', 'shiftScheduler',
      'map', 'incidentHistory', 'createShift',
      'unitPerformance', 'dailySummary', 'emergencyPush', 'trainingCenter',
      'notifications', 'gps_checkin', 'alerts', 'broadcast',
    ],
    features: {
      incidentReporting: true, incidentManagement: true, incidentClose: true,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: true,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      geofencing: false, zoneControl: false,
      liveGPS: true, gpsTrackOthers: true, gpsTrackSelf: true,
      broadcastSend: true, broadcastReceive: true,
      communication: true, commandChannel: false, qrfChannel: false, unitChat: false,
      shiftManagement: true, shiftCreate: true, shiftView: true,
      teamManagement: true, teamViewOwn: true, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: true,
      emergencyAlerts: true, sosButton: true, alertQRF: true, alertGideon: true, alertAdmin: false,
      lockdownControl: false, badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: false,
      operationManagement: false,
      performanceMetrics: true, performanceOwnUnit: true, performanceGlobal: false,
    },
  },

  // ═══════════════════════════════════════════════════
  // TEAM MEMBER - Field operator
  // ═══════════════════════════════════════════════════
  team_member: {
    allowedScreens: [
      'dashboard', 'reports', 'tracking', 'map',
      'gps_checkin', 'emergencyPush', 'notifications', 'settings',
      'schedule',
    ],
    features: {
      incidentReporting: true, incidentManagement: false, incidentClose: false,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      geofencing: false, zoneControl: false,
      liveGPS: true, gpsTrackOthers: false, gpsTrackSelf: true,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: false, qrfChannel: false, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: true,
      teamManagement: false, teamViewOwn: false, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: true, sosButton: true, alertQRF: true, alertGideon: false, alertAdmin: false,
      lockdownControl: false, badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: false,
      operationManagement: false,
      performanceMetrics: false, performanceOwnUnit: false, performanceGlobal: false,
    },
  },

  // ═══════════════════════════════════════════════════
  // CROWD CONTROL - Observes, reports, manages own incidents
  // Does NOT control vehicles, VIP, surveillance, zone controls
  // ═══════════════════════════════════════════════════
  crowd_control: {
    allowedScreens: [
      'dashboard', 'reports', 'logging', 'map', 'incidentHistory',
      'notifications', 'settings', 'alerts', 'emergencyPush', 'gps_checkin', 'team', 'broadcast',
    ],
    features: {
      incidentReporting: true, incidentManagement: true, incidentClose: true,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      geofencing: false, zoneControl: false,
      liveGPS: true, gpsTrackOthers: false, gpsTrackSelf: true,
      broadcastSend: true, broadcastReceive: true,
      communication: true, commandChannel: true, qrfChannel: true, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: false,
      teamManagement: false, teamViewOwn: true, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: true, sosButton: false, alertQRF: true, alertGideon: true, alertAdmin: true,
      lockdownControl: false, badgeManagement: false, qrGeneration: false,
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
      'dashboard', 'vehicles', 'badgePass', 'reports', 'incidentHistory',
      'accessControlIncidents', 'notifications', 'settings', 'emergencyPush', 'addVip', 'gps_checkin',
      
    ],
    features: {
      incidentReporting: true, incidentManagement: false, incidentClose: false,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: true, vipView: true, vehicleControl: true, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      geofencing: false, zoneControl: false,
      liveGPS: true, gpsTrackOthers: false, gpsTrackSelf: true,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: true, qrfChannel: true, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: false,
      teamManagement: false, teamViewOwn: false, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: true, sosButton: false, alertQRF: true, alertGideon: true, alertAdmin: true,
      lockdownControl: false, badgeManagement: false, qrGeneration: false,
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
      'dashboard', 'map', 'incidentHistory', 'settings', 'reports',
      'centralMap', 'emergencyPush', 'notifications', 'gps_checkin',
      'qrfIncidentDetail', 'qrfIncidentHistory',
    ],
    features: {
      incidentReporting: true, incidentManagement: true, incidentClose: true,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: true,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      geofencing: false, zoneControl: false,
      liveGPS: true, gpsTrackOthers: false, gpsTrackSelf: true,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: true, qrfChannel: true, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: false,
      teamManagement: false, teamViewOwn: true, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: true, sosButton: true, alertQRF: false, alertGideon: true, alertAdmin: false,
      lockdownControl: false, badgeManagement: false, qrGeneration: false,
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
      'dashboard', 'reports', 'incidentHistory', 'settings',
      'notifications', 'emergencyPush',
    ],
    features: {
      incidentReporting: true, incidentManagement: false, incidentClose: false,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      geofencing: false, zoneControl: false,
      liveGPS: false, gpsTrackOthers: false, gpsTrackSelf: false,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: false, qrfChannel: false, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: false,
      teamManagement: false, teamViewOwn: false, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: true, sosButton: false, alertQRF: true, alertGideon: true, alertAdmin: true,
      lockdownControl: false, badgeManagement: false, qrGeneration: false,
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
      'dashboard', 'liveVehicleEntry', 'reports', 'settings', 'map',
      'incidentHistory', 'vehicles', 'notifications', 'addVipVehicle',
      'vipVehicles',
    ],
    features: {
      incidentReporting: true, incidentManagement: true, incidentClose: true,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: true, vipView: false, vehicleControl: true, vehicleTracking: true,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      geofencing: false, zoneControl: false,
      liveGPS: false, gpsTrackOthers: false, gpsTrackSelf: false,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: false, qrfChannel: false, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: false,
      teamManagement: false, teamViewOwn: false, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: true, sosButton: false, alertQRF: false, alertGideon: false, alertAdmin: false,
      lockdownControl: false, badgeManagement: false, qrGeneration: false,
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
      'blacklist/edit', 'blacklist/items', 'rule_engine/index', 'rule_engine/logs',
      'compliance/index', 'notifications', 'settings', 'reports',
      'incidentHistory',
      'transportReports',
      'operationHistory', 'operationRoster', 'eventSummary',
    ],
    features: {
      incidentReporting: false, incidentManagement: false, incidentClose: false,
      incidentEscalate: false, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: false, viewAllIncidents: true,
      viewAssignedIncidents: false,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      geofencing: false, zoneControl: false,
      liveGPS: false, gpsTrackOthers: false, gpsTrackSelf: false,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: false, qrfChannel: false, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: false,
      teamManagement: false, teamViewOwn: false, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: true, auditLogs: true, trainingSOPs: false,
      emergencyAlerts: false, sosButton: false, alertQRF: false, alertGideon: false, alertAdmin: false,
      lockdownControl: false, badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: false,
      operationManagement: false,
      performanceMetrics: true, performanceOwnUnit: false, performanceGlobal: true,
    },
  },

  // ═══════════════════════════════════════════════════
  // TRANSPORT ROLES - Keep everything
  // ═══════════════════════════════════════════════════
  transport_coordinator: {
    allowedScreens: [
      'dashboard', 'transportCoordinator', 'transportRouteDetail', 'transportUpdateReport',
      'notifications', 'settings', 'chat',
    ],
    features: {
      incidentReporting: true, incidentManagement: false, incidentClose: false,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      geofencing: false, zoneControl: false,
      liveGPS: true, gpsTrackOthers: false, gpsTrackSelf: true,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: false, qrfChannel: false, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: true,
      teamManagement: false, teamViewOwn: false, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: false, sosButton: false, alertQRF: false, alertGideon: false, alertAdmin: false,
      lockdownControl: false, badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: true,
      operationManagement: false,
      performanceMetrics: false, performanceOwnUnit: false, performanceGlobal: false,
    },
  },

  transport_dispatcher: {
    allowedScreens: [
      'dashboard', 'transportDispatcher', 'transportRoutes', 'transportRoutesManagement', 'transportRouteDetail', 'transportAlertsTasks',
      'transportFleet', 'transportOperationsLog', 'transportShiftRoster', 'centralMap', 'broadcast',
      'transportVehicleAssignment',
      'notifications', 'settings',
      'transportAICommand',
    ],
    features: {
      incidentReporting: true, incidentManagement: false, incidentClose: false,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      geofencing: false, zoneControl: false,
      liveGPS: true, gpsTrackOthers: false, gpsTrackSelf: true,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: false, qrfChannel: false, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: true,
      teamManagement: false, teamViewOwn: false, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: false, sosButton: false, alertQRF: false, alertGideon: false, alertAdmin: false,
      lockdownControl: false, badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: true,
      operationManagement: false,
      performanceMetrics: false, performanceOwnUnit: false, performanceGlobal: false,
    },
  },

  transport_conductor: {
    allowedScreens: [
      'dashboard', 'transportConductor', 'notifications', 'settings', 'chat',
    ],
    features: {
      incidentReporting: true, incidentManagement: false, incidentClose: false,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      geofencing: false, zoneControl: false,
      liveGPS: true, gpsTrackOthers: false, gpsTrackSelf: true,
      broadcastSend: false, broadcastReceive: true,
      communication: true, commandChannel: false, qrfChannel: false, unitChat: false,
      shiftManagement: false, shiftCreate: false, shiftView: true,
      teamManagement: false, teamViewOwn: false, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: false, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: false, sosButton: false, alertQRF: false, alertGideon: false, alertAdmin: false,
      lockdownControl: false, badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: true,
      operationManagement: false,
      performanceMetrics: false, performanceOwnUnit: false, performanceGlobal: false,
    },
  },

  transport_lead: {
    allowedScreens: [
      'dashboard', 'transportRoutesManagement', 'transportFleet', 'transportAlertsTasks',
      'transportVehicleAssignment', 'transportVehicleDetail', 'transportOperationsLog',
      'transportShiftRoster', 'transportRouteDetail', 'analytics', 'trainingCenter',
      'centralMap', 'broadcast', 'notifications', 'settings', 'reports',
      'transportAICommand', 'transportCreateProgram',
    ],
    features: {
      incidentReporting: true, incidentManagement: true, incidentClose: true,
      incidentEscalate: true, incidentReassign: false, incidentDelete: false,
      incidentReopenClosed: false, viewOwnIncidents: true, viewAllIncidents: false,
      viewAssignedIncidents: false,
      vipManagement: false, vipView: false, vehicleControl: false, vehicleTracking: false,
      cameraFeeds: false, surveillance: false, facialRecognition: false, scannerIdVerify: false,
      geofencing: false, zoneControl: false,
      liveGPS: true, gpsTrackOthers: true, gpsTrackSelf: true,
      broadcastSend: true, broadcastReceive: true,
      communication: true, commandChannel: false, qrfChannel: false, unitChat: false,
      shiftManagement: true, shiftCreate: true, shiftView: true,
      teamManagement: true, teamViewOwn: true, teamViewAll: false,
      userManagement: false, roleManagement: false, systemConfig: false,
      analytics: true, auditLogs: false, trainingSOPs: false,
      emergencyAlerts: true, sosButton: false, alertQRF: false, alertGideon: false, alertAdmin: true,
      lockdownControl: false, badgeManagement: false, qrGeneration: false,
      parkingManagement: false, transportFeatures: true,
      operationManagement: false,
      performanceMetrics: true, performanceOwnUnit: true, performanceGlobal: false,
    },
  },
};

/**
 * Screens explicitly excluded from Unit Head's functional-role inheritance
 * below, regardless of what the headed unit type's own allowedScreens
 * contains. VIP access is restricted to Admin, Access Control, and Gideon
 * only — a Unit Head must not gain it just by heading an access_control-type
 * unit.
 */
const UNIT_HEAD_INHERITANCE_BLOCKLIST = ['badgePass', 'addVip'];

/**
 * Screens available to whatever functional role(s) a Unit Head actually
 * heads (looked up by their unit's `unit_type`, e.g. "access_control") — so
 * heading a unit unlocks the same operational screens a regular member of
 * that role sees. Callers merge this into the Unit Head's own screens.
 */
export const getFunctionalScreensForUnitTypes = (unitTypes: string[]): string[] => {
  const screens = unitTypes.flatMap((type) => rolePermissions[type as UserRole]?.allowedScreens || []);
  return Array.from(new Set(screens)).filter((screen) => !UNIT_HEAD_INHERITANCE_BLOCKLIST.includes(screen));
};

/**
 * Check if a role has access to a specific screen
 * Handles nested routes like 'blacklist/index', 'blacklist/add', etc.
 * `extraScreens` (e.g. from getFunctionalScreensForUnitTypes) are merged in
 * on top of the role's own allowedScreens.
 */
export const canAccessScreen = (role: UserRole, screenName: string, extraScreens: string[] = []): boolean => {
  const perms = rolePermissions[role];
  if (!perms) return false;

  if (screenName === 'chat') return true;

  const allowed = extraScreens.length ? [...perms.allowedScreens, ...extraScreens] : perms.allowedScreens;

  // Exact match
  if (allowed.includes(screenName)) return true;

  // Check if any allowed screen starts with screenName/ (for nested routes)
  // e.g., screenName='blacklist' should match 'blacklist/index', 'blacklist/add', etc.
  const hasNestedAccess = allowed.some(
    (allowed) => allowed.startsWith(screenName + '/')
  );

  return hasNestedAccess;
};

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
