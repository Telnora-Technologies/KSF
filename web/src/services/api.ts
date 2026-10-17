// R8: the backend address used to be written directly into this file, so
// pointing this dashboard at a different host (e.g. moving just this
// front-end to a different hosting provider) meant editing code, not a
// setting. VITE_API_BASE_URL is now the real, changeable setting; the
// existing address stays as the fallback so nothing changes for the
// current AWS deployment if it's left unset.
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL
  || (import.meta.env.PROD
    ? 'https://api.koinoniaspecialforces.com/api/v1'
    : '/api/v1');

import { actingRoleHeaders, noticeRoleChanged } from '../utils/actingRole';
import { financeDeviceHeaders } from '../utils/financeDevice';
import { 
  TransportProgram, 
  TransportRoute, 
  TransportFleetVehicle, 
  TransportAlert,
  TransportVehicleAssignment,
  TransportOperationsLog,
  TransportDashboardOverview,
  CoordinatorMyRouteResponse,
  TransportDashboardProgramOverview,
  ConductorRoute,
  ConductorVehicleAssignment,
  TransportStaffMember,
  TransportMessage,
  RouteConductor,
  VehicleRequest,
  TransportTeamGroup,
  VehicleHistoryView,
  RouteDetailView
} from '../types';

export interface ApiRole {
  id: number;
  created_at: string;
  updated_at: string;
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

export interface ApiUserRole {
  id: number;
  created_at: string;
  updated_at: string;
  role: ApiRole;
  user_id: number;
}

export interface ApiUser {
  id: number;
  created_at: string;
  updated_at: string;
  firstname: string;
  lastname: string;
  othername?: string;
  user_name: string;
  current_location?: {
    id?: number;
    longitude: number;
    latitude: number;
    address: string;
    created_at?: string;
    updated_at?: string;
  } | null;
  photo: string;
  contact: string;
  email?: string;
  rank?: string;
  status?: 'active' | 'inactive' | 'suspended' | string;
  roles: ApiUserRole[] | ApiUserRole;
  last_login?: string;
  units?: ApiUserUnit[];
  sub_units?: ApiUserSubUnit[];
}

export interface ApiLocationHistoryEntry {
  id: number;
  created_at: string;
  user_id: number;
  longitude: number;
  latitude: number;
  address: string;
}

export interface ApiOtherUser {
  id: number;
  created_at: string;
  updated_at: string;
  name: string;
  identity: string;
  contact: string;
  photo: string;
  plate_number: string;
  tag: 'VIP' | 'regular';
  creator_id: number;
  creator?: Partial<ApiUser>;
}

export interface ApiUnit {
  id: number;
  created_at: string;
  updated_at: string;
  name: string;
  description: string;
  created_by: number;
  unit_type?: string;
}

export interface ApiUserUnit {
  id: number;
  created_at: string;
  updated_at: string;
  UserId: number;
  unit_id: number;
  unit: ApiUnit;
}

export interface ApiSubUnit {
  id: number;
  created_at: string;
  updated_at: string;
  name: string;
  description: string;
  unit_id: number;
  unit: ApiUnit;
  created_by: number;
}

export interface ApiUserSubUnit {
  id: number;
  created_at: string;
  updated_at: string;
  UserId: number;
  sub_unit_id: number;
  sub_unit: ApiSubUnit;
}

export interface ApiOperation {
  id: number;
  created_at: string;
  updated_at: string;
  name: string;
  venue: string;
  event_date: string;
  operational_zone_id: number;
  operational_zone?: ApiZone;
  gideon?: { id: number; firstname: string; lastname: string } | null;
  gideon_id?: number;
  // Venue pin (optional): the exact spot and the radius (metres) that counts as at the venue.
  venue_latitude?: number | null;
  venue_longitude?: number | null;
  venue_radius_m?: number | null;
  status?: 'active' | 'completed' | 'archived' | 'cancelled' | string;
  event_summary?: Record<string, unknown>;
}

export interface ApiSpecialRoleAssignment {
  id: number;
  created_at: string;
  updated_at: string;
  role: string;
  user_id: number;
  user?: { id: number; firstname?: string; lastname?: string; user_name?: string };
  operation_id: number;
  assigned_by_id: number;
  assigned_by?: { id: number; firstname?: string; lastname?: string };
  is_lead: boolean;
}

export interface ApiZone {
  id: number;
  created_at: string;
  updated_at: string;
  name: string;
  zone: string;
  creator_id: number;
  is_restricted: boolean;
  address?: string;
  location?: {
    longitude: number;
    latitude: number;
  };
}

// Matches the real backend struct (pkg/Broadcast/model/Broadcast.go) - units
// were fully retired there ("no units, roles only"); unit_id/unit_heads_only
// are gone from the Go model entirely, so sending them here was a silent
// dead end (Go dropped the unrecognized fields, the broadcast saved with an
// empty target, and resolveAllRecipientUserIds matched nobody) even though
// the request reported success (C-targets).
export interface ApiBroadcastTarget {
  id?: number;
  user_id?: number;
  team_leads_only?: boolean;
  role_name?: string;
  operation_id?: number;
}

export interface ApiBroadcastReceipt {
  user_id: number;
  name: string;
  is_read: boolean;
  created_at: string;
}

export interface ApiBroadcast {
  id: number;
  created_at: string;
  updated_at: string;
  title: string;
  type: string;
  message: string;
  recipients: any[];
  creator?: Partial<ApiUser>;
  creator_id?: number;
  unit_id?: number;
  targets?: ApiBroadcastTarget[];
}

export interface ApiTrainingMaterial {
  id: number;
  created_at: string;
  updated_at: string;
  title: string;
  type: 'document' | 'audio' | 'image' | 'video' | 'text';
  message: string;
  creator: Partial<ApiUser>;
  creator_id: number;
  unit_id: number;
}

export interface ApiWorkforce {
  id: number;
  created_at: string;
  updated_at: string;
  creator: Partial<ApiUser>;
  creator_id: number;
  label: string;
  name: string;
  age: string;
  phone_number: string;
  is_active?: boolean;
  organization_id: number;
  organization?: Partial<ApiOrganization>;
  location_id: number;
  location?: ApiRegion;
}

// A Location is just a named place ("Abuja") plus its Identifier Code
// (expression) and which Organization it belongs to - the old
// COUNTRY->STATE->CITY->OPERATIONAL_REGION Type/ParentId hierarchy is gone
// (see pkg/workforce/model.Location).
export interface ApiRegion {
  id: number;
  created_at: string;
  updated_at: string;
  creator: Partial<ApiUser>;
  creator_id: number;
  name: string;
  expression: string;
  organization_id: number;
  organization?: Partial<ApiOrganization>;
  issued_count?: number;
}

export interface ApiAuditPerson {
  firstname?: string;
  lastname?: string;
  user_name?: string;
}

export interface ApiAuditLog {
  id: number;
  created_at: string;
  updated_at: string;
  action: string;
  user_id: number;
  details: string;
  user?: ApiAuditPerson | null;
  target_user_id?: number | null;
  target_user?: ApiAuditPerson | null;
}

export interface ApiIncidentLocation {
   id: number;
   longitude: number;
   latitude: number;
   address: string;
   region: string;
   created_at: string;
   updated_at: string;
}

export interface ApiIncident {
  id: number;
  incident_code: string;
  title?: string;
  report_type?: 'access_control' | 'surveillance' | 'crowd_control' | 'qrf' | 'traffic' | 'me' | 'gideon' | 'unit_head' | string;
  unit?: string;
  type: string;
  description: string;
  incident_location: ApiIncidentLocation | null;
  severity: 'critical' | 'moderate' | 'minor';
  media_urls: string;
  assigned_to: number;
  created_at: string;
  updated_at: string;
  creator: Partial<ApiUser>;
  creator_id: number;
  operation_id?: number | null;
  reviewed_by?: Partial<ApiUser>;
  reviewed_by_id?: number;
  remarks?: string;
  status: 'Open' | 'Closed' | 'In Progress' | 'Investigating';
  action_taken: string;
  name_of_responder: string;
  outcome: string;
  // Field-response lifecycle (pkg/incident/model Incident) - populated once a
  // field-response role (QRF, access_control, surveillance, crowd_control,
  // traffic) accepts an incident out of its shared queue.
  qrf_status?: 'Pending' | 'Accepted' | 'EnRoute' | 'OnScene' | 'Completed';
  time_accepted?: string;
  time_en_route?: string;
  time_on_scene?: string;
  time_resolved?: string;
  resolution_type?: 'Resolved' | 'Transferred' | 'False Alarm' | '';
  notes?: string;
}

// Mirrors the phone app's ClosedTodayIncident (frontend/src/types - the
// GetClosedTodayIncidents usecase wraps each incident with its computed
// response_duration, it isn't a field on Incident itself).
export interface ApiClosedTodayIncident {
  incident: ApiIncident;
  response_duration: string;
}

export interface ApiBlacklistEntry {
  id: number;
  created_at: string;
  updated_at: string;
  name: string;
  identification: string;
  contact: string;
  user?: Partial<ApiUser>;
  user_id?: number;
  other_user: ApiOtherUser;
  other_user_id: number;
  blacklist_type: 'person' | 'vehicle' | 'company';
  reason: string;
  threat_level: 'Low' | 'Medium' | 'High' | 'Critical';
  notes: string;
  evidence: string;
  incident_images: string;
  incident_video: string;
  incident_date: string;
  incident_location: string;
  is_active: boolean;
  creator: Partial<ApiUser>;
  creator_id: number;
}

export interface ApiBulkBlacklistImportJob {
  id: number;
  job_type: string;
  status: 'processing' | 'completed' | 'failed';
  total: number;
  processed: number;
  success_count: number;
  failed_count: number;
  error?: string;
  results?: { row: number; name: string; success: boolean; error?: string; entry_id?: number }[];
}

export interface ApiShift {
  id: number;
  created_at: string;
  updated_at: string;
  creator: Partial<ApiUser>;
  creator_id: number;
  name?: string;
  unit?: string;
  duty_location?: string;
  supervisor?: Partial<ApiUser>;
  supervisor_id?: number;
  start_time: string;
  end_time: string;
  assigned_personnel: Partial<ApiUser>;
  assigned_personnel_id: number;
  special_duty_tag: string;
  status?: 'Upcoming' | 'Active' | 'Completed' | 'Cancelled' | 'MissedCheckIn' | string;
  check_in_time?: string | null;
  check_out_time?: string | null;
  hours_worked?: number;
  is_late_check_in?: boolean;
  is_early_check_out?: boolean;
}

export interface ApiNotification {
  id: number;
  created_at: string;
  updated_at: string;
  user_id: number;
  type: 'new_report' | 'new_assignment' | 'shift_reminder' | 'broadcast' | 'operational_update' | 'message' | string;
  title: string;
  body: string;
  reference_type?: string;
  reference_id?: number;
  is_read: boolean;
  // Set when the person cleared it from their own list (hidden, never deleted).
  dismissed_at?: string | null;
}

// --- Team Chat (matches pkg/chat - see frontend's ChatScreen for the phone
// app's equivalent usage of these same REST endpoints) ---
export interface ApiChatParticipant {
  id: number;
  name: string;
  user_name: string;
  avatar: string;
}

export interface ApiChatMessage {
  id: number;
  created_at: string;
  updated_at: string;
  conversation_id: number;
  sender_id: number;
  sender?: ApiChatParticipant;
  message: string;
  // "Seen" details - the server fills these in ONLY for the asker's own messages
  // (see CHAT_SEEN_CONTRACT.md). Absent on other people's messages.
  seen_count?: number;
  seen_total?: number;
  seen_by?: { user_id: number; name: string; seen_at: string }[];
  not_seen_by?: { user_id: number; name: string }[];
}

export interface ApiChatConversation {
  id: number;
  type: 'direct' | 'group';
  name?: string;
  created_at: string;
  updated_at: string;
  last_message_at?: string;
  unread_count: number;
  last_read_at?: string;
  members: ApiChatParticipant[];
  last_message?: ApiChatMessage;
}

export interface ApiParkingZone {
  id: number;
  created_at: string;
  updated_at: string;
  name: string;
  address: string;
  location: {
    longitude: number;
    latitude: number;
  };
  creator_id: number;
  creator?: Partial<ApiUser>;
  capacity?: number;
  occupied?: number;
  is_open?: boolean;
  // Set by the officers on the zone: it is full, with their note and the zones cars can go to.
  is_full?: boolean;
  full_note?: string;
  full_at?: string | null;
  route_to_zones?: ApiZoneRoute[];
  over_by?: number;
}

export interface ApiZoneRoute { id: number; name: string; spaces_left: number }

// One saved update in a zone's history: a count, a full, or a reopen.
export interface ApiZoneLog {
  id: number;
  created_at: string;
  zone_id: number;
  event: 'count' | 'full' | 'reopen' | string;
  count: number;
  capacity: number;
  note?: string;
  by_user?: { firstname?: string; lastname?: string };
}

export interface ApiParkingAssignment {
  id: number;
  created_at: string;
  updated_at: string;
  zone_id: number;
  other_user_id: number;
  entry_time: string;
  exit_time?: string;
}

// Zone officer roster - who the Traffic Team Lead has assigned to which
// zone. Standing assignment, not tied to shift check-in. Mirrors
// frontend's ZoneOfficerAssignment (frontend/src/types).
export interface ApiZoneOfficerAssignment {
  id: number;
  zone_id: number;
  zone?: ApiParkingZone;
  officer_id: number;
  officer?: Partial<ApiUser>;
  assigned_by: number;
  is_active: boolean;
  assigned_at: string;
}

export interface ApiVehicleRegistration {
  id: number;
  created_at: string;
  updated_at: string;
  plate_number: string;
  make: string;
  model: string;
  color: string;
  owner?: ApiOtherUser;
  owner_id?: number;
}

export interface ApiVipVehicle {
  id: number;
  vip_member_id?: number;
  plate_number: string;
  vehicle_type: string;
  vehicle_make?: string;
  vehicle_model?: string;
  vehicle_color?: string;
  vehicle_year?: number;
  owner_name: string;
  owner_phone?: string;
  owner_email?: string;
  owner_address?: string;
  owner_title?: string;
  owner_affiliation?: string;
  driver_name?: string;
  driver_phone?: string;
  vip_level: 'standard' | 'priority' | 'vvip';
  access_areas?: string;
  parking_slot?: string;
  is_motorcade: boolean;
  motorcade_id?: string;
  status: 'active' | 'inactive' | 'blacklisted' | 'expired';
  is_on_premises: boolean;
  last_entry_time?: string;
  last_exit_time?: string;
  entry_gate?: string;
  exit_gate?: string;
  expires_at?: string;
  photo?: string;
  notes?: string;
  tags?: string;
  registered_by_id: number;
  vehicle_code?: string;
  created_at: string;
  updated_at: string;
}

export interface ApiCreateVipVehiclePayload {
  vip_member_id?: number;
  plate_number: string;
  vehicle_type: string;
  vehicle_make?: string;
  vehicle_model?: string;
  vehicle_color?: string;
  vehicle_year?: number;
  owner_name: string;
  owner_phone?: string;
  owner_email?: string;
  owner_address?: string;
  owner_title?: string;
  owner_affiliation?: string;
  driver_name?: string;
  driver_phone?: string;
  vip_level?: string;
  access_areas?: string;
  parking_slot?: string;
  is_motorcade?: boolean;
  motorcade_id?: string;
  expires_at?: string;
  photo?: string;
  notes?: string;
  tags?: string;
}

// --- VIP Members (access_control/vip-members) — the real VIP directory
// the phone's BadgePassScreen/ScannerScreen actually manage: a permanent
// person directory with flag/unflag and check-in/check-out, no pass
// number, no expiry. Distinct from ApiVipPass above (the legacy pass/badge
// entity with pass_number/expiry/suspend/revoke) — that one is left alone
// since it may still be real and in use elsewhere (e.g. Gideon's read-only
// VIP Passes view), it's just no longer treated as THE VIP feature here.
export interface ApiVipMember {
  id: number;
  created_at: string;
  updated_at: string;
  first_name: string;
  last_name: string;
  title?: string;
  contact?: string;
  photo?: string;
  flagged: boolean;
  flag_reason?: string;
  created_by?: Partial<ApiUser>;
  created_by_id?: number;
  present: boolean;
  current_visit_id?: number;
}

export interface ApiCreateVipMemberPayload {
  first_name: string;
  last_name: string;
  title?: string;
  contact?: string;
  photo?: string;
}

export interface ApiVipVisit {
  id: number;
  created_at: string;
  updated_at: string;
  vip_member_id: number;
  vip_member?: Partial<ApiVipMember>;
  check_in_time: string;
  check_out_time?: string;
  checked_in_by?: Partial<ApiUser>;
  checked_in_by_id?: number;
  checked_out_by?: Partial<ApiUser>;
  checked_out_by_id?: number;
}

// "What am I leading right now" - every operation+role group the caller
// currently leads, mirrors frontend's LeadershipGroup from incident/my-leadership.
// Only the `role` field is needed here to decide whether to show traffic_unit
// lead-only actions (Create Zone / Assign Zone Officers) - the backend
// enforces the real permission check regardless of what this shows.
export interface ApiAttendanceRecord {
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
// One operation's map (server: pkg/operation_map): venue circle, the people the
// viewer may see, and the operation's incidents.
export interface ApiOperationMapPerson {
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
export interface ApiOperationMapIncident {
  id: number;
  type: string;
  severity: string;
  status: string;
  latitude: number;
  longitude: number;
  address?: string;
  created_at: string;
}
export interface ApiNearestResponder {
  user_id: number;
  name: string;
  role: string;
  is_lead: boolean;
  distance_m: number;
  online: boolean;
  last_seen_at: string;
  minutes_ago: number;
}

export interface ApiNearestResponders {
  incident_id: number;
  latitude: number;
  longitude: number;
  address?: string;
  responders: ApiNearestResponder[];
  no_recent_position: number;
}

// One match of the "Where is...?" search (same fields as the phone).
export interface ApiFoundPerson {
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

export interface ApiOperationTrail {
  user_id: number;
  name: string;
  role: string;
  from: string;
  to: string;
  checked_out: boolean;
  points: { latitude: number; longitude: number; at: string }[];
  length_m: number;
}

export interface ApiOperationMap {
  operation: {
    id: number;
    name: string;
    venue: string;
    status: string;
    venue_latitude?: number | null;
    venue_longitude?: number | null;
    venue_radius_m?: number | null;
  };
  people: ApiOperationMapPerson[];
  incidents: ApiOperationMapIncident[];
}
export interface ApiRoutineCheckRequestTarget {
  user_id: number;
  name: string;
  role: string;
  answered_at?: string | null;
  check_id?: number | null;
  status?: 'ok' | 'issue' | '';
  notes?: string;
}

export interface ApiRoutineCheckRequest {
  id: number;
  created_at: string;
  requester_id: number;
  requester_name: string;
  requester_role: 'admin' | 'gideon' | 'team_lead';
  operation_id: number;
  operation_name: string;
  scope: 'person' | 'team' | 'everyone';
  message: string;
  targets: ApiRoutineCheckRequestTarget[];
  answered: number;
  for_me: boolean;
  my_answered_at?: string | null;
}

export interface ApiRoutineCheckAskOption {
  operation_id: number;
  operation_name: string;
  capacity: 'admin' | 'gideon' | 'team_lead';
  scopes: ('person' | 'team' | 'everyone')[];
  people: { user_id: number; name: string; role: string }[];
}

export interface ApiRoutineCheck {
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
export interface ApiAttendanceStatus {
  day: string;
  operations: { id: number; name: string; venue_latitude?: number | null; venue_longitude?: number | null; venue_radius_m?: number | null }[];
  records: ApiAttendanceRecord[];
  // May open the list of who has checked in (Admin, M&E, Gideon, team lead).
  can_see_list?: boolean;
}
export interface ApiAttendanceCheckPayload {
  operation_id?: number;
  latitude: number;
  longitude: number;
  address: string;
  mock_location?: boolean;
  accuracy_m?: number;
  // One-device check-in rule (see utils/secureCheckIn.ts): this browser's id, never shown. No fingerprint is sent.
  device_id?: string;
}

// M&E / Admin "My Team" overview: the M&E team itself and every team on every running operation.
export interface ApiOversightMember { user_id: number; name: string; is_lead: boolean }
export interface ApiOversightGroup { operation_id: number; operation_name: string; role: string; members: ApiOversightMember[] }
export interface ApiOversightTeams { monitoring_team: ApiOversightMember[]; operation_groups: ApiOversightGroup[] }

export interface ApiLeadershipGroup {
  role: string;
  unit?: string;
  [key: string]: any;
}

export interface ApiLostAndFoundItem {
  id: number;
  created_at: string;
  updated_at: string;
  type: string;
  description: string;
  address: {
    name: string;
    longitude: number;
    latitude: number;
  };
  photo: string;
  creator: Partial<ApiUser>;
  creator_id: number;
  // Set once the item has been handed back; empty while it is still awaiting.
  claimer_name?: string;
  claimer_phone?: string;
}

// --- New Interfaces for Access Control ---

export interface ApiVipPass {
  id: number;
  created_at: string;
  updated_at: string;
  prefix?: string;
  first_name: string;
  middle_name?: string;
  last_name: string;
  aliases?: string;
  suffix?: string;
  contact_number: string;
  email?: string;
  address?: string;
  state_of_origin?: string;
  lga?: string;
  gender?: string;
  marital_status?: string;
  has_children?: boolean;
  number_of_children?: number;
  membership_status?: string;
  year_joined?: number;
  department_unit_affiliation?: string;
  hospitality_needs?: string;
  personal_assistant_name?: string;
  personal_assistant_number?: string;
  personal_assistant_address?: string;
  emergency_contact_name?: string;
  emergency_contact_relationship?: string;
  emergency_contact_number?: string;
  parking_privileges?: string;
  privileged_seating_position?: boolean;
  motorcade?: boolean;
  number_of_cars_in_motorcade?: number;
  plate_number_of_priority_car?: string;
  access_level: string; // e.g., 'VIP'
  photo: string; // base64 or URL
  pass_number: string;
  status: 'active' | 'inactive' | 'expired' | 'revoked' | 'suspended';
  expires_at: string;
  issued_by: Partial<ApiUser>;
  issued_by_id: number;
  notes: string;
  allowed_areas: string;
  print_status?: 'not_printed' | 'printed' | 'reprinted';
  is_lost?: boolean;
}

// Cross-VIP report - visit counts, last visit, current presence - for
// Admin and M&E, not scoped to any one VIP like a single visit history.
// Mirrors frontend/src/state/features/apiSlice.ts's VipVisitSummary.
export interface ApiVipVisitSummary {
  vip_member_id: number;
  first_name: string;
  last_name: string;
  title?: string;
  present: boolean;
  visit_count: number;
  last_check_in?: string;
  last_check_out?: string;
}

export interface CreateVipPassRequest {
  prefix?: string;
  first_name: string;
  middle_name?: string;
  last_name: string;
  aliases?: string;
  suffix?: string;
  contact_number: string;
  email?: string;
  address?: string;
  state_of_origin?: string;
  lga?: string;
  gender?: string;
  marital_status?: string;
  has_children?: boolean;
  number_of_children?: number;
  membership_status?: string;
  year_joined?: number;
  department_unit_affiliation?: string;
  hospitality_needs?: string;
  personal_assistant_name?: string;
  personal_assistant_number?: string;
  personal_assistant_address?: string;
  emergency_contact_name?: string;
  emergency_contact_relationship?: string;
  emergency_contact_number?: string;
  parking_privileges?: string;
  privileged_seating_position?: boolean;
  motorcade?: boolean;
  number_of_cars_in_motorcade?: number;
  plate_number_of_priority_car?: string;
  photo: string;
  expires_at?: string;
  notes?: string;
  allowed_areas?: string;
}

export interface ApiBadge {
  id: number;
  created_at: string;
  updated_at: string;
  prefix?: string;
  first_name: string;
  middle_name?: string;
  last_name: string;
  aliases?: string;
  suffix?: string;
  access_type: 'visitor' | 'contractor' | 'vendor' | 'temporary' | 'emergency';
  contact_number: string;
  email?: string;
  address?: string;
  state_of_origin?: string;
  lga?: string;
  gender?: string;
  marital_status?: string;
  has_children?: boolean;
  number_of_children?: number;
  membership_status?: string;
  year_joined?: number;
  department_unit_affiliation?: string;
  hospitality_needs?: string;
  personal_assistant_name?: string;
  personal_assistant_number?: string;
  personal_assistant_address?: string;
  emergency_contact_name?: string;
  emergency_contact_relationship?: string;
  emergency_contact_number?: string;
  parking_privileges?: string;
  privileged_seating_position?: boolean;
  motorcade?: boolean;
  number_of_cars_in_motorcade?: number;
  plate_number_of_priority_car?: string;
  photo: string;
  badge_number: string;
  status: 'active' | 'inactive' | 'expired' | 'revoked' | 'suspended';
  expires_at: string;
  issued_by: Partial<ApiUser>;
  issued_by_id: number;
  notes: string;
  print_status?: 'not_printed' | 'printed' | 'reprinted';
  is_lost?: boolean;
}

export interface CreateBadgeRequest {
  prefix?: string;
  first_name: string;
  middle_name?: string;
  last_name: string;
  aliases?: string;
  suffix?: string;
  contact_number: string;
  email?: string;
  address?: string;
  state_of_origin?: string;
  lga?: string;
  gender?: string;
  marital_status?: string;
  has_children?: boolean;
  number_of_children?: number;
  membership_status?: string;
  year_joined?: number;
  department_unit_affiliation?: string;
  hospitality_needs?: string;
  personal_assistant_name?: string;
  personal_assistant_number?: string;
  personal_assistant_address?: string;
  emergency_contact_name?: string;
  emergency_contact_relationship?: string;
  emergency_contact_number?: string;
  parking_privileges?: string;
  privileged_seating_position?: boolean;
  motorcade?: boolean;
  number_of_cars_in_motorcade?: number;
  plate_number_of_priority_car?: string;
  access_type: string;
  photo: string;
  expires_at?: string;
  notes?: string;
}

export interface ApiBadgeActivity {
  id: number;
  created_at: string;
  updated_at: string;
  badge_id: number;
  badge: ApiBadge;
  activity_type: string; // e.g., 'badge_printed', 'reprinted', 'reported_lost'
  performed_by: Partial<ApiUser>;
  performed_by_id: number;
}

export interface ApiLostPassRequest {
  id: number;
  pass_number: string;
  pass_type: 'VIP' | 'Badge' | string;
  description: string;
  reported_at: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Resolved';
  replacement_issued: boolean;
  approval_notes: string;
  created_at: string;
  updated_at: string;
  creator: Partial<ApiUser>;
  creator_id: number;
  approved_by?: Partial<ApiUser>;
}

// Types for Mock/Dashboard APIs
export interface ApiDashboardStats {
  totalUsers: number;
  activeUsers: number;
  totalOperations: number;
  activeOperations: number;
  systemHealth: number;
  alerts: number;
}

export interface ApiSystemStatus {
  name: string;
  status: 'online' | 'warning' | 'error' | 'offline';
  lastUpdated: string;
}

export interface ApiRecentActivity {
  id: string;
  type: 'user' | 'training' | 'system' | 'report';
  title: string;
  description: string;
  timestamp: string;
  user: string;
}

export interface ApiCamera {
  id: string;
  name: string;
  location: string;
  status: 'online' | 'offline';
  lastUpdated: string;
  hasAlert: boolean;
}

export interface ApiAlert {
  id: string;
  level: 1 | 2 | 3;
  title: string;
  description: string;
  location: string;
  timestamp: string;
  status: 'active' | 'resolved' | 'escalated';
  cameraId: string;
}

export interface ApiAccessEntry {
  id: string;
  personName: string;
  personEmail: string;
  badgeId: string;
  entryPoint: string;
  timestamp: string;
  status: 'granted' | 'denied' | 'pending';
}

export interface GetUsersParams {
  tag?: 'VIP' | 'regular';
  limit?: number;
  page?: number;
  search?: string;
}

export interface UsersResponseData {
  total: number;
  users: ApiOtherUser[];
}

// Kept old ApiVehicle type for Access Control mock data
export interface ApiVehicle {
    id: string;
    licensePlate: string;
    ownerName: string;
    make: string;
    model: string;
    color: string;
    year: string;
    status: 'active' | 'pending';
    registeredDate: string;
    lastAccess: string;
}


// --- Performance Types ---

export interface ApiPerformanceUser {
  id: number;
  created_at: string;
  updated_at: string;
  firstname: string;
  lastname: string;
  othername: string;
  user_name: string;
  current_location: any; // Simplified for brevity
  photo: string;
  contact: string;
  last_login: string | null;
}

export interface ApiMemberPerformanceData {
  id: number;
  user: ApiPerformanceUser;
  user_id: number;
  tasks_completed: number;
  tasks_pending: number;
  tasks_overdue: number;
  incidents_reported: number;
  incidents_resolved: number;
  incidents_open: number;
  attendance_rate: number;
  shifts_worked: number;
  shifts_missed: number;
  average_response_time: number;
  last_activity_at: string | null;
  performance_score: number;
  status: string;
  reported_at: string;
}

export interface ApiUnitPerformanceSummary {
  total_tasks_completed: number;
  total_tasks_pending: number;
  total_incidents_reported: number;
  total_incidents_resolved: number;
  average_attendance_rate: number;
  average_response_time: number;
  highest_performer: string;
  lowest_performer: string;
}

export interface ApiUnitPerformanceData {
  id: number;
  unit_id: number;
  unit_name: string;
  reported_at: string;
  member_count: number;
  average_performance_score: number;
  members: ApiMemberPerformanceData[];
  summary: ApiUnitPerformanceSummary;
}

export interface ApiOrganization {
  id: number;
  name: string;
  code: string;
  created_at: string;
  updated_at: string;
  creator_id: number;
  issued_count?: number;
}

export interface ApiWorkforceIdSlot {
  id: number;
  organization_id: number;
  department_id: number;
  location_id: number;
  sequence: number;
  label: string;
  status: 'AVAILABLE' | 'ACTIVE' | 'REVOKED';
  available_at?: string | null;
  current_holder_id?: number | null;
  holder_name?: string;
  created_at: string;
}

export interface ApiWorkforceIdAssignment {
  id: number;
  organization_id: number;
  slot_id: number;
  workforce_id: number;
  user_id?: number;
  person_name?: string;
  assigned_at: string;
  assigned_by: number;
  revoked_at?: string | null;
  revoked_by?: number | null;
  revocation_reason?: string;
}

export interface ApiBulkImportRowResult {
  row: number;
  firstname: string;
  lastname: string;
  success: boolean;
  error?: string;
  warning?: string;
  user_id?: number;
  user_name?: string;
  temp_password?: string;
}

// A CSV upload of new user accounts runs in the background on the server -
// the upload call just returns this job immediately, and the caller polls
// it until status leaves "processing". Mirrors frontend's own BulkImportJob
// (frontend/src/state/features/apiSlice.ts).
export interface ApiBulkImportJob {
  id: number;
  job_type: string;
  status: 'processing' | 'completed' | 'failed';
  total: number;
  processed: number;
  success_count: number;
  failed_count: number;
  error?: string;
  results?: ApiBulkImportRowResult[];
}

export interface ApiOrgComplianceSummary {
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

// pkg/rule_engine/model - M&E (and Admin) trigger configuration and the log
// of when those triggers fired. Never had a web presence before this.
export type ApiTriggerConditionType = 'blacklist_match' | 'gps_anomaly' | 'incident_frequency' | 'missed_checkin';

export interface ApiTrigger {
  id: number;
  created_at: string;
  updated_at: string;
  name: string;
  condition_type: ApiTriggerConditionType;
  threshold_value: string;
  escalation_target: string;
  is_active: boolean;
  creator_id: number;
  creator?: Partial<ApiUser>;
}

export interface ApiTriggerLog {
  id: number;
  created_at: string;
  trigger_id: number;
  trigger?: ApiTrigger;
  related_incident_id?: number;
  related_user_id?: number;
  details: string;
}

export interface ApiParkingRecord {
  id: number;
  main_zone: 'TRAFFIC' | 'ACCESS';
  sub_zone: string;
  time_in: string;
  // Backend's real enum is ARRIVED/PARKED/EXITED (pkg/parking/model) - 'EXIT'
  // is kept alongside it only because access-control/ParkingManagement.tsx
  // already sends that value; not touching that file as part of this change.
  status: 'ARRIVED' | 'PARKED' | 'EXIT' | 'EXITED';
  plate_number: string;
  category?: string; // Only for Access records
  handled_by: string;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface ApiParkingSummary {
  total_records: number;
  traffic_zone_count: number;
  access_zone_count: number;
  currently_parked: number;
  traffic_counts: Record<string, number>;
  access_counts: Record<string, number>;
}

export interface ApiParkingResponseList {
  count: number;
  data: ApiParkingRecord[];
}


export interface ApiAiResponse {
  question: string;
  answer: string;
  data_fetched?: any;
  endpoint_used?: string;
}

// API Client Class
class ApiClient {
  private baseUrl: string;
  private token: string | null = null;

