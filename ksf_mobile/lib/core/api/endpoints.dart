/// Central path constants, grouped by backend module. Extend this file as each
/// feature is built rather than inlining path strings in service classes.
class Endpoints {
  // --- Auth & Users ---
  static const authRoles = '/auth/roles';
  static const authRegister = '/auth/register';
  static const authLogin = '/auth/login';
  static const authLogout = '/auth/logout';
  static const user = '/user';
  static const userLocation = '/user/location';
  static const userPhoto = '/user/photo';
  static const userPassword = '/user/password';

  // --- Admin / user management ---
  static const adminRegister = '/admin/register';
  static String adminUser(int userId) => '/admin/user/$userId';
  static const adminUsers = '/admin/users';
  static String adminUpdateUser(int userId) => '/admin/users/$userId';
  static String adminUserRoles(int userId) => '/admin/users/$userId/roles';
  static const adminUsersLocations = '/admin/users/locations';
  static const adminUsersCount = '/admin/users/count';
  static const adminActivityLogs = '/admin/users/activity-logs';

  // --- Units ---
  static const units = '/units';
  static const subUnits = '/units/sub-units';
  static const assignUnitHead = '/units/assign-head';
  static String removeUnitHead(int unitId) => '/units/remove-head/$unitId';

  // --- Shifts ---
  static const shifts = '/shifts';
  static String shiftsByUser(int userId) => '/shifts/user/$userId';
  static String shiftStart(int shiftId) => '/shifts/$shiftId/start';
  static String shiftEnd(int shiftId) => '/shifts/$shiftId/end';
  static const shiftsOnDuty = '/shifts/on-duty';
  static String shiftAssign(int shiftId) => '/shifts/$shiftId/assign';
  static String shiftComplete(int shiftId) => '/shifts/$shiftId/complete';

  // --- Operations ---
  static const operations = '/operations';
  static const operationsSearch = '/operations/search';
  static String operationArchive(int opId) => '/operations/$opId/archive';
  static const gideonOperations = '/gideon/operations';
  static String gideonOperation(int opId) => '/gideon/operations/$opId';
  static String operationIncidents(int opId) => '/gideon/operations/$opId/incidents';

  // --- Broadcast ---
  static const broadcast = '/broadcast';

  // --- Notifications ---
  static const notifications = '/notifications';
  static String notificationRead(int id) => '/notifications/$id/read';
  static const notificationsReadAll = '/notifications/read-all';
  static const notificationsPushToken = '/notifications/push-token';

  // --- Chat ---
  static const chatUsers = '/chat/users';
  static const chatConversations = '/chat/conversations';
  static const chatDirect = '/chat/direct';
  static const chatGroups = '/chat/groups';
  static String chatMessages(int conversationId) => '/chat/conversations/$conversationId/messages';
  static String chatMarkRead(int conversationId) => '/chat/conversations/$conversationId/read';
  static const chatWs = '/chat/ws';

  // --- Incidents / reports ---
  static const incident = '/incident';
  static String incidentByUser(int userId) => '/incident/$userId';
  static String incidentByUnit(int unitId) => '/incident/unit/$unitId';
  static String incidentStatus(int incidentId) => '/incident/status/$incidentId';
  static String incidentDetails(int incidentId) => '/incident/details/$incidentId';

  // --- QRF ---
  static const qrfAssigned = '/qrf/incidents/assigned';
  static const qrfClosedToday = '/qrf/incidents/closed-today';
  static String qrfAccept(int incidentId) => '/qrf/incident/$incidentId/accept';
  static String qrfEnroute(int incidentId) => '/qrf/incident/$incidentId/enroute';
  static String qrfOnScene(int incidentId) => '/qrf/incident/$incidentId/onscene';
  static String qrfClose(int incidentId) => '/qrf/incident/$incidentId/close';

  // --- Access Control: badges ---
  static const badges = '/access_control/badges';
  static String badge(int id) => '/access_control/badges/$id';
  static String badgeRevoke(int id) => '/access_control/badges/$id/revoke';
  static String badgeActivate(int id) => '/access_control/badges/$id/activate';
  static String badgeReportLost(int id) => '/access_control/badges/$id/report-lost';
  static String badgeReprint(int id) => '/access_control/badges/$id/reprint';

  // --- Access Control: VIP passes ---
  static const vipPasses = '/access_control/vip-passes';
  static String vipPass(int id) => '/access_control/vip-passes/$id';
  static String vipPassRevoke(int id) => '/access_control/vip-passes/$id/revoke';
  static String vipPassActivate(int id) => '/access_control/vip-passes/$id/activate';
  static String vipPassReportLost(int id) => '/access_control/vip-passes/$id/report-lost';

