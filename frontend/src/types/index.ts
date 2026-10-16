export type UserRole =
  | 'admin'
  | 'gideon'
  | 'monitoring_evaluation'
  | 'surveillance'
  | 'traffic_unit'
  | 'crowd_control'
  | 'access_control'
  | 'quick_response'
  | 'transport_coordinator'
  | 'transport_dispatcher'
  | 'transport_lead'
  | 'transport_conductor'
  | 'inventory'
  | 'secretariat'
  | 'finance';

export interface User {
  id: string;
  name: string;
  roles: UserRole[];
  // null when the person genuinely holds no role (see AuthState.selectedRole
  // and app/(app)/_layout.tsx's NO_ROLE_ALLOWED_ROUTES for how this is
  // handled) — never a fake role literal.
  role: UserRole | null;
  avatar: string; // URL to avatar image
  details?: string; // e.g., 'Security Officer'
  // Added from API responses
  firstname?: string;
  lastname?: string;
  email?: string;
  contact?: string;
  photo?: string; // stored photo value only; `avatar` falls back to a placeholder
  rank?: string;
  status?: 'active' | 'inactive' | 'suspended';
  current_location?: UserLocation;
  last_login?: string;
  // True after an Admin reset this person's password; they must choose their own.
  must_change_password?: boolean;
}

export interface UserLocation {
  longitude: number;
  latitude: number;
  address: string;
  created_at: string;
  updated_at: string;
}

// One past location ping, backing the Tracking screen's per-person History
// view — distinct from UserLocation, which only ever holds the latest ping.
export interface LocationHistoryEntry {
  id: number;
  created_at: string;
  user_id: number;
  longitude: number;
  latitude: number;
  address: string;
}


// One operation+role group the current user currently leads as Team Lead
// (see the Roster's per-operation lead feature) — distinct from the
// permanent, org-wide Unit Head/Role Head: this resets per operation.
export interface LeadershipGroupMember {
  user_id: number;
  name: string;
  is_lead: boolean;
}

export interface LeadershipGroup {
  operation_id: number;
  operation_name: string;
  role: string;
  members: LeadershipGroupMember[];
  incidents: Incident[];
}

export interface Notification {
  id: string;
  title: string;
  description: string;
  date: string; // ISO date string
  type: 'alert' | 'update' | 'message' | 'system';
  read: boolean;
  audioUrl?: string; // Added for broadcast notifications
  // The real server notification row this entry is read from (both the
  // 'srv-' server-native rows and, since every broadcast recipient gets one
  // too, broadcast rows). Its id is what MarkNotificationRead needs; when a
  // broadcast has none yet (data from before this existed), there is nothing
  // to mark, so tapping it does nothing.
  serverNotificationId?: number;
  // What this notification is about (e.g. "incident", "shift", "operation") —
  // set only for server-native rows, since a broadcast tap already has its
  // own behavior (playing the audio message). Drives where tapping the item
  // navigates; see notificationNavigation.ts.
  referenceType?: string;
  // B13b: the ONE specific item this notification is about (e.g. this exact
  // incident's id) - previously never carried through from the server row,
  // so a tap could only ever open the general topic screen, never the exact
  // item. Only wired through where a real per-item screen exists to send it to.
  referenceId?: number;
  // Emergency / critical: pinned to the top of the New section until read.
  urgent?: boolean;
  // Short label for the kind of notification (Report, Shift, Broadcast...).
  kind?: string;
  // Set on a broadcast entry: Admin can remove it for everyone.
  broadcastId?: number;
}

// Real server-side notification (pkg/notifications) — distinct from the
// local broadcast-derived `Notification` shape above.
export interface AppNotification {
  id: number;
  created_at: string;
  user_id: number;
  type: 'new_report' | 'new_assignment' | 'shift_reminder' | 'broadcast' | 'operational_update' | 'message';
  title: string;
  body: string;
  reference_type?: string;
  reference_id?: number;
  is_read: boolean;
}

export interface ChatParticipant {
  id: number;
  name: string;
  user_name: string;
  avatar: string;
  roles: UserRole[];
}

export interface ChatMessage {
  id: number;
  created_at: string;
  updated_at: string;
  conversation_id: number;
  sender_id: number;
  sender?: ChatParticipant;
  message: string;
  // "Seen" details - the server fills these in ONLY for the asker's own messages
  // (see CHAT_SEEN_CONTRACT.md). Absent on other people's messages.
  seen_count?: number;
  seen_total?: number;
  seen_by?: { user_id: number; name: string; seen_at: string }[];
  not_seen_by?: { user_id: number; name: string }[];
}

export interface ChatConversation {
  id: number;
  type: 'direct' | 'group';
  name?: string;
  created_at: string;
  updated_at: string;
  last_message_at?: string;
  unread_count: number;
  last_read_at?: string;
  members: ChatParticipant[];
  last_message?: ChatMessage;
}

export interface CreateDirectChatPayload {
  user_id: number;
}

export interface CreateGroupChatPayload {
  name: string;
  user_ids: number[];
  // E5b: optional - links this group chat to one of the creator's own
  // operations, so it archives automatically once that operation ends.
  operation_id?: number;
}

export interface SendChatMessagePayload {
  conversation_id: number;
  message: string;
}


// --- ADD THIS NEW INTERFACE ---
export interface Broadcast {
  id: number;
  created_at: string;
  updated_at: string;
  title: string;
  // The real server enum (Broadcast.Type) also allows 'emergency' — several
  // screens used to check only `=== 'text'` and treat everything else as
  // audio, which mistook every emergency for an audio message.
  type: 'text' | 'audio' | 'emergency';
  message: string; // This can be text or a data URI for audio
  creator: User;
  creator_id: number;
}

// One recipient's read state for a broadcast — sourced from the real
// notification row every recipient gets, not a separate record.
export interface BroadcastReceipt {
  user_id: number;
  name: string;
  is_read: boolean;
  created_at: string;
}


// department and workforce types

export interface Organization {
  id: number;
  name: string;
  code: string;
  created_at: string;
  updated_at: string;
  creator_id: number;
  // How many badges have been issued under this organization's Code — once
  // above 0, the Code field is locked (see editOrganization.tsx).
  issued_count?: number;
}

export interface NewOrganizationPayload {
  name: string;
  code: string;
}

export interface UpdateOrganizationPayload {
  id: number;
  name?: string;
  code?: string;
}

// Location replaces the old flat "Region" — same {name, expression} shape.
// The hierarchy is now flat: Organization -> Location -> Workforce. The old
// Type/ParentId chain (COUNTRY -> STATE -> CITY -> OPERATIONAL_REGION) is gone.
export interface Location {
  id: number;
  name: string;
  expression: string;
  organization_id: number;
  organization?: Organization;
  created_at: string;
  updated_at: string;
  creator_id: number;
  // How many badges have been issued under this location's Expression —
  // once above 0, the Expression field is locked (see editRegion.tsx).
  issued_count?: number;
}

// Deprecated alias kept only so any lingering `Region` references still
// resolve during the rename — new code should use `Location`.
export type Region = Location;

export interface Department {
  id: number;
  name: string;
  expression: string;
  organization_id: number;
  organization?: Organization;
  created_at: string;
  updated_at: string;
  creator_id: number;
  // How many badges have been issued under this department's Expression —
  // once above 0, the Expression field is locked (see editDepartment.tsx).
  issued_count?: number;
}

export interface Workforce {
  id: number;
  created_at: string;
  updated_at: string;
  creator_id: number;
  label: string;
  // A workforce record is an OUTSIDE person the organisation manages (not an app user).
  name: string;
  age: number;
  phone_number: string;
  // Older records only: the app user this record used to be linked to.
  user?: {
    id: number;
    firstname: string;
    lastname: string;
  };
  user_id?: number;
  location: {
    id: number;
    created_at: string;
    updated_at: string;
    creator_id: number;
    name: string;
    expression: string;
  };
  location_id: number;
  organization_id: number;
  slot_id: number;
  is_active: boolean;
}

export interface WorkforceIdSlot {
  id: number;
  organization_id: number;
  department_id: number;
  location_id: number;
  sequence: number;
  label: string;
  status: 'AVAILABLE' | 'ACTIVE' | 'REVOKED';
  available_at?: string | null;
  current_holder_id?: number | null;
  // Name of the person who holds the ID now.
  holder_name?: string;
  created_at: string;
  updated_at: string;
}