  constructor() {
    this.baseUrl = API_BASE_URL;
    this.token = localStorage.getItem('ksf_auth_token') || sessionStorage.getItem('ksf_auth_token');
  }

  // Changed to PUBLIC so it can be accessed by accessControlApi
  public async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;

    console.log('Making API request to:', url, options.method || 'GET');

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      ...(this.token && { Authorization: `Bearer ${this.token}` }),
      ...actingRoleHeaders(),
      // The Assistant, the Guide and the Tutor answer Finance questions, so they carry the Finance phone id too.
      ...(/^\/(assistant|guide|tutor)(\/|\?|$)/.test(endpoint) ? financeDeviceHeaders() : {}),
      ...(options.headers as Record<string, string>),
    };

    if (options.body instanceof FormData) {
      delete headers['Content-Type']; // Let browser set Content-Type for FormData
    }

    try {
      const response = await fetch(url, {
        ...options,
        headers,
        mode: 'cors',
        credentials: 'omit',
      });

      console.log('API response status:', response.status);
      console.log('base url:', this.baseUrl);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('API Error Response:', errorText);
        let errorJson: any;
        try {
          errorJson = JSON.parse(errorText);
        } catch (e) {
          // Not a JSON error
        }
        
        const message = errorJson?.message || errorJson?.error || errorText || `API Error: ${response.status} ${response.statusText}`;
        // The hat this tab sends is no longer one of the person's roles: check the roles again (once, never in a loop).
        noticeRoleChanged(response.status, errorJson?.message);
        const httpError: Error & { status?: number; data?: any } = new Error(message);
        httpError.status = response.status;
        httpError.data = errorJson?.data;
        throw httpError;
      }
      
      const text = await response.text();
      if (!text) {
          return { success: true, message: "Operation successful" } as any;
      }
      
      const data = JSON.parse(text);
      console.log('API response data:', data);
      
      if (typeof data.success === 'boolean') {
         return data;
      } else {
        return { success: true, data: data } as any;
      }

    } catch (error) {
      console.error('API request failed:', error);
      if (error instanceof TypeError && error.message.includes('fetch')) {
        throw new Error('Cannot connect to server. Please ensure the backend API server is running and accessible.');
      }
      throw error;
    }
  }

  // --- Authentication ---
  async login(credentials: {
    user_name: string;
    password: string;
  }): Promise<{ success: boolean; data: { token: string; user: ApiUser } }> {
    const response = await this.request<{ success: boolean; data: { token: string; user: ApiUser } }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });

    if (response.success && response.data.token) {
      this.token = response.data.token;
    }
    return response;
  }

  async getAllRoles(): Promise<{ success: boolean; data: ApiRole[] }> {
    return this.request('/auth/roles');
  }

  // --- Admin - User Management ---
  async createUserAndAssignRole(userData: {
    password: string;
    firstname: string;
    lastname: string;
    user_name: string;
    roles: number[];
    contact: string;
    photo?: string;
    email?: string;
    rank?: string;
    status?: 'active' | 'inactive' | 'suspended';
  }): Promise<{ success: boolean; data: ApiUser }> {
    // Admin-created users no longer require a photo — the backend's
    // ValidateAdminCreateUser() doesn't check for one; the new user
    // uploads their own after first login.
    return this.request('/admin/register', {
      method: 'POST',
      body: JSON.stringify(userData),
    });
  }


  async getAllUsers(): Promise<{ success: boolean; data: ApiUser[] }> {
    return this.request('/admin/users');
  }

  // The two numbers on the phone's Admin home (System Admin): Total Users and
  // Recent Activity (audit entries in the last 7 days).
  async getAdminAnalytics(): Promise<{ success: boolean; data: { total_users: number; audits_last_7_days: number } }> {
    return this.request('/admin/analytics');
  }

  async getAdminUserCounts(): Promise<{ success: boolean; data: { total: number } }> {
    return this.request('/admin/users/count');
  }

  // Mirrors frontend's useSearchUsersQuery - server-side search+pagination
  // for the main user list. getAllUsers() above pulled every user in one
  // shot and filtered in the browser (U-search); this never existed on web.
  async searchUsers(params: { page?: number; limit?: number; search?: string } = {}): Promise<{ success: boolean; data: { users: ApiUser[]; total: number } }> {
    const q = new URLSearchParams();
    if (params.page) q.set('page', String(params.page));
    if (params.limit) q.set('limit', String(params.limit));
    if (params.search) q.set('search', params.search);
    const qs = q.toString();
    return this.request(`/admin/users/search${qs ? `?${qs}` : ''}`);
  }

  async getUserLocationHistory(userId: number, limit?: number): Promise<{ success: boolean; data: ApiLocationHistoryEntry[] }> {
    return this.request(`/admin/users/${userId}/location-history${limit ? `?limit=${limit}` : ''}`);
  }

  async getUserById(userId: number): Promise<{ success: boolean; data: ApiUser }> {
    return this.request(`/admin/user/${userId}`);
  }

  async deleteUser(userId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/admin/users/${userId}`, {
      method: 'DELETE',
    });
  }

  // Mirrors frontend/src/features/admin/screens/UsersScreen.tsx's reset-
  // password flow - generates a one-time temp password and signs the person
  // out everywhere. Never existed on web before this (U-reset): there was no
  // way to help a locked-out admin from the dashboard at all.
  async resetUserPassword(userId: number): Promise<{ success: boolean; data: { temp_password: string } }> {
    return this.request(`/admin/users/${userId}/reset-password`, {
      method: 'POST',
    });
  }

  async updateUser(userId: number, userData: {
    firstname?: string;
    lastname?: string;
    othername?: string;
    contact?: string;
    photo?: string;
    email?: string;
    rank?: string;
    status?: 'active' | 'inactive' | 'suspended';
  }): Promise<{ success: boolean; data: ApiUser }> {
    return this.request(`/admin/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(userData),
    });
  }

  async changePassword(passwordData: {
    old_password: string;
    new_password: string;
  }): Promise<{ success: boolean; message: string }> {
    return this.request('/user/password', {
      method: 'PATCH',
      body: JSON.stringify(passwordData),
    });
  }

  async updateUserRoles(userId: number, roles: number[]): Promise<{ success: boolean; message: string }> {
    return this.request(`/admin/users/${userId}/roles`, {
      method: 'PATCH',
      body: JSON.stringify({ roles }),
    });
  }

  // Designates a user as the head of a functional role (e.g. "who heads
  // Access Control") - mirrors frontend/src/features/admin/screens/
  // RoleAssigment.tsx's narrower, role-specific head appointment. Distinct
  // from updateUserRoles above, which grants/revokes which roles a user
  // holds. The target user must already hold the role being headed; the
  // backend enforces that.
  async assignRoleHead(roleId: number, userId: number): Promise<{ success: boolean; data: ApiRole; message: string }> {
    return this.request('/admin/roles/assign-head', {
      method: 'POST',
      body: JSON.stringify({ role_id: roleId, user_id: userId }),
    });
  }

  async removeRoleHead(roleId: number): Promise<{ success: boolean; data: ApiRole; message: string }> {
    return this.request(`/admin/roles/${roleId}/head`, {
      method: 'DELETE',
    });
  }

  async editOtherUser(userId: number, userData: {
     identity?: string;
     name?: string;
     contact?: string;
     tag?: 'VIP' | 'regular';
     plate_number?: string;
  }): Promise<{ success: boolean; data: ApiOtherUser }> {
    return this.request(`/admin/other-user/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(userData),
    });
  }

  async createNonWorkforceUser(userData: {
    identity: string;
    name: string;
    contact: string;
    tag: 'VIP' | 'regular';
    photo: string;
  }): Promise<{ success: boolean; data: ApiOtherUser }> {
    return this.request('/admin/other-user', {
      method: 'POST',
      body: JSON.stringify(userData),
    });
  }

  // async getAllSpecialUsers(params?: {
  //   tag?: 'VIP' | 'regular';
  //   limit?: number;
  // }): Promise<{ success: boolean; data: ApiOtherUser[] }> {
  //   const queryParams = new URLSearchParams();
  //   if (params?.tag) queryParams.append('tag', params.tag);
  //   if (params?.limit) queryParams.append('limit', params.limit.toString());

  //   const endpoint = `/admin/other-user${queryParams.toString() ? `?${queryParams.toString()}` : ''}`;
  //   return this.request(endpoint);
  // }

  async getAllSpecialUsers(params?: GetUsersParams): Promise<{ success: boolean; data: UsersResponseData }> {
    const queryParams = new URLSearchParams();

    // Set defaults if needed, otherwise append only if present
    if (params?.tag) queryParams.append('tag', params.tag);
    if (params?.limit) queryParams.append('limit', params.limit.toString());
    if (params?.page) queryParams.append('page', params.page.toString());
    if (params?.search) queryParams.append('search', params.search);

    // .toString() automatically handles the leading '?' and joining with '&'
    // If queryParams is empty, it returns an empty string
    const queryString = queryParams.toString();
    const endpoint = `/admin/other-user${queryString ? `?${queryString}` : ''}`;
    
    return this.request(endpoint);
}

  async uploadCsvForUsers(file: File): Promise<{ success: boolean; data: ApiOtherUser[] }> {
    const formData = new FormData();
    formData.append('csvFile', file);

    return this.request('/admin/other-user/upload', {
      method: 'POST',
      body: formData,
    });
  }
  
  async getAuditLogs(userId: number): Promise<{ success: boolean; data: ApiAuditLog[] }> {
    return this.request(`/admin/audit-logs/${userId}`);
  }

  // Mirrors frontend's useGetAllAuditLogsQuery - the system-wide, paginated
  // "All Activity" feed (every admin action, not just one person's). Web
  // could previously only ever look up one user at a time (U-audit).
  async getAllAuditLogs(params: { page?: number; limit?: number } = {}): Promise<{ success: boolean; data: { audits: ApiAuditLog[]; total: number; failed_total: number } }> {
    const q = new URLSearchParams();
    if (params.page) q.set('page', String(params.page));
    if (params.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return this.request(`/admin/audit-logs${qs ? `?${qs}` : ''}`);
  }

  // --- Admin - Bulk user import ---
  // Same real endpoint the phone app's BulkOperationsScreen uses
  // (frontend/src/state/features/apiSlice.ts's uploadUsersCsv/
  // getBulkUserImportJob) - a real account, with a generated password, gets
  // created per row.
  async uploadUsersCsv(file: File): Promise<{ success: boolean; data: ApiBulkImportJob }> {
    const formData = new FormData();
    formData.append('csvFile', file);
    return this.request('/admin/register/bulk', {
      method: 'POST',
      body: formData,
    });
  }

  async getBulkImportJob(jobId: number): Promise<{ success: boolean; data: ApiBulkImportJob }> {
    return this.request(`/admin/register/bulk/${jobId}`);
  }

  // --- Admin - Training ---
  async createTrainingMaterial(materialData: {
    title: string;
    type: 'document' | 'audio' | 'image' | 'video' | 'text';
    message: string;
  }): Promise<{ success: boolean; data: ApiTrainingMaterial }> {
    return this.request('/admin/training', {
      method: 'POST',
      body: JSON.stringify(materialData),
    });
  }

  async getAdminTrainingMaterials(): Promise<{ success: boolean; data: ApiTrainingMaterial[] }> {
    return this.request('/admin/training');
  }

  // --- Units Management ---
  async createUnit(unitData: {
    name: string;
    description: string;
    unit_type?: string;
  }): Promise<{ success: boolean; data: ApiUnit }> {
    return this.request('/units', {
      method: 'POST',
      body: JSON.stringify(unitData),
    });
  }

  async getAllUnits(): Promise<{ success: boolean; data: ApiUnit[] }> {
    return this.request('/units');
  }

  async getUnitTypes(): Promise<{ success: boolean; data: string[] }> {
    return this.request('/units/types');
  }

  async attachUnitToUser(unitData: {
    user_id: number;
    units: number[];
  }): Promise<{ success: boolean; data: ApiUser }> {
    return this.request('/units', {
      method: 'PATCH',
      body: JSON.stringify(unitData),
    });
  }

  async editUnit(unitData: {
    id: number;
    name: string;
    description: string;
    unit_type?: string;
  }): Promise<{ success: boolean; data: ApiUnit }> {
    return this.request('/units', {
      method: 'PUT',
      body: JSON.stringify(unitData),
    });
  }

  async deleteUnit(unitId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/units/${unitId}`, {
      method: 'DELETE',
    });
  }

  // --- Sub Units ---
  async createSubUnit(subUnitData: {
    name: string;
    description: string;
    unit_id: number;
  }): Promise<{ success: boolean; data: ApiSubUnit }> { 
    return this.request('/units/subunits', {
      method: 'POST',
      body: JSON.stringify(subUnitData),
    });
  }

  async getAllSubUnits(): Promise<{ success: boolean; data: ApiSubUnit[] }> {
    return this.request('/units/subunits');
  }

  async attachSubUnitToUser(subUnitData: {
    user_id: number;
    units: number[];
  }): Promise<{ success: boolean; data: ApiUser }> {
    return this.request('/units/subunits', {
      method: 'PATCH',
      body: JSON.stringify(subUnitData),
    });
  }

  async editSubUnit(subUnitData: {
    id: number;
    name: string;
    description: string;
  }): Promise<{ success: boolean; data: ApiSubUnit }> {
    return this.request('/units/subunits', {
      method: 'PUT',
      body: JSON.stringify(subUnitData),
    });
  }