  // --- Traffic control ---
  static String plateCheck(String number) => '/traffic_control/plate/$number';
  static const vehicles = '/traffic_control/vehicles';
  static const parkingZones = '/traffic_control/parking_zones';
  static String parkingZoneOpen(int zoneId) => '/traffic_control/parking_zones/$zoneId/open';

  // --- Blacklist ---
  static const blacklist = '/blacklist';
  static const blacklistCheck = '/blacklist/check';
  static String blacklistEntry(int id) => '/blacklist/$id';

  // --- Lost & found ---
  static const lostAndFound = '/lost_and_found';
  static String lostAndFoundItem(int id) => '/lost_and_found/$id';
  static String lostAndFoundClaim(int id) => '/lost_and_found/$id/claim';

  // --- Lost pass request ---
  static const lostPassRequest = '/lost-pass-request';
  static const lostPassRequestMine = '/lost-pass-request/my-requests';
  static String lostPassRequestApprove(int id) => '/lost-pass-request/$id/approve';
  static String lostPassRequestReject(int id) => '/lost-pass-request/$id/reject';
  static String lostPassRequestResolve(int id) => '/lost-pass-request/$id/resolve';

  // --- Units: members ---
  static String unitMembers(int unitId) => '/units/user/$unitId';

  // --- Transport ---
  static const transportDashboard = '/transport/dashboard/overview';
  static const transportPrograms = '/transport/programs';
  static String transportProgram(int id) => '/transport/programs/$id';
  static String transportProgramStatus(int id) => '/transport/programs/$id/status';
  static const transportRoutes = '/transport/routes';
  static String transportRoute(int id) => '/transport/routes/$id';
  static String transportRouteStatus(int id) => '/transport/routes/$id/status';
  static String transportRouteCoordinators(int routeId) => '/transport/routes/$routeId/coordinators';
  static const transportCoordinatorMyRoute = '/transport/coordinator/my-route';
  static String transportCoordinatorSubmitData(int routeId) => '/transport/coordinator/routes/$routeId/data';
  static const transportFleetVehicles = '/transport/fleet/vehicles';
  static String transportFleetVehicle(int id) => '/transport/fleet/vehicles/$id';
  static const transportVehicleAssignments = '/transport/vehicle-assignments';
  static String transportRouteVehicles(int routeId) => '/transport/routes/$routeId/vehicles';
  static String transportVehicleAssignmentStatus(int id) => '/transport/vehicle-assignments/$id/status';
  static const transportAlerts = '/transport/alerts';
  static String transportAlertsByProgram(int programId) => '/transport/alerts/program/$programId';
  static String transportAlertResolve(int id) => '/transport/alerts/$id/resolve';
  static const transportOperationsLog = '/transport/operations-log';
  static const transportShifts = '/transport/shifts';
  static String transportShiftsByProgram(int programId) => '/transport/shifts/program/$programId';
  static const transportMyShifts = '/transport/shifts/my-shifts';
  static String transportShiftCheckInOut(int id) => '/transport/shifts/$id/checkin';
  static String transportReturnSubmit(int routeId) => '/transport/return/routes/$routeId/data';
  static String transportReturnStatus(int routeId) => '/transport/return/routes/$routeId';
  static const transportReturnAssignVehicle = '/transport/return/assign-vehicle';
  static String transportReturnVehicleStatus(int id) => '/transport/return/assignments/$id/status';

  // --- Performance ---
  static String performanceMember(int id) => '/performance/members/$id';
  static String performanceUnit(int id) => '/performance/units/$id';
  static const performanceAllUnits = '/performance/all-units';

  // --- Training ---
  static const training = '/training';
  static const adminTraining = '/admin/training';

  // --- Workforce ---
  static const workforce = '/workforce';
  static String workforceEntry(int id) => '/workforce/$id';
  static const workforceDepartments = '/workforce/department';
  static String workforceDepartment(int id) => '/workforce/department/$id';
  static const workforceRegions = '/workforce/region';
  static String workforceRegion(int id) => '/workforce/region/$id';

  // --- System settings ---
  static const systemLockdown = '/system/lockdown';

  // --- Rule engine ---
  static const ruleTriggers = '/rules/triggers';
  static String ruleTrigger(int id) => '/rules/triggers/$id';
  static const ruleLogs = '/rules/logs';

  // --- Geofencing ---
  static const geofenceZones = '/geofencing/zones';
  static String geofenceZone(int id) => '/geofencing/zones/$id';
  static const geofenceUnacknowledgedAlerts = '/geofencing/alerts/unacknowledged';
  static String geofenceAcknowledgeAlert(int id) => '/geofencing/alerts/$id/acknowledge';

  // --- AI assistance ---
  static const aiQuery = '/ai/query';
}
