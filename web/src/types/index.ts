export interface UserUnitMembership {
  id: number;
  name: string;
}

export interface User {
  id: string;
  username: string;
  email: string;
  roles: ('admin' | 'surveillance' | 'access_control' | 'transport_lead' | 'transport_dispatcher' | 'transport_coordinator' | 'gideon')[];
  selectedRole?: 'admin' | 'surveillance' | 'access_control' | 'transport_lead' | 'transport_dispatcher' | 'transport_coordinator' | 'gideon';
  firstName?: string;
  lastName?: string;
  contact?: string;
  photo?: string;
  units?: UserUnitMembership[];
  activeUnitId?: number;
}

export interface AuthContextType {
  user: User | null;
  login: (username: string, password: string, rememberMe?: boolean) => Promise<void>;
  selectRole: (role: 'admin' | 'surveillance' | 'access_control' | 'transport_lead' | 'transport_dispatcher' | 'transport_coordinator') => void;
  setActiveUnit: (unitId: number) => void;
  logout: () => void;
  isLoading: boolean;
  isAuthenticated: boolean;
  needsRoleSelection: boolean;
}

export type UserRole = 'admin' | 'surveillance' | 'access_control' | 'transport_lead' | 'transport_dispatcher' | 'transport_coordinator' | 'gideon' | 'crowd_control' | 'traffic_unit' | 'quick_response' | 'monitoring_evaluation' | 'transport_conductor';

export interface Alert {
  id: string;
  level: 1 | 2 | 3;
  title: string;
  description: string;
  timestamp: string;
  location?: string;
  status: 'active' | 'resolved' | 'escalated';
}

export interface Camera {
  id: string;
  name: string;
  location: string;
  status: 'online' | 'offline' | 'maintenance';
  streamUrl?: string;
  lastUpdated: string;
}

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  level: 1 | 2 | 3;
  action: string;
  details: string;
  status: 'resolved' | 'escalated' | 'pending';
}

// Transport Types
export type TransportProgramStatus = 'planned' | 'pickup_active' | 'return_active' | 'closed';
export type TransportRouteStatus = 'planned' | 'active' | 'pickup_done' | 'return' | 'completed';
export type VehicleAssignmentStatus = 'assigned' | 'dispatched' | 'arrived_pickup' | 'loading' | 'departed_pickup' | 'arrived_venue' | 'return_loading' | 'return_departed' | 'return_completed';
export type TransportAlertType = 'capacity_shortage' | 'coordinator_inactive' | 'vehicle_delay' | 'route_issue' | 'breakdown';
export type TransportAlertSeverity = 'low' | 'medium' | 'high' | 'critical';
export type TransportShiftType = 'pickup' | 'return' | 'full';

export interface TransportProgram {
  id: number;
  name: string;
  venue_name: string;
  venue_address: string;
  pickup_window: string;
  return_window: string;
  notes?: string;
  program_date: string;
  status: TransportProgramStatus;
  created_at: string;
  updated_at: string;
}

export interface TransportRoute {
  id: number;
  name: string;
  program_id: number;
  meeting_point_address: string;
  meeting_point_lat: number;
  meeting_point_lng: number;
  pickup_time_window: string;
  expected_attendance: number;
  estimated_arrival?: string;
  notes?: string;
  status: TransportRouteStatus;
  created_at: string;
  updated_at: string;
}

export interface TransportCoordinator {
  id: number;
  user_id: number;
  firstname: string;
  lastname: string;
  contact: string;
  photo?: string;
}

export interface TransportFleetVehicle {
  id: number;
  plate_number: string;
  vehicle_type: 'bus' | 'van' | 'car';
  make?: string;
  model?: string;
  year?: number;
  color?: string;
  capacity: number;
  driver_id?: number;
  driver_name?: string;
  driver_phone?: string;
  notes?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

// Conductor-facing vehicle assignment - same backend row as
// TransportVehicleAssignment below, but the conductor screens need the
// nested route/vehicle/driver details that flat view omits (who's driving,
// which route this belongs to, who's currently checked in).
export interface ConductorVehicleAssignment {
  id: number;
  route_id: number;
  route?: TransportRoute;
  vehicle_id: number;
  vehicle?: TransportFleetVehicle;
  is_return_trip: boolean;
  status: VehicleAssignmentStatus;
  notes?: string;
  conductor_id?: number;
  checked_in_at?: string;
  headcount?: number;
  created_at: string;
  updated_at: string;
}

// A route the logged-in conductor is rostered onto (see RouteConductor on
// the backend) - distinct from the single-coordinator-per-route model.
export interface ConductorRoute {
  id: number;
  route_id: number;
  route?: TransportRoute;
  conductor_id: number;
  is_active: boolean;
  assigned_at: string;
}

export interface TransportVehicleAssignment {
  id: number;
  route_id: number;
  vehicle_id: number;
  vehicle_plate_number?: string;
  is_return_trip: boolean;
  status: VehicleAssignmentStatus;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface TransportAlert {
  id: number;
  type: TransportAlertType;
  severity: TransportAlertSeverity;
  title: string;
  description?: string;
  route_id?: number;
  route_name?: string;
  vehicle_id?: number;
  vehicle_plate_number?: string;
  program_id?: number;
  program_name?: string;
  is_resolved: boolean;
  resolution_notes?: string;
  created_at: string;
  updated_at: string;
}

export interface TransportShift {
  id: number;
  user_id: number;
  user_name?: string;
  program_id: number;
  program_name?: string;
  start_time: string;
  end_time: string;
  shift_type: TransportShiftType;
  notes?: string;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface TransportReturnData {
  id: number;
  route_id: number;
  return_expected_count: number;
  extra_riders_count: number;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface TransportOperationsLog {
  id: number;
  action: string;
  description: string;
  user_id: number;
  user_name?: string;
  entity_type: 'program' | 'route' | 'vehicle' | 'assignment' | 'alert' | 'shift';
  entity_id: number;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export interface CoordinatorMyRouteResponse {
  route_id: number;
  route_name: string;
  meeting_point_address: string;
  meeting_point_lat: number;
  meeting_point_lng: number;
  pickup_time_window: string;
  expected_attendance: number;
  program_name: string;
  venue_name: string;
  last_submitted_count?: number;
  program_status: string;
  route_status: string;
}

export interface TransportDashboardOverview {
  total_programs: number;
  active_programs: number;
  total_routes: number;
  active_routes: number;
  total_vehicles: number;
  available_vehicles: number;
  total_coordinators: number;
  active_alerts: number;
  total_pickup_completed: number;
  total_return_completed: number;
  upcoming_shifts: number;
  programs?: TransportProgram[];
}

export interface TransportDashboardProgramOverview {
  program_id: number;
  program_name: string;
  status: string;
  total_routes: number;
  total_expected_attendance: number;
  total_confirmed_attendance: number;
  total_seats_assigned: number;
  coverage_percentage: number;
  active_vehicles: number;
  routes_requiring_action: number;
  open_alerts: number;
}

export interface TransportDashboardProgramOverview {
  program_id: number;
  program_name: string;
  status: string;
  total_routes: number;
  total_expected_attendance: number;
  total_confirmed_attendance: number;
  total_seats_assigned: number;
  coverage_percentage: number;
  active_vehicles: number;
  routes_requiring_action: number;
  open_alerts: number;
}