  async deleteSubUnit(subUnitId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/units/subunits/${subUnitId}`, {
      method: 'DELETE',
    });
  }

  // --- Operations ---
  async createZone(zoneData: {
    name: string;
    zone: string;
    address: string;
    longitude: number;
    latitude: number;
    is_restricted: boolean;
  }): Promise<{ success: boolean; data: ApiZone }> {
    return this.request('/operations/zone/create', {
      method: 'POST',
      body: JSON.stringify(zoneData),
    });
  }

  // Never had any web wiring at all before this (O-zones) - not even a
  // dead/unused function, the two real backend routes simply had nothing on
  // the web side calling them.
  async updateZone(zoneId: number, zoneData: Partial<{
    name: string; zone: string; address: string; longitude: number; latitude: number; is_restricted: boolean;
  }>): Promise<{ success: boolean; data: ApiZone }> {
    return this.request(`/operations/zone/${zoneId}`, {
      method: 'PATCH',
      body: JSON.stringify(zoneData),
    });
  }

  async deleteZone(zoneId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/operations/zone/${zoneId}`, { method: 'DELETE' });
  }

  // pkg/rule_engine - Admin/M&E-only trigger configuration + fired-trigger
  // log (phone: rule_engine/index, rule_engine/logs). New to web.
  async createTrigger(triggerData: {
    name: string;
    condition_type: ApiTriggerConditionType;
    threshold_value: string;
    escalation_target: string;
    is_active?: boolean;
  }): Promise<{ success: boolean; data: ApiTrigger }> {
    return this.request('/rules/triggers', {
      method: 'POST',
      body: JSON.stringify(triggerData),
    });
  }

  async listTriggers(): Promise<{ success: boolean; data: ApiTrigger[] }> {
    return this.request('/rules/triggers');
  }

  async updateTrigger(triggerId: number, triggerData: Partial<{
    name: string;
    condition_type: ApiTriggerConditionType;
    threshold_value: string;
    escalation_target: string;
    is_active: boolean;
  }>): Promise<{ success: boolean; data: ApiTrigger }> {
    return this.request(`/rules/triggers/${triggerId}`, {
      method: 'PUT',
      body: JSON.stringify(triggerData),
    });
  }

  async deleteTrigger(triggerId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/rules/triggers/${triggerId}`, { method: 'DELETE' });
  }

  async getTriggerLogs(): Promise<{ success: boolean; data: ApiTriggerLog[] }> {
    return this.request('/rules/logs');
  }

  // Phone's OperationsScreen lifecycle actions (O-lifecycle) - web only had
  // Archive wired up; Cancel/Reactivate/End Now existed on the backend with
  // zero web UI.
  async cancelOperation(operationId: number): Promise<{ success: boolean; data: ApiOperation }> {
    return this.request(`/operations/${operationId}/cancel`, { method: 'PATCH' });
  }

  async reactivateOperation(operationId: number): Promise<{ success: boolean; data: ApiOperation }> {
    return this.request(`/operations/${operationId}/reactivate`, { method: 'PATCH' });
  }

  async endOperationNow(operationId: number): Promise<{ success: boolean; data: ApiOperation }> {
    return this.request(`/operations/${operationId}/end-now`, { method: 'PATCH' });
  }

  async startOperationNow(operationId: number): Promise<{ success: boolean; data: ApiOperation }> {
    return this.request(`/operations/${operationId}/start-now`, { method: 'PATCH' });
  }

  async getAllZones(): Promise<{ success: boolean; data: ApiZone[] }> {
    return this.request('/operations/zone');
  }
  
  async makeZoneRestrictedOrNot(zoneId: number, restrictedData: {
    restrict: boolean;
  }): Promise<{ success: boolean; data: ApiZone }> {
    return this.request(`/operations/zone/${zoneId}`, {
      method: 'PUT',
      body: JSON.stringify(restrictedData),
    });
  }

  async createOperation(operationData: {
    name: string;
    event_date: string;
    venue: string;
    // Zones are not part of the phone's operation form; the server accepts none.
    operational_zone_id?: number;
    start_time?: string;
    end_time?: string;
    end_date?: string;
    venue_latitude?: number;
    venue_longitude?: number;
    venue_radius_m?: number;
  }): Promise<{ success: boolean; data: ApiOperation }> {
    return this.request('/operations', {
      method: 'POST',
      body: JSON.stringify(operationData),
    });
  }

  async getAllOperations(): Promise<{ success: boolean; data: ApiOperation[] }> {
    return this.request('/operations');
  }

  async attachGideonToOperation(operationData: {
    user_id: number;
    operation_id: number;
  }): Promise<{ success: boolean; message: string }> {
    return this.request('/operations', {
      method: 'PATCH',
      body: JSON.stringify(operationData),
    });
  }

  async searchOperations(params?: {
    name?: string;
    venue?: string;
    status?: string;
    from?: string;
    to?: string;
    zone_id?: number;
  }): Promise<{ success: boolean; data: ApiOperation[] }> {
    const queryParams = new URLSearchParams();
    if (params?.name) queryParams.append('name', params.name);
    if (params?.venue) queryParams.append('venue', params.venue);
    if (params?.status) queryParams.append('status', params.status);
    if (params?.from) queryParams.append('from', params.from);
    if (params?.to) queryParams.append('to', params.to);
    if (params?.zone_id) queryParams.append('zone_id', params.zone_id.toString());
    const queryString = queryParams.toString();
    return this.request(`/operations/search${queryString ? `?${queryString}` : ''}`);
  }

  async archiveOperation(operationId: number): Promise<{ success: boolean; data: ApiOperation; message: string }> {
    return this.request(`/operations/${operationId}/archive`, {
      method: 'PATCH',
    });
  }

  async updateOperation(operationId: number, operationData: Partial<{
    name: string;
    venue: string;
    event_date: string;
    operational_zone_id: number;
    start_time: string;
    end_time: string;
    end_date: string | null;
    status: string;
    // Venue pin: omitting these leaves the pin alone; clear_venue_location removes it.
    venue_latitude: number;
    venue_longitude: number;
    venue_radius_m: number;
    clear_venue_location: boolean;
  }>): Promise<{ success: boolean; data: ApiOperation }> {
    return this.request(`/operations/${operationId}`, {
      method: 'PUT',
      body: JSON.stringify(operationData),
    });
  }

  async getOperationPurgePreview(operationId: number): Promise<{ success: boolean; data: ApiPurgeSummary }> {
    return this.request(`/operations/${operationId}/purge-preview`);
  }

  async purgeOperation(operationId: number, confirmName: string): Promise<{ success: boolean; message: string; data: ApiPurgeSummary }> {
    return this.request(`/operations/${operationId}/purge?confirm_name=${encodeURIComponent(confirmName)}`, { method: 'DELETE' });
  }

  async deleteOperation(operationId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/operations/${operationId}`, {
      method: 'DELETE',
    });
  }

  async getOperationIncidents(operationId: number, params?: {
    unit?: string;
    type?: string;
    sort?: 'asc' | 'desc';
  }): Promise<{ success: boolean; data: ApiIncident[] }> {
    const queryParams = new URLSearchParams();
    if (params?.unit) queryParams.append('unit', params.unit);
    if (params?.type) queryParams.append('type', params.type);
    if (params?.sort) queryParams.append('sort', params.sort);
    const queryString = queryParams.toString();
    return this.request(`/gideon/operations/${operationId}/incidents${queryString ? `?${queryString}` : ''}`);
  }

  // The operation(s) the signed-in Gideon actually commands - not every
  // operation in the system (that's getAllOperations, Admin's own view).
  async getGideonOperations(): Promise<{ success: boolean; data: ApiOperation[] }> {
    return this.request('/gideon/operations');
  }

  async sendOperationReport(operationId: number, reportData: {
    narrative: string;
  }): Promise<{ success: boolean; message: string }> {
    return this.request(`/gideon/operations/${operationId}/report`, {
      method: 'POST',
      body: JSON.stringify(reportData),
    });
  }

  // Mirrors frontend/src/features/admin/screens/EventSummaryScreen.tsx's
  // addEventSummary - web could previously only ever *view* an existing
  // summary, never create or edit one (O-summary).
  async updateEventSummary(operationId: number, summary: Record<string, any>): Promise<{ success: boolean; data: ApiOperation }> {
    return this.request(`/gideon/operations/${operationId}`, {
      method: 'PATCH',
      body: JSON.stringify({ event_summary: summary }),
    });
  }

  // Live position for every user with a current_location on file. The route
  // lives under /admin but is open to any signed-in user server-side
  // (AuthMiddleware, not an admin-only gate) - matches the phone app's own
  // use of this same endpoint for the Gideon tactical map.
  async getUsersLocations(): Promise<{ success: boolean; data: ApiUser[] }> {
    return this.request('/admin/users/locations');
  }

  // --- Operation Roster / Special Role Assignments ---
  async getSpecialRoleAssignments(operationId: number): Promise<{ success: boolean; data: ApiSpecialRoleAssignment[] }> {
    return this.request(`/special-roles/assignments?operation_id=${operationId}`);
  }

  async createSpecialRoleAssignment(data: {
    role: string;
    user_id: number;
    operation_id: number;
  }): Promise<{ success: boolean; data: ApiSpecialRoleAssignment; message: string }> {
    return this.request('/special-roles/assignments', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async deleteSpecialRoleAssignment(id: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/special-roles/assignments/${id}`, {
      method: 'DELETE',
    });
  }

  // Designates a roster entry as the team lead for its role on its
  // operation. A different person can hold this on the next operation —
  // it is unrelated to, and does not replace, the permanent Unit Head.
  async setRosterLead(id: number): Promise<{ success: boolean; data: ApiSpecialRoleAssignment; message: string }> {
    return this.request(`/special-roles/assignments/${id}/lead`, {
      method: 'PATCH',
    });
  }

  async unsetRosterLead(id: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/special-roles/assignments/${id}/lead`, {
      method: 'DELETE',
    });
  }

  // --- User Profile ---
  // Same endpoint the phone's Settings screen uses to change the profile photo.
  async updateUserPhoto(photo: string): Promise<{ success: boolean; message?: string }> {
    return this.request('/user/photo', { method: 'PATCH', body: JSON.stringify({ photo }) });
  }

  async getUserProfile(): Promise<{ success: boolean; data: ApiUser }> {
    return this.request('/user');
  }

  async addOrUpdateUserLiveLocation(locationData: {
    address: string;
    longitude: number;
    latitude: number;
  }): Promise<{ success: boolean; data: any }> {
    return this.request('/user/location', {
      method: 'POST',
      body: JSON.stringify(locationData),
    });
  }
  
  // --- User Training ---
  async getUserTrainingMaterials(): Promise<{ success: boolean; data: ApiTrainingMaterial[] }> {
      return this.request('/training');
  }

  // --- Broadcasts ---
  async createBroadcast(broadcastData: {
    title: string;
    type: string;
    message: string;
    targets?: ApiBroadcastTarget[];
  }, unitId?: number): Promise<{ success: boolean; data: ApiBroadcast }> {
    const endpoint = unitId ? `/broadcast?unit_id=${unitId}` : '/broadcast';
    return this.request(endpoint, {
      method: 'POST',
      body: JSON.stringify(broadcastData),
    });
  }

  async getUsersBroadcasts(unitId?: number): Promise<{ success: boolean; data: ApiBroadcast[] }> {
    const endpoint = unitId ? `/broadcast?unit_id=${unitId}` : '/broadcast';
    return this.request(endpoint);
  }

  // Mirrors the phone app's recall/receipts actions on a sent broadcast -
  // neither existed on web before (C-recall, C-receipts).
  async recallBroadcast(broadcastId: number): Promise<{ success: boolean; message: string }> {
    return this.request(`/broadcast/${broadcastId}`, { method: 'DELETE' });
  }

  async getBroadcastReceipts(broadcastId: number): Promise<{ success: boolean; data: ApiBroadcastReceipt[] }> {
    return this.request(`/broadcast/${broadcastId}/receipts`);
  }

  // --- Workforce ---
  async getAllWorkforce(): Promise<{ success: boolean; data: ApiWorkforce[] }> {
    return this.request('/workforce');
  }

  // --- ID Management --- (mirrors frontend/src/features/admin/screens/IdManagementScreen.tsx)
  async getOrganizations(): Promise<{ success: boolean; data: ApiOrganization[] }> {
    return this.request('/workforce/organization');
  }

  async createOrganization(orgData: { name: string; code: string }): Promise<{ success: boolean; data: ApiOrganization }> {
    return this.request('/workforce/organization', {
      method: 'POST',
      body: JSON.stringify(orgData),
    });
  }

  async getIdSlots(organizationId: number): Promise<{ success: boolean; data: ApiWorkforceIdSlot[] }> {
    return this.request(`/workforce/id-slot?organization_id=${organizationId}`);
  }

  async getIdSlotHistory(slotId: number): Promise<{ success: boolean; data: ApiWorkforceIdAssignment[] }> {
    return this.request(`/workforce/id-slot/${slotId}/history`);
  }

  async revokeWorkforceId(id: number, reason: string): Promise<{ success: boolean; data: ApiWorkforce }> {
    return this.request(`/workforce/${id}/revoke`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  // The real backend payload (pkg/workforce, NewWorkforcePayload on the
  // phone app) needs organization_id AND location_id, with age as a number.
  // Department no longer exists as something an admin picks - the backend
  // files every new ID under a quiet internal default department.
  async createWorkforceMember(data: {
    name: string;
    age: number;
    phone_number: string;
    organization_id: number;
    location_id: number;
  }): Promise<{ success: boolean; data: ApiWorkforce }> {
    return this.request('/workforce', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async createRegion(regionData: {
      name: string;
      expression: string;
      organization_id: number;
  }): Promise<{ success: boolean; data: ApiRegion }> {
    // The real backend route is /workforce/location, confirmed directly
    // against pkg/workforce/api/workforce_router.go.
    return this.request('/workforce/location', {
        method: 'POST',
        body: JSON.stringify(regionData)
    });
  }

  async getAllRegions(): Promise<{ success: boolean; data: ApiRegion[] }> {
      return this.request('/workforce/location');
  }

  // --- Workforce/Region/Organization search, edit, delete ---
  // (mirrors frontend/src/features/admin/screens/ManageStructureScreen.tsx -
  // the web dashboard previously had no way to search, page, edit, or
  // delete any of these at all, just a single unpaginated create-only list.)
  // Department CRUD still exists on the backend for backward compatibility
  // but is no longer reachable from any UI flow.
  async searchWorkforce(params: { page?: number; limit?: number; search?: string } = {}): Promise<{ success: boolean; data: { workforce: ApiWorkforce[]; total: number } }> {
    const q = new URLSearchParams();
    if (params.page) q.set('page', String(params.page));
    if (params.limit) q.set('limit', String(params.limit));
    if (params.search) q.set('search', params.search);
    const qs = q.toString();
    return this.request(`/workforce/search${qs ? `?${qs}` : ''}`);
  }

  async updateWorkforce(id: number, data: { name?: string; age?: number; phone_number?: string; organization_id?: number; location_id?: number }): Promise<{ success: boolean; data: ApiWorkforce }> {
    return this.request(`/workforce/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  }

  async deleteWorkforce(id: number): Promise<{ success: boolean }> {
    return this.request(`/workforce/${id}`, { method: 'DELETE' });
  }

  async updateRegion(id: number, data: { name?: string; expression?: string }): Promise<{ success: boolean; data: ApiRegion }> {
    return this.request(`/workforce/location/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  }

  async deleteRegion(id: number): Promise<{ success: boolean }> {
    return this.request(`/workforce/location/${id}`, { method: 'DELETE' });
  }

  async searchOrganizations(params: { page?: number; limit?: number; search?: string } = {}): Promise<{ success: boolean; data: { organizations: ApiOrganization[]; total: number } }> {
    const q = new URLSearchParams();
    if (params.page) q.set('page', String(params.page));
    if (params.limit) q.set('limit', String(params.limit));
    if (params.search) q.set('search', params.search);
    const qs = q.toString();
    return this.request(`/workforce/organization/search${qs ? `?${qs}` : ''}`);
  }

  async updateOrganization(id: number, data: { name?: string; code?: string }): Promise<{ success: boolean; data: ApiOrganization }> {
    return this.request(`/workforce/organization/${id}`, { method: 'PUT', body: JSON.stringify(data) });
  }

  async deleteOrganization(id: number): Promise<{ success: boolean }> {
    return this.request(`/workforce/organization/${id}`, { method: 'DELETE' });
  }

  // Mirrors frontend/src/features/admin/screens/DepartmentMembersScreen.tsx's
  // pickAndUploadCsv - bulk-adds workforce members to one organization/branch
  // in one go. Never built on web before this (W-csv).
  async uploadWorkforceCsv(file: File, organizationId: number, locationId: number): Promise<{ success: boolean; data: ApiBulkImportJob }> {
    const formData = new FormData();
    formData.append('csvFile', file);
    formData.append('organization_id', String(organizationId));
    formData.append('location_id', String(locationId));
    return this.request('/workforce/upload', { method: 'POST', body: formData });
  }

  async getWorkforceUploadJob(jobId: number): Promise<{ success: boolean; data: ApiBulkImportJob }> {
    return this.request(`/workforce/upload/${jobId}`);
  }

  // --- Incidents ---
  async reportIncident(incidentData: {
      title?: string;
      report_type?: 'access_control' | 'surveillance' | 'crowd_control' | 'qrf' | 'traffic' | 'me' | 'gideon' | 'unit_head';
      description: string;
      incident_location: {
          address: string;
          region: string;
      };
      severity: 'critical' | 'moderate' | 'minor';
      type: string;
      media_urls: string;
      notes?: string;
  }, assignedTo?: number): Promise<{ success: boolean; data: ApiIncident }> {
      const endpoint = assignedTo ? `/incident?assigned_to=${assignedTo}` : '/incident';
      return this.request(endpoint, {
          method: 'POST',
          body: JSON.stringify(incidentData)
      });
  }
  
  async getIncidents(assignedTo?: number): Promise<{ success: boolean; data: ApiIncident[] }> {
      const endpoint = assignedTo ? `/incident?assigned_to=${assignedTo}` : '/incident';
      return this.request(endpoint);
  }

  // Matches the phone's useGetIncidentsByUserQuery (GET /incident/:userId) -
  // every incident this specific user has personally submitted.
  async getIncidentsByUser(userId: number): Promise<{ success: boolean; data: ApiIncident[] }> {
      return this.request(`/incident/${userId}`);
  }

  async updateIncidentStatus(incidentId: number, statusData: {
      // Real backend values (pkg/incident/usecase) - 'Investigating' was
      // never one of them; the detail modal offered it anyway and it did
      // nothing.
      status: 'Open' | 'In Progress' | 'Resolved' | 'Closed';
  }): Promise<{ success: boolean; message: string }> {
      return this.request(`/incident/status/${incidentId}`, {
          method: 'PUT',
          body: JSON.stringify(statusData)
      });
  }

  // Mirrors the phone app's reassign-to-role-queue action (qrf,
  // access_control, crowd_control, surveillance, traffic) - never existed on
  // web; the detail modal's "Assign To" dropdown was a non-functional stub
  // that sent assigned_to to an endpoint that ignores it (I-reassign).
  async reassignIncident(incidentId: number, role: 'qrf' | 'access_control' | 'crowd_control' | 'surveillance' | 'traffic'): Promise<{ success: boolean; data: ApiIncident }> {
      return this.request(`/incident/${incidentId}/reassign`, {
          method: 'POST',
          body: JSON.stringify({ role }),
      });
  }

  async escalateIncidentToAdmin(incidentId: number): Promise<{ success: boolean; data: ApiIncident }> {
      return this.request(`/incident/${incidentId}/escalate-admin`, { method: 'POST' });
  }

  async escalateIncidentToQRF(incidentId: number): Promise<{ success: boolean; data: ApiIncident }> {
      return this.request(`/incident/${incidentId}/escalate-qrf`, { method: 'POST' });
  }

  // The real close flow (resolution type + notes + action taken + outcome),
  // mirrors the phone's close-report action - web could previously only
  // crudely flip status to "Closed" via the bulk action, never through this
  // real endpoint (I-close).
  async closeIncidentReport(incidentId: number, data: { resolution_type: 'Resolved' | 'Transferred' | 'False Alarm'; notes: string; action_taken: string; outcome: string }): Promise<{ success: boolean; data: ApiIncident }> {
      return this.request(`/qrf/incident/${incidentId}/close`, {
          method: 'POST',
          body: JSON.stringify(data),
      });
  }

  // Mirrors the phone's add-note action - never existed on web (I-note).
  async addIncidentNote(incidentId: number, note: string): Promise<{ success: boolean; data: ApiIncident }> {
      return this.request(`/qrf/incident/${incidentId}/note`, {
          method: 'POST',
          body: JSON.stringify({ note }),
      });
  }

  // The real admin-wide export (pkg/incident GetAllIncidentsForExport) -
  // web's Export button used to just CSV-dump whatever incidents happened
  // to already be loaded client-side, never calling this, so it silently
  // ignored the backend's own status/severity/date filtering (I-export).
  async exportIncidents(params: { status?: string; severity?: string; from?: string; to?: string } = {}): Promise<{ success: boolean; data: ApiIncident[] }> {
    const q = new URLSearchParams();
    if (params.status) q.set('status', params.status);
    if (params.severity) q.set('severity', params.severity);
    if (params.from) q.set('from', params.from);
    if (params.to) q.set('to', params.to);
    const qs = q.toString();
    return this.request(`/incident/export${qs ? `?${qs}` : ''}`);
  }

  async getRecurringRiskPatterns(): Promise<{ success: boolean; data: any }> {
      return this.request('/incident/risk-patterns');
  }

  async getIncidentEscalations(): Promise<{ success: boolean; data: ApiIncident[] }> {
      return this.request('/incident/escalations');
  }

  async updateIncidentDetails(incidentId: number, detailsData: {
      status: string;
      action_taken: string;
      outcome: string;
  }): Promise<{ success: boolean; data: ApiIncident }> {
      return this.request(`/incident/details/${incidentId}`, {
          method: 'PUT',
          body: JSON.stringify(detailsData)
      });
  }

  // --- Crowd Control (dedicated endpoints, mirror frontend/src/state/features/apiSlice.ts) ---
  // Real severity escalation - actually changes incident.severity server-side,
  // unlike updateIncidentDetails which only writes a descriptive note.
  async escalateCrowdControlSeverity(incidentId: number, severity: 'minor' | 'moderate' | 'critical'): Promise<{ success: boolean; data: ApiIncident }> {
      return this.request(`/crowd_control/incident/${incidentId}/escalate-severity`, {
          method: 'POST',
          body: JSON.stringify({ severity }),
      });
  }

  // Crowd Control's own note endpoint (distinct from /qrf/incident/{id}/note,
  // which is gated to Admin/Gideon/QRF only).
  async addCrowdControlNote(incidentId: number, note: string): Promise<{ success: boolean; data: ApiIncident }> {
      return this.request(`/crowd_control/incident/${incidentId}/note`, {
          method: 'POST',
          body: JSON.stringify({ note }),
      });
  }

  // Uploads a single captured photo/video (as a base64 data URI) to S3 and
  // returns its public URL, for inclusion in a subsequent report's media_urls.
  async uploadCrowdControlMedia(media: string): Promise<{ success: boolean; data: { url: string } }> {
      return this.request('/crowd_control/media', {
          method: 'POST',
          body: JSON.stringify({ media }),
      });
  }

  // Atomic report+notify - creates the incident and fires the selected
  // broadcast notification(s) (QRF/Gideon/Admin) in one request.
  async reportCrowdControlIncident(payload: {
      type: string;
      description: string;
      severity: 'minor' | 'moderate' | 'critical';
      location: string;
      region: string;
      media_urls?: string[];
      reporting_officer?: string;
      officer_contact?: string;
      notify_qrf?: boolean;
      notify_gideon?: boolean;
      notify_admin?: boolean;
      emergency?: boolean;
  }): Promise<{ success: boolean; data: ApiIncident; metadata?: { alert_not_sent?: string } }> {
      return this.request('/crowd_control/report', {
          method: 'POST',
          body: JSON.stringify(payload),
      });
  }

  // --- QRF / Field Response (pkg/incident/api/incident_router.go "qrfRoute")
  // Shared by any field-response role (QRF, access_control, surveillance,
  // crowd_control, traffic) - none of this existed on web before; the phone
  // app's QRF module (frontend/src/features/qrf) was the only client.
  async getQRFAssignedIncidents(): Promise<{ success: boolean; data: ApiIncident[] }> {
      return this.request('/qrf/incidents/assigned');
  }

  async getQRFEscalationQueue(): Promise<{ success: boolean; data: ApiIncident[] }> {
      return this.request('/qrf/incidents/queue');
  }

  // The generic form of getQRFEscalationQueue above - incidents Gideon has
  // reassigned to a given role, not just quick_response. Matches the phone's
  // useGetRoleEscalationQueueQuery(role) (qrf/incidents/queue/:role).
  async getRoleEscalationQueue(role: string): Promise<{ success: boolean; data: ApiIncident[] }> {
      return this.request(`/qrf/incidents/queue/${role}`);
  }

  async getClosedTodayIncidents(): Promise<{ success: boolean; data: ApiClosedTodayIncident[] }> {
      return this.request('/qrf/incidents/closed-today');
  }

  async acceptIncident(incidentId: number): Promise<{ success: boolean; data: ApiIncident }> {
      return this.request(`/qrf/incident/${incidentId}/accept`, { method: 'POST' });
  }

  async releaseIncident(incidentId: number): Promise<{ success: boolean; data: ApiIncident }> {
      return this.request(`/qrf/incident/${incidentId}/release`, { method: 'POST' });
  }

  async markEnRoute(incidentId: number): Promise<{ success: boolean; data: ApiIncident }> {
      return this.request(`/qrf/incident/${incidentId}/enroute`, { method: 'POST' });
  }

  async markOnScene(incidentId: number): Promise<{ success: boolean; data: ApiIncident }> {
      return this.request(`/qrf/incident/${incidentId}/onscene`, { method: 'POST' });
  }

  async attachIncidentMedia(incidentId: number, mediaBase64: string, mediaType: 'image' | 'video'): Promise<{ success: boolean; data: ApiIncident }> {
      return this.request(`/qrf/incident/${incidentId}/media`, {
          method: 'POST',
          body: JSON.stringify({ media_base64: mediaBase64, media_type: mediaType }),
      });
  }

  // --- Blacklist ---
  // The real backend payload (pkg/blacklist/model CreateBlacklistRequest)
  // requires name, reason, and blacklist_type on every entry - the previous
  // version of this method only ever sent user_id/other_user_id, so every
  // single "Add to Blacklist" on web failed outright with a validation error
  // (BL-add).
  async addUserToBlacklist(blacklistData: {
      name: string;
      reason: string;
      blacklist_type: 'person' | 'vehicle' | 'company';
      other_user_id?: number;
      user_id?: number;
      identification?: string;
      contact?: string;
      threat_level?: 'Low' | 'Medium' | 'High' | 'Critical';
      notes?: string;
  }): Promise<{ success: boolean; data: ApiBlacklistEntry }> {
      return this.request('/blacklist', {
          method: 'POST',
          body: JSON.stringify(blacklistData)
      });
  }

  // Link a report to the person a blacklist entry is about (0 removes the link) -
  // same call as the phone's linkIncidentToBlacklist.
  async linkIncidentToBlacklist(incidentId: number, blacklistEntryId: number): Promise<{ success: boolean }> {
      return this.request(`/blacklist/incidents/${incidentId}/link`, {
          method: 'PUT',
          body: JSON.stringify({ blacklist_entry_id: blacklistEntryId }),
      });
  }

  async getBlacklistedUsers(): Promise<{ success: boolean; data: ApiBlacklistEntry[] }> {
      return this.request('/blacklist');
  }

  async checkIfUserBlacklisted(params: {
      user_id?: number;
      other_user_id?: number;
  }): Promise<{ success: boolean; data: { blacklisted: boolean } }> {
      const query = new URLSearchParams(params as any).toString();
      return this.request(`/blacklist/check?${query}`);
  }

  async removeUserFromBlacklist(id: number): Promise<{ success: boolean; message: string }> {
      return this.request(`/blacklist/${id}`, {
          method: 'DELETE'
      });
  }

  // PUT reuses the same required fields as create (name/reason/blacklist_type
  // non-blank) - pkg/blacklist/model CreateBlacklistRequest.Validate() runs
  // on update too. Blank optional fields leave the existing DB value alone.
  async updateBlacklistEntry(id: number, blacklistData: {
      name: string;
      reason: string;
      blacklist_type: 'person' | 'vehicle' | 'company';
      other_user_id?: number;
      user_id?: number;
      identification?: string;
      contact?: string;
      threat_level?: 'Low' | 'Medium' | 'High' | 'Critical';
      notes?: string;
      incident_date?: string;
      incident_location?: string;
      is_active?: boolean;
  }): Promise<{ success: boolean; data: ApiBlacklistEntry }> {
      return this.request(`/blacklist/${id}`, {
          method: 'PUT',
          body: JSON.stringify(blacklistData)
      });
  }

  async uploadBlacklistCsv(file: File): Promise<{ success: boolean; data: ApiBulkBlacklistImportJob }> {
      const formData = new FormData();
      formData.append('csvFile', file);
      return this.request('/blacklist/bulk', {
          method: 'POST',
          body: formData,
      });
  }

  async getBulkBlacklistImportJob(jobId: number): Promise<{ success: boolean; data: ApiBulkBlacklistImportJob }> {
      return this.request(`/blacklist/bulk/${jobId}`);
  }

  async searchBlacklistOtherUsers(params: { search?: string; tag?: string; limit?: number; page?: number } = {}): Promise<{ success: boolean; data: { total: number; users: ApiOtherUser[] } }> {
      const query = new URLSearchParams(params as any).toString();
      return this.request(`/blacklist/other-users/search${query ? `?${query}` : ''}`);
  }

  async createBlacklistOtherUser(otherUser: {
      name: string;
      identity: string;
      contact: string;
      tag: 'VIP' | 'regular';
      photo?: string;
      plate_number?: string;
  }): Promise<{ success: boolean; data: ApiOtherUser }> {
      return this.request('/blacklist/other-users', {
          method: 'POST',
          body: JSON.stringify(otherUser),
      });
  }
  
  // --- Shifts ---
  async createShift(shiftData: {
      start_time: string;
      end_time: string;
      assigned_personnel_id: number;
      special_duty_tag: string;
  }): Promise<{ success: boolean; data: ApiShift }> {
      return this.request('/shifts', {
          method: 'POST',
          body: JSON.stringify(shiftData)
      });
  }
  
  async modifyShiftTime(shiftId: number, timeData: {
      start_time: string;
      end_time: string;
  }): Promise<{ success: boolean; data: ApiShift }> {
      return this.request(`/shifts/${shiftId}`, {
          method: 'PUT',
          body: JSON.stringify(timeData)
      });
  }
  
  async assignShiftToPersonnel(shiftId: number, personnelData: {
      user_id: number;
  }): Promise<{ success: boolean; data: ApiShift }> {
      return this.request(`/shifts/${shiftId}/assign`, {
          method: 'PATCH',
          body: JSON.stringify(personnelData)
      });
  }
  
  async addSpecialDutyTag(shiftId: number, tagData: {
      tag: string;
  }): Promise<{ success: boolean; data: ApiShift }> {
      return this.request(`/shifts/${shiftId}/tag`, {
          method: 'PATCH',
          body: JSON.stringify(tagData)
      });
  }

  async getShiftsByUser(userId: number): Promise<{ success: boolean; data: ApiShift[]; message?: string }> {
      return this.request(`/shifts/user/${userId}`);
  }

  async startShift(shiftId: number): Promise<{ success: boolean; data: ApiShift; message?: string }> {
      return this.request(`/shifts/${shiftId}/start`, { method: 'PATCH' });
  }

  async endShift(shiftId: number): Promise<{ success: boolean; data: ApiShift; message?: string }> {
      return this.request(`/shifts/${shiftId}/end`, { method: 'PATCH' });
  }

  async getOnDutyPersonnel(): Promise<{ success: boolean; data: ApiShift[] }> {
      return this.request('/shifts/on-duty');
  }

  async getAllShifts(): Promise<{ success: boolean; data: ApiShift[] }> {
      return this.request('/shifts');
  }

  async completeShift(shiftId: number): Promise<{ success: boolean; data: ApiShift }> {
      return this.request(`/shifts/${shiftId}/complete`, { method: 'PATCH' });
  }

  async deleteShift(shiftId: number): Promise<{ success: boolean; message: string }> {
      return this.request(`/shifts/${shiftId}`, { method: 'DELETE' });
  }

  async batchCreateShifts(batchData: {
      personnel_ids: number[];
      start_time: string;
      end_time: string;
      special_duty_tag?: string;
      operation_id?: number;
  }): Promise<{ success: boolean; data: ApiShift[]; message?: string }> {
      return this.request('/shifts/batch', {
          method: 'POST',
          body: JSON.stringify(batchData),
      });
  }

  // --- Notifications ---
  async getNotifications(unreadOnly?: boolean, cleared?: boolean): Promise<{ success: boolean; data: ApiNotification[] }> {
      const qs: string[] = [];
      if (unreadOnly) qs.push('unread=true');
      if (cleared) qs.push('cleared=true');
      return this.request(qs.length ? `/notifications?${qs.join('&')}` : '/notifications');
  }

  // Each person has their own copy of every notification: clearing only hides
  // the caller's own (never deletes), a READ one only, and it can be restored.
  async dismissNotification(notificationId: number): Promise<{ success: boolean; message: string }> {
      return this.request(`/notifications/${notificationId}/dismiss`, { method: 'PATCH' });
  }
  async restoreNotification(notificationId: number): Promise<{ success: boolean; message: string }> {
      return this.request(`/notifications/${notificationId}/restore`, { method: 'PATCH' });
  }
  async clearReadNotifications(): Promise<{ success: boolean; message: string }> {
      return this.request('/notifications/clear-read', { method: 'PATCH' });
  }
  // Admin only: takes a test or mistaken broadcast away from EVERYONE's list.
  async removeBroadcastForEveryone(broadcastId: number): Promise<{ success: boolean; message: string }> {
      return this.request(`/broadcast/${broadcastId}/everyone`, { method: 'DELETE' });
  }

  async markNotificationRead(notificationId: number): Promise<{ success: boolean; data: ApiNotification }> {
      return this.request(`/notifications/${notificationId}/read`, { method: 'PATCH' });
  }

  async markAllNotificationsRead(): Promise<{ success: boolean; message: string }> {
      return this.request('/notifications/read-all', { method: 'PATCH' });
  }

  // Registers/updates this device's push token - same endpoint the phone
  // app's requestPushToken() posts to, with platform: 'web' for a browser
  // (see web/src/utils/webPush.ts's requestWebPushPermission()).
  async registerPushToken(data: { token: string; platform: 'web' | 'ios' | 'android' }): Promise<{ success: boolean; message: string }> {
      return this.request('/notifications/push-token', {
        method: 'POST',
        body: JSON.stringify(data),
      });
  }

  // --- Team Chat ---
  async getChatUsers(): Promise<{ success: boolean; data: ApiChatParticipant[] }> {
      return this.request('/chat/users');
  }

  async getChatConversations(): Promise<{ success: boolean; data: ApiChatConversation[] }> {
      return this.request('/chat/conversations');
  }

  async createDirectChat(userId: number): Promise<{ success: boolean; data: ApiChatConversation }> {
      return this.request('/chat/direct', {
          method: 'POST',
          body: JSON.stringify({ user_id: userId }),
      });
  }

  async createGroupChat(groupData: { name: string; user_ids: number[]; operation_id?: number }): Promise<{ success: boolean; data: ApiChatConversation }> {
      return this.request('/chat/groups', {
          method: 'POST',
          body: JSON.stringify(groupData),
      });
  }

  async getChatMessages(conversationId: number): Promise<{ success: boolean; data: ApiChatMessage[] }> {
      return this.request(`/chat/conversations/${conversationId}/messages`);
  }

  async sendChatMessage(conversationId: number, message: string): Promise<{ success: boolean; data: ApiChatMessage }> {
      return this.request(`/chat/conversations/${conversationId}/messages`, {
          method: 'POST',
          body: JSON.stringify({ message }),
      });
  }

  async markChatConversationRead(conversationId: number): Promise<{ success: boolean }> {
      return this.request(`/chat/conversations/${conversationId}/read`, { method: 'POST' });
  }

  // Removes the chat from the signed-in person's OWN list only; nobody else's copy changes.
  async deleteChatConversation(conversationId: number): Promise<{ success: boolean }> {
      return this.request(`/chat/conversations/${conversationId}`, { method: 'DELETE' });
  }

  // --- Traffic Control ---
  async createParkingZone(zoneData: {
      name: string;
      address: string;
      location?: {
          longitude: number;
          latitude: number;
      };
      capacity: number;
  }): Promise<{ success: boolean; data: ApiParkingZone }> {
      return this.request('/traffic_control/parking_zones', {
          method: 'POST',
          body: JSON.stringify(zoneData)
      });
  }
  
  async checkPlate(plateNumber: string): Promise<{ success: boolean; data: ApiOtherUser }> {
      return this.request(`/traffic_control/plate/${plateNumber}`);
  }
  
  async getAllParkingZones(): Promise<{ success: boolean; data: ApiParkingZone[] }> {
      return this.request('/traffic_control/parking_zones');
  }
  
  async assignParkingZone(assignmentData: {
      zone_id: number;
      other_user_id: number;
  }): Promise<{ success: boolean; data: ApiParkingAssignment }> {
      return this.request('/traffic_control/assignments', {
          method: 'POST',
          body: JSON.stringify(assignmentData)
      });
  }
  
  async updateParkingAssignment(assignmentId: number): Promise<{ success: boolean; data: ApiParkingAssignment }> {
      return this.request(`/traffic_control/assignments/${assignmentId}`, {
          method: 'PUT',
          body: JSON.stringify({})
      });
  }
  
  async registerVehicle(vehicleData: {
      plate_number: string;
      make: string;
      model: string;
      color: string;
  }): Promise<{ success: boolean; data: ApiVehicleRegistration }> {
      return this.request('/traffic_control/vehicles', {
          method: 'POST',
          body: JSON.stringify(vehicleData)
      });
  }
  
  async getAllVehicles(): Promise<{ success: boolean; data: ApiVehicleRegistration[] }> {
      return this.request('/traffic_control/vehicles');
  }
  
  async attachOwnerToVehicle(vehicleId: number, ownerData: {
      owner_id: number;
  }): Promise<{ success: boolean; data: ApiVehicleRegistration }> {
      return this.request(`/traffic_control/vehicles/${vehicleId}/owner`, {
          method: 'PATCH',
          body: JSON.stringify(ownerData)
      });
  }
  
  async updateZoneCapacity(zoneId: number, capacityData: {
      capacity: number;
  }): Promise<{ success: boolean; data: ApiParkingZone }> {
      return this.request(`/traffic_control/parking_zones/${zoneId}/capacity`, {
          method: 'PATCH',
          body: JSON.stringify(capacityData)
      });
  }
  
  // The officers on a zone say how many cars are parked there now (auto-marks it full at capacity).
  async updateZoneCount(zoneId: number, data: { count: number; note?: string }): Promise<{ success: boolean; data: ApiParkingZone }> {
      return this.request(`/traffic_control/parking_zones/${zoneId}/count`, { method: 'POST', body: JSON.stringify(data) });
  }
  // Marks a zone full; route_to optionally names the zones to send cars to (empty = every zone with room).
  async markZoneFull(zoneId: number, data: { note?: string; route_to?: number[] }): Promise<{ success: boolean; data: ApiParkingZone }> {
      return this.request(`/traffic_control/parking_zones/${zoneId}/full`, { method: 'POST', body: JSON.stringify(data) });
  }
  async reopenZone(zoneId: number, data: { note?: string; count?: number }): Promise<{ success: boolean; data: ApiParkingZone }> {
      return this.request(`/traffic_control/parking_zones/${zoneId}/reopen`, { method: 'POST', body: JSON.stringify(data) });
  }
  async getZoneHistory(zoneId: number): Promise<{ success: boolean; data: ApiZoneLog[] }> {
      return this.request(`/traffic_control/parking_zones/${zoneId}/history`);
  }

  async setZoneOpenStatus(zoneId: number, openData: {
      open: boolean;
  }): Promise<{ success: boolean; data: ApiParkingZone }> {
      return this.request(`/traffic_control/parking_zones/${zoneId}/open`, {
          method: 'PATCH',
          body: JSON.stringify(openData)
      });
  }

  // --- Zone Officer Assignment (frontend/src/features/traffic_unit/screens/
  // AssignZoneOfficersScreen.tsx - assign/remove which Traffic Unit officers
  // cover which parking zone; Team Lead-only server-side) ---
  async getEligibleZoneOfficers(): Promise<{ success: boolean; data: Partial<ApiUser>[] }> {
      return this.request('/traffic_control/officers/eligible');
  }

  // Matches the phone's useGetMyZoneAssignmentQuery - the signed-in
  // officer's own zone, shown as the "My Zone" card on TrafficControlScreen.
  async getMyZoneAssignment(): Promise<{ success: boolean; data: ApiZoneOfficerAssignment | null }> {
      return this.request('/traffic_control/officers/my-zone');
  }

  async getZoneOfficers(zoneId: number): Promise<{ success: boolean; data: ApiZoneOfficerAssignment[] }> {
      return this.request(`/traffic_control/parking_zones/${zoneId}/officers`);
  }

  async assignZoneOfficer(zoneId: number, officerId: number): Promise<{ success: boolean; data: ApiZoneOfficerAssignment }> {
      return this.request(`/traffic_control/parking_zones/${zoneId}/officers`, {
          method: 'POST',
          body: JSON.stringify({ officer_id: officerId }),
      });
  }

  async removeZoneOfficer(zoneId: number, officerId: number): Promise<{ success: boolean; message: string }> {
      return this.request(`/traffic_control/parking_zones/${zoneId}/officers/${officerId}`, {
          method: 'DELETE',
      });
  }

  // --- VIP Vehicles (access_control/vip-vehicles - distinct from VIP Passes,
  // which are badges for people; these are the traffic_unit's VIP vehicle
  // registry with its own entry/exit/block flow) ---
  async getVipVehicles(): Promise<{ success: boolean; data: ApiVipVehicle[] }> {
      return this.request('/access_control/vip-vehicles');
  }

  async getVipVehicleById(id: number): Promise<{ success: boolean; data: ApiVipVehicle }> {
      return this.request(`/access_control/vip-vehicles/${id}`);
  }

  async createVipVehicle(data: ApiCreateVipVehiclePayload): Promise<{ success: boolean; data: ApiVipVehicle }> {
      return this.request('/access_control/vip-vehicles', {
          method: 'POST',
          body: JSON.stringify(data)
      });
  }

  async updateVipVehicle(id: number, data: Partial<ApiCreateVipVehiclePayload>): Promise<{ success: boolean; data: ApiVipVehicle }> {
      return this.request(`/access_control/vip-vehicles/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(data)
      });
  }

  async deleteVipVehicle(id: number): Promise<{ success: boolean; message: string }> {
      return this.request(`/access_control/vip-vehicles/${id}`, {
          method: 'DELETE'
      });
  }

  async getVipVehicleActivities(id: number): Promise<{ success: boolean; data: Array<{ id: number; activity_type: string; gate?: string; notes?: string; created_at: string }> }> {
      return this.request(`/access_control/vip-vehicles/${id}/activities`);
  }

  async markVipVehicleEntry(id: number, payload?: { gate?: string; notes?: string; location?: string }): Promise<{ success: boolean; data: ApiVipVehicle }> {
      return this.request(`/access_control/vip-vehicles/${id}/entry`, {
          method: 'POST',
          body: JSON.stringify(payload || {})
      });
  }

  async markVipVehicleExit(id: number, payload?: { gate?: string; notes?: string; location?: string }): Promise<{ success: boolean; data: ApiVipVehicle }> {
      return this.request(`/access_control/vip-vehicles/${id}/exit`, {
          method: 'POST',
          body: JSON.stringify(payload || {})
      });
  }

  async blockVipVehicle(id: number, reason?: string): Promise<{ success: boolean; data: ApiVipVehicle }> {
      return this.request(`/access_control/vip-vehicles/${id}/block`, {
          method: 'POST',
          body: JSON.stringify({ reason })
      });
  }

  async unblockVipVehicle(id: number): Promise<{ success: boolean; data: ApiVipVehicle }> {
      return this.request(`/access_control/vip-vehicles/${id}/unblock`, {
          method: 'POST'
      });
  }

  // --- VIP Members (access_control/vip-members - the real VIP directory;
  // see ApiVipMember above for why this is distinct from VIP Passes) ---
  async getAllVipMembers(): Promise<{ success: boolean; data: ApiVipMember[] }> {
      return this.request('/access_control/vip-members');
  }

  async searchVipMembers(params?: { page?: number; limit?: number; search?: string }): Promise<{ success: boolean; data: { vip_members: ApiVipMember[]; total: number } }> {
      const query = new URLSearchParams();
      if (params?.page) query.append('page', String(params.page));
      if (params?.limit) query.append('limit', String(params.limit));
      if (params?.search) query.append('search', params.search);
      const qs = query.toString();
      return this.request(`/access_control/vip-members/search${qs ? `?${qs}` : ''}`);
  }

  async getVipMemberById(id: number): Promise<{ success: boolean; data: ApiVipMember }> {
      return this.request(`/access_control/vip-members/${id}`);
  }

  async createVipMember(data: ApiCreateVipMemberPayload): Promise<{ success: boolean; data: ApiVipMember }> {
      return this.request('/access_control/vip-members', {
          method: 'POST',
          body: JSON.stringify(data)
      });
  }

  async updateVipMember(id: number, data: Partial<ApiCreateVipMemberPayload>): Promise<{ success: boolean; data: ApiVipMember }> {
      return this.request(`/access_control/vip-members/${id}`, {
          method: 'PUT',
          body: JSON.stringify(data)
      });
  }

  async deleteVipMember(id: number): Promise<{ success: boolean; message: string }> {
      return this.request(`/access_control/vip-members/${id}`, {
          method: 'DELETE'
      });
  }

  async flagVipMember(id: number, reason?: string): Promise<{ success: boolean; data: ApiVipMember }> {
      return this.request(`/access_control/vip-members/${id}/flag`, {
          method: 'POST',
          body: JSON.stringify({ reason: reason || '' })
      });
  }

  async unflagVipMember(id: number): Promise<{ success: boolean; data: ApiVipMember }> {
      return this.request(`/access_control/vip-members/${id}/unflag`, {
          method: 'POST'
      });
  }

  async checkInVipMember(id: number): Promise<{ success: boolean; data: ApiVipVisit }> {
      return this.request(`/access_control/vip-members/${id}/check-in`, {
          method: 'POST'
      });
  }

  async checkOutVipMember(id: number): Promise<{ success: boolean; data: ApiVipVisit }> {
      return this.request(`/access_control/vip-members/${id}/check-out`, {
          method: 'POST'
      });
  }

  async getVipVisitHistory(id: number): Promise<{ success: boolean; data: ApiVipVisit[] }> {
      return this.request(`/access_control/vip-members/${id}/visits`);
  }

  // --- Incident Media Upload (mirrors phone's uploadIncidentMedia) ---
  async uploadIncidentMedia(data: { media: string }): Promise<{ success: boolean; url: string }> {
      return this.request('/incident/media', {
          method: 'POST',
          body: JSON.stringify(data)
      });
  }

  // --- Leadership (what the current user leads right now - used to decide
  // whether to show lead-only actions like Create Zone / Assign Zone
  // Officers; the backend enforces the real check regardless) ---
  async getMyLeadershipDashboard(): Promise<{ success: boolean; data: ApiLeadershipGroup[] }> {
      return this.request('/incident/my-leadership');
  }
  // Every operation+role group the caller is rostered on (lead or plain
  // member) with its members - no incidents.
  // Incidents filed by anyone the caller currently leads (Team Lead).
  async getIncidentsByTeamLead(): Promise<{ success: boolean; data: ApiIncident[] }> {
      return this.request('/incident/my-team');
  }

  async getMyTeammates(): Promise<{ success: boolean; data: ApiLeadershipGroup[] }> {
      return this.request('/incident/my-teammates');
  }
  // M&E / Admin only: the M&E team and every team on every running operation (names, read-only).
  async getOversightTeams(): Promise<{ success: boolean; data: ApiOversightTeams }> {
      return this.request('/incident/oversight-teams');
  }

  // --- Operation map: venue circle, people (with names) and incidents ---
  async getOperationMap(operationId: number): Promise<{ success: boolean; data: ApiOperationMap; message?: string }> {
      return this.request(`/operation-map/${operationId}`);
  }

  async getNearestResponders(incidentId: number): Promise<{ success: boolean; data: ApiNearestResponders; message?: string }> {
      return this.request(`/operation-map/incident/${incidentId}/nearest`);
  }

  async findPerson(query: string): Promise<{ success: boolean; data: ApiFoundPerson[]; message?: string }> {
      return this.request('/operation-map/find?q=' + encodeURIComponent(query));
  }

  async getOperationTrail(operationId: number, userId: number, minutes: number): Promise<{ success: boolean; data: ApiOperationTrail; message?: string }> {
      return this.request(`/operation-map/${operationId}/trail/${userId}${minutes > 0 ? `?minutes=${minutes}` : ''}`);
  }

  // --- Routine checks: a status (ok / issue) + notes sent any time; an issue
  // alerts the operation's Gideon ---
  async getRoutineChecks(params: { operationId?: number; day?: string; status?: string } = {}): Promise<{ success: boolean; data: ApiRoutineCheck[] }> {
      const qs = new URLSearchParams();
      if (params.operationId) qs.set('operation_id', String(params.operationId));
      if (params.day) qs.set('day', params.day);
      if (params.status) qs.set('status', params.status);
      const q = qs.toString();
      return this.request(q ? `/routine-checks?${q}` : '/routine-checks');
  }
  // KSF Guide (rule-based how-to helper, not AI)
  async getGuideMe(): Promise<{ success: boolean; data: ApiGuideMe }> {
      return this.request('/guide/me');
  }

  async getGuideTopic(id: string): Promise<{ success: boolean; data: ApiGuideTopic }> {
      return this.request(`/guide/topics/${encodeURIComponent(id)}`);
  }

  async askGuide(q: string): Promise<{ success: boolean; data: ApiGuideAskResult }> {
      return this.request(`/guide/ask?q=${encodeURIComponent(q)}`);
  }

  async saveGuideQuestion(payload: { text: string; send_to?: 'team_lead' | 'admin' }): Promise<{ success: boolean; message?: string; data: { id: number; sent_to_people: number } }> {
      return this.request('/guide/questions', { method: 'POST', body: JSON.stringify(payload) });
  }

  async getAnalyticsOverview(params: ApiAnalyticsParams): Promise<{ success: boolean; data: ApiAnalyticsOverview }> {
      const q = new URLSearchParams();
      q.set('period', params.period);
      if (params.period === 'custom') { q.set('from', params.from || ''); q.set('to', params.to || ''); }
      if (params.operationId) q.set('operation_id', String(params.operationId));
      if (params.role) q.set('role', params.role);
      return this.request(`/analytics/overview?${q.toString()}`);
  }

  // ---- Inventory (the Guardian). No money anywhere.
  private invQs(params: Record<string, string | number | undefined>): string {
      const q = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '' && v !== 0) q.set(k, String(v)); });
      const s = q.toString();
      return s ? `?${s}` : '';
  }
  async inventoryItems(search?: string, category?: string): Promise<{ success: boolean; data: ApiInventoryItem[] }> {
      return this.request(`/inventory/items${this.invQs({ search, category })}`);
  }
  async inventoryAddStock(body: { name: string; quantity: number; kind?: string; category?: string; location?: string; min_level?: number; price_naira?: string; supplier?: string; invoice?: string; bought_on?: string }): Promise<{ success: boolean; message?: string; data: { message: string; items: ApiInventoryItem[]; move_ids: number[] } }> {
      return this.request('/inventory/stock', { method: 'POST', body: JSON.stringify(body) });
  }
  async inventoryIssue(body: { name?: string; item_id?: number; quantity: number; holder_type: 'user' | 'operation'; holder_id: number; operation_id?: number; due_at?: string; note?: string }): Promise<{ success: boolean; message?: string; data: ApiInventoryResult }> {
      return this.request('/inventory/issue', { method: 'POST', body: JSON.stringify(body) });
  }
  async inventoryReturn(body: { name?: string; item_id?: number; quantity: number; holder_type: 'user' | 'operation'; holder_id: number; operation_id?: number; condition?: string; note?: string }): Promise<{ success: boolean; message?: string; data: ApiInventoryResult }> {
      return this.request('/inventory/return', { method: 'POST', body: JSON.stringify(body) });
  }
  async inventoryPeople(search?: string, holding?: boolean): Promise<{ success: boolean; data: ApiInventoryPerson[] }> {
      return this.request(`/inventory/people${this.invQs({ search, holding: holding ? 1 : undefined })}`);
  }
  async inventoryPerson(id: number): Promise<{ success: boolean; data: ApiInventoryPersonView }> {
      return this.request(`/inventory/people/${id}`);
  }
  async inventoryHandOutOptions(): Promise<{ success: boolean; data: ApiInventoryHandOutOptions }> {
      return this.request('/inventory/handout-options');
  }
  async inventoryHandOut(userId: number, body: { lines: { item_id?: number; name?: string; quantity: number }[]; due_at?: string; operation_id?: number; note?: string; in_person?: boolean }): Promise<{ success: boolean; message?: string; data: ApiInventoryResult }> {
      return this.request(`/inventory/people/${userId}/handout`, { method: 'POST', body: JSON.stringify(body) });
  }
  async inventoryReturnMany(userId: number, body: { lines: { item_id: number; quantity: number; operation_id?: number }[]; condition?: string; note?: string }): Promise<{ success: boolean; message?: string; data: ApiInventoryResult }> {
      return this.request(`/inventory/people/${userId}/return`, { method: 'POST', body: JSON.stringify(body) });
  }
  async inventoryLost(body: { item_id: number; quantity: number; holder_type: 'user'; holder_id: number; operation_id?: number; note?: string }): Promise<{ success: boolean; message?: string; data: ApiInventoryResult }> {
      return this.request('/inventory/lost', { method: 'POST', body: JSON.stringify(body) });
  }
  async inventoryUndo(moveId: number): Promise<{ success: boolean; message?: string }> {
      return this.request(`/inventory/moves/${moveId}/undo`, { method: 'POST' });
  }
  // Fix count: the real number in the store for a counted item, with the reason. Undo works for 10 minutes (move_id).
  async inventorySetCount(id: number, count: number, reason: string): Promise<{ success: boolean; message?: string; data: { message: string; old: number; new: number; move_id?: number } }> {
      return this.request(`/inventory/items/${id}/set-count`, { method: 'POST', body: JSON.stringify({ count, reason }) });
  }
  // The recent purchases noted on Add stock (reference only, not in Finance).
  async inventoryPurchases(id: number): Promise<{ success: boolean; data: ApiInventoryPurchase[] }> {
      return this.request(`/inventory/items/${id}/purchases`);
  }
  // Retire ("delete"): hides an item, the history stays. HTTP 409 with data.needs_confirm means the store still has some:
  // ask the person once more, then call again with confirmStock true.
  async inventoryRetire(id: number, reason: string, confirmStock?: boolean): Promise<{ success: boolean; message?: string; data: { message: string; hidden: number } }> {
      return this.request(`/inventory/items/${id}/retire`, { method: 'POST', body: JSON.stringify({ reason, confirm_stock: confirmStock ? true : undefined }) });
  }
  async inventoryRestore(id: number): Promise<{ success: boolean; message?: string; data: { message: string; hidden: number } }> {
      return this.request(`/inventory/items/${id}/restore`, { method: 'POST' });
  }
  async inventoryRetired(): Promise<{ success: boolean; data: ApiInventoryRetired[] }> {
      return this.request('/inventory/items/retired');
  }
  async inventoryHolders(name?: string, operationId?: number): Promise<{ success: boolean; data: ApiInventoryHolder[] }> {
      return this.request(`/inventory/holders${this.invQs({ name, operation_id: operationId })}`);
  }
  async inventoryAttention(): Promise<{ success: boolean; data: ApiInventoryAttention }> {
      return this.request('/inventory/attention');
  }
  async inventoryRequests(status?: string): Promise<{ success: boolean; data: ApiInventoryRequest[] }> {
      return this.request(`/inventory/requests${this.invQs({ status })}`);
  }
  async inventoryDecide(id: number, approve: boolean, note?: string, handToRequester?: boolean): Promise<{ success: boolean; message?: string; data: { message: string } }> {
      return this.request(`/inventory/requests/${id}/decide`, { method: 'POST', body: JSON.stringify({ approve, note, hand_to_requester: !!handToRequester }) });
  }
  async inventoryReadiness(operationId: number): Promise<{ success: boolean; message?: string; data: ApiInventoryReadiness }> {
      return this.request(`/inventory/readiness/${operationId}`);
  }
  async inventoryCollectBack(operationId: number, chase: boolean): Promise<{ success: boolean; message?: string; data: ApiInventoryChase }> {
      return this.request(`/inventory/collect-back/${operationId}`, { method: 'POST', body: JSON.stringify({ chase }) });
  }
  async inventoryPatterns(): Promise<{ success: boolean; data: string[] }> {
      return this.request('/inventory/patterns');
  }
  async inventoryForecast(name: string): Promise<{ success: boolean; message?: string; data: { message: string } }> {
      return this.request(`/inventory/forecast${this.invQs({ name })}`);
  }
  // Request equipment (any field officer on an operation). The server decides who may ask.
  async inventoryRequestOptions(): Promise<{ success: boolean; data: { operations: { id: number; name: string; status: string }[]; items: string[] } }> {
      return this.request('/inventory/request-options');
  }
  async inventoryMyRequests(): Promise<{ success: boolean; data: ApiInventoryRequest[] }> {
      return this.request('/inventory/requests?mine=1');
  }
  async inventoryAsk(body: { operation_id: number; lines: { name: string; quantity: number }[]; note?: string }): Promise<{ success: boolean; message?: string; data: ApiInventoryRequest }> {
      return this.request('/inventory/requests', { method: 'POST', body: JSON.stringify(body) });
  }
  // The requester says the equipment left with the operation arrived (one time).
  async inventoryReceived(id: number, note?: string): Promise<{ success: boolean; message?: string; data: ApiInventoryRequest }> {
      return this.request(`/inventory/requests/${id}/received`, { method: 'POST', body: JSON.stringify({ note: note || '' }) });
  }
  async inventoryPending(): Promise<{ success: boolean; data: { move_id: number; text: string; at: string }[] }> {
      return this.request('/inventory/pending');
  }
  async inventoryConfirm(moveId: number, body: { unlock_method: 'biometric' | 'pin'; latitude?: number; longitude?: number }): Promise<{ success: boolean; message?: string }> {
      return this.request(`/inventory/handover/${moveId}/confirm`, { method: 'POST', body: JSON.stringify(body) });
  }

  // Admin: forget a person's registered check-in phone (they got a new one).
  async resetCheckInPhone(userId: number): Promise<{ success: boolean; message?: string }> {
      return this.request(`/attendance/devices/${userId}/reset`, { method: 'POST' });
  }

  // Admin: is this person's check-in phone registered, and since when (never the phone's id).
  async getCheckInPhone(userId: number): Promise<{ success: boolean; data: ApiCheckInPhone; message?: string }> {
      return this.request(`/attendance/devices/${userId}`);
  }

  async sendAssistantMessage(payload: ApiAssistantRequest): Promise<{ success: boolean; data: ApiAssistantResponse }> {
      return this.request('/assistant/message', { method: 'POST', body: JSON.stringify(payload) });
  }

  // ---- Admin Insights (charts, trends, forecasts)
  async getInsightsMetrics(): Promise<{ success: boolean; data: ApiInsightsMetric[] }> {
      return this.request('/insights/metrics');
  }

  async getInsightsChart(query: ApiInsightsQuery): Promise<{ success: boolean; data: ApiInsightsChart; message?: string }> {
      return this.request('/insights/chart', { method: 'POST', body: JSON.stringify(query) });
  }

  async getInsightsOverview(period = '30d'): Promise<{ success: boolean; data: { charts: ApiInsightsChart[] } }> {
      return this.request(`/insights/overview?period=${encodeURIComponent(period)}`);
  }

  async getRoutineCheckAskOptions(): Promise<{ success: boolean; data: ApiRoutineCheckAskOption[] }> {
      return this.request('/routine-checks/requests/options');
  }

  async getRoutineCheckRequests(): Promise<{ success: boolean; data: ApiRoutineCheckRequest[] }> {
      return this.request('/routine-checks/requests');
  }

  async createRoutineCheckRequest(payload: { operation_id: number; scope: 'person' | 'team' | 'everyone'; user_id?: number; message?: string }): Promise<{ success: boolean; data: ApiRoutineCheckRequest; message?: string }> {
      return this.request('/routine-checks/requests', { method: 'POST', body: JSON.stringify(payload) });
  }

  async createRoutineCheck(payload: { operation_id?: number; status: 'ok' | 'issue'; notes: string }): Promise<{ success: boolean; data: ApiRoutineCheck; message?: string }> {
      return this.request('/routine-checks', { method: 'POST', body: JSON.stringify(payload) });
  }

  // --- Presence: the app says "I'm open" about once a minute; the server counts
  // a person online for 3 minutes after their last beat ---
  async sendHeartbeat(): Promise<{ success: boolean }> {
      return this.request('/presence/heartbeat', { method: 'POST' });
  }
  async getOnlineUserIds(): Promise<{ success: boolean; data: number[] }> {
      return this.request('/presence/online');
  }
  async getLastActive(): Promise<{ success: boolean; data: Record<string, number> }> {
      return this.request('/presence/last-active');
  }

  // --- Attendance: check-in / check-out with time and location (one per
  // person per operation per day; the server enforces it) ---
  async getMyAttendance(): Promise<{ success: boolean; data: ApiAttendanceStatus }> {
      return this.request('/attendance/me');
  }
  async getAttendance(params: { operationId?: number; day?: string } = {}): Promise<{ success: boolean; data: ApiAttendanceRecord[] }> {
      const qs = new URLSearchParams();
      if (params.operationId) qs.set('operation_id', String(params.operationId));
      if (params.day) qs.set('day', params.day);
      const q = qs.toString();
      return this.request(q ? `/attendance?${q}` : '/attendance');
  }
  async attendanceCheckIn(payload: ApiAttendanceCheckPayload): Promise<{ success: boolean; data: ApiAttendanceRecord; message?: string }> {
      return this.request('/attendance/check-in', { method: 'POST', body: JSON.stringify(payload) });
  }
  async attendanceCheckOut(payload: ApiAttendanceCheckPayload): Promise<{ success: boolean; data: ApiAttendanceRecord; message?: string }> {
      return this.request('/attendance/check-out', { method: 'POST', body: JSON.stringify(payload) });
  }

  // --- Lost and Found ---
  async createLostAndFoundItem(itemData: {
      address: { name: string };
      description: string;
      type: string;
      photo: string;
  }): Promise<{ success: boolean; data: ApiLostAndFoundItem }> {
      return this.request('/lost_and_found', {
          method: 'POST',
          body: JSON.stringify(itemData)
      });
  }
  
  async getLostAndFoundItems(params: { limit?: number } = {}): Promise<{ success: boolean; data: ApiLostAndFoundItem[]; metadata: any }> {
      const qs = params.limit ? `?limit=${params.limit}` : '';
      return this.request(`/lost_and_found${qs}`);
  }
  
  async getLostAndFoundItemById(id: number): Promise<{ success: boolean; data: ApiLostAndFoundItem }> {
      return this.request(`/lost_and_found/${id}`);
  }
  
  async claimLostAndFoundItem(id: number, claim: { name: string; phone: string }): Promise<any> {
      return this.request(`/lost_and_found/${id}/claim`, {
          method: 'POST',
          body: JSON.stringify(claim),
      });
  }

  // --- Mock Dashboard APIs ---
  async getDashboardStats(): Promise<{ success: boolean; data: ApiDashboardStats }> {
    return this.request('/dashboard/stats');
  }

  async getSystemStatus(): Promise<{ success: boolean; data: ApiSystemStatus[] }> {
    return this.request('/dashboard/system-status');
  }

  async getRecentActivity(): Promise<{ success: boolean; data: ApiRecentActivity[] }> {
    return this.request('/dashboard/recent-activity');
  }

  // --- Mock Surveillance APIs ---
  async getCameras(): Promise<{ success: boolean; data: ApiCamera[] }> {
    return this.request('/surveillance/cameras');
  }

  async getAlerts(): Promise<{ success: boolean; data: ApiAlert[] }> {
    return this.request('/surveillance/alerts');
  }

  // --- Mock Access Control APIs (Legacy support) ---
  async getAccessEntries(params?: {
    limit?: number;
    status?: string;
    entryPoint?: string;
  }): Promise<{ success: boolean; data: ApiAccessEntry[] }> {
    const query = new URLSearchParams(params as any).toString();
    return this.request(`/access-control/entries?${query}`);
  }

  async getBadges(params?: {
    limit?: number;
    status?: string;
    department?: string;
  }): Promise<{ success: boolean; data: ApiBadge[] }> {
    const query = new URLSearchParams(params as any).toString();
    return this.request(`/access-control/badges?${query}`);
  }

  async getVehicles(params?: {
    limit?: number;
    status?: string;
  }): Promise<{ success: boolean; data: ApiVehicle[] }> {
    const query = new URLSearchParams(params as any).toString();
    return this.request(`/access-control/vehicles?${query}`);
  }
  
  // --- Helper Methods ---
  setToken(token: string) {
    this.token = token;
  }

  clearToken() {
    this.token = null;
  }
}

// Export singleton instance
export const apiClient = new ApiClient();

// --- Export individual API groups ---

export const authApi = {
  login: (credentials: Parameters<ApiClient['login']>[0]) => apiClient.login(credentials),
  getAllRoles: () => apiClient.getAllRoles(),
};

export const adminApi = {
  createUserAndAssignRole: (userData: Parameters<ApiClient['createUserAndAssignRole']>[0]) =>
    apiClient.createUserAndAssignRole(userData),
  getAllUsers: () => apiClient.getAllUsers(),
  getAdminAnalytics: () => apiClient.getAdminAnalytics(),
  getAdminUserCounts: () => apiClient.getAdminUserCounts(),
  searchUsers: (params?: Parameters<ApiClient['searchUsers']>[0]) => apiClient.searchUsers(params),
  getUserById: (userId: number) => apiClient.getUserById(userId),
  updateUser: (userId: number, userData: Parameters<ApiClient['updateUser']>[1]) =>
    apiClient.updateUser(userId, userData),
  deleteUser: (userId: number) => apiClient.deleteUser(userId),
  resetUserPassword: (userId: number) => apiClient.resetUserPassword(userId),
  assignRoleHead: (roleId: number, userId: number) => apiClient.assignRoleHead(roleId, userId),
  removeRoleHead: (roleId: number) => apiClient.removeRoleHead(roleId),
  getUserLocationHistory: (userId: number, limit?: number) => apiClient.getUserLocationHistory(userId, limit),
  updateUserRoles: (userId: number, roles: number[]) => apiClient.updateUserRoles(userId, roles),
  changePassword: (passwordData: Parameters<ApiClient['changePassword']>[0]) =>
    apiClient.changePassword(passwordData),
  editOtherUser: (userId: number, userData: Parameters<ApiClient['editOtherUser']>[1]) =>
    apiClient.editOtherUser(userId, userData),
  createNonWorkforceUser: (userData: Parameters<ApiClient['createNonWorkforceUser']>[0]) =>
    apiClient.createNonWorkforceUser(userData),
  getAllSpecialUsers: (params?: Parameters<ApiClient['getAllSpecialUsers']>[0]) =>
    apiClient.getAllSpecialUsers(params),
  uploadCsvForUsers: (file: File) => apiClient.uploadCsvForUsers(file),
  getAuditLogs: (userId: number) => apiClient.getAuditLogs(userId),
  getAllAuditLogs: (params?: Parameters<ApiClient['getAllAuditLogs']>[0]) => apiClient.getAllAuditLogs(params),
  uploadUsersCsv: (file: File) => apiClient.uploadUsersCsv(file),
  getBulkImportJob: (jobId: number) => apiClient.getBulkImportJob(jobId),
  createTrainingMaterial: (materialData: Parameters<ApiClient['createTrainingMaterial']>[0]) => 
    apiClient.createTrainingMaterial(materialData),
  getAdminTrainingMaterials: () => apiClient.getAdminTrainingMaterials(),
  getUsersLocations: () => apiClient.getUsersLocations(),
};

export const unitsApi = {
  createUnit: (unitData: Parameters<ApiClient['createUnit']>[0]) => apiClient.createUnit(unitData),
  getAllUnits: () => apiClient.getAllUnits(),
  getUnitTypes: () => apiClient.getUnitTypes(),
  attachUnitToUser: (unitData: Parameters<ApiClient['attachUnitToUser']>[0]) =>
    apiClient.attachUnitToUser(unitData),
  editUnit: (unitData: Parameters<ApiClient['editUnit']>[0]) =>
    apiClient.editUnit(unitData),
  deleteUnit: (unitId: number) => apiClient.deleteUnit(unitId),
  createSubUnit: (subUnitData: Parameters<ApiClient['createSubUnit']>[0]) =>
    apiClient.createSubUnit(subUnitData),
  getAllSubUnits: () => apiClient.getAllSubUnits(),
  attachSubUnitToUser: (subUnitData: Parameters<ApiClient['attachSubUnitToUser']>[0]) =>
    apiClient.attachSubUnitToUser(subUnitData),
  removeUserFromUnit: (userId: number, unitId: number) => 
    apiClient.request<{ success: boolean; message: string }>(`/units/user/${userId}/${unitId}`, {
      method: 'DELETE'
    }),

  removeUserFromSubUnit: (userId: number, subUnitId: number) => 
    apiClient.request<{ success: boolean; message: string }>(`/units/subunit-user/${userId}/${subUnitId}`, {
      method: 'DELETE'
    }),
  editSubUnit: (subUnitData: Parameters<ApiClient['editSubUnit']>[0]) =>
    apiClient.editSubUnit(subUnitData),
  deleteSubUnit: (subUnitId: number) => apiClient.deleteSubUnit(subUnitId),
};

export const operationsApi = {
  createZone: (zoneData: Parameters<ApiClient['createZone']>[0]) => apiClient.createZone(zoneData),
  getAllZones: () => apiClient.getAllZones(),
  makeZoneRestrictedOrNot: (zoneId: number, restrictedData: Parameters<ApiClient['makeZoneRestrictedOrNot']>[1]) =>
    apiClient.makeZoneRestrictedOrNot(zoneId, restrictedData),
  createOperation: (operationData: Parameters<ApiClient['createOperation']>[0]) =>
    apiClient.createOperation(operationData),
  getAllOperations: () => apiClient.getAllOperations(),
  attachGideonToOperation: (operationData: Parameters<ApiClient['attachGideonToOperation']>[0]) =>
    apiClient.attachGideonToOperation(operationData),
  searchOperations: (params?: Parameters<ApiClient['searchOperations']>[0]) =>
    apiClient.searchOperations(params),
  archiveOperation: (operationId: number) => apiClient.archiveOperation(operationId),
  cancelOperation: (operationId: number) => apiClient.cancelOperation(operationId),
  reactivateOperation: (operationId: number) => apiClient.reactivateOperation(operationId),
  endOperationNow: (operationId: number) => apiClient.endOperationNow(operationId),
  startOperationNow: (operationId: number) => apiClient.startOperationNow(operationId),
  updateZone: (zoneId: number, zoneData: Parameters<ApiClient['updateZone']>[1]) => apiClient.updateZone(zoneId, zoneData),
  deleteZone: (zoneId: number) => apiClient.deleteZone(zoneId),
  updateOperation: (operationId: number, operationData: Parameters<ApiClient['updateOperation']>[1]) =>
    apiClient.updateOperation(operationId, operationData),
  deleteOperation: (operationId: number) => apiClient.deleteOperation(operationId),
  purgePreview: (operationId: number) => apiClient.getOperationPurgePreview(operationId),
  purge: (operationId: number, confirmName: string) => apiClient.purgeOperation(operationId, confirmName),
  getOperationIncidents: (operationId: number, params?: Parameters<ApiClient['getOperationIncidents']>[1]) =>
    apiClient.getOperationIncidents(operationId, params),
  getGideonOperations: () => apiClient.getGideonOperations(),
  sendOperationReport: (operationId: number, reportData: Parameters<ApiClient['sendOperationReport']>[1]) =>
    apiClient.sendOperationReport(operationId, reportData),
  updateEventSummary: (operationId: number, summary: Record<string, any>) => apiClient.updateEventSummary(operationId, summary),
};

export const specialRolesApi = {
  getAssignments: (operationId: number) => apiClient.getSpecialRoleAssignments(operationId),
  createAssignment: (data: Parameters<ApiClient['createSpecialRoleAssignment']>[0]) =>
    apiClient.createSpecialRoleAssignment(data),
  deleteAssignment: (id: number) => apiClient.deleteSpecialRoleAssignment(id),
  setLead: (id: number) => apiClient.setRosterLead(id),
  unsetLead: (id: number) => apiClient.unsetRosterLead(id),
};

export const userApi = {
  getUserProfile: () => apiClient.getUserProfile(),
  updateUserPhoto: (photo: string) => apiClient.updateUserPhoto(photo),
  addOrUpdateUserLiveLocation: (locationData: Parameters<ApiClient['addOrUpdateUserLiveLocation']>[0]) =>
    apiClient.addOrUpdateUserLiveLocation(locationData),
  getTrainingMaterials: () => apiClient.getUserTrainingMaterials(),
};

export const broadcastApi = {
  createBroadcast: (broadcastData: Parameters<ApiClient['createBroadcast']>[0], unitId?: number) =>
    apiClient.createBroadcast(broadcastData, unitId),
  getUsersBroadcasts: (unitId?: number) => apiClient.getUsersBroadcasts(unitId),
  recallBroadcast: (broadcastId: number) => apiClient.recallBroadcast(broadcastId),
  getBroadcastReceipts: (broadcastId: number) => apiClient.getBroadcastReceipts(broadcastId),
};

export const workforceApi = {
  createWorkforceMember: (data: Parameters<ApiClient['createWorkforceMember']>[0]) =>
    apiClient.createWorkforceMember(data),
  getAllWorkforce: () => apiClient.getAllWorkforce(),
  createRegion: (regionData: Parameters<ApiClient['createRegion']>[0]) =>
    apiClient.createRegion(regionData),
  getAllRegions: () => apiClient.getAllRegions(),
  getOrganizations: () => apiClient.getOrganizations(),
  createOrganization: (orgData: Parameters<ApiClient['createOrganization']>[0]) => apiClient.createOrganization(orgData),
  getIdSlots: (organizationId: number) => apiClient.getIdSlots(organizationId),
  getIdSlotHistory: (slotId: number) => apiClient.getIdSlotHistory(slotId),
  revokeWorkforceId: (id: number, reason: string) => apiClient.revokeWorkforceId(id, reason),
  searchWorkforce: (params?: Parameters<ApiClient['searchWorkforce']>[0]) => apiClient.searchWorkforce(params),
  updateWorkforce: (id: number, data: Parameters<ApiClient['updateWorkforce']>[1]) => apiClient.updateWorkforce(id, data),
  deleteWorkforce: (id: number) => apiClient.deleteWorkforce(id),
  updateRegion: (id: number, data: Parameters<ApiClient['updateRegion']>[1]) => apiClient.updateRegion(id, data),
  deleteRegion: (id: number) => apiClient.deleteRegion(id),
  searchOrganizations: (params?: Parameters<ApiClient['searchOrganizations']>[0]) => apiClient.searchOrganizations(params),
  updateOrganization: (id: number, data: Parameters<ApiClient['updateOrganization']>[1]) => apiClient.updateOrganization(id, data),
  deleteOrganization: (id: number) => apiClient.deleteOrganization(id),
  uploadWorkforceCsv: (file: File, organizationId: number, locationId: number) => apiClient.uploadWorkforceCsv(file, organizationId, locationId),
  getWorkforceUploadJob: (jobId: number) => apiClient.getWorkforceUploadJob(jobId),
};

export const incidentApi = {
    reportIncident: (incidentData: Parameters<ApiClient['reportIncident']>[0], assignedTo?: number) =>
        apiClient.reportIncident(incidentData, assignedTo),
    getIncidents: (assignedTo?: number) => apiClient.getIncidents(assignedTo),
    getIncidentsByUser: (userId: number) => apiClient.getIncidentsByUser(userId),
    getIncidentsByTeamLead: () => apiClient.getIncidentsByTeamLead(),
    updateIncidentStatus: (incidentId: number, statusData: Parameters<ApiClient['updateIncidentStatus']>[1]) =>
        apiClient.updateIncidentStatus(incidentId, statusData),
    updateIncidentDetails: (incidentId: number, detailsData: Parameters<ApiClient['updateIncidentDetails']>[1]) =>
        apiClient.updateIncidentDetails(incidentId, detailsData),
    reassignIncident: (incidentId: number, role: Parameters<ApiClient['reassignIncident']>[1]) => apiClient.reassignIncident(incidentId, role),
    escalateIncidentToAdmin: (incidentId: number) => apiClient.escalateIncidentToAdmin(incidentId),
    escalateIncidentToQRF: (incidentId: number) => apiClient.escalateIncidentToQRF(incidentId),
    closeIncidentReport: (incidentId: number, data: Parameters<ApiClient['closeIncidentReport']>[1]) => apiClient.closeIncidentReport(incidentId, data),
    addIncidentNote: (incidentId: number, note: string) => apiClient.addIncidentNote(incidentId, note),
    exportIncidents: (params?: Parameters<ApiClient['exportIncidents']>[0]) => apiClient.exportIncidents(params),
    getRecurringRiskPatterns: () => apiClient.getRecurringRiskPatterns(),
    getIncidentEscalations: () => apiClient.getIncidentEscalations(),
    uploadIncidentMedia: (data: { media: string }) => apiClient.uploadIncidentMedia(data),
    // QRF / field-response lifecycle
    getQRFAssignedIncidents: () => apiClient.getQRFAssignedIncidents(),
    getQRFEscalationQueue: () => apiClient.getQRFEscalationQueue(),
    getRoleEscalationQueue: (role: string) => apiClient.getRoleEscalationQueue(role),
    getClosedTodayIncidents: () => apiClient.getClosedTodayIncidents(),
    acceptIncident: (incidentId: number) => apiClient.acceptIncident(incidentId),
    releaseIncident: (incidentId: number) => apiClient.releaseIncident(incidentId),
    markEnRoute: (incidentId: number) => apiClient.markEnRoute(incidentId),
    markOnScene: (incidentId: number) => apiClient.markOnScene(incidentId),
    attachIncidentMedia: (incidentId: number, mediaBase64: string, mediaType: 'image' | 'video') =>
        apiClient.attachIncidentMedia(incidentId, mediaBase64, mediaType),
};

export const crowdControlApi = {
    escalateSeverity: (incidentId: number, severity: 'minor' | 'moderate' | 'critical') =>
        apiClient.escalateCrowdControlSeverity(incidentId, severity),
    addNote: (incidentId: number, note: string) => apiClient.addCrowdControlNote(incidentId, note),
    uploadMedia: (media: string) => apiClient.uploadCrowdControlMedia(media),
    reportIncident: (payload: Parameters<ApiClient['reportCrowdControlIncident']>[0]) =>
        apiClient.reportCrowdControlIncident(payload),
};

export const blacklistApi = {
    addUserToBlacklist: (blacklistData: Parameters<ApiClient['addUserToBlacklist']>[0]) =>
        apiClient.addUserToBlacklist(blacklistData),
    getBlacklistedUsers: () => apiClient.getBlacklistedUsers(),
    linkIncidentToBlacklist: (incidentId: number, blacklistEntryId: number) =>
        apiClient.linkIncidentToBlacklist(incidentId, blacklistEntryId),
    checkIfUserBlacklisted: (params: Parameters<ApiClient['checkIfUserBlacklisted']>[0]) =>
        apiClient.checkIfUserBlacklisted(params),
    removeUserFromBlacklist: (id: number) => apiClient.removeUserFromBlacklist(id),
    updateBlacklistEntry: (id: number, blacklistData: Parameters<ApiClient['updateBlacklistEntry']>[1]) =>
        apiClient.updateBlacklistEntry(id, blacklistData),
    uploadBlacklistCsv: (file: File) => apiClient.uploadBlacklistCsv(file),
    getBulkBlacklistImportJob: (jobId: number) => apiClient.getBulkBlacklistImportJob(jobId),
    searchBlacklistOtherUsers: (params?: Parameters<ApiClient['searchBlacklistOtherUsers']>[0]) =>
        apiClient.searchBlacklistOtherUsers(params),
    createBlacklistOtherUser: (otherUser: Parameters<ApiClient['createBlacklistOtherUser']>[0]) =>
        apiClient.createBlacklistOtherUser(otherUser),
};

export const shiftsApi = {
    createShift: (shiftData: Parameters<ApiClient['createShift']>[0]) =>
        apiClient.createShift(shiftData),
    modifyShiftTime: (shiftId: number, timeData: Parameters<ApiClient['modifyShiftTime']>[1]) =>
        apiClient.modifyShiftTime(shiftId, timeData),
    assignShiftToPersonnel: (shiftId: number, personnelData: Parameters<ApiClient['assignShiftToPersonnel']>[1]) =>
        apiClient.assignShiftToPersonnel(shiftId, personnelData),
    addSpecialDutyTag: (shiftId: number, tagData: Parameters<ApiClient['addSpecialDutyTag']>[1]) =>
        apiClient.addSpecialDutyTag(shiftId, tagData),
    getShiftsByUser: (userId: number) => apiClient.getShiftsByUser(userId),
    startShift: (shiftId: number) => apiClient.startShift(shiftId),
    endShift: (shiftId: number) => apiClient.endShift(shiftId),
    getOnDutyPersonnel: () => apiClient.getOnDutyPersonnel(),
    getAllShifts: () => apiClient.getAllShifts(),
    completeShift: (shiftId: number) => apiClient.completeShift(shiftId),
    deleteShift: (shiftId: number) => apiClient.deleteShift(shiftId),
    batchCreateShifts: (batchData: Parameters<ApiClient['batchCreateShifts']>[0]) =>
        apiClient.batchCreateShifts(batchData),
};

export const notificationsApi = {
    getNotifications: (unreadOnly?: boolean, cleared?: boolean) => apiClient.getNotifications(unreadOnly, cleared),
    dismissNotification: (id: number) => apiClient.dismissNotification(id),
    restoreNotification: (id: number) => apiClient.restoreNotification(id),
    clearReadNotifications: () => apiClient.clearReadNotifications(),
    removeBroadcastForEveryone: (broadcastId: number) => apiClient.removeBroadcastForEveryone(broadcastId),
    markNotificationRead: (notificationId: number) => apiClient.markNotificationRead(notificationId),
    markAllNotificationsRead: () => apiClient.markAllNotificationsRead(),
    registerPushToken: (data: Parameters<ApiClient['registerPushToken']>[0]) => apiClient.registerPushToken(data),
};

export const chatApi = {
    getChatUsers: () => apiClient.getChatUsers(),
    getChatConversations: () => apiClient.getChatConversations(),
    createDirectChat: (userId: number) => apiClient.createDirectChat(userId),
    createGroupChat: (groupData: Parameters<ApiClient['createGroupChat']>[0]) => apiClient.createGroupChat(groupData),
    getChatMessages: (conversationId: number) => apiClient.getChatMessages(conversationId),
    sendChatMessage: (conversationId: number, message: string) => apiClient.sendChatMessage(conversationId, message),
    markChatConversationRead: (conversationId: number) => apiClient.markChatConversationRead(conversationId),
    deleteChatConversation: (conversationId: number) => apiClient.deleteChatConversation(conversationId),
};

export const trafficControlApi = {
    createParkingZone: (zoneData: Parameters<ApiClient['createParkingZone']>[0]) =>
        apiClient.createParkingZone(zoneData),
    checkPlate: (plateNumber: string) => apiClient.checkPlate(plateNumber),
    getAllParkingZones: () => apiClient.getAllParkingZones(),
    assignParkingZone: (assignmentData: Parameters<ApiClient['assignParkingZone']>[0]) =>
        apiClient.assignParkingZone(assignmentData),
    updateParkingAssignment: (assignmentId: number) =>
        apiClient.updateParkingAssignment(assignmentId),
    registerVehicle: (vehicleData: Parameters<ApiClient['registerVehicle']>[0]) =>
        apiClient.registerVehicle(vehicleData),
    getAllVehicles: () => apiClient.getAllVehicles(),
    attachOwnerToVehicle: (vehicleId: number, ownerData: Parameters<ApiClient['attachOwnerToVehicle']>[1]) =>
        apiClient.attachOwnerToVehicle(vehicleId, ownerData),
    updateZoneCapacity: (zoneId: number, capacityData: Parameters<ApiClient['updateZoneCapacity']>[1]) =>
        apiClient.updateZoneCapacity(zoneId, capacityData),
    setZoneOpenStatus: (zoneId: number, openData: Parameters<ApiClient['setZoneOpenStatus']>[1]) =>
        apiClient.setZoneOpenStatus(zoneId, openData),
    updateZoneCount: (zoneId: number, data: { count: number; note?: string }) => apiClient.updateZoneCount(zoneId, data),
    markZoneFull: (zoneId: number, data: { note?: string; route_to?: number[] }) => apiClient.markZoneFull(zoneId, data),
    reopenZone: (zoneId: number, data: { note?: string; count?: number }) => apiClient.reopenZone(zoneId, data),
    getZoneHistory: (zoneId: number) => apiClient.getZoneHistory(zoneId),
    getEligibleZoneOfficers: () => apiClient.getEligibleZoneOfficers(),
    getMyZoneAssignment: () => apiClient.getMyZoneAssignment(),
    getZoneOfficers: (zoneId: number) => apiClient.getZoneOfficers(zoneId),
    assignZoneOfficer: (zoneId: number, officerId: number) => apiClient.assignZoneOfficer(zoneId, officerId),
    removeZoneOfficer: (zoneId: number, officerId: number) => apiClient.removeZoneOfficer(zoneId, officerId),
};

export const vipVehicleApi = {
    getVipVehicles: () => apiClient.getVipVehicles(),
    getVipVehicleById: (id: number) => apiClient.getVipVehicleById(id),
    createVipVehicle: (data: ApiCreateVipVehiclePayload) => apiClient.createVipVehicle(data),
    updateVipVehicle: (id: number, data: Partial<ApiCreateVipVehiclePayload>) => apiClient.updateVipVehicle(id, data),
    deleteVipVehicle: (id: number) => apiClient.deleteVipVehicle(id),
    markVipVehicleEntry: (id: number, payload?: Parameters<ApiClient['markVipVehicleEntry']>[1]) => apiClient.markVipVehicleEntry(id, payload),
    markVipVehicleExit: (id: number, payload?: Parameters<ApiClient['markVipVehicleExit']>[1]) => apiClient.markVipVehicleExit(id, payload),
    blockVipVehicle: (id: number, reason?: string) => apiClient.blockVipVehicle(id, reason),
    unblockVipVehicle: (id: number) => apiClient.unblockVipVehicle(id),
    getVipVehicleActivities: (id: number) => apiClient.getVipVehicleActivities(id),
};

// The real VIP directory (access_control/vip-members) - search/flag/
// check-in/visit-history for people, as managed on the phone's
// BadgePassScreen/ScannerScreen. Not to be confused with accessControlApi's
// vip-passes functions below, which are a separate legacy entity.
export const vipMemberApi = {
    getAllVipMembers: () => apiClient.getAllVipMembers(),
    searchVipMembers: (params?: Parameters<ApiClient['searchVipMembers']>[0]) => apiClient.searchVipMembers(params),
    getVipMemberById: (id: number) => apiClient.getVipMemberById(id),
    createVipMember: (data: ApiCreateVipMemberPayload) => apiClient.createVipMember(data),
    updateVipMember: (id: number, data: Partial<ApiCreateVipMemberPayload>) => apiClient.updateVipMember(id, data),
    deleteVipMember: (id: number) => apiClient.deleteVipMember(id),
    flagVipMember: (id: number, reason?: string) => apiClient.flagVipMember(id, reason),
    unflagVipMember: (id: number) => apiClient.unflagVipMember(id),
    checkInVipMember: (id: number) => apiClient.checkInVipMember(id),
    checkOutVipMember: (id: number) => apiClient.checkOutVipMember(id),
    getVipVisitHistory: (id: number) => apiClient.getVipVisitHistory(id),
};

export const leadershipApi = {
    getMyLeadershipDashboard: () => apiClient.getMyLeadershipDashboard(),
    getMyTeammates: () => apiClient.getMyTeammates(),
    getOversightTeams: () => apiClient.getOversightTeams(),
};

export const operationMapApi = {
    get: (operationId: number) => apiClient.getOperationMap(operationId),
    nearest: (incidentId: number) => apiClient.getNearestResponders(incidentId),
    trail: (operationId: number, userId: number, minutes: number) => apiClient.getOperationTrail(operationId, userId, minutes),
    find: (query: string) => apiClient.findPerson(query),
};

export interface ApiGuideTopicSummary { id: string; title: string; category: string }
export interface ApiGuideTopic extends ApiGuideTopicSummary { intro?: string; steps: string[]; tip?: string; route?: string; route_label?: string }
export interface ApiGuideMe { first_name: string; greeting: string; lines: string[]; topics: ApiGuideTopicSummary[] }
export interface ApiGuideAskResult { answer?: string; answer_route?: string; topics: ApiGuideTopicSummary[]; not_found: boolean }

export const guideApi = {
    me: () => apiClient.getGuideMe(),
    topic: (id: string) => apiClient.getGuideTopic(id),
    ask: (q: string) => apiClient.askGuide(q),
    saveQuestion: (payload: { text: string; send_to?: 'team_lead' | 'admin' }) => apiClient.saveGuideQuestion(payload),
};

// Permanent delete of an operation and everything recorded under it (Admin only).
export interface ApiPurgeSummary {
    operation_id: number;
    operation_name: string;
    status: string;
    counts: { label: string; count: number }[];
    total: number;
    detached_transport_programs: number;
}

// Command Analytics (Admin): one report for a day or a range of days. Definitions are on the server
// (pkg/analytics/model/analytics.go).
export interface ApiAnalyticsPerson { id: number; name: string; operation: string; role: string }
export interface ApiAnalyticsKPI {
    id: string; title: string; value: number; prev: number; has_prev: boolean; has_value: boolean;
    format: 'percent' | 'count' | 'minutes'; better: 'up' | 'down'; detail: string; series: number[] | null;
}
export interface ApiAnalyticsDay {
    day: string; rostered: number; present: number; late: number; incidents: number; serious: number;
    critical: number; high: number; medium: number; low: number; routine_sent: number; routine_expected: number;
}
export interface ApiAnalyticsTeam { role: string; label: string; rostered: number; present: number; rate: number; late: number; missing: ApiAnalyticsPerson[] }
export interface ApiAnalyticsOperation {
    id: number; name: string; status: string; gideon: string; rostered: number; present: number; rate: number; late: number;
    incidents: number; open_incidents: number; routine_rate: number; has_routine_rate: boolean; missing: ApiAnalyticsPerson[];
}
export interface ApiAnalyticsCount { label: string; count: number }
export interface ApiAnalyticsIncidentRow { id: number; title: string; type: string; severity: string; status: string; operation: string; created_at: string; minutes_open: number }
export interface ApiAnalyticsRefused { user_id: number; name: string; operation: string; kind: 'in' | 'out'; reason: string; message: string; distance_m: number; when: string; can_reset?: boolean }
export interface ApiAnalyticsOverview {
    range: { from: string; to: string; days: number; label: string; prev_from: string; prev_to: string; includes_today: boolean };
    filters: { operation_id: number; role: string };
    generated_at: string;
    on_duty_now: number;
    has_data: boolean;
    kpis: ApiAnalyticsKPI[];
    daily: ApiAnalyticsDay[];
    hourly: number[];
    teams: ApiAnalyticsTeam[];
    operations: ApiAnalyticsOperation[];
    incidents: {
        total: number; open: number; serious: number; by_severity: ApiAnalyticsCount[]; by_status: ApiAnalyticsCount[]; by_type: ApiAnalyticsCount[];
        response_buckets: ApiAnalyticsCount[]; avg_response_min: number; has_response: boolean; avg_resolve_min: number; has_resolve: boolean;
        open_list: ApiAnalyticsIncidentRow[];
    };
    routine: { compliance: number; has_compliance: boolean; sent: number; expected: number; issues: number; missing: ApiAnalyticsPerson[] };
    refused: { total: number; people: number; by_reason: ApiAnalyticsCount[]; list: ApiAnalyticsRefused[] };
    insights: { level: 'good' | 'info' | 'warn' | 'bad'; text: string }[];
    operation_options: { id: number; name: string }[];
    role_options: { role: string; label: string }[];
}
export interface ApiAnalyticsParams { period: 'today' | 'yesterday' | '7d' | '30d' | 'custom'; from?: string; to?: string; operationId?: number; role?: string }

// Inventory (the Guardian): what the force owns and who holds it. No prices or money anywhere.
export interface ApiInventoryItem {
    id: number; code: string; name: string; category: string; kind: 'counted' | 'tracked'; condition: string;
    location_name?: string; on_hand: number; out: number; low: boolean; due_service: boolean; min_level: number; serial?: string; renamed?: boolean;
}
export interface ApiInventoryRetired extends ApiInventoryItem { hidden: number; reason: string; retired_at: string; retired_by: string }
export interface ApiInventoryMove { id: number; item_id: number; item_code: string; item_name: string; item_renamed?: boolean; kind: string; quantity: number; holder_name?: string; can_undo: boolean }
export interface ApiInventoryPurchase { id: number; move_id: number; bought_on: string; quantity: number; unit_price_kobo?: number; total_kobo?: number; supplier?: string; invoice?: string; added_by: string }
export interface ApiInventoryResult { moves: ApiInventoryMove[]; warnings: string[]; message: string }
export interface ApiInventoryHolder { item_id: number; item_code: string; item_name: string; item_renamed?: boolean; holder_type: string; holder_id: number; holder_name: string; quantity: number; since: string; due_at?: string; overdue: boolean; confirmed: boolean }
export interface ApiInventoryLow { item_id: number; name: string; on_hand: number; min: number; reason: string }
export interface ApiInventoryAttention { low: ApiInventoryLow[]; overdue: ApiInventoryHolder[]; service: ApiInventoryLow[]; damaged: ApiInventoryLow[]; requests_waiting: number }
export interface ApiInventoryRequest { id: number; operation_id: number; operation_name: string; requester_name: string; status: string; note?: string; decision_note?: string; created_at: string; handed_to_requester?: boolean; received?: boolean; received_at?: string; lines: { name: string; quantity: number; available: number }[] }
export interface ApiInventoryReadiness { operation_name: string; people: number; ready: boolean; summary: string; service_due: string[]; lines: { name: string; need: number; out: number; to_issue: number; have: number; short: number; source: string; note: string }[] }
export interface ApiInventoryChase { issued: number; back: number; out: number; notified: number; escalated: number; people: string[]; message: string }

// The Hand-out desk (work from a person). No contact details are ever sent.
export interface ApiInventoryPerson { id: number; name: string; roles: string[]; holding: number; overdue: number; waiting_confirm: number; inactive?: boolean }
export interface ApiInventoryPersonHolding {
    item_id: number; item_code: string; item_name: string; item_renamed?: boolean; kind: 'counted' | 'tracked'; quantity: number; operation_id?: number; operation_name?: string;
    since: string; due_at?: string; overdue: boolean; confirmed: boolean; confirmed_at?: string; confirm_method?: string; recorded_by?: string;
}
export interface ApiInventoryPersonEarlier { move_id: number; at: string; outcome: 'returned' | 'lost'; item_code: string; item_name: string; item_renamed?: boolean; quantity: number; condition?: string; note?: string; operation_name?: string }
export interface ApiInventoryPersonView {
    id: number; name: string; roles: string[]; inactive?: boolean; holding: ApiInventoryPersonHolding[]; earlier: ApiInventoryPersonEarlier[];
    holding_count: number; overdue_count: number; waiting_confirm: number;
}
export interface ApiInventoryHandOutItem { name: string; kind: 'counted' | 'tracked'; item_id?: number; in_store: number; codes?: { item_id: number; code: string }[] }
export interface ApiInventoryHandOutOptions { items: ApiInventoryHandOutItem[]; operations: { id: number; name: string; status: string }[] }

export const inventoryApi = {
    people: (search?: string, holding?: boolean) => apiClient.inventoryPeople(search, holding),
    person: (id: number) => apiClient.inventoryPerson(id),
    handOutOptions: () => apiClient.inventoryHandOutOptions(),
    handOut: (userId: number, b: Parameters<ApiClient['inventoryHandOut']>[1]) => apiClient.inventoryHandOut(userId, b),
    returnMany: (userId: number, b: Parameters<ApiClient['inventoryReturnMany']>[1]) => apiClient.inventoryReturnMany(userId, b),
    lost: (b: Parameters<ApiClient['inventoryLost']>[0]) => apiClient.inventoryLost(b),
    items: (search?: string, category?: string) => apiClient.inventoryItems(search, category),
    addStock: (b: Parameters<ApiClient['inventoryAddStock']>[0]) => apiClient.inventoryAddStock(b),
    issue: (b: Parameters<ApiClient['inventoryIssue']>[0]) => apiClient.inventoryIssue(b),
    giveBack: (b: Parameters<ApiClient['inventoryReturn']>[0]) => apiClient.inventoryReturn(b),
    undo: (id: number) => apiClient.inventoryUndo(id),
    setCount: (id: number, count: number, reason: string) => apiClient.inventorySetCount(id, count, reason),
    purchases: (id: number) => apiClient.inventoryPurchases(id),
    retire: (id: number, reason: string, confirmStock?: boolean) => apiClient.inventoryRetire(id, reason, confirmStock),
    restore: (id: number) => apiClient.inventoryRestore(id),
    retired: () => apiClient.inventoryRetired(),
    holders: (name?: string, operationId?: number) => apiClient.inventoryHolders(name, operationId),
    attention: () => apiClient.inventoryAttention(),
    requests: (status?: string) => apiClient.inventoryRequests(status),
    decide: (id: number, approve: boolean, note?: string, handToRequester?: boolean) => apiClient.inventoryDecide(id, approve, note, handToRequester),
    readiness: (operationId: number) => apiClient.inventoryReadiness(operationId),
    collectBack: (operationId: number, chase: boolean) => apiClient.inventoryCollectBack(operationId, chase),
    patterns: () => apiClient.inventoryPatterns(),
    forecast: (name: string) => apiClient.inventoryForecast(name),
    pending: () => apiClient.inventoryPending(),
    requestOptions: () => apiClient.inventoryRequestOptions(),
    myRequests: () => apiClient.inventoryMyRequests(),
    received: (id: number, note?: string) => apiClient.inventoryReceived(id, note),
    ask: (b: Parameters<ApiClient['inventoryAsk']>[0]) => apiClient.inventoryAsk(b),
    confirm: (moveId: number, b: Parameters<ApiClient['inventoryConfirm']>[1]) => apiClient.inventoryConfirm(moveId, b),
};

export interface ApiCheckInPhone {
    user_id: number;
    name: string;
    registered: boolean;
    registered_at?: string;
}

export const checkInSecurityApi = {
    resetPhone: (userId: number) => apiClient.resetCheckInPhone(userId),
    status: (userId: number) => apiClient.getCheckInPhone(userId),
};

export const analyticsApi = {
    overview: (params: ApiAnalyticsParams) => apiClient.getAnalyticsOverview(params),
};

// Admin Insights (see INSIGHTS_CONTRACT.md): one Chart shape drawn by components/charts/ChartView.
export type ApiInsightsPeriod = '7d' | '30d' | '90d' | 'this_month' | 'last_month' | 'custom';
export interface ApiInsightsQuery {
    metric: string;
    period: ApiInsightsPeriod;
    from?: string;
    to?: string;
    bucket?: 'auto' | 'day' | 'week' | 'month';
    group_by?: '' | 'operation' | 'severity' | 'status' | 'type' | 'team' | 'reason' | 'kind' | 'owner';
    type?: 'auto' | 'line' | 'area' | 'bar' | 'hbar' | 'pie' | 'donut' | 'table';
    operation_id?: number;
    top_n?: number;
    forecast?: boolean;
    compare?: boolean;
}
export interface ApiInsightsMetric {
    id: string;
    title: string;
    description: string;
    groups: string[];
    chart_types: string[];
    supports_forecast: boolean;
    default_type: string;
}
export interface ApiInsightsPoint { label: string; value: number; note?: string }
export interface ApiInsightsChart {
    id: string;
    title: string;
    subtitle?: string;
    type: 'line' | 'area' | 'bar' | 'hbar' | 'pie' | 'donut' | 'stat' | 'table';
    unit?: string;
    stacked?: boolean;
    series: { name: string; points: ApiInsightsPoint[] }[];
    columns?: string[];
    rows?: string[][];
    stats?: { label: string; value: string; hint?: string; tone?: 'good' | 'bad' | 'neutral' }[];
    insights: string[];
    forecast?: {
        method: string;
        horizon: number;
        confidence: 'low' | 'medium' | 'high';
        note: string;
        points: { label: string; value: number; low: number; high: number }[];
    };
    anomalies?: { label: string; value: number; reason: string }[];
    generated_at: string;
    cached: boolean;
}

export const insightsApi = {
    metrics: () => apiClient.getInsightsMetrics(),
    chart: (query: ApiInsightsQuery) => apiClient.getInsightsChart(query),
    overview: (period = '30d') => apiClient.getInsightsOverview(period),
};

// KSF Assistant (Admin only, rule-based): does things for the Admin step by step.
export interface ApiAssistantOption { value: string; label: string; flow?: string; fields?: Record<string, string> }
export interface ApiAssistantAsk { field: string; kind: 'text' | 'date' | 'time' | 'choice' | 'person' | 'yesno'; prompt: string; options?: ApiAssistantOption[]; optional?: boolean }
export interface ApiAssistantRequest { flow: string; fields: Record<string, string>; answer?: string; choice?: string; confirm?: boolean }
export interface ApiAssistantResponse {
    messages: string[];
    flow: string;
    fields: Record<string, string>;
    ask?: ApiAssistantAsk;
    summary?: string[];
    needs_confirm: boolean;
    done: boolean;
    menu?: ApiAssistantOption[];
    secret?: string;
    /** What the Assistant understood so far, as tappable chips (value "edit:<field>"). */
    understood?: ApiAssistantOption[];
    /** Helper buttons ("Why?", "Go back", "Start again"): tapping sends the value as typed text. */
    extras?: ApiAssistantOption[];
    /** Charts to draw under the bot message (Admin Insights). */
    charts?: ApiInsightsChart[];
}

export const assistantApi = {
    send: (payload: ApiAssistantRequest) => apiClient.sendAssistantMessage(payload),
};

export const routineCheckApi = {
    list: (params?: { operationId?: number; day?: string; status?: string }) => apiClient.getRoutineChecks(params),
    create: (payload: { operation_id?: number; status: 'ok' | 'issue'; notes: string }) => apiClient.createRoutineCheck(payload),
    askOptions: () => apiClient.getRoutineCheckAskOptions(),
    requests: () => apiClient.getRoutineCheckRequests(),
    ask: (payload: { operation_id: number; scope: 'person' | 'team' | 'everyone'; user_id?: number; message?: string }) => apiClient.createRoutineCheckRequest(payload),
};

export const presenceApi = {
    online: () => apiClient.getOnlineUserIds(),
    lastActive: () => apiClient.getLastActive(),
};

export const attendanceApi = {
    getMine: () => apiClient.getMyAttendance(),
    list: (params?: { operationId?: number; day?: string }) => apiClient.getAttendance(params),
    checkIn: (payload: ApiAttendanceCheckPayload) => apiClient.attendanceCheckIn(payload),
    checkOut: (payload: ApiAttendanceCheckPayload) => apiClient.attendanceCheckOut(payload),
};

export const lostAndFoundApi = {
    createLostAndFoundItem: (itemData: Parameters<ApiClient['createLostAndFoundItem']>[0]) =>
        apiClient.createLostAndFoundItem(itemData),
    getLostAndFoundItems: (params?: Parameters<ApiClient['getLostAndFoundItems']>[0]) => apiClient.getLostAndFoundItems(params),
    getLostAndFoundItemById: (id: number) => apiClient.getLostAndFoundItemById(id),
    claimLostAndFoundItem: (id: number, claim: Parameters<ApiClient['claimLostAndFoundItem']>[1]) =>
        apiClient.claimLostAndFoundItem(id, claim),
};
// performace apis
export const performanceApi = {
  getMemberPerformance: (memberId: number) => 
    apiClient.request<{ success: boolean; data: ApiMemberPerformanceData }>(`/performance/members/${memberId}`),

  getUnitPerformance: (unitId: number) => 
    apiClient.request<{ success: boolean; data: ApiUnitPerformanceData }>(`/performance/units/${unitId}`),

  getMemberUnitPerformance: (unitId: number, memberId: number) => 
    apiClient.request<{ success: boolean; data: ApiMemberPerformanceData }>(`/performance/units/${unitId}/members/${memberId}`),

  getAllUnitsPerformance: () =>
    apiClient.request<{ success: boolean; data: ApiUnitPerformanceData[] }>('/performance/all-units'),

  getComplianceSummary: () =>
    apiClient.request<{ success: boolean; data: ApiOrgComplianceSummary }>('/performance/compliance-summary'),
};

export const ruleEngineApi = {
  createTrigger: (triggerData: Parameters<ApiClient['createTrigger']>[0]) => apiClient.createTrigger(triggerData),
  listTriggers: () => apiClient.listTriggers(),
  updateTrigger: (triggerId: number, triggerData: Parameters<ApiClient['updateTrigger']>[1]) =>
    apiClient.updateTrigger(triggerId, triggerData),
  deleteTrigger: (triggerId: number) => apiClient.deleteTrigger(triggerId),
  getTriggerLogs: () => apiClient.getTriggerLogs(),
};

export const parkingApi = {
  // Traffic Zone Operations
  createTrafficRecord: (data: { 
    sub_zone: string; 
    plate_number: string; 
    handled_by: string; 
    notes?: string 
  }) => apiClient.request<{ success: boolean; data: ApiParkingRecord }>('/parking/traffic', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  getTrafficRecords: (sub_zone?: string, status?: string) => {
    const query = new URLSearchParams();
    if (sub_zone) query.append('sub_zone', sub_zone);
    if (status) query.append('status', status);
    return apiClient.request<{ success: boolean; data: ApiParkingResponseList }>(`/parking/zone/traffic?${query.toString()}`);
  },

  // Access Zone Operations
  createAccessRecord: (data: { 
    sub_zone: string; 
    plate_number: string; 
    category: string; 
    handled_by: string; 
    notes?: string 
  }) => apiClient.request<{ success: boolean; data: ApiParkingRecord }>('/parking/access', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  getAccessRecords: (sub_zone?: string, status?: string) => {
    const query = new URLSearchParams();
    if (sub_zone) query.append('sub_zone', sub_zone);
    if (status) query.append('status', status);
    return apiClient.request<{ success: boolean; data: ApiParkingResponseList }>(`/parking/zone/access?${query.toString()}`);
  },

  // General Parking Operations
  updateStatus: (id: number, data: { status: string; notes?: string }) =>
    apiClient.request<{ success: boolean; data: ApiParkingRecord }>(`/parking/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(data)
    }),

  getRecordById: (id: number) =>
    apiClient.request<{ success: boolean; data: ApiParkingRecord }>(`/parking/${id}`),

  getCurrentParking: (zone?: 'TRAFFIC' | 'ACCESS') => {
    const query = zone ? `?zone=${zone}` : '';
    return apiClient.request<{ success: boolean; data: ApiParkingResponseList }>(`/parking/current${query}`);
  },

  getRecordsByDateRange: (startDate: string, endDate: string) =>
    apiClient.request<{ success: boolean; data: ApiParkingResponseList }>(`/parking/range?start_date=${startDate}&end_date=${endDate}`),

  getSummary: () =>
    apiClient.request<{ success: boolean; data: ApiParkingSummary }>('/parking/summary'),
};

// ai chatbot
export const aiApi = {
  query: (query: string) => 
    apiClient.request<{ success: boolean; data: ApiAiResponse }>('/ai/query', {
      method: 'POST',
      body: JSON.stringify({ query }), // Assuming 'query' is the key based on standard patterns
    }),
};

// // --- Mock APIs (Preserved) ---

export const dashboardApi = {
  getDashboardStats: () => apiClient.getDashboardStats(),
  getSystemStatus: () => apiClient.getSystemStatus(),
  getRecentActivity: () => apiClient.getRecentActivity(),
};

export const surveillanceApi = {
  getCameras: () => apiClient.getCameras(),
  getAlerts: () => apiClient.getAlerts(),
};

// --- Updated Access Control API with new endpoints ---
export const accessControlApi = {
  getAccessEntries: (params?: Parameters<ApiClient['getAccessEntries']>[0]) =>
    apiClient.getAccessEntries(params),
  getBadges: (params?: Parameters<ApiClient['getBadges']>[0]) =>
    apiClient.getBadges(params),
  getVehicles: (params?: Parameters<ApiClient['getVehicles']>[0]) =>
    apiClient.getVehicles(params),
  
  // VIP Passes
  createVipPass: (data: CreateVipPassRequest) => apiClient.request<{ success: boolean; data: ApiVipPass }>('/access_control/vip-passes', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  getAllVipPasses: (status?: string) => {
    const query = status ? `?status=${status}` : '';
    return apiClient.request<{ success: boolean; data: ApiVipPass[] }>(`/access_control/vip-passes${query}`);
  },

  getVipPassById: (id: number) => 
    apiClient.request<{ success: boolean; data: ApiVipPass }>(`/access_control/vip-passes/${id}`),

  getVipPassByPassNumber: (passNumber: string) => 
    apiClient.request<{ success: boolean; data: ApiVipPass }>(`/access_control/vip-passes/pass-number/${passNumber}`),

  updateVipPass: (id: number, data: Partial<ApiVipPass>) => 
    apiClient.request<{ success: boolean; data: ApiVipPass }>(`/access_control/vip-passes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  revokeVipPass: (id: number) => 
    apiClient.request<{ success: boolean; data: ApiVipPass }>(`/access_control/vip-passes/${id}/revoke`, { method: 'POST' }),

  activateVipPass: (id: number) => 
    apiClient.request<{ success: boolean; data: ApiVipPass }>(`/access_control/vip-passes/${id}/activate`, { method: 'POST' }),

  suspendVipPass: (id: number, reason: string) => 
    apiClient.request<{ success: boolean; data: ApiVipPass }>(`/access_control/vip-passes/${id}/suspend`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  getExpiredVipPasses: () => 
    apiClient.request<{ success: boolean; data: ApiVipPass[] }>('/access_control/vip-passes/expired'),

  getActiveVipPasses: () =>
    apiClient.request<{ success: boolean; data: ApiVipPass[] }>('/access_control/vip-passes/active'),

  // Admin + M&E only (see frontend/src/utils/rolePermissions.ts 'vipReport').
  // How often has this VIP actually come in, and did their last visit end
  // with a safe check-out - not scoped to any single VIP.
  getVipVisitReport: () =>
    apiClient.request<{ success: boolean; data: ApiVipVisitSummary[] }>('/access_control/vip-members/report'),

  reportLostVipPass: (id: number) =>
    apiClient.request<{ success: boolean; data: any }>(`/access_control/vip-passes/${id}/report-lost`, { method: 'POST' }),

  recordVipPassReprint: (id: number) => 
    apiClient.request<{ success: boolean; data: any }>(`/access_control/vip-passes/${id}/reprint`, { method: 'POST' }),

  markVipPassPrinted: (id: number) => 
    apiClient.request<{ success: boolean; data: any }>(`/access_control/vip-passes/${id}/mark-printed`, { method: 'POST' }),

  // Badges
  createBadge: (data: CreateBadgeRequest) => {
    return apiClient.request<{ success: boolean; data: ApiBadge }>('/access_control/badges', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  updateBadge: (id: number, data: Partial<CreateBadgeRequest>) => {
    return apiClient.request<{ success: boolean; data: ApiBadge }>(`/access_control/badges/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  getAllBadges: (status?: string) => {
    const query = status ? `?status=${status}` : '';
    return apiClient.request<{ success: boolean; data: ApiBadge[] }>(`/access_control/badges${query}`);
  },

  getBadgeByNumber: (badgeNumber: string) => 
    apiClient.request<{ success: boolean; data: ApiBadge }>(`/access_control/badges/badge-number/${badgeNumber}`),

  getBadgeById: (id: number) => 
    apiClient.request<{ success: boolean; data: ApiBadge }>(`/access_control/badges/${id}`),

  reportLostBadge: (id: number) => 
    apiClient.request<{ success: boolean; data: any }>(`/access_control/badges/${id}/report-lost`, { method: 'POST' }),

  recordBadgeReprint: (id: number) => 
    apiClient.request<{ success: boolean; data: any }>(`/access_control/badges/${id}/reprint`, { method: 'POST' }),

  markBadgePrinted: (id: number) => 
    apiClient.request<{ success: boolean; data: any }>(`/access_control/badges/${id}/mark-printed`, { method: 'POST' }),

  getBadgeActivities: () => 
    apiClient.request<{ success: boolean; data: ApiBadgeActivity[] }>('/access_control/badges/activities'),

  getSpecificBadgeActivities: (id: number) => 
    apiClient.request<{ success: boolean; data: ApiBadgeActivity[] }>(`/access_control/badges/${id}/activities`),

  // Lost Pass Requests
  createLostPassRequest: (data: {
    pass_number: string;
    pass_type: string;
    description: string;
  }) => apiClient.request<{ success: boolean; data: ApiLostPassRequest }>('/lost-pass-request', {
    method: 'POST',
    body: JSON.stringify(data),
  }),

  getAllLostPassRequests: (params?: { status?: string; pass_type?: string; pass_number?: string; page?: number; limit?: number }) => {
    const query = new URLSearchParams();
    if (params?.status) query.append('status', params.status);
    if (params?.pass_type) query.append('pass_type', params.pass_type);
    if (params?.pass_number) query.append('pass_number', params.pass_number);
    if (params?.page) query.append('page', String(params.page));
    if (params?.limit) query.append('limit', String(params.limit));
    const qs = query.toString();
    return apiClient.request<{ success: boolean; data: ApiLostPassRequest[] }>(`/lost-pass-request${qs ? `?${qs}` : ''}`);
  },

  approveLostPassRequest: (id: number) => 
    apiClient.request<{ success: boolean; data: ApiLostPassRequest }>(`/lost-pass-request/${id}/approve`, { method: 'POST' }),

  rejectLostPassRequest: (id: number) => 
    apiClient.request<{ success: boolean; data: ApiLostPassRequest }>(`/lost-pass-request/${id}/reject`, { method: 'POST' }),

  resolveLostPassRequest: (id: number) => 
    apiClient.request<{ success: boolean; data: ApiLostPassRequest }>(`/lost-pass-request/${id}/resolve`, { method: 'POST' }),
};

export const transportApi = {
  // Dashboard
  getTransportDashboardOverview: () => 
    apiClient.request<{ success: boolean; data: TransportDashboardOverview }>('/transport/dashboard/overview'),

  getProgramDashboardOverview: (programId: number) =>
    apiClient.request<{ success: boolean; data: TransportDashboardProgramOverview }>(`/transport/dashboard/overview?program_id=${programId}`),

  // Programs
  getAllTransportPrograms: () =>
    apiClient.request<{ success: boolean; data: TransportProgram[] }>('/transport/programs'),
  
  // Operations the signed-in Transport Lead may create a program for
  // (the phone's Create Transport Program screen reads the same endpoint).
  getProgramCreatableOperations: () =>
    apiClient.request<{ success: boolean; data: Array<{ id: number; title?: string; name?: string }> }>('/transport/programs/creatable-operations'),

  // Dispatch-help request (phone: Vehicle Assignment screen "Request Dispatch Help").
  createTransportAlert: (data: {
    type: string;
    severity: string;
    title: string;
    description: string;
    route_id?: number;
    vehicle_id?: number;
    program_id?: number;
  }) =>
    apiClient.request<{ success: boolean; data: TransportAlert }>('/transport/alerts', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getTransportProgramById: (id: number) =>
    apiClient.request<{ success: boolean; data: TransportProgram }>(`/transport/programs/${id}`),
  
  createTransportProgram: (data: Partial<TransportProgram>) =>
    apiClient.request<{ success: boolean; data: TransportProgram }>('/transport/programs', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  
  updateTransportProgram: (id: number, data: Partial<TransportProgram>) =>
    apiClient.request<{ success: boolean; data: TransportProgram }>(`/transport/programs/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  
  // G: the backend only ever registered this as PUT (pkg/transport/api/
  // transport_router.go), so every call with the PATCH this used to send
  // 404'd before reaching the handler at all - found while wiring up the
  // Transport Lead dashboard's "Advance Status" button.
  updateTransportProgramStatus: (id: number, status: string) =>
    apiClient.request<{ success: boolean; data: TransportProgram }>(`/transport/programs/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    }),
  
  deleteTransportProgram: (id: number) =>
    apiClient.request<{ success: boolean; message: string }>(`/transport/programs/${id}`, {
      method: 'DELETE',
    }),

  // Routes
  getAllTransportRoutes: () =>
    apiClient.request<{ success: boolean; data: TransportRoute[] }>('/transport/routes'),

  getTransportRoutesByProgram: (programId: number) =>
    apiClient.request<{ success: boolean; data: TransportRoute[] }>(`/transport/programs/${programId}/routes`),
  
  // Route detail: the backend returns a richer RouteDetailView here
  // (route + coordinator + vehicles + messages + data log), not a bare
  // TransportRoute.
  getTransportRouteById: (id: number) =>
    apiClient.request<{ success: boolean; data: RouteDetailView }>(`/transport/routes/${id}`),

  createTransportRoute: (data: Partial<TransportRoute>) =>
    apiClient.request<{ success: boolean; data: TransportRoute }>('/transport/routes', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  
  updateTransportRoute: (id: number, data: Partial<TransportRoute>) =>
    apiClient.request<{ success: boolean; data: TransportRoute }>(`/transport/routes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  
  // G: same PATCH/PUT mismatch as updateTransportProgramStatus above - the
  // backend only ever registered this route as PUT.
  updateTransportRouteStatus: (id: number, status: string) =>
    apiClient.request<{ success: boolean; data: TransportRoute }>(`/transport/routes/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    }),
  
  deleteTransportRoute: (id: number) =>
    apiClient.request<{ success: boolean; message: string }>(`/transport/routes/${id}`, {
      method: 'DELETE',
    }),

  pauseTransportRoute: (id: number, reason: string) =>
    apiClient.request<{ success: boolean; message: string }>(`/transport/routes/${id}/pause`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  resumeTransportRoute: (id: number) =>
    apiClient.request<{ success: boolean; message: string }>(`/transport/routes/${id}/resume`, {
      method: 'POST',
    }),

  // Coordinator / conductor roster for a route
  // Coordinators / conductors on one PROGRAM's staff list.
  getEligibleCoordinators: (programId: number) =>
    apiClient.request<{ success: boolean; data: TransportStaffMember[] }>(`/transport/programs/${programId}/eligible-coordinators`),

  getEligibleConductors: (programId: number) =>
    apiClient.request<{ success: boolean; data: TransportStaffMember[] }>(`/transport/programs/${programId}/eligible-conductors`),

  // Program staff list management (Lead / Admin).
  getTransportStaffPool: (role: string) =>
    apiClient.request<{ success: boolean; data: Array<{ id: number; firstname: string; lastname: string; user_name?: string }> }>(`/transport/staff-pool?role=${role}`),

  addProgramStaff: (programId: number, userId: number, role: string) =>
    apiClient.request<{ success: boolean; message: string }>(`/transport/programs/${programId}/staff`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId, role }),
    }),

  removeProgramStaff: (programId: number, userId: number, role: string) =>
    apiClient.request<{ success: boolean; message: string }>(`/transport/programs/${programId}/staff/${userId}?role=${role}`, {
      method: 'DELETE',
    }),

  assignCoordinator: (routeId: number, coordinatorId: number) =>
    apiClient.request<{ success: boolean; message: string }>(`/transport/routes/${routeId}/coordinators`, {
      method: 'POST',
      body: JSON.stringify({ coordinator_id: coordinatorId }),
    }),

  removeCoordinator: (routeId: number) =>
    apiClient.request<{ success: boolean; message: string }>(`/transport/routes/${routeId}/coordinators`, {
      method: 'DELETE',
    }),

  getRouteConductors: (routeId: number) =>
    apiClient.request<{ success: boolean; data: RouteConductor[] }>(`/transport/routes/${routeId}/conductors`),

  assignRouteConductor: (routeId: number, conductorId: number) =>
    apiClient.request<{ success: boolean; message: string }>(`/transport/routes/${routeId}/conductors`, {
      method: 'POST',
      body: JSON.stringify({ conductor_id: conductorId }),
    }),

  removeRouteConductor: (routeId: number, conductorId: number) =>
    apiClient.request<{ success: boolean; message: string }>(`/transport/routes/${routeId}/conductors/${conductorId}`, {
      method: 'DELETE',
    }),

  // Route-scoped messaging
  getTransportMessages: (routeId: number, limit?: number) =>
    apiClient.request<{ success: boolean; data: TransportMessage[] }>(`/transport/routes/${routeId}/messages${limit ? `?limit=${limit}` : ''}`),

  submitTransportMessage: (data: { route_id: number; type: string; content: string }) =>
    apiClient.request<{ success: boolean; data: TransportMessage }>('/transport/messages', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Vehicle Requests (Coordinator <-> Dispatcher)
  createVehicleRequest: (data: { route_id: number; requested_count: number; notes?: string }) =>
    apiClient.request<{ success: boolean; data: VehicleRequest }>('/transport/vehicle-requests', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getPendingVehicleRequests: () =>
    apiClient.request<{ success: boolean; data: VehicleRequest[] }>('/transport/vehicle-requests/pending'),

  getVehicleRequestsByRoute: (routeId: number) =>
    apiClient.request<{ success: boolean; data: VehicleRequest[] }>(`/transport/routes/${routeId}/vehicle-requests`),

  fulfillVehicleRequest: (id: number, vehicleIds: number[]) =>
    apiClient.request<{ success: boolean; data: VehicleRequest }>(`/transport/vehicle-requests/${id}/fulfill`, {
      method: 'POST',
      body: JSON.stringify({ vehicle_ids: vehicleIds }),
    }),

  // Transport Lead's own team
  getMyTransportTeam: () =>
    apiClient.request<{ success: boolean; data: TransportTeamGroup[] }>('/transport/my-team'),

  // Vehicles
  // G: these were pointing at /transport/vehicles, but the backend only
  // ever registered the fleet vehicle routes under /transport/fleet/vehicles
  // (see pkg/transport/api/transport_router.go) - every one of these calls
  // was 404ing before this fix, broken since FleetManagement was first built.
  getAllTransportVehicles: () =>
    apiClient.request<{ success: boolean; data: TransportFleetVehicle[] }>('/transport/fleet/vehicles'),

  getTransportVehicleById: (id: number) =>
    apiClient.request<{ success: boolean; data: TransportFleetVehicle }>(`/transport/fleet/vehicles/${id}`),

  getTransportVehicleHistory: (id: number) =>
    apiClient.request<{ success: boolean; data: VehicleHistoryView }>(`/transport/fleet/vehicles/${id}/history`),

  createTransportVehicle: (data: Partial<TransportFleetVehicle>) =>
    apiClient.request<{ success: boolean; data: TransportFleetVehicle }>('/transport/fleet/vehicles', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateTransportVehicle: (id: number, data: Partial<TransportFleetVehicle>) =>
    apiClient.request<{ success: boolean; data: TransportFleetVehicle }>(`/transport/fleet/vehicles/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteTransportVehicle: (id: number) =>
    apiClient.request<{ success: boolean; message: string }>(`/transport/fleet/vehicles/${id}`, {
      method: 'DELETE',
    }),

  // Alerts
  getAllTransportAlerts: () =>
    apiClient.request<{ success: boolean; data: TransportAlert[] }>('/transport/alerts'),
  
  // G: the backend only ever registered this under /transport/alerts/program/{id}
  // (pkg/transport/api/transport_router.go's alertsRoute), never
  // /transport/programs/{id}/alerts - every call 404'd, so the Transport
  // dashboard's "Recent Alerts"/"Command Resolutions" sections and the
  // Dispatcher's Action Queue never actually saw a real alert.
  getProgramAlerts: (programId: number, isResolved?: boolean) =>
    apiClient.request<{ success: boolean; data: TransportAlert[] }>(
      `/transport/alerts/program/${programId}${isResolved === undefined ? '' : `?is_resolved=${isResolved}`}`
    ),

  // G: no backend route exists for this at all (there's no per-route alerts
  // endpoint in transport_router.go) - left as-is rather than pointed at a
  // path that still wouldn't resolve; RouteDetail.tsx's alerts section is a
  // separate, still-open gap this doesn't fix.
  getRouteAlerts: (routeId: number) =>
    apiClient.request<{ success: boolean; data: TransportAlert[] }>(`/transport/routes/${routeId}/alerts`),

  // Single alert by id (phone's getTransportAlert) - used to land an
  // escalation notification on the exact alert regardless of program.
  getTransportAlertById: (id: number) =>
    apiClient.request<{ success: boolean; data: TransportAlert }>(`/transport/alerts/${id}`),

  // Every vehicle assignment on a program's routes (phone's
  // getVehicleAssignmentsByProgram) - links vehicles to the routes they're on.
  getProgramVehicleAssignments: (programId: number) =>
    apiClient.request<{ success: boolean; data: TransportVehicleAssignment[] }>(`/transport/programs/${programId}/vehicle-assignments`),

  // G: backend only ever registered this as PUT.
  resolveTransportAlert: (id: number, resolutionNotes: string) =>
    apiClient.request<{ success: boolean; data: TransportAlert }>(`/transport/alerts/${id}/resolve`, {
      method: 'PUT',
      body: JSON.stringify({ resolution_notes: resolutionNotes }),
    }),

  markTransportAlertInProgress: (id: number) =>
    apiClient.request<{ success: boolean; message: string }>(`/transport/alerts/${id}/in-progress`, {
      method: 'POST',
    }),

  escalateTransportAlert: (id: number) =>
    apiClient.request<{ success: boolean; message: string }>(`/transport/alerts/${id}/escalate`, {
      method: 'POST',
    }),

  // Vehicle Assignments
  getRouteVehicles: (routeId: number) =>
    apiClient.request<{ success: boolean; data: TransportVehicleAssignment[] }>(`/transport/routes/${routeId}/vehicles`),
  
  // G: the backend only ever registered vehicle assignments under
  // /transport/vehicle-assignments (pkg/transport/api/transport_router.go),
  // never /transport/assignments - this and the two calls below all 404'd
  // before reaching the handler, so the whole Vehicle Assignments page
  // never actually worked. Found while wiring the Transport Lead
  // dashboard's "Add Vehicle" action into this same page.
  createVehicleAssignment: (data: {
    route_id: number;
    vehicle_id: number;
    is_return_trip?: boolean;
    notes?: string;
  }) =>
    apiClient.request<{ success: boolean; data: TransportVehicleAssignment }>('/transport/vehicle-assignments', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateVehicleAssignmentStatus: (id: number, statusData: { status: string }) =>
    apiClient.request<{ success: boolean; data: TransportVehicleAssignment }>(`/transport/vehicle-assignments/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify(statusData),
    }),
  
  deleteVehicleAssignment: (id: number) =>
    apiClient.request<{ success: boolean; message: string }>(`/transport/vehicle-assignments/${id}`, {
      method: 'DELETE',
    }),

  // Operations Log
  getTransportOperationsLog: () =>
    // Backend registers this as /transport/operations-log (the old
    // /transport/operations/log path 404'd, so the page was always empty).
    apiClient.request<{ success: boolean; data: TransportOperationsLog[] }>('/transport/operations-log?limit=200'),

  // Vehicle assignments across a whole program (phone: getVehicleAssignmentsByProgram)
  getVehicleAssignmentsByProgram: (programId: number) =>
    apiClient.request<{ success: boolean; data: TransportVehicleAssignment[] }>(`/transport/programs/${programId}/vehicle-assignments`),

  // Coordinator - Get assigned route
  getCoordinatorMyRoute: () =>
    apiClient.request<{ success: boolean; data: CoordinatorMyRouteResponse }>('/transport/coordinator/my-route'),

  // Coordinator - Submit route data
  submitCoordinatorRouteData: (routeId: number, data: {
    confirmed_live_count: number;
    route_status?: string;
    issue_flags?: string;
    notes?: string;
    photo_base64?: string;
  }) =>
    apiClient.request<{ success: boolean; message: string }>(`/transport/coordinator/routes/${routeId}/data`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Coordinator - Submit return data
  submitReturnData: (routeId: number, data: {
    return_expected_count: number;
    extra_riders_count?: number;
    notes?: string;
  }) =>
    apiClient.request<{ success: boolean; message: string }>(`/transport/return/routes/${routeId}/data`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Conductor - routes they're rostered onto
  getMyConductorRoutes: () =>
    apiClient.request<{ success: boolean; data: ConductorRoute[] }>('/transport/conductor/my-routes'),

  // Conductor - their own active vehicle assignments
  getMyConductorAssignments: () =>
    apiClient.request<{ success: boolean; data: ConductorVehicleAssignment[] }>('/transport/conductor/my-assignments'),

  // Conductor - vehicles running a route they're rostered onto (same route-vehicles
  // endpoint as getRouteVehicles above, typed with the nested vehicle/driver details
  // the conductor screens need)
  getConductorRouteVehicles: (routeId: number) =>
    apiClient.request<{ success: boolean; data: ConductorVehicleAssignment[] }>(`/transport/routes/${routeId}/vehicles`),

  // Conductor - self check-in to a vehicle ("I'm on this vehicle now")
  checkInConductor: (assignmentId: number) =>
    apiClient.request<{ success: boolean; message: string }>(`/transport/vehicle-assignments/${assignmentId}/checkin`, {
      method: 'POST',
    }),

  // Conductor - report movement status + headcount for their checked-in vehicle
  submitConductorReport: (assignmentId: number, data: { status: string; headcount?: number; notes?: string }) =>
    apiClient.request<{ success: boolean; message: string }>(`/transport/vehicle-assignments/${assignmentId}/conductor-report`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

export default apiClient;


// ---------------------------------------------------------------------------------------------------------------
// Secretariat (the Secretary): meetings, minutes, actions, letters, notices, register, library, Operation File.
// The Secretary answers to the Admin. Nothing is deleted (records are "withdrawn" with a reason). No money.
// All times shown are Nigerian time; a meeting's starts_at is sent as "YYYY-MM-DD HH:mm" (Nigerian time).
// ---------------------------------------------------------------------------------------------------------------
export interface SecResponse<T> { success: boolean; data: T; message?: string }

export interface SecPerson { id: number; name: string; user_name: string }
export interface SecMeetingPerson { id: number; meeting_id: number; user_id: number; guest_name?: string; reply: 'pending' | 'coming' | 'cannot'; reason?: string; present: boolean; apology: boolean; name: string }
export interface SecMeeting {
    id: number; title: string; venue?: string; agenda?: string; starts_at: string; ends_at?: string;
    status: 'planned' | 'held' | 'cancelled'; recurrence?: string; cancel_reason?: string; created_by: number; confidentiality: string;
    people: SecMeetingPerson[] | null; coming: number; cannot: number; pending: number; my_reply?: string; has_minutes: boolean; matter_id?: number;
}
export interface SecMeetingIn {
    title: string; venue?: string; agenda?: string; starts_at: string; duration_minutes?: number; people_ids: number[]; guests: string[];
    recurrence?: string; confidentiality?: string; force?: boolean;
}
export interface SecMeetingEdit {
    title?: string; venue?: string; agenda?: string; starts_at?: string; duration_minutes?: number; recurrence?: string;
    add_people_ids?: number[]; add_guests?: string[]; remove_people_ids?: number[]; remove_guests?: string[]; force?: boolean;
}
export interface SecMeetingEditResult { meeting: SecMeeting; changes: string[] | null; notified: number; moved: boolean; reminder: boolean; reschedules: number; clash?: SecClashResult }
/** Thrown when the server refuses an edit because people are busy; carries the list and the suggested time. */
export class SecClashError extends Error {
    clash: SecClashResult;
    constructor(message: string, clash: SecClashResult) { super(message); this.name = 'SecClashError'; this.clash = clash; }
}
export interface SecClash { person: string; why: string }
export interface SecClashResult { clashes: SecClash[] | null; suggestion?: string }

export interface SecAction {
    id: number; created_at: string; meeting_id?: number; minute_id?: number; text: string; owner_id: number; owner_text?: string;
    due_date?: string; status: 'open' | 'done' | 'withdrawn'; done_at?: string; done_note?: string; withdrawn_reason?: string; created_by: number;
    operation_id?: number; owner_name: string; meeting_title?: string; overdue: boolean; days_overdue?: number; minute_ref?: string;
    matter_id?: number; blocked_by_id?: number; blocked?: boolean; blocker_text?: string; next_step?: string;
}
export interface SecMatter {
    id: number; created_at: string; updated_at: string; title: string; keywords?: string; status: 'open' | 'closed'; operation_id?: number; closed_note?: string; created_by: number;
}
export interface SecTimelineItem { when: string; kind: 'meeting' | 'decision' | 'action' | 'letter' | 'register' | 'notice'; title: string; detail?: string; ref?: string; id?: number }
export interface SecMatterView extends SecMatter { items: SecTimelineItem[] | null; open_actions: number; lines: string[] | null }
export interface SecActionIn { text: string; owner_id?: number; owner_name?: string; due?: string; meeting_id?: number; operation_id?: number }

export interface SecParsedAction { owner_id: number; owner_name: string; matched: boolean; text: string; due?: string }
export interface SecParsed {
    title?: string; chair?: string; present_ids: number[] | null; present: string[] | null; guests: string[] | null; apologies: string[] | null;
    discussed: string[] | null; decisions: string[] | null; actions: SecParsedAction[] | null; warnings: string[] | null;
}
export interface SecMinute {
    id: number; created_at: string; meeting_id: number; ref_code: string; title: string; body: string; status: 'filed' | 'withdrawn';
    withdrawn_reason?: string; confidentiality: string; created_by: number;
    meeting_title?: string; decisions?: { id: number; text: string }[]; actions?: SecAction[];
}
export interface SecMinutesIn { meeting_id?: number; title?: string; venue?: string; lines: string; confidentiality?: string; preview: boolean }
export interface SecMinutesResult { parsed: SecParsed; body: string; minute?: SecMinute; actions?: SecAction[]; message: string }

export interface SecTemplate { key: string; name: string; kind: 'letter' | 'memo' | 'circular'; subject: string; body: string; needs_operation: boolean; audience?: string }
export interface SecDocument {
    id: number; created_at: string; updated_at: string; kind: 'letter' | 'memo' | 'circular'; template?: string; ref_code?: string; subject: string;
    to?: string; body: string; audience?: string; status: 'draft' | 'awaiting' | 'sealed' | 'withdrawn'; return_note?: string; withdrawn_reason?: string;
    confidentiality: string; operation_id?: number; created_by: number; approved_by?: number; sealed_at?: string; notice_id?: number;
    creator_name: string; missing?: string[]; footer?: string; matter_id?: number; recipient_count?: number;
}
export interface SecDocIn {
    template?: string; kind?: string; subject?: string; to?: string; body?: string; audience?: string; operation_id?: number;
    vars?: Record<string, string>; confidentiality?: string;
}

export interface SecNotice {
    id: number; created_at: string; title: string; body: string; audience: string; ref_code?: string; document_id?: number; created_by: number;
    withdrawn_reason?: string; creator_name: string; read: boolean; total?: number; read_count?: number;
}
export interface SecReaders { notice: SecNotice; total: number; read: string[] | null; unread: string[] | null; unread_ids: number[] | null }

export interface SecRegisterEntry {
    id: number; created_at: string; updated_at: string; direction: 'in' | 'out'; ref_code: string; party: string; subject: string; date_on: string;
    status: 'received' | 'with' | 'answered' | 'closed'; with_user_id?: number; reply_due?: string; notes?: string; photo_url?: string; document_id?: number;
    created_by: number; withdrawn_reason?: string; confidentiality: string; with_name?: string; waiting_days?: number; reply_late: boolean; matter_id?: number;
}
export interface SecRegisterIn { photo?: string; party: string; subject: string; date_on?: string; direction?: string; notes?: string; with_user_id?: number; reply_due?: string; confidentiality?: string }

export interface SecLibraryItem { id: number; created_at: string; updated_at: string; title: string; category: string; body: string; version: number; active: boolean; added_by: number }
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
export interface SecMyLetters { items: SecMyLetter[] | null; total: number; unread: number }
export interface SecAudienceSummary { count: number; label: string; names: string[] | null }

export interface SecOperationFile {
    name: string; venue: string; dates: string; times?: string; status: string; gideon?: string;
    roster: { name: string; role: string }[]; attendance: { name: string; days: number; hours: number; first_check_in?: string }[];
    incidents: { title: string; severity: string; status: string; when: string; outcome?: string }[];
    checks_ok: number; checks_issue: number; issue_notes: string[]; equipment_still_out: { item: string; n: number }[];
    paperwork: string[]; open_actions: string[]; body: string; built_at: string;
}

// ---- attendance: users, operations, roll calls
export interface SecPersonRow { id: number; name: string; user_name: string; rank?: string; status: string; roles: string[]; teams: string[] }
export interface SecOpAttRow { user_id: number; name: string; role: string; is_lead?: boolean; on_roster: boolean; checked_in_at?: string; checked_out_at?: string; hours?: number; outside_venue?: boolean }
export interface SecOpAttendance { id: number; name: string; status: string; dates: string; rows: SecOpAttRow[]; roster: number; checked_in: number; still_in: number; not_checked_in: string[]; lines: string[] }
// One operation in a picker (the light list: no roster or check-in counts).
export interface SecOpChoice { id: number; name: string; status: string; dates: string }
export interface SecOpAttSummary { id: number; name: string; status: string; dates: string; roster: number; checked_in: number; still_in: number }
export type SecRollKind = 'operation' | 'meeting' | 'other';
export type SecAttStatus = 'present' | 'late' | 'absent' | 'excused' | 'unmarked';
export interface SecRollCounts { present: number; late: number; absent: number; excused: number; unmarked: number; total: number }
export interface SecRollEntry { id: number; roll_call_id: number; user_id: number; guest_name?: string; status: SecAttStatus; source: string; arrived_at?: string; note?: string; marked_by?: number; name: string; label?: string }
export interface SecRollSummary { id: number; created_at: string; updated_at: string; kind: SecRollKind; title: string; operation_id?: number; meeting_id?: number; day: string; status: 'open' | 'closed'; note?: string; taken_by: number; closed_at?: string; counts: SecRollCounts }
export interface SecRollRemoved { entry_id: number; user_id: number; name: string; withdrawn_by: string; withdrawn_by_id: number; reason: string; removed_at: string; was_marked?: string }
export interface SecRollCall extends Omit<SecRollSummary, 'counts'> { taken_by_name: string; entries: SecRollEntry[]; counts: SecRollCounts; removed?: SecRollRemoved[] | null }
export interface SecRollIn { kind: SecRollKind; title?: string; operation_id?: number; meeting_id?: number; day?: string; note?: string; people_ids?: number[]; guests?: string[] }
export interface SecPersonAttendance { name: string; roll_calls: SecRollCounts; meetings: SecRollCounts; operation_check_ins: number; recent: { day: string; kind: string; title: string; status: string }[] }

const secQs = (params: Record<string, string | number | boolean | undefined>): string => {
    const q = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '' && v !== 0 && v !== false) q.set(k, v === true ? '1' : String(v)); });
    const s = q.toString();
    return s ? `?${s}` : '';
};
const secCall = <T>(path: string, method: string, body?: unknown) =>
    apiClient.request<SecResponse<T>>(`/secretariat${path}`, method === 'GET' ? {} : { method, body: JSON.stringify(body ?? {}) });

export const secretariatApi = {
    brief: () => secCall<SecBrief>('/brief', 'GET'),
    search: (q: string) => secCall<SecHit[]>(`/search${secQs({ q })}`, 'GET'),
    people: (q: string) => secCall<SecPerson[]>(`/people${secQs({ q })}`, 'GET'),
    // meetings
    meetings: (scope?: 'upcoming' | 'past' | 'all') => secCall<SecMeeting[]>(`/meetings${secQs({ scope })}`, 'GET'),
    meeting: (id: number) => secCall<SecMeeting>(`/meetings/${id}`, 'GET'),
    checkClash: (b: SecMeetingIn) => secCall<SecClashResult>('/meetings/check', 'POST', b),
    createMeeting: (b: SecMeetingIn) => secCall<{ meeting: SecMeeting; clash?: SecClashResult }>('/meetings', 'POST', b),
    meetingBrief: (id: number) => secCall<{ lines: string[]; to_prepare: string[] }>(`/meetings/${id}/brief`, 'GET'),
    remindPending: (id: number) => secCall<{ reminded: number }>(`/meetings/${id}/remind-pending`, 'POST'),
    markHeld: (id: number, presentIds: number[]) => secCall<SecMeeting>(`/meetings/${id}/held`, 'POST', { present_ids: presentIds }),
    editMeeting: async (id: number, b: SecMeetingEdit): Promise<SecResponse<SecMeetingEditResult>> => {
        // Own fetch: the shared client drops the body of a refused answer, and the clash list lives there.
        const token = localStorage.getItem('ksf_auth_token') || sessionStorage.getItem('ksf_auth_token');
        let res: Response;
        try {
            res = await fetch(`${API_BASE_URL}/secretariat/meetings/${id}`, {
                method: 'PATCH', mode: 'cors', credentials: 'omit', body: JSON.stringify(b),
                headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...actingRoleHeaders() },
            });
        } catch { throw new Error('Cannot reach the server. Please check the connection and try again.'); }
        const text = await res.text();
        let j: { success?: boolean; message?: string; error?: string; data?: unknown } = {};
        try { j = JSON.parse(text); } catch { /* not JSON */ }
        if (!res.ok || j.success === false) {
            const d = j.data as SecClashResult | undefined;
            if (d && Array.isArray(d.clashes) && d.clashes.length > 0) throw new SecClashError(j.message || 'Some people are busy at that time.', d);
            throw new Error(j.message || j.error || 'The meeting could not be changed.');
        }
        return j as SecResponse<SecMeetingEditResult>;
    },
    cancelMeeting: (id: number, reason: string) => secCall<SecMeeting>(`/meetings/${id}/cancel`, 'POST', { reason }),
    replyToMeeting: (id: number, reply: 'coming' | 'cannot', reason?: string) => secCall<SecMeeting>(`/meetings/${id}/reply`, 'POST', { reply, reason }),
    // minutes
    buildMinutes: (b: SecMinutesIn) => secCall<SecMinutesResult>('/minutes', 'POST', b),
    minutes: (search?: string) => secCall<SecMinute[]>(`/minutes${secQs({ search })}`, 'GET'),
    minute: (id: number) => secCall<SecMinute>(`/minutes/${id}`, 'GET'),
    withdrawMinute: (id: number, reason: string) => secCall<null>(`/minutes/${id}/withdraw`, 'POST', { reason }),
    // actions
    actions: (f: { status?: string; owner_id?: number; meeting_id?: number; overdue?: boolean; no_owner?: boolean }) => secCall<SecAction[]>(`/actions${secQs(f)}`, 'GET'),
    addAction: (b: SecActionIn) => secCall<SecAction>('/actions', 'POST', b),
    reassign: (id: number, ownerId: number, due?: string) => secCall<SecAction>(`/actions/${id}/reassign`, 'POST', { owner_id: ownerId, due }),
    withdrawAction: (id: number, reason: string) => secCall<null>(`/actions/${id}/withdraw`, 'POST', { reason }),
    done: (id: number, note?: string) => secCall<SecAction>(`/actions/${id}/done`, 'POST', { note }),
    setDependency: (id: number, blockedById: number) => secCall<SecAction>(`/actions/${id}/depends`, 'POST', { blocked_by_id: blockedById }),
    // matters
    matters: (status?: 'open' | 'closed') => secCall<SecMatter[]>(`/matters${secQs({ status })}`, 'GET'),
    matter: (id: number) => secCall<SecMatterView>(`/matters/${id}`, 'GET'),
    openMatter: (b: { title: string; keywords?: string }) => secCall<SecMatterView>('/matters', 'POST', b),
    linkToMatter: (matterId: number, kind: 'meeting' | 'action' | 'document' | 'register', id: number) => secCall<null>(`/matters/${matterId}/link`, 'POST', { kind, id }),
    closeMatter: (id: number, note?: string) => secCall<null>(`/matters/${id}/close`, 'POST', { note }),
    // documents
    templates: () => secCall<SecTemplate[]>('/templates', 'GET'),
    documents: (status?: string, kind?: string) => secCall<SecDocument[]>(`/documents${secQs({ status, kind })}`, 'GET'),
    document: (id: number) => secCall<SecDocument>(`/documents/${id}`, 'GET'),
    draftDocument: (b: SecDocIn) => secCall<SecDocument>('/documents', 'POST', b),
    updateDocument: (id: number, b: SecDocIn) => secCall<SecDocument>(`/documents/${id}`, 'PATCH', b),
    submitDocument: (id: number) => secCall<SecDocument>(`/documents/${id}/submit`, 'POST'),
    approveDocument: (id: number) => secCall<SecDocument>(`/documents/${id}/approve`, 'POST'),
    returnDocument: (id: number, note: string) => secCall<null>(`/documents/${id}/return`, 'POST', { note }),
    withdrawDocument: (id: number, reason: string) => secCall<null>(`/documents/${id}/withdraw`, 'POST', { reason }),
    // notices
    sendNotice: (b: { title: string; body: string; audience: string }) => secCall<SecNotice>('/notices', 'POST', b),
    notices: () => secCall<SecNotice[]>('/notices', 'GET'),
    noticeReaders: (id: number) => secCall<SecReaders>(`/notices/${id}/readers`, 'GET'),
    remindUnread: (id: number) => secCall<{ reminded: number }>(`/notices/${id}/remind`, 'POST'),
    readNotice: (id: number) => secCall<null>(`/notices/${id}/read`, 'POST'),
    // register
    register: (f: { direction?: string; status?: string; waiting?: boolean; search?: string }) => secCall<SecRegisterEntry[]>(`/register${secQs(f)}`, 'GET'),
    logIncoming: (b: SecRegisterIn) => secCall<SecRegisterEntry>('/register', 'POST', b),
    updateRegister: (id: number, b: { status?: string; with_user_id?: number; reply_due?: string; notes?: string }) => secCall<SecRegisterEntry>(`/register/${id}`, 'PATCH', b),
    remindRegister: (id: number) => secCall<null>(`/register/${id}/remind`, 'POST'),
    registerEntry: (id: number) => secCall<SecRegisterEntry>(`/register/${id}`, 'GET'),
    setRegisterPhoto: (id: number, photo: string) => secCall<SecRegisterEntry>(`/register/${id}/photo`, 'POST', { photo }),
    withdrawRegister: (id: number, reason: string) => secCall<null>(`/register/${id}/withdraw`, 'POST', { reason }),
    // library
    library: (search?: string) => secCall<SecLibraryItem[]>(`/library${secQs({ search })}`, 'GET'),
    libraryItem: (id: number) => secCall<SecLibraryItem>(`/library/${id}`, 'GET'),
    addLibrary: (b: { title: string; category: string; body: string }) => secCall<SecLibraryItem>('/library', 'POST', b),
    reviseLibrary: (id: number, b: { title: string; category: string; body: string }) => secCall<SecLibraryItem>(`/library/${id}/revise`, 'POST', b),
    // operation file
    operationFile: (id: number) => secCall<SecOperationFile>(`/operation-file/${id}`, 'GET'),
    // attendance
    allPeople: (search?: string) => secCall<{ people: SecPersonRow[]; total: number }>(`/people/all${secQs({ search })}`, 'GET'),
    personAttendance: (id: number) => secCall<SecPersonAttendance>(`/people/${id}/attendance`, 'GET'),
    operationChoices: (scope: 'running' | 'all') => secCall<SecOpChoice[]>(`/operations${secQs({ scope })}`, 'GET'),
    opsAttendance: (scope: 'running' | 'all') => secCall<SecOpAttSummary[]>(`/attendance/operations${secQs({ scope })}`, 'GET'),
    opAttendance: (id: number) => secCall<SecOpAttendance>(`/attendance/operations/${id}`, 'GET'),
    rollCalls: (kind?: string, status?: string) => secCall<SecRollSummary[]>(`/roll-calls${secQs({ kind, status })}`, 'GET'),
    startRollCall: (b: SecRollIn) => secCall<SecRollCall>('/roll-calls', 'POST', b),
    rollCall: (id: number) => secCall<SecRollCall>(`/roll-calls/${id}`, 'GET'),
    markRoll: (id: number, userIds: number[], status: SecAttStatus, note?: string) => secCall<SecRollCall>(`/roll-calls/${id}/mark`, 'POST', { user_ids: userIds, status, note }),
    markRollGuest: (id: number, name: string, status: SecAttStatus) => secCall<SecRollCall>(`/roll-calls/${id}/mark-guest`, 'POST', { name, status }),
    markRollAll: (id: number, status: SecAttStatus, onlyUnmarked: boolean) => secCall<SecRollCall>(`/roll-calls/${id}/mark-all`, 'POST', { status, only_unmarked: onlyUnmarked }),
    removeRollEntry: (id: number, entryId: number, reason: string) => secCall<SecRollCall>(`/roll-calls/${id}/remove`, 'POST', { entry_id: entryId, reason }),
    closeRollCall: (id: number) => secCall<SecRollCall>(`/roll-calls/${id}/close`, 'POST'),
    reopenRollCall: (id: number, reason: string) => secCall<SecRollCall>(`/roll-calls/${id}/reopen`, 'POST', { reason }),
    // for every working role
    mySummary: () => secCall<SecSummary>('/my/summary', 'GET'),
    myActions: () => secCall<SecAction[]>('/my/actions', 'GET'),
    myInvitations: () => secCall<SecMeeting[]>('/my/invitations', 'GET'),
    myNotices: () => secCall<SecNotice[]>('/my/notices', 'GET'),
    myLetters: (unread?: boolean) => secCall<SecMyLetters>(`/my/letters${secQs({ unread: unread ? '1' : undefined, limit: '100' })}`, 'GET'),
    myLetter: (id: number) => secCall<SecMyLetterFull>(`/my/letters/${id}`, 'GET'),
    readLetter: (id: number) => secCall<null>(`/my/letters/${id}/read`, 'POST'),
    // the Secretary: how many people a choice of "who gets it" reaches
    audiencePreview: (audience: string) => secCall<SecAudienceSummary>('/audience/preview', 'POST', { audience }),
};