export interface WorkforceIdAssignment {
  id: number;
  organization_id: number;
  slot_id: number;
  workforce_id: number;
  user_id?: number;
  // Name of the person who held the ID.
  person_name?: string;
  assigned_at: string;
  assigned_by: number;
  revoked_at?: string | null;
  revoked_by?: number | null;
  revocation_reason?: string;
  created_at: string;
}

// An outside person and the organization and branch (location) their ID is issued for.
export interface NewWorkforcePayload {
  name: string;
  age: number;
  phone_number: string;
  organization_id: number;
  location_id: number;
}

// Only the person's own details can be edited; the ID, department and branch change
// only by revoking and issuing an ID.
export interface UpdateWorkforcePayload {
  id: number;
  name?: string;
  age?: number;
  phone_number?: string;
}

export interface RevokeWorkforceIdPayload {
  id: number;
  reason: string;
}

export interface NewDepartmentPayload {
  name: string;
  expression: string;
  organization_id: number;
}

export interface UpdateDepartmentPayload {
  id: number;
  name?: string;
  expression?: string;
}

export interface NewLocationPayload {
  name: string;
  expression: string;
  organization_id: number;
}

// Deprecated alias — see `Region` above.
export type NewRegionPayload = NewLocationPayload;
// traoning material types

export interface TrainingMaterial {
  id: number;
  created_at: string;
  updated_at: string;
  title: string;
  type: 'document' | 'audio' | 'video' | 'text';
  message: string;
  creator: User;
  creator_id: number;
}

export interface CreateTrainingMaterialRequest {
  title: string;
  type: 'document' | 'audio' | 'video' | 'text';
  message: string; // Base64 encoded string
}


export interface AuditLog {
  id: number;
  created_at: string;
  updated_at: string;
  action: string;
  user_id: number;
  details: string;
  // The person who DID it.
  user?: Partial<User>;
  // The person it was done TO (when an Admin acted on someone else's account).
  target_user_id?: number;
  target_user?: Partial<User>;
}


export interface AppLocation {
  longitude: number;
  latitude: number;
  address?: string;
  region?: string;
  name?: string;
}

// --- Traffic Control ---
export interface ParkingZone {
  id: number;
  created_at: string;
  updated_at: string;
  name: string;
  address: string;
  location: AppLocation;
  creator_id: number;
  capacity: number;  // Added
  occupied: number;  // Added
  is_open: boolean;  // Added
  // Set by the officers on the zone: it is full, with their note and the zones cars can go to.
  is_full?: boolean;
  full_note?: string;
  full_at?: string | null;
  route_to_zones?: ZoneRoute[];
  over_by?: number;
}

export interface ZoneRoute { id: number; name: string; spaces_left: number }

// One saved update in a zone's history: a count, a full, or a reopen.
export interface ZoneLog {
  id: number;
  created_at: string;
  zone_id: number;
  event: 'count' | 'full' | 'reopen' | string;
  count: number;
  capacity: number;
  note?: string;
  by_user?: { firstname?: string; lastname?: string };
}

export interface CreateParkingZonePayload {
  name: string;
  address: string;
  capacity: number; // Added
  location?: {
    longitude: number;
    latitude: number;
  };
}

// Plate check response
export interface PlateCheckResponse {
  authorized: boolean;
  is_registered?: boolean;
  is_blacklisted?: boolean;
  blacklist_reason?: string;
  vehicle?: {
    id: number;
    plate_number: string;
    make: string;
    model: string;
    color: string;
    owner_name?: string;
    owner_contact?: string;
  };
  owner?: {
    id: number;
    name: string;
    contact: string;
    photo?: string;
    tag: 'regular' | 'VIP';
  };
}

// Renamed from PlateDetails for clarity
export interface VehicleOwner {
  id: number;
  created_at: string;
  updated_at: string;
  name: string;
  identity: string;
  contact: string;
  photo: string;
  plate_number: string;
  tag: 'regular' | 'VIP';
  creator_id: number;
}

export interface ParkingAssignment {
  id: number;
  created_at: string;
  updated_at: string;
  zone_id: number;
  vehicle_id: number;
  entry_time: string;
  exit_time?: string;
}

export interface AssignParkingZonePayload {
  zone_id: number;
  vehicle_id: number;
}

// New Types for Traffic Control
export interface Vehicle {
  id: number;
  created_at: string;
  updated_at: string;
  plate_number: string;
  make: string;
  model: string;
  color: string;
  owner_id?: number;
  owner?: VehicleOwner;
  owner_name?: string;
  status?: 'pending' | 'cleared' | 'blocked';
}

export interface CreateVehiclePayload {
  plate_number: string;
  vehicle_type: string; // e.g., 'car', 'truck', 'motorcycle'
  make?: string;
  model?: string;
  color?: string;
  owner_name?: string;
  owner_contact?: string;
  notes?: string;
}

export interface AttachOwnerToVehiclePayload {
  owner_id: number;
}

export interface UpdateParkingZoneCapacityPayload {
  capacity: number;
}

export interface SetParkingZoneOpenPayload {
  open: boolean;
}

// A Traffic Unit officer rostered onto a zone by their Team Lead - a
// standing assignment, not tied to shift check-in.
export interface ZoneOfficerAssignment {
  id: number;
  zone_id: number;
  zone?: ParkingZone;
  officer_id: number;
  officer?: Partial<User>;
  assigned_by: number;
  is_active: boolean;
  assigned_at: string;
}

// --- Vehicle parking log (pkg/parking) - a plate's arrive/park/exit record,
// distinct from ParkingZone (the lot itself) above ---
export type ParkingRecordStatus = 'ARRIVED' | 'PARKED' | 'EXITED';
export type TrafficSubZone = 'A' | 'B' | 'C' | 'OVERFLOW' | 'DROP_OFF';

