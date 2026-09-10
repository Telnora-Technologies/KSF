class TransportProgram {
  final int id;
  final String name;
  final String venueName;
  final String status; // planned, pickup_active, return_active, closed
  final String? programDate;

  TransportProgram({
    required this.id,
    required this.name,
    this.venueName = '',
    this.status = 'planned',
    this.programDate,
  });

  factory TransportProgram.fromJson(Map<String, dynamic> json) {
    return TransportProgram(
      id: json['id'] as int,
      name: json['name'] as String? ?? '',
      venueName: json['venue_name'] as String? ?? '',
      status: json['status'] as String? ?? 'planned',
      programDate: json['program_date'] as String?,
    );
  }
}

class DashboardOverview {
  final int programId;
  final String programName;
  final String status;
  final int totalRoutes;
  final int totalExpectedAttendance;
  final int totalConfirmedAttendance;
  final int totalSeatsAssigned;
  final double coveragePercentage;
  final int activeVehicles;
  final int routesRequiringAction;
  final int openAlerts;

  DashboardOverview({
    required this.programId,
    required this.programName,
    required this.status,
    this.totalRoutes = 0,
    this.totalExpectedAttendance = 0,
    this.totalConfirmedAttendance = 0,
    this.totalSeatsAssigned = 0,
    this.coveragePercentage = 0,
    this.activeVehicles = 0,
    this.routesRequiringAction = 0,
    this.openAlerts = 0,
  });

  factory DashboardOverview.fromJson(Map<String, dynamic> json) {
    return DashboardOverview(
      programId: json['program_id'] as int,
      programName: json['program_name'] as String? ?? '',
      status: json['status'] as String? ?? '',
      totalRoutes: json['total_routes'] as int? ?? 0,
      totalExpectedAttendance: json['total_expected_attendance'] as int? ?? 0,
      totalConfirmedAttendance: json['total_confirmed_attendance'] as int? ?? 0,
      totalSeatsAssigned: json['total_seats_assigned'] as int? ?? 0,
      coveragePercentage: (json['coverage_percentage'] as num?)?.toDouble() ?? 0,
      activeVehicles: json['active_vehicles'] as int? ?? 0,
      routesRequiringAction: json['routes_requiring_action'] as int? ?? 0,
      openAlerts: json['open_alerts'] as int? ?? 0,
    );
  }
}

class TransportRoute {
  final int id;
  final String name;
  final int programId;
  final String meetingPointAddress;
  final String pickupTimeWindow;
  final int expectedAttendance;
  final String status; // planned, active, pickup_done, return, completed

  TransportRoute({
    required this.id,
    required this.name,
    required this.programId,
    this.meetingPointAddress = '',
    this.pickupTimeWindow = '',
    this.expectedAttendance = 0,
    this.status = 'planned',
  });

  factory TransportRoute.fromJson(Map<String, dynamic> json) {
    return TransportRoute(
      id: json['id'] as int,
      name: json['name'] as String? ?? '',
      programId: json['program_id'] as int? ?? 0,
      meetingPointAddress: json['meeting_point_address'] as String? ?? '',
      pickupTimeWindow: json['pickup_time_window'] as String? ?? '',
      expectedAttendance: json['expected_attendance'] as int? ?? 0,
      status: json['status'] as String? ?? 'planned',
    );
  }
}

class TransportVehicle {
  final int id;
  final String plateNumber;
  final String vehicleType;
  final String make;
  final String model;
  final int capacity;
  final String? driverName;
  final bool isActive;

  TransportVehicle({
    required this.id,
    required this.plateNumber,
    this.vehicleType = 'bus',
    this.make = '',
    this.model = '',
    this.capacity = 0,
    this.driverName,
    this.isActive = true,
  });

  factory TransportVehicle.fromJson(Map<String, dynamic> json) {
    return TransportVehicle(
      id: json['id'] as int,
      plateNumber: json['plate_number'] as String? ?? '',
      vehicleType: json['vehicle_type'] as String? ?? 'bus',
      make: json['make'] as String? ?? '',
      model: json['model'] as String? ?? '',
      capacity: json['capacity'] as int? ?? 0,
      driverName: json['driver_name'] as String?,
      isActive: json['is_active'] as bool? ?? true,
    );
  }
}

class TransportAlert {
  final int id;
  final String type;
  final String severity; // low, medium, high, critical
  final String title;
  final String description;
  final bool isResolved;
  final DateTime createdAt;

  TransportAlert({
    required this.id,
    required this.type,
    required this.severity,
    required this.title,
    this.description = '',
    this.isResolved = false,
    required this.createdAt,
  });

  factory TransportAlert.fromJson(Map<String, dynamic> json) {
    return TransportAlert(
      id: json['id'] as int,
      type: json['type'] as String? ?? '',
      severity: json['severity'] as String? ?? 'low',
      title: json['title'] as String? ?? '',
      description: json['description'] as String? ?? '',
      isResolved: json['is_resolved'] as bool? ?? false,
      createdAt: DateTime.parse(json['created_at'] as String),
    );
  }
}

class RouteDetail {
  final TransportRoute route;
  final Map<String, dynamic>? coordinator;
  final List<Map<String, dynamic>> vehicles;
  final int latestConfirmedCount;
  final int currentCapacityGap;

  RouteDetail({
    required this.route,
    this.coordinator,
    this.vehicles = const [],
    this.latestConfirmedCount = 0,
    this.currentCapacityGap = 0,
  });

  factory RouteDetail.fromJson(Map<String, dynamic> json) {
    return RouteDetail(
      route: TransportRoute.fromJson(json['route'] as Map<String, dynamic>),
      coordinator: json['coordinator'] as Map<String, dynamic>?,
      vehicles: (json['vehicles'] as List<dynamic>? ?? []).cast<Map<String, dynamic>>(),
      latestConfirmedCount: json['latest_confirmed_count'] as int? ?? 0,
      currentCapacityGap: json['current_capacity_gap'] as int? ?? 0,
    );
  }
}

class CoordinatorRouteView {
  final int routeId;
  final String routeName;
  final String meetingPointAddress;
  final String pickupTimeWindow;
  final int expectedAttendance;
  final String programName;
  final int? lastSubmittedCount;
  final String programStatus;
  final String routeStatus;

  CoordinatorRouteView({
    required this.routeId,
    required this.routeName,
    this.meetingPointAddress = '',
    this.pickupTimeWindow = '',
    this.expectedAttendance = 0,
    this.programName = '',
    this.lastSubmittedCount,
    this.programStatus = '',
    this.routeStatus = '',
  });

  factory CoordinatorRouteView.fromJson(Map<String, dynamic> json) {
    return CoordinatorRouteView(
      routeId: json['route_id'] as int,
      routeName: json['route_name'] as String? ?? '',
      meetingPointAddress: json['meeting_point_address'] as String? ?? '',
      pickupTimeWindow: json['pickup_time_window'] as String? ?? '',
      expectedAttendance: json['expected_attendance'] as int? ?? 0,
      programName: json['program_name'] as String? ?? '',
      lastSubmittedCount: json['last_submitted_count'] as int?,
      programStatus: json['program_status'] as String? ?? '',
      routeStatus: json['route_status'] as String? ?? '',
    );
  }
}