export interface ParkingRecord {
  id: number;
  main_zone: 'TRAFFIC' | 'ACCESS';
  sub_zone: string;
  time_in: string;
  time_out?: string;
  status: ParkingRecordStatus;
  plate_number?: string;
  category?: string;
  handled_by: string;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface RecordTrafficParkingPayload {
  sub_zone: TrafficSubZone;
  plate_number?: string;
  notes?: string;
}

export interface UpdateParkingStatusPayload {
  id: number;
  status: ParkingRecordStatus;
  notes?: string;
}

// --- QRF Types ---
export type QRFStatus = 'Pending' | 'Accepted' | 'EnRoute' | 'OnScene' | 'Completed';
export type ResolutionType = 'Resolved' | 'Transferred' | 'False Alarm' | '';

// --- Incident Reporting ---
export interface ZoneTrend {
  region: string;
  current_week_count: number;
  previous_week_count: number;
  total_last_14_days: number;
}

export interface RepeatSubject {
  subject_type: 'person' | 'vehicle';
  subject: string;
  count: number;
  incident_ids: number[];
}

export interface RecurringRiskReport {
  rising_zones: ZoneTrend[];
  repeat_subjects: RepeatSubject[];
}

export interface Incident {
  id: number;
  incident_code: string;
  report_type?: UnitReportType;
  type: string;
  description: string;
  incident_location: AppLocation;
  severity: 'critical' | 'moderate' | 'minor'; // Corrected
  media_urls: string;
  assigned_to: number;
  created_at: string;
  updated_at: string;
  creator: Partial<User>;
  creator_id: number;
  status: 'Open' | 'In Progress' | 'Resolved' | 'Closed' | 'Pending';
  action_taken: string;
  name_of_responder: string;
  outcome: string;
  // QRF-specific fields (optional for regular incidents)
  qrf_status?: QRFStatus;
  escalated_to_qrf?: boolean;
  // Set when Gideon reassigns to one of the other 4 field-response roles'
  // shared queues (access_control, surveillance, crowd_control, traffic).
  escalated_role?: string;
  time_accepted?: string;
  time_en_route?: string;
  time_on_scene?: string;
  time_resolved?: string;
  notes?: string;
  resolution_type?: ResolutionType;
  // The operation this incident was filed against, if any (server sends the
  // full Operations row via Preload(clause.Associations); only the fields
  // actually used on the frontend — e.g. the export CSV's Operation column —
  // are declared here).
  operation_id?: number;
  operation?: { id: number; name: string } | null;
}

export type UnitReportType = 'access_control' | 'surveillance' | 'crowd_control' | 'qrf' | 'traffic' | 'me' | 'gideon';

export interface CreateIncidentPayload {
  title?: string;
  report_type?: UnitReportType;
  description: string;
  incident_location: {
    address: string;
    region: string;
    latitude?: number;
    longitude?: number;
  };
  severity: 'critical' | 'moderate' | 'minor'; // Corrected
  type: string;
  media_urls: string; // base64 string
  notes?: string;
}

export interface UpdateIncidentStatusPayload {
  status: 'Open' | 'In Progress' | 'Resolved' | 'Closed' | 'Pending';
}

export interface UpdateIncidentDetailsPayload {
  status: 'Open' | 'In Progress' | 'Resolved' | 'Closed' | 'Pending';
  action_taken: string;
  outcome: string;
}

export interface QRFIncident extends Incident {
  time_accepted?: string;
  time_en_route?: string;
  time_on_scene?: string;
  resolution_type: ResolutionType;
  assigned_by: number;
  notes: string;
  qrf_status: QRFStatus;
}

export interface CloseIncidentPayload {
  resolution_type: ResolutionType;
  notes: string;
  action_taken: string;
  outcome: string;
}

export interface ClosedTodayIncident {
  incident: Incident;
  response_duration: string;
}

// --- Lost and Found ---
export interface LostFoundItem {
  id: number;
  created_at: string;
  updated_at: string;
  type: string;
  description: string;
  item_name?: string;
  category?: string;
  location_found?: string;
  address: {
    name: string;
    longitude: number;
    latitude: number;
  };
  photo?: string;
  creator_id: number;
  creator?: Partial<User>;
  status?: string;
  found_by?: string;
  claimer_name?: string;
  claimer_phone?: string;
}

// Matches pkg/lost_and_found/model/lost_and_found.go's LostFoundRequest
// exactly — type/description/address.name/photo are all required server-side
// (this used to instead send item_name/category/location_found/notes, none
// of which the server recognizes, so every request failed validation).
export interface CreateLostFoundPayload {
  type: string;
  description: string;
  address: {
    name: string;
    longitude?: number;
    latitude?: number;
  };
  photo: string;
}

export interface UpdateLostFoundPayload {
  item_name?: string;
  description?: string;
  category?: string;
  location_found?: string;
  notes?: string;
  status?: string;
}

// --- Shift Management ---
export interface Shift {
  id: number;
  created_at: string;
  updated_at: string;
  creator: User;
  creator_id: number;
  name?: string;
  unit?: string;
  duty_location?: string;
  supervisor?: User;
  supervisor_id?: number;
  start_time: string;
  end_time: string;
  assigned_personnel?: User;
  assigned_personnel_id?: number;
  assigned_to?: User; // Backward compatibility or alternative name
  special_duty_tag?: string;
  special_duty?: string; // Alternative name
  status?: 'Upcoming' | 'Active' | 'Completed' | 'Cancelled' | 'MissedCheckIn' | string;
  location?: string;
  check_in_time?: string | null;
  check_out_time?: string | null;
  hours_worked?: number;
  is_late_check_in?: boolean;
  is_early_check_out?: boolean;
  // C8b: optional - links this shift to the operation it happened on, so a
  // real personnel/check-in count can finally be computed per operation.
  operation_id?: number | null;
}

export interface CreateShiftPayload {
  start_time: string; // ISO 8601 format: "2025-11-04T08:00:00Z"
  end_time: string;   // ISO 8601 format
  assigned_personnel_id: number;
  special_duty_tag: string;
  location?: string;
  user_id?: number; // Some screens use user_id
  special_duty?: string; // Some screens use special_duty
  operation_id?: number | null;
}

export interface ModifyShiftTimePayload {
  start_time: string;
  end_time: string;
}

export interface AssignShiftPayload {
  user_id: number;
}

export interface AddShiftTagPayload {
  tag?: string;
  special_duty?: string;
}

// --- Blacklist Management ---
export interface BlacklistEntry {
  id: number;
  created_at: string;
  updated_at: string;
  name?: string;
  identification?: string;
  contact?: string;
  other_user_id?: number;
  other_user?: VehicleOwner;
  user_id?: number;
  user?: User;
  reason: string;
  threat_level?: string;
  blacklist_type?: 'person' | 'vehicle' | 'company';
  notes?: string;
  evidence?: string;
  incident_images?: string;
  incident_video?: string;
  incident_date?: string;
  incident_location?: string;
  is_active?: boolean;
  creator: User;
  creator_id: number;
}

export interface AddToBlacklistPayload {
  name: string;
  identification?: string;
  reason: string;
  contact?: string;
  photo?: string;
  user_id?: number;
  other_user_id?: number;
  blacklist_type: 'person' | 'vehicle' | 'company';
  notes?: string;
  threat_level?: 'Low' | 'Medium' | 'High' | 'Critical';
  incident_images?: string[];
  incident_video?: string;
  incident_date?: string;
  incident_location?: string;
}

export interface UpdateBlacklistPayload {
  name?: string;
  identification?: string;
  reason?: string;
  contact?: string;
  photo?: string;
  blacklist_type?: 'person' | 'vehicle' | 'company';
  notes?: string;
  threat_level?: 'Low' | 'Medium' | 'High' | 'Critical';
  incident_images?: string[];
  incident_video?: string;
  incident_date?: string;
  incident_location?: string;
  // C13: who this entry is linked to (never a raw id typed by the user —
  // resolved by PersonLinkPicker before submit).
  user_id?: number;
  other_user_id?: number;
  // C13: deactivate/reactivate without hard-deleting.
  is_active?: boolean;
}

export interface BlacklistCheck {
  blacklisted: boolean;
}

// --- Transport Unit Types ---

export type TransportProgramStatus = 'planned' | 'pickup_active' | 'return_active' | 'closed';
export type TransportRouteStatus = 'planned' | 'active' | 'loading' | 'pickup_done' | 'return' | 'completed' | 'paused';
export type VehicleStatus = 'assigned' | 'dispatched' | 'arrived_pickup' | 'loading' | 'departed_pickup' | 'arrived_venue' | 'return_loading' | 'return_departed' | 'return_completed';
export type AlertType = 'capacity_shortage' | 'coordinator_inactive' | 'vehicle_delay' | 'route_issue' | 'breakdown';
export type AlertSeverity = 'low' | 'medium' | 'high' | 'critical';

export interface TransportProgram {
  id: number;
  name: string;
  venue_name: string;
  venue_address?: string;
  pickup_window?: string;
  return_window?: string;
  shift_type: string;
  start_time?: string;
  end_time?: string;
  notes?: string;
  program_date: string;
  status: TransportProgramStatus;
  // A program is its own event; linking an operation is optional.
  operation_id?: number | null;
  operation?: Operation;
  created_at: string;
  updated_at: string;
}

export interface TransportRoute {
  id: number;
  name: string;
  program_id: number;
  meeting_point_address: string;
  meeting_point_lat?: number;
  meeting_point_lng?: number;
  pickup_time_window?: string;
  expected_attendance: number;
  estimated_arrival?: string;
  notes?: string;
  status: TransportRouteStatus;
  capacity_gap: number;
  // Real numbers behind capacity_gap: total seats on the assigned vehicles and
  // the latest confirmed head count. Absent on older server responses.
  total_seats?: number;
  confirmed_count?: number;
  paused_from_status?: TransportRouteStatus;
  pause_reason?: string;
  created_at: string;
  updated_at: string;
}

// Everyone working transport under a Transport Lead's command on one
// operation - not gated by the roster "is_lead" flag the generic My Team/
// leadership screen uses, since the Lead outranks these three roles by
// role alone.
export interface TransportTeamGroup {
  // One group per transport program the person can see (program_id > 0), plus
  // older operation-only groups from the roster (program_id 0).
  program_id: number;
  program_name: string;
  operation_id: number;
  operation_name: string;
  dispatchers: Partial<User>[];
  coordinators: Partial<User>[];
  conductors: Partial<User>[];
}

export interface CreateTransportRoutePayload {
  name: string;
  program_id: number;
  meeting_point_address: string;
  meeting_point_lat?: number;
  meeting_point_lng?: number;
  pickup_time_window: string;
  expected_attendance: number;
  estimated_arrival?: string;
  notes?: string;
}

export interface TransportVehicle {
  id: number;
  plate_number: string;
  vehicle_type: string;
  make: string;
  model: string;
  year?: number;
  color?: string;
  capacity: number;
  driver_id?: number;
  driver_name?: string;
  driver_phone?: string;
  notes?: string;
  is_active: boolean;
  vehicle_image_url?: string;
  created_at: string;
  updated_at: string;
}

export interface VehicleAssignmentHistory {
  id: number;
  route_name: string;
  program_name: string;
  program_date: string;
  assigned_at: string;
  completed_at?: string;
  status: string;
}

export interface VehicleHistoryView {
  vehicle_id: number;
  plate_number: string;
  assignments: VehicleAssignmentHistory[];
}

export interface VehicleAssignment {
  id: number;
  route_id: number;
  route?: TransportRoute;
  vehicle_id: number;
  vehicle?: TransportVehicle;
  is_return_trip: boolean;
  status: VehicleStatus;
  notes?: string;
  conductor_id?: number;
  conductor?: Partial<User>;
  checked_in_at?: string;
  headcount?: number;
  created_at: string;
  updated_at: string;
}

export type VehicleRequestStatus = 'pending' | 'fulfilled' | 'cancelled';

export interface VehicleRequest {
  id: number;
  route_id: number;
  route?: TransportRoute;
  coordinator_id: number;
  coordinator?: Partial<User>;
  requested_count: number;
  fulfilled_count: number;
  status: VehicleRequestStatus;
  notes?: string;
  fulfilled_by?: number;
  fulfilled_at?: string;
  created_at: string;
  updated_at: string;
}

export interface CreateVehicleRequestPayload {
  route_id: number;
  requested_count: number;
  notes?: string;
}

export interface FulfillVehicleRequestPayload {
  vehicle_ids: number[];
}

export interface AssignRouteConductorPayload {
  conductor_id: number;
}

// A conductor rostered onto a route (see AssignRouteConductorPayload) -
// distinct from RouteCoordinator below (one person, not a roster row shape).
export interface RouteConductorAssignment {
  id: number;
  route_id: number;
  conductor_id: number;
  conductor?: Partial<User>;
  assigned_by: number;
  is_active: boolean;
  assigned_at: string;
}

export interface ConductorReportPayload {
  status: VehicleStatus;
  headcount?: number;
  notes?: string;
}

export interface RouteCoordinator {
  id: number;
  firstname: string;
  lastname: string;
}

export interface CoordinatorSubmissionData {
  coordinator_id: number;
  coordinator_name: string;
  confirmed_count: number;
  submitted_at: string;
}

export interface RouteDetailData {
  route: TransportRoute;
  coordinator: RouteCoordinator | null;
  vehicles: VehicleAssignment[];
  latest_confirmed_count: number;
  current_capacity_gap: number;
  latest_coordinator_data?: CoordinatorSubmissionData;
  data_log_entries: CoordinatorDataLog[];
  messages: TransportMessage[];
}

export interface CoordinatorDataLog {
  id: number;
  confirmed_live_count: number;
  route_status: string;
  issue_flags?: string;
  notes?: string;
  submitted_by: string;
  submitted_at: string;
}

export interface TransportMessage {
  id: number;
  created_at: string;
  route_id: number;
  sender_id: number;
  sender?: Partial<User>;
  type: 'info' | 'urgent' | 'system';
  content: string;
  is_read: boolean;
}

export interface CoordinatorAssignedRoute {
  route_id: number;
  route_name: string;
  meeting_point_address: string;
  meeting_point_lat?: number;
  meeting_point_lng?: number;
  pickup_time_window?: string;
  expected_attendance: number;
  program_name: string;
  venue_name: string;
  last_submitted_count: number;
  program_status: TransportProgramStatus;
  route_status: TransportRouteStatus;
}

export interface SubmitCoordinatorDataPayload {
  confirmed_live_count: number;
  route_status: string;
  issue_flags?: string;
  notes?: string;
  photo_base64?: string;
  latitude?: number;
  longitude?: number;
}

export type TransportAlertStatus = 'open' | 'in_progress' | 'escalated' | 'resolved';

export interface TransportAlert {
  id: number;
  type: AlertType;
  severity: AlertSeverity;
  title: string;
  description: string;
  route_id?: number;
  vehicle_id?: number;
  program_id?: number;
  status: TransportAlertStatus;
  in_progress_at?: string;
  escalated_at?: string;
  is_resolved: boolean;
  resolution_notes?: string;
  resolved_at?: string;
  created_at: string;
  updated_at: string;
}

export interface CreateAlertPayload {
  type: AlertType;
  severity: AlertSeverity;
  title: string;
  description: string;
  route_id?: number;
  vehicle_id?: number;
  program_id?: number;
}

export interface ResolveAlertPayload {
  resolution_notes: string;
}

export interface DashboardOverview {
  program_id: number;
  program_name: string;
  status: TransportProgramStatus;
  total_routes: number;
  total_expected_attendance: number;
  total_confirmed_attendance: number;
  total_seats_assigned: number;
  coverage_percentage: number;
  active_vehicles: number;
  routes_requiring_action: number;
  open_alerts: number;
}

// C2b: a real, roster/operation-based org-wide compliance snapshot - see
// pkg/performance/model/performance.go's OrgComplianceSummary.
export interface OrgComplianceSummary {
  has_data: boolean;
  operation_count: number;
  roster_count: number;
  present_count: number;
  missed_count: number;
  attendance_rate: number;
  incident_count: number;
  resolved_incident_count: number;
  compliance_score: number;
}


export interface ReturnTransportData {
  route_id: number;
  route_name: string;
  return_expected_count: number;
  extra_riders_count: number;
  total_return_demand: number;
  available_capacity: number;
  capacity_gap: number;
  submitted_by: string;
  submitted_at: string;
  assigned_vehicles: VehicleAssignment[];
}

export interface SubmitReturnDataPayload {
  return_expected_count: number;
  extra_riders_count?: number;
  notes?: string;
}

export interface CreateProgramPayload {
  name: string;
  venue_name: string;
  venue_address?: string;
  pickup_window?: string;
  return_window?: string;
  notes?: string;
  program_date: string;
  operation_id?: number;
}

// One transport person on a program, in one transport role.
export interface ProgramStaffMember {
  user_id: number;
  name: string;
  username: string;
  role: string;
  program_id: number;
}

export interface UpdateProgramPayload {
  name?: string;
  venue_name?: string;
  venue_address?: string;
  pickup_window?: string;
  return_window?: string;
  notes?: string;
  program_date?: string;
}

export interface CreateRoutePayload {
  name: string;
  program_id: number;
  meeting_point_address: string;
  meeting_point_lat?: number;
  meeting_point_lng?: number;
  pickup_time_window?: string;
  expected_attendance: number;
  estimated_arrival?: string;
  notes?: string;
}

export interface CreateTransportVehiclePayload {
  plate_number: string;
  vehicle_type: string;
  make: string;
  model: string;
  year?: number;
  color?: string;
  capacity: number;
  driver_name?: string;
  driver_phone?: string;
  driver_id?: number;
  notes?: string;
}

export interface AssignVehiclePayload {
  route_id: number;
  vehicle_id: number;
  is_return_trip: boolean;
  notes?: string;
}

export interface UpdateVehicleStatusPayload {
  status: VehicleStatus;
  notes?: string;
}

export interface AssignReturnVehiclePayload {
  return_transport_id: number;
  vehicle_id: number;
}

export interface TransportOperationsLog {
  id: number;
  entity_type: 'program' | 'route' | 'vehicle' | 'alert' | 'shift_handover';
  entity_id: number;
  entity_name?: string;
  action: string;
  details?: string;
  user_id?: number;
  user?: {
    id: number;
    firstname: string;
    lastname: string;
  };
  created_at: string;
}


export interface Role {
  id: number;
  name: string;
  description?: string;
  head_user_id?: number;
  head?: {
    id: number;
    firstname: string;
    lastname: string;
    photo?: string;
  };
}

export interface NewUserPayload {
  firstname: string;
  lastname: string;
  user_name: string;
  password?: string;
  contact?: string;
  email?: string;
  rank?: string;
  status?: 'active' | 'inactive' | 'suspended';
  roles: number[];
  photo?: string;
}

export interface ChangePasswordPayload {
  old_password: string;
  new_password: string;
}

export interface NewVipUserPayload {
  name: string;
  identity_number: string;
  phone: string;
  tag: 'VIP' | 'Regular';
  photo?: string;
}

export interface Operation {
  id: string;
  // Venue pin (optional): the exact spot and the radius (metres) that counts as at the venue.
  venue_latitude?: number | null;
  venue_longitude?: number | null;
  venue_radius_m?: number | null;
  title: string;
  date: string;
  time: string;
  event_date_raw?: string;
  // C14a: real start/end time ("HH:MM", 24-hour) and an optional end date for
  // a multi-day event — end_date is undefined/null for a single-day event.
  start_time?: string;
  end_time?: string;
  end_date?: string | null;
  location: string;
  venue?: string;
  gideon: string;
  gideon_id?: number | null;
  event_summary?: Record<string, any> | null;
  personnel: number;
  incidents: number;
  checkins: number;
  status: 'Scheduled' | 'Active' | 'Standby' | 'Completed' | 'Archived' | 'Cancelled';
  // 'pending' is not a real value here — the Go model's Status column is a
  // MySQL enum of exactly active/completed/archived/cancelled, so an
  // operation can never actually come back as 'pending' no matter what the
  // 'Standby' display case above implies.
  status_raw?: 'scheduled' | 'active' | 'completed' | 'archived' | 'cancelled';
  operational_zone_id?: number;
  incidentCount?: number;
  // Real field from the backend response — was never mapped by either
  // getOperations or searchOperations' transformResponse until the Admin
  // Reports screen needed a genuine "created date" distinct from the
  // event/deployment date.
  created_at?: string;
}

export interface OperationReport {
  id: number;
  incident_code: string;
  type: string;
  description: string;
  // Kept as the existing (imprecise) union rather than narrowed to the
  // real backend enum ('minor'|'moderate'|'critical') — OperationsScreen's
  // existing reports modal already compares against 'high'/'medium'/'low'
  // literals, and narrowing this would turn those into new TS errors in a
  // file this task isn't meant to touch. AdminReportsScreen handles the
  // real values defensively instead of relying on this literal union.
  severity: 'critical' | 'high' | 'medium' | 'low';
  status: string;
  // Real fields already present in the API response (GetOperationIncidents
  // returns full Incident rows) but never previously typed.
  qrf_status?: 'Pending' | 'Accepted' | 'EnRoute' | 'OnScene' | 'Completed';
  escalated_to_qrf?: boolean;
  created_at: string;
  creator?: { firstname?: string; lastname?: string };
  // Also real fields on every row (same reason as above), added for
  // AdminReportsScreen's report detail (read it, add a note, reassign, close).
  notes?: string;
  media_urls?: string;
  incident_location?: { address?: string };
  // C13b: real fields on every row (same reason as above) - never previously
  // typed because nothing read or wrote them until the blacklist-link action.
  suspect_id?: number;
  other_suspect_id?: number;
  suspect_name?: string;
  // B13b: real field on every row (same reason as above) - needed to look
  // up which operation a bare incident id belongs to, for notification
  // deep-linking (the single-incident lookup has no operation context yet).
  operation_id?: number;
  // G10b: real field on every row (same reason as above) - needed to look
  // up the reporter's team/roster lead in AdminReportsScreen's report detail.
  report_type?: UnitReportType;
}

export interface NewOperationPayload {
  name: string;
  venue: string;
  event_date: string;
  // C14a: real start/end time ("HH:MM", 24-hour) and an optional end date for
  // a multi-day event (undefined/null means it ends the same day it starts).
  start_time?: string;
  end_time?: string;
  end_date?: string | null;
  // Optional: APK 1's UI doesn't expose Zones. The field (and full Zone
  // backend support) still exists for when it's reintroduced.
  operational_zone_id?: number;
  // Optional venue pin (metres for the radius). An update that omits these
  // leaves the pin alone; clear_venue_location removes it.
  venue_latitude?: number;
  venue_longitude?: number;
  venue_radius_m?: number;
  clear_venue_location?: boolean;
}

export interface UpdateOperationPayload extends Partial<NewOperationPayload> {
  // Matches the Go model's real enum (json:"status") — 'pending' was never a
  // valid value on the backend (its Status column is a MySQL enum of just
  // these four), so a save that sent it always failed validation.
  status?: 'scheduled' | 'active' | 'completed' | 'archived' | 'cancelled';
}

export interface Zone {
  id: number;
  name: string;
  zone: string;
  address: string;
  latitude: number;
  longitude: number;
  is_restricted?: boolean;
}

export interface NewZonePayload {
  name: string;
  zone: string;
  address: string;
  latitude: number;
  longitude: number;
}

export interface LoginResponse {
  user: User;
  token: string;
}

// Re-export a few API-specific payloads/types that live in the api module
// export type { Role, NewUserPayload, NewOperationPayload, UpdateOperationPayload, NewVipUserPayload, NewZonePayload, Zone } from '../api';
// export type { Operation } from '../api/data';

// Check-in / check-out with location (server: pkg/attendance). One record per
// person per operation per day; the out_* fields appear once they check out.
export interface AttendanceRecord {
  id: number;
  user_id: number;
  operation_id: number;
  operation_name: string;
  firstname: string;
  lastname: string;
  day: string;
  checked_in_at: string;
  in_latitude: number;
  in_longitude: number;
  in_address: string;
  checked_out_at?: string;
  out_latitude?: number;
  out_longitude?: number;
  out_address?: string;
  hours_worked: number;
  mock_location: boolean;
  online?: boolean;
  // How far from the operation's venue pin (metres) and whether that is outside
  // the venue circle; absent when the operation has no venue pin.
  in_distance_m?: number | null;
  in_outside_venue?: boolean;
  out_distance_m?: number | null;
  out_outside_venue?: boolean;
  venue_radius_m?: number | null;
}

export interface AttendanceStatus {
  day: string;
  operations: { id: number; name: string; venue_latitude?: number | null; venue_longitude?: number | null; venue_radius_m?: number | null }[];
  records: AttendanceRecord[];
  // May open the list of who has checked in (Admin, M&E, Gideon, team lead).
  can_see_list?: boolean;
}

export interface AttendanceCheckPayload {
  operation_id?: number;
  latitude: number;
  longitude: number;
  address: string;
  mock_location?: boolean;
  // How precise the GPS is (the venue rule allows a little for it).
  accuracy_m?: number;
  // Which phone this is (one-device rule; never shown). No fingerprint or PIN is sent.
  device_id?: string;
}

// Routine checks (server: pkg/routine_check): a short status + notes report any
// person on an operation can send at any time. "issue" alerts the operation's Gideon.
export interface RoutineCheck {
  id: number;
  user_id: number;
  operation_id: number;
  operation_name: string;
  firstname: string;
  lastname: string;
  day: string;
  status: 'ok' | 'issue';
  notes: string;
  created_at: string;
  alerted?: boolean;
}

// Requests for routine checks: a team lead asks their team, a Gideon asks anyone
// on their operation (one person or everybody), an Admin asks anyone.
export interface RoutineCheckRequestTarget {
  user_id: number;
  name: string;
  role: string;
  answered_at?: string | null;
  check_id?: number | null;
  status?: 'ok' | 'issue' | '';
  notes?: string;
}

export interface RoutineCheckRequest {
  id: number;
  created_at: string;
  requester_id: number;
  requester_name: string;
  requester_role: 'admin' | 'gideon' | 'team_lead';
  operation_id: number;
  operation_name: string;
  scope: 'person' | 'team' | 'everyone';
  message: string;
  targets: RoutineCheckRequestTarget[];
  answered: number;
  for_me: boolean;
  my_answered_at?: string | null;
}

export interface RoutineCheckAskOption {
  operation_id: number;
  operation_name: string;
  capacity: 'admin' | 'gideon' | 'team_lead';
  scopes: ('person' | 'team' | 'everyone')[];
  people: { user_id: number; name: string; role: string }[];
}

export interface CreateRoutineCheckRequestPayload {
  operation_id: number;
  scope: 'person' | 'team' | 'everyone';
  user_id?: number;
  message?: string;
}

export interface CreateRoutineCheckPayload {
  operation_id?: number;
  status: 'ok' | 'issue';
  notes: string;
}

// Operation map (server: pkg/operation_map): one operation's venue circle, the
// people the viewer may see, and its incidents, in a single answer.
export interface OperationMapPerson {
  user_id: number;
  name: string;
  role: string;
  is_lead: boolean;
  latitude?: number | null;
  longitude?: number | null;
  address?: string;
  last_seen_at?: string | null;
  online: boolean;
  checked_in: boolean;
  checked_in_at?: string | null;
  checked_out: boolean;
  in_distance_m?: number | null;
  in_outside_venue: boolean;
  distance_now_m?: number | null;
}

export interface OperationMapIncident {
  id: number;
  type: string;
  severity: string;
  status: string;
  latitude: number;
  longitude: number;
  address?: string;
  created_at: string;
}

export interface NearestResponder {
  user_id: number;
  name: string;
  role: string;
  is_lead: boolean;
  distance_m: number;
  online: boolean;
  last_seen_at: string;
  minutes_ago: number;
}

export interface NearestResponders {
  incident_id: number;
  latitude: number;
  longitude: number;
  address?: string;
  responders: NearestResponder[];
  no_recent_position: number;
}

// One match of the "Where is...?" search: last known position of a person the
// asker may see (Admin, M&E, the operation's Gideon, a team lead for their team).
export interface FoundPerson {
  user_id: number;
  name: string;
  role: string;
  operation_id: number;
  operation_name: string;
  has_position: boolean;
  latitude: number | null;
  longitude: number | null;
  address: string;
  last_seen_at: string | null;
  minutes_ago: number | null;
  stale: boolean;
  online: boolean;
}

export interface OperationTrailPoint {
  latitude: number;
  longitude: number;
  at: string;
}

export interface OperationTrail {
  user_id: number;
  name: string;
  role: string;
  from: string;
  to: string;
  checked_out: boolean;
  points: OperationTrailPoint[];
  length_m: number;
}

export interface OperationMapData {
  operation: {
    id: number;
    name: string;
    venue: string;
    status: string;
    venue_latitude?: number | null;
    venue_longitude?: number | null;
    venue_radius_m?: number | null;
  };
  people: OperationMapPerson[];
  incidents: OperationMapIncident[];
}

// M&E "My Team" overview: the M&E team itself and every team on every running operation.
export interface OversightMember { user_id: number; name: string; is_lead: boolean }
export interface OversightGroup { operation_id: number; operation_name: string; role: string; members: OversightMember[] }
export interface OversightTeams { monitoring_team: OversightMember[]; operation_groups: OversightGroup[] }


// ---- KSF Guide (rule-based how-to helper, not AI) ----
export interface GuideTopicSummary {
  id: string;
  title: string;
  category: string;
}

export interface GuideTopic extends GuideTopicSummary {
  intro?: string;
  steps: string[];
  tip?: string;
  route?: string;
  route_label?: string;
}

export interface GuideOperationFact {
  operation_id: number;
  name: string;
  role: string;
  role_label: string;
  is_lead: boolean;
  is_gideon: boolean;
  checked_in: boolean;
  checked_in_at?: string;
  checked_out_at?: string;
  team_leads: string[];
  team_size?: number;
  team_checked_in?: number;
}

export interface GuideMe {
  first_name: string;
  greeting: string;
  lines: string[];
  operations: GuideOperationFact[];
  topics: GuideTopicSummary[];
}

export interface GuideAskResult {
  answer?: string;
  answer_route?: string;
  topics: GuideTopicSummary[];
  not_found: boolean;
}

// ---- Permanent delete of an operation and everything under it (Admin only) ----
export interface PurgeSummary {
  operation_id: number;
  operation_name: string;
  status: string;
  counts: { label: string; count: number }[];
  total: number;
  detached_transport_programs: number;
}

// ---- KSF Assistant (Admin only; rule-based, does things step by step) ----
export interface AssistantOption {
  value: string;
  label: string;
  flow?: string;
  fields?: Record<string, string>;
}

export interface AssistantAsk {
  field: string;
  kind: 'text' | 'date' | 'time' | 'choice' | 'person' | 'yesno';
  prompt: string;
  options?: AssistantOption[];
  optional?: boolean;
}

export interface AssistantRequest {
  flow: string;
  fields: Record<string, string>;
  answer?: string;
  choice?: string;
  confirm?: boolean;
}

// Command Analytics (Admin) - same report the website shows (pkg/analytics/model/analytics.go).
export interface AnalyticsPerson { id: number; name: string; operation: string; role: string }
export interface AnalyticsKPI {
  id: string; title: string; value: number; prev: number; has_prev: boolean; has_value: boolean;
  format: 'percent' | 'count' | 'minutes'; better: 'up' | 'down'; detail: string; series: number[] | null;
}
export interface AnalyticsTeam { role: string; label: string; rostered: number; present: number; rate: number; late: number; missing: AnalyticsPerson[] }
export interface AnalyticsOperation {
  id: number; name: string; status: string; gideon: string; rostered: number; present: number; rate: number; late: number;
  incidents: number; open_incidents: number; routine_rate: number; has_routine_rate: boolean; missing: AnalyticsPerson[];
}
export interface AnalyticsCount { label: string; count: number }
export interface AnalyticsIncidentRow { id: number; title: string; type: string; severity: string; status: string; operation: string; created_at: string; minutes_open: number }
export interface AnalyticsOverview {
  range: { from: string; to: string; days: number; label: string; prev_from: string; prev_to: string; includes_today: boolean };
  filters: { operation_id: number; role: string };
  generated_at: string;
  on_duty_now: number;
  has_data: boolean;
  kpis: AnalyticsKPI[];
  hourly: number[];
  teams: AnalyticsTeam[];
  operations: AnalyticsOperation[];
  incidents: {
    total: number; open: number; serious: number; by_severity: AnalyticsCount[]; by_type: AnalyticsCount[];
    response_buckets: AnalyticsCount[]; avg_response_min: number; has_response: boolean; open_list: AnalyticsIncidentRow[];
  };
  refused: { total: number; people: number; by_reason: AnalyticsCount[]; list: { user_id: number; name: string; operation: string; kind: string; reason: string; distance_m: number; when: string; can_reset?: boolean }[] };
  insights: { level: 'good' | 'info' | 'warn' | 'bad'; text: string }[];
  operation_options: { id: number; name: string }[];
  role_options: { role: string; label: string }[];
}
// Admin view of one person's check-in phone: whether it is registered and since when (never the phone's id).
export interface CheckInPhoneStatus { user_id: number; name: string; registered: boolean; registered_at?: string }
export interface AnalyticsParams { period: 'today' | 'yesterday' | '7d' | '30d'; operation_id?: number; role?: string }

// Inventory (the Guardian): what the force owns and who holds it. No prices or money anywhere.
export interface InventoryItem {
  id: number; code: string; name: string; category: string; kind: 'counted' | 'tracked'; condition: string;
  location_name?: string; on_hand: number; out: number; low: boolean; due_service: boolean; min_level: number; renamed?: boolean;
}
// One purchase noted on Add stock (reference only: not in Finance). Money is whole kobo.
export interface InventoryPurchase { id: number; move_id: number; bought_on: string; quantity: number; unit_price_kobo?: number; total_kobo?: number; supplier?: string; invoice?: string; added_by: string }
export interface InventoryResult { moves: { id: number; item_code: string; quantity: number; can_undo: boolean }[]; warnings: string[]; message: string }
export interface InventoryHolder { item_code: string; item_name?: string; item_renamed?: boolean; holder_name: string; quantity: number; since: string; due_at?: string; overdue: boolean; confirmed: boolean }
export interface InventoryLow { item_id: number; name: string; on_hand: number; min: number; reason: string }
export interface InventoryAttention { low: InventoryLow[]; overdue: InventoryHolder[]; service: InventoryLow[]; damaged: InventoryLow[]; requests_waiting: number }
export interface InventoryRequest { id: number; operation_name: string; requester_name: string; status: string; note?: string; decision_note?: string; handed_to_requester?: boolean; received?: boolean; received_at?: string; lines: { name: string; quantity: number; available: number }[] }
export interface EquipmentRequestOptions { operations: { id: number; name: string; status: string }[]; items: string[] }
// The Hand-out desk (work from a person). No contact details are ever sent.
export interface InventoryPerson { id: number; name: string; roles: string[]; holding: number; overdue: number; waiting_confirm: number; inactive?: boolean }
export interface InventoryPersonHolding {
  item_id: number; item_code: string; item_name: string; item_renamed?: boolean; kind: 'counted' | 'tracked'; quantity: number; operation_id?: number; operation_name?: string
  since: string; due_at?: string; overdue: boolean; confirmed: boolean; confirmed_at?: string; confirm_method?: string; recorded_by?: string
}
export interface InventoryPersonEarlier { move_id: number; at: string; outcome: 'returned' | 'lost'; item_code: string; item_name: string; item_renamed?: boolean; quantity: number; condition?: string; note?: string; operation_name?: string }
export interface InventoryPersonView {
  id: number; name: string; roles: string[]; inactive?: boolean; holding: InventoryPersonHolding[]; earlier: InventoryPersonEarlier[]
  holding_count: number; overdue_count: number; waiting_confirm: number
}
export interface HandOutOptions {
  items: { name: string; kind: 'counted' | 'tracked'; item_id?: number; in_store: number; codes?: { item_id: number; code: string }[] }[]
  operations: { id: number; name: string; status: string }[]
}
export interface InventoryReadiness { operation_name: string; people: number; ready: boolean; summary: string; service_due: string[]; lines: { name: string; need: number; out: number; have: number; short: number; note: string }[] }

export interface AssistantResponse {
  charts?: Chart[];
  messages: string[];
  flow: string;
  fields: Record<string, string>;
  ask?: AssistantAsk;
  summary?: string[];
  needs_confirm: boolean;
  done: boolean;
  menu?: AssistantOption[];
  secret?: string;
  // What the Assistant understood so far, as tappable chips (value "edit:<field>").
  understood?: AssistantOption[];
  // Helper buttons ("Why?", "Go back", "Start again"): tapping sends the value as typed text.
  extras?: AssistantOption[];
}
// Secretariat (the Secretary): meetings, minutes, actions, letters, notices, register, library. No money anywhere.
// Nothing is deleted: a record is "withdrawn" with a reason and stays in the history.
export interface SecPerson { id: number; name: string; user_name: string }
export interface SecMeetingPerson { id: number; meeting_id: number; user_id: number; guest_name?: string; reply: 'pending' | 'coming' | 'cannot'; reason?: string; present: boolean; apology: boolean; name: string }
export interface SecMeeting {
  id: number; title: string; venue?: string; agenda?: string; starts_at: string; ends_at?: string; status: 'planned' | 'held' | 'cancelled';
  recurrence?: string; cancel_reason?: string; created_by: number; confidentiality: string;
  people: SecMeetingPerson[]; coming: number; cannot: number; pending: number; my_reply?: string; has_minutes: boolean; matter_id?: number;
}
export interface SecMeetingEdit {
  title?: string; venue?: string; agenda?: string; starts_at?: string; duration_minutes?: number; recurrence?: string;
  add_people_ids?: number[]; add_guests?: string[]; remove_people_ids?: number[]; remove_guests?: string[]; force?: boolean;
}
export interface SecMeetingEditResult { meeting: SecMeeting; changes: string[] | null; notified: number; moved: boolean; reminder: boolean; reschedules: number; clash?: SecClashResult }
export interface SecClash { person: string; why: string }
export interface SecClashResult { clashes: SecClash[]; suggestion?: string }
export interface SecMeetingIn {
  title: string; venue?: string; agenda?: string; starts_at: string; duration_minutes?: number; people_ids: number[]; guests: string[];
  recurrence?: string; force?: boolean;
}
export interface SecAction {
  id: number; meeting_id?: number; minute_id?: number; text: string; owner_id: number; owner_text?: string; due_date?: string;
  status: 'open' | 'done' | 'withdrawn'; done_at?: string; done_note?: string; withdrawn_reason?: string;
  owner_name: string; meeting_title?: string; overdue: boolean; days_overdue?: number; minute_ref?: string; operation_id?: number;
  matter_id?: number; blocked_by_id?: number; blocked?: boolean; blocker_text?: string; next_step?: string;
}
export interface SecMatter { id: number; created_at: string; updated_at: string; title: string; keywords?: string; status: 'open' | 'closed'; operation_id?: number; closed_note?: string }
export interface SecTimelineItem { when: string; kind: 'meeting' | 'decision' | 'action' | 'letter' | 'register' | 'notice'; title: string; detail?: string; ref?: string; id?: number }
export interface SecMatterView extends SecMatter { items: SecTimelineItem[] | null; open_actions: number; lines: string[] | null }
export interface SecParsedAction { owner_id: number; owner_name: string; matched: boolean; text: string; due?: string }
export interface SecParsed {
  title?: string; chair?: string; present: string[]; guests: string[]; apologies: string[]; discussed: string[]; decisions: string[];
  actions: SecParsedAction[]; warnings: string[];
}
export interface SecMinute { id: number; created_at: string; meeting_id: number; ref_code: string; title: string; body: string; status: string; withdrawn_reason?: string; confidentiality: string }
export interface SecMinutesResult { parsed: SecParsed; body: string; minute?: SecMinute; actions?: SecAction[]; message: string }
export interface SecMinuteView extends SecMinute { meeting_title?: string; decisions?: { id: number; text: string }[]; actions?: SecAction[] }
export interface SecTemplate { key: string; name: string; kind: 'letter' | 'memo' | 'circular'; subject: string; body: string; needs_operation: boolean; audience?: string }
export interface SecDocument {
  id: number; created_at: string; updated_at: string; kind: 'letter' | 'memo' | 'circular'; template?: string; ref_code?: string; subject: string; to?: string;
  body: string; audience?: string; status: 'draft' | 'awaiting' | 'sealed' | 'withdrawn'; return_note?: string; withdrawn_reason?: string;
  operation_id?: number; sealed_at?: string; creator_name: string; missing?: string[]; footer?: string; matter_id?: number; recipient_count?: number;
}
export interface SecDocIn { template?: string; kind?: string; subject?: string; to?: string; body?: string; audience?: string; operation_id?: number; vars?: Record<string, string> }
export interface SecNotice { id: number; created_at: string; title: string; body: string; audience: string; ref_code?: string; creator_name: string; read: boolean; total?: number; read_count?: number }
export interface SecReaders { notice: SecNotice; total: number; read: string[]; unread: string[]; unread_ids: number[] }
export interface SecRegisterEntry {
  id: number; created_at: string; direction: 'in' | 'out'; ref_code: string; party: string; subject: string; date_on: string;
  status: 'received' | 'with' | 'answered' | 'closed'; with_user_id?: number; reply_due?: string; notes?: string; with_name?: string; waiting_days?: number; reply_late: boolean; matter_id?: number; photo_url?: string;
}
export interface SecRegisterIn { photo?: string; party: string; subject: string; date_on?: string; direction?: string; notes?: string; with_user_id?: number; reply_due?: string }
export interface SecLibraryItem { id: number; title: string; category: string; body: string; version: number; updated_at: string }
export interface SecHit { kind: string; id: number; title: string; snippet: string; when?: string; ref?: string }
export interface SecBrief {
  greeting: string; meetings_today: SecMeeting[]; meetings_soon: SecMeeting[]; actions_due: SecAction[]; actions_overdue: SecAction[];
  actions_without_owner: SecAction[]; letters_awaiting_approval: SecDocument[]; drafts: SecDocument[]; replies_awaited: SecRegisterEntry[];
  notices_with_unread: SecNotice[]; operations_starting: string[]; things_noticed: string[];
  priorities?: { score: number; kind: string; title: string; why: string; flow?: string }[];
  patterns?: { kind: string; text: string; who?: string; count: number }[];
}
export interface SecSummary { open_actions: number; overdue_actions: number; invitations: number; invitations_unanswered: number; unread_notices: number; letters_unread?: number }
// "Letters for me": letters, memos and circulars the Secretary sent to this person (any role).
export interface SecMyLetter { id: number; kind: 'letter' | 'memo' | 'circular'; ref_code: string; subject: string; from: string; sealed_at: string; read: boolean; preview: string }
export interface SecMyLetterFull extends SecMyLetter { to?: string; body: string; attachments: unknown[] | null }
export interface SecMyLetters { items: SecMyLetter[]; total: number; unread: number }
export interface SecAudienceSummary { count: number; label: string; names: string[] }
export interface SecOperationFile {
  name: string; venue: string; dates: string; times?: string; status: string; gideon?: string;
  roster: { name: string; role: string }[]; attendance: { name: string; days: number; hours: number; first_check_in?: string }[];
  incidents: { title: string; severity: string; status: string; when: string; outcome?: string }[];
  checks_ok: number; checks_issue: number; issue_notes: string[]; equipment_still_out: { item: string; n: number }[];
  paperwork: string[]; open_actions: string[]; body: string; built_at: string;
}

// Secretariat attendance (people, operations, roll calls)
export interface SecUser { id: number; name: string; user_name: string; rank?: string; status: string; roles: string[]; teams: string[] }
export interface SecRollCounts { present: number; late: number; absent: number; excused: number; unmarked: number; total: number }
export interface SecPersonEvent { day: string; kind: string; title: string; status: string }
export interface SecPersonAttendance { name: string; roll_calls: SecRollCounts; meetings: SecRollCounts; operation_check_ins: number; recent: SecPersonEvent[] }
// One operation in a picker (the light list: no roster or check-in counts).
export interface SecOpChoice { id: number; name: string; status: string; dates: string }
export interface SecOpAttSummary { id: number; name: string; status: string; dates: string; roster: number; checked_in: number; still_in: number }
export interface SecOpAttRow { user_id: number; name: string; role: string; is_lead?: boolean; on_roster: boolean; checked_in_at?: string; checked_out_at?: string; hours?: number; outside_venue?: boolean }
export interface SecOpAttendance extends SecOpAttSummary { rows: SecOpAttRow[]; not_checked_in: string[]; lines: string[] }
export type SecAttStatus = 'present' | 'late' | 'absent' | 'excused' | 'unmarked'
export interface SecRollEntry { id: number; roll_call_id: number; user_id: number; guest_name?: string; status: SecAttStatus; source: string; arrived_at?: string; note?: string; name: string; label?: string }
export interface SecRollCall { id: number; created_at: string; kind: 'operation' | 'meeting' | 'other'; title: string; operation_id?: number; meeting_id?: number; day: string; status: 'open' | 'closed'; note?: string; taken_by: number; closed_at?: string }
export interface SecRollSummary extends SecRollCall { counts: SecRollCounts }
export interface SecRollRemoved { entry_id: number; user_id: number; name: string; withdrawn_by: string; withdrawn_by_id: number; reason: string; removed_at: string; was_marked?: string }
export interface SecRollCallView extends SecRollCall { taken_by_name: string; entries: SecRollEntry[]; counts: SecRollCounts; removed?: SecRollRemoved[] | null }
export interface SecRollIn { kind: 'operation' | 'meeting' | 'other'; title?: string; operation_id?: number; meeting_id?: number; day?: string; note?: string; people_ids?: number[]; guests?: string[] }

// ---- Admin Problems / findings (see FINDINGS_CONTRACT.md) ----
export type FindingSeverity = 'info' | 'warning' | 'critical';
export type FindingStatus = 'open' | 'acknowledged' | 'resolved';
export interface Finding {
  id: number; created_at: string; updated_at: string; dedupe_key: string; kind: string;
  subject_type: string; subject_id: number; subject_label: string; severity: FindingSeverity;
  title: string; why: string; suggestion: string; status: FindingStatus;
  first_seen: string; last_seen: string; opened_at: string; resolved_at?: string | null; occurrences: number;
  acknowledged_by_id?: number | null; acknowledged_at?: string | null; note?: string | null;
  notified_at?: string | null; escalated_at?: string | null; operation_id?: number | null;
  score: number; score_reason: string; open_hours: number;
}
export interface FindingsList { findings: Finding[]; count: number }
export interface FindingJob {
  name: string; expected_every_seconds: number; last_finished_at?: string | null; last_ok: boolean;
  last_error?: string | null; fail_streak: number; runs: number; status: 'ok' | 'stale' | 'failing' | 'waiting'; detail?: string | null;
}
export interface FindingsSummary {
  open: number; acknowledged: number; resolved: number; critical: number; warning: number; info: number;
  jobs: FindingJob[]; jobs_ok: boolean;
}
export interface FindingsRunResult {
  started_at: string; detectors: number; seen: number; opened: number; reopened: number; updated: number;
  resolved: number; notified: number; escalated: number; failed_detectors: string[];
}

// ---- Problem check settings + morning summary (see FINDINGS_SETTINGS_CONTRACT.md) ----
export interface CheckParam { key: string; label: string; unit: string; default: number; min: number; max: number }
export interface CheckState {
  kind: string; title: string; description: string; params: CheckParam[]; enabled: boolean;
  values: Record<string, number>; customised: boolean; open_count: number;
}
export interface CheckSetBody { enabled?: boolean; params?: Record<string, number> }
export interface MorningOperation {
  id: number; name: string; venue: string; start_time: string; status: string;
  gideon: string; roster_count: number; needs: string;
}
export interface MorningSummary {
  date: string; greeting_time_of_day: string;
  problems: { total: number; critical: number; warning: number; info: number; top: Finding[] };
  starting_today: MorningOperation[];
  overdue: { equipment_holders: number; routine_unanswered: number; lines: string[] };
  yesterday: { incidents: number; critical_incidents: number; check_ins: number; refused_check_ins: number };
  lines: string[];
}
export interface DigestState { enabled: boolean; hour: number; sent_today: boolean }

// ---- Admin Insights (see INSIGHTS_CONTRACT.md) ----
export type InsightsPeriod = '7d' | '30d' | '90d' | 'this_month' | 'last_month' | 'custom';
export type InsightsChartType = 'line' | 'area' | 'bar' | 'hbar' | 'pie' | 'donut' | 'stat' | 'table';
export interface InsightsMetric { id: string; title: string; description: string; groups: string[]; chart_types: string[]; supports_forecast: boolean; default_type: string }
export interface InsightsQuery {
  metric: string; period: InsightsPeriod; from?: string; to?: string;
  bucket?: 'auto' | 'day' | 'week' | 'month';
  group_by?: '' | 'operation' | 'severity' | 'status' | 'type' | 'team' | 'reason' | 'kind' | 'owner';
  type?: 'auto' | 'line' | 'area' | 'bar' | 'hbar' | 'pie' | 'donut' | 'table';
  operation_id?: number; top_n?: number; forecast?: boolean; compare?: boolean;
}
export interface ChartPoint { label: string; value: number; note?: string }
export interface ChartSeries { name: string; points: ChartPoint[] }
export interface ChartStat { label: string; value: string; hint?: string; tone?: 'good' | 'bad' | 'neutral' }
export interface ChartForecast {
  method: string; horizon: number; confidence: 'low' | 'medium' | 'high'; note: string;
  points: { label: string; value: number; low: number; high: number }[];
}
export interface ChartAnomaly { label: string; value: number; reason: string }
export interface Chart {
  id: string; title: string; subtitle?: string; type: InsightsChartType; unit?: string; stacked?: boolean;
  series: ChartSeries[]; columns?: string[]; rows?: string[][]; stats?: ChartStat[]; insights: string[];
  forecast?: ChartForecast; anomalies?: ChartAnomaly[]; generated_at: string; cached: boolean;
}

// ---- Interactive tutor (lessons that teach the real screens) ----
export type TutorStepKind = 'tap' | 'screen' | 'look' | 'understand'
export type TutorLessonStatus = 'new' | 'in_progress' | 'done'

export interface TutorLessonSummary {
  id: string
  title: string
  category: string
  summary: string
  minutes: number
  status: TutorLessonStatus
  steps_done: number
  steps_total: number
  recommended: boolean
}

// One lesson the person has started (GET /tutor/history), newest activity first.
export interface TutorHistoryItem {
  lesson_id: string
  title: string
  category: string
  status: 'in_progress' | 'done'
  started_at: string
  finished_at?: string | null
  steps_done: number
  steps_total: number
  quiz_correct: number
  quiz_answered: number
  minutes: number
}

export interface TutorStepView {
  id: string
  text: string
  has_hint: boolean
  target: string
  target_label: string
  target_risky: boolean
  screen: string
  kind: TutorStepKind
}

export interface TutorQuestionView {
  index: number
  total: number
  text: string
  choices: string[]
}

export interface TutorScore {
  answered: number
  correct: number
}

export interface TutorActiveView {
  lesson_id: string
  title: string
  step_index: number
  steps_total: number
  step?: TutorStepView
  phase: 'step' | 'quiz' | 'finished'
  question?: TutorQuestionView
  score?: TutorScore
  hint?: string
}

export interface TutorLessonView extends TutorLessonSummary {
  steps: TutorStepView[]
  questions: TutorQuestionView[]
}

export interface TutorAnswerResult {
  correct: boolean
  explanation: string
  correct_choice: number
  correct_text: string
  already_answered: boolean
  finished: boolean
  score: TutorScore
}

export interface TutorNext {
  suggested?: TutorLessonSummary | string | null
  offer_first_day: boolean
  progress_line?: string
}

export type TutorAdvanceAction = 'next' | 'back' | 'skip' | 'repeat' | 'hint' | 'tapped' | 'arrived'
